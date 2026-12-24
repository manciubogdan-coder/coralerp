// LRD Senior Bridge v7: citeste numai la cerere, fara copie a bazei.
// Doar citeste din Senior (SELECT); nu modifica nimic.
const path = require("path");
const fs = require("fs");
const os = require("os");
const ROOT = path.join(__dirname, "..");
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { signedHeaders } = require("./report");
const { catalog, execute } = require("./demand");
const VERSION = "7.2.1";
const { LRD_COMMAND_PROTOCOL } = require("./protocol");
const { runCoral } = require("./coral");

const LOG_DIR = path.join(ROOT, "logs");
fs.mkdirSync(LOG_DIR, { recursive: true });
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(path.join(LOG_DIR, `bridge-${new Date().toISOString().slice(0, 10)}.log`), line + "\n");
  } catch (_) {}
}

const env = (k) => (process.env[k] || "").trim();
const sleep = (t) => new Promise((r) => setTimeout(r, t));

function transport(message) {
  const e = new Error(message);
  e.transport = true;
  return e;
}

function makeSend(url, token) {
  return async function send(message) {
    const body = JSON.stringify(message);
    let last;
    for (let attempt = 1; attempt <= 4; attempt++) {
      let res;
      try {
        res = await fetch(url, { method: "POST", headers: signedHeaders(body, token), body, signal: AbortSignal.timeout(120000) });
      } catch (e) {
        last = "fara raspuns de la LRD Command (" + e.message + ")";
        await sleep(attempt * 5000);
        continue;
      }
      const answer = await res.json().catch(() => ({}));
      if (res.ok) return answer;
      if (res.status === 401) throw transport("LRD Command a refuzat cheia. Verifica BRIDGE_TOKEN din .env (copiat din pagina Date Senior) si ceasul calculatorului.");
      if (res.status === 404) throw transport("Adresa LRD_SYNC_URL nu exista inca. Aplicatia LRD Command trebuie publicata.");
      if (res.status >= 500 || res.status === 429) {
        last = `HTTP ${res.status} ${answer.error || ""}`;
        await sleep(attempt * 5000);
        continue;
      }
      throw new Error(`LRD Command a respins datele: HTTP ${res.status} ${answer.error || ""}`);
    }
    throw transport("Trimitere esuata: " + last);
  };
}

function makeDb(pool) {
  return {
    query: async (sql, params = {}) => {
      const req = pool.request();
      for (const [key, value] of Object.entries(params)) req.input(key, value);
      return (await req.query(sql)).recordset;
    },
    // Citire rand cu rand; cand se trimite un pachet, citirea asteapta.
    each: (sql, onRow) =>
      new Promise((resolve, reject) => {
        const req = pool.request();
        req.stream = true;
        let failed = null;
        let waiting = Promise.resolve();
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          waiting.then(() => (failed ? reject(failed) : resolve()));
        };
        req.on("row", (row) => {
          if (failed) return;
          let r;
          try {
            r = onRow(row);
          } catch (e) {
            failed = e;
            req.cancel();
            return;
          }
          if (r && typeof r.then === "function") {
            req.pause();
            waiting = r.then(
              () => req.resume(),
              (e) => {
                if (!failed) failed = e;
                req.cancel();
                req.resume();
              },
            );
          }
        });
        req.on("error", (e) => {
          if (!failed) failed = e;
          setTimeout(finish, 5000);
        });
        req.on("done", finish);
        req.query(sql);
      }),
  };
}

async function main() {
  const missing = ["ERP_DB_HOST", "ERP_DB_NAME", "ERP_DB_USER", "ERP_DB_PASSWORD", "BRIDGE_TOKEN"].filter((k) => !env(k));
  if (missing.length || env("ERP_DB_PASSWORD") === "parola_aici") {
    throw new Error("Completeaza fisierul .env: " + (missing.join(", ") || "ERP_DB_PASSWORD"));
  }
  const token = env("BRIDGE_TOKEN");
  if (token.length < 32) throw new Error("BRIDGE_TOKEN trebuie copiat intreg din pagina Date Senior a aplicatiei.");
  const url = env("LRD_SYNC_URL") || "https://lrd.lovable.app/api/public/senior-sync";


  const [server, instanceName] = env("ERP_DB_HOST").split("\\");
  const config = {
    server,
    database: env("ERP_DB_NAME"),
    user: env("ERP_DB_USER"),
    password: process.env.ERP_DB_PASSWORD,
    connectionTimeout: 30000,
    requestTimeout: 7000,
    options: { encrypt: env("ERP_DB_SSL") === "true", trustServerCertificate: true, enableArithAbort: true, readOnlyIntent: true },
    pool: { max: 6, min: 0 },
  };
  if (instanceName) config.options.instanceName = instanceName;
  else if (env("ERP_DB_PORT")) config.port = Number(env("ERP_DB_PORT"));

  // Cele doua legaturi ruleaza independent: o eroare LRD Command nu opreste Coral.
  runCoral(config, env, log).catch(() => log("Coral Cash flow: legatura s-a oprit; reporneste programul."));
  const mssql = require("mssql");
  const send = makeSend(url, token);
  log(`LRD Senior Bridge v${VERSION}: citire la cerere, fara copiere. Lasa fereastra deschisa.`);
  for (;;) {
    let pool;
    try {
      pool = await new mssql.ConnectionPool(config).connect();
      const db = makeDb(pool);
      let tables = await catalog(db);
      const sendCatalog = () => send({ type: "catalog", tables: [...tables.values()].map(({ name, columns, keys }) => ({ name, columns, keys })) });
      await sendCatalog();
      let refreshed = Date.now();
      for (;;) {
        if (Date.now() - refreshed > 300000) { tables = await catalog(db); await sendCatalog(); refreshed = Date.now(); }
        const answer = await send({ type: "poll", host: os.hostname(), version: LRD_COMMAND_PROTOCOL });
        await Promise.all((answer.jobs || []).map(async (job) => {
          let result;
          try { result = await execute(db, tables, job.request); }
          catch { await send({ type: "result", id: job.id, error: "Senior nu a putut executa cererea. Verifica legatura si permisiunile contului SQL." }); return; }
          if (Buffer.byteLength(JSON.stringify(result)) > 3500000) {
            await send({ type: "result", id: job.id, error: "Raportul depaseste limita de transfer; nu afisam un raport incomplet." });
          } else await send({ type: "result", id: job.id, result });
          log("Cerere finalizata: " + job.request.kind);
        }));
        await sleep(3000);
      }
    } catch (e) { log("EROARE: " + ((e && e.message) || e)); }
    finally { if (pool) await pool.close().catch(() => {}); }
    await sleep(5000);
  }
}

main().catch((e) => {
  log("EROARE: " + e.message);
  log("Detaliile raman si in folderul logs.");
  process.exitCode = 1;
});
