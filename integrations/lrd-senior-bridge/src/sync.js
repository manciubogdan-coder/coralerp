// Copia completa a bazei Senior ERP: citeste fiecare tabel, trimite doar randurile schimbate.
// Fara acces direct la SQL sau la retea aici (db, send si state sunt primite), ca sa poata fi testat.
const crypto = require("crypto");
const { CATALOG_SQL } = require("./report");
const { buildProfile } = require("./profile");

const VERSION = "5.0.0";
// Coloane care nu se trimit: continut binar si parole.
const SKIP_TYPES = new Set(["varbinary", "binary", "image", "timestamp", "rowversion", "geography", "geometry", "hierarchyid", "sql_variant"]);
const SECRET_NAME = /parol|passw|pwd/i;
const MAX_TEXT = 20000;
const MAX_ROW_CHARS = 1000000;
const BATCH_ROWS = 400;
const BATCH_CHARS = 700000;

const ROWS_SQL = `
SELECT s.name AS SchemaName, o.name AS ObjectName, SUM(p.rows) AS RowsCount
FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
JOIN sys.partitions p ON p.object_id = o.object_id AND p.index_id IN (0, 1)
WHERE o.type = 'U' AND o.is_ms_shipped = 0
GROUP BY s.name, o.name`;

// Optional (cere VIEW SERVER STATE): cand a fost modificat ultima data fiecare tabel.
const CLOCK_SQL = `SELECT GETDATE() AS nowAt, (SELECT sqlserver_start_time FROM sys.dm_os_sys_info) AS startedAt`;
const ACTIVITY_SQL = `
SELECT s.name AS SchemaName, o.name AS ObjectName, MAX(u.last_user_update) AS lastUpdate
FROM sys.dm_db_index_usage_stats u
JOIN sys.objects o ON o.object_id = u.object_id JOIN sys.schemas s ON s.schema_id = o.schema_id
WHERE u.database_id = DB_ID() GROUP BY s.name, o.name`;

const quote = (name) => "[" + String(name).replace(/]/g, "]]") + "]";
const tableName = (schema, name) => `${schema}.${name}`;
const ms = (v) => (v instanceof Date ? v.getTime() : v ? new Date(v).getTime() : 0);

function tablesFromCatalog(rows) {
  const tables = new Map();
  for (const r of rows) {
    if (r.ObjectKind !== "table") continue;
    const name = tableName(r.SchemaName, r.ObjectName);
    let t = tables.get(name);
    if (!t) tables.set(name, (t = { name, schema: r.SchemaName, object: r.ObjectName, columns: [], keys: [], skipped: [] }));
    const type = String(r.TypeName).toLowerCase();
    if (SKIP_TYPES.has(type) || SECRET_NAME.test(r.ColumnName)) {
      t.skipped.push(r.ColumnName);
      continue;
    }
    t.columns.push({ name: r.ColumnName, type });
    if (r.PrimaryKey) t.keys.push(r.ColumnName);
  }
  return tables;
}

function selectSql(t) {
  return `SELECT ${t.columns.map((c) => quote(c.name)).join(", ")} FROM ${quote(t.schema)}.${quote(t.object)} WITH (NOLOCK)`;
}

// Valori simple JSON; textele foarte lungi sunt scurtate si numarate.
function normalize(row, columns, counters) {
  const out = {};
  for (const c of columns) {
    let v = row[c.name];
    if (v === undefined || v === null) v = null;
    else if (v instanceof Date) v = Number.isNaN(v.getTime()) ? null : v.toISOString();
    else if (Buffer.isBuffer(v)) v = null;
    else if (typeof v === "bigint") v = v.toString();
    else if (typeof v === "number") v = Number.isFinite(v) ? v : null;
    else if (typeof v === "string") {
      if (v.length > MAX_TEXT) {
        v = v.slice(0, MAX_TEXT);
        if (counters) counters.truncated++;
      }
    } else if (typeof v !== "boolean") v = String(v);
    out[c.name] = v;
  }
  return out;
}

const rowHash = (json) => crypto.createHash("sha1").update(json).digest("hex").slice(0, 20);

function rowKey(data, keys, hash) {
  if (!keys.length) return "#" + hash;
  return keys.map((k) => String(data[k])).join("|");
}

async function syncTable(t, { db, send, state, sqlNow, sourceRows, nowMs }) {
  const prev = state.get(t.name);
  const prevKeys = prev ? prev.keys : null;
  const next = {};
  const counters = { truncated: 0, tooBig: 0 };
  let batch = [];
  let chars = 0;
  let changes = 0;
  let sentAny = false;
  let chain = Promise.resolve();
  const flush = () => {
    const upserts = batch;
    batch = [];
    chars = 0;
    const reset = !prevKeys && !sentAny;
    sentAny = true;
    chain = chain.then(() => send({ type: "rows", table: t.name, reset, upserts, deletes: [] }));
    chain.catch(() => {});
    return chain;
  };
  await db.each(selectSql(t), (row) => {
    const data = normalize(row, t.columns, counters);
    const json = JSON.stringify(data);
    if (json.length > MAX_ROW_CHARS) {
      counters.tooBig++;
      return undefined;
    }
    const hash = rowHash(json);
    let pk = rowKey(data, t.keys, hash);
    while (Object.prototype.hasOwnProperty.call(next, pk)) pk += "~"; // randuri identice in tabele fara cheie
    next[pk] = hash;
    if (prevKeys && prevKeys[pk] === hash) return undefined;
    batch.push([pk, hash, data]);
    chars += json.length;
    changes++;
    return batch.length >= BATCH_ROWS || chars >= BATCH_CHARS ? flush() : undefined;
  });
  if (batch.length || (!prevKeys && !sentAny)) flush();
  await chain;
  const deletes = prevKeys ? Object.keys(prevKeys).filter((k) => !Object.prototype.hasOwnProperty.call(next, k)) : [];
  for (let i = 0; i < deletes.length; i += 1000) {
    await send({ type: "rows", table: t.name, reset: false, upserts: [], deletes: deletes.slice(i, i + 1000) });
  }
  changes += deletes.length;
  const count = Object.keys(next).length;
  const notes = [];
  if (t.skipped.length) notes.push(`coloane netrimise (binare sau parole): ${t.skipped.join(", ")}`);
  if (counters.truncated) notes.push(`${counters.truncated} texte scurtate la ${MAX_TEXT} caractere`);
  if (counters.tooBig) notes.push(`${counters.tooBig} randuri prea mari, netrimise`);
  const answer = await send({
    type: "table", name: t.name, columns: t.columns, keyColumns: t.keys,
    sourceRows: count + counters.tooBig, status: "ok", note: notes.join("; "), changed: changes > 0,
  });
  if (!answer || answer.synced !== count) {
    state.remove(t.name);
    throw new Error(`copia are ${answer && answer.synced} randuri in loc de ${count}; se retrimite la urmatorul ciclu`);
  }
  state.set(t.name, { keys: next, readAt: sqlNow, fullAt: nowMs, count: sourceRows });
  return changes;
}

// Un ciclu complet. Erorile de retea opresc ciclul (se reia la urmatorul); o eroare la un tabel nu le opreste pe celelalte.
async function runCycle({ db, send, state, log = () => {}, host = "", maxRows = 200000, fullEveryMs = 24 * 3600 * 1000, now = () => Date.now() }) {
  const startedAt = new Date(now()).toISOString();
  const tables = tablesFromCatalog(await db.query(CATALOG_SQL));
  const counts = new Map();
  for (const r of await db.query(ROWS_SQL)) counts.set(tableName(r.SchemaName, r.ObjectName), Number(r.RowsCount) || 0);

  let clock = null;
  const activity = new Map();
  try {
    const c = (await db.query(CLOCK_SQL))[0];
    for (const r of await db.query(ACTIVITY_SQL)) activity.set(tableName(r.SchemaName, r.ObjectName), ms(r.lastUpdate));
    clock = { nowAt: ms(c.nowAt), startedAt: ms(c.startedAt) };
  } catch (_) {
    log("Contul SQL nu vede data ultimei modificari pe tabel; citesc toate tabelele la fiecare ciclu.");
  }

  await send({
    type: "catalog", host, version: VERSION, startedAt,
    tables: [...tables.values()].map((t) => ({ name: t.name, sourceRows: counts.get(t.name) || 0 })),
  });

  const errors = [];
  let changes = 0;
  let read = 0;
  for (const t of [...tables.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    const sourceRows = counts.get(t.name) || 0;
    const prev = state.get(t.name);
    try {
      if (!t.columns.length) continue;
      if (sourceRows === 0 && !prev) continue;
      if (sourceRows > maxRows) {
        if (prev) {
          // Copia veche nu mai poate fi tinuta la zi: se sterge, ca sa nu arate randuri disparute din Senior.
          await send({ type: "rows", table: t.name, reset: true, upserts: [], deletes: [] });
          state.remove(t.name);
          changes++;
        }
        await send({ type: "table", name: t.name, columns: t.columns, keyColumns: t.keys, sourceRows, status: "skipped", note: `peste limita de ${maxRows} randuri pe tabel (MAX_ROWS_PER_TABLE)`, changed: false });
        continue;
      }
      const unchanged = prev && clock && prev.readAt && clock.startedAt < prev.readAt &&
        (activity.get(t.name) || 0) < prev.readAt && prev.count === sourceRows && now() - prev.fullAt < fullEveryMs;
      if (unchanged) continue;
      read++;
      const n = await syncTable(t, { db, send, state, sqlNow: clock ? clock.nowAt : 0, sourceRows, nowMs: now() });
      if (n) log(`  ${t.name}: ${n} schimbari`);
      changes += n;
    } catch (e) {
      if (e && e.transport) throw e;
      const message = String((e && e.message) || e).slice(0, 300);
      errors.push({ table: t.name, error: message });
      log(`  ${t.name}: EROARE ${message}`);
      try {
        await send({ type: "table", name: t.name, columns: t.columns, keyColumns: t.keys, sourceRows, status: "error", note: message, changed: false });
      } catch (e2) {
        if (e2 && e2.transport) throw e2;
      }
    }
  }
  // Tabele sterse din Senior: se sterg si din copie.
  for (const name of state.names()) {
    if (tables.has(name)) continue;
    await send({ type: "rows", table: name, reset: true, upserts: [], deletes: [] });
    await send({ type: "table", name, columns: [], keyColumns: [], sourceRows: 0, status: "ok", note: "tabelul nu mai exista in Senior", changed: true });
    state.remove(name);
    changes++;
  }

  // Totalurile financiare pe centre se recalculeaza cand s-a schimbat ceva (si la primul ciclu dupa pornire).
  if (changes > 0 || !state.financeSent) {
    try {
      const report = await buildProfile((sql) => db.query(sql), new Date(now()));
      // Doar sectiunile din care se calculeaza totalurile; restul ar mari inutil mesajul.
      const sections = {};
      for (const k of ["costCentres", "costCentreMonthly", "invoiceLinesMonthly"]) sections[k] = report.sections[k];
      await send({ type: "finance", report: { version: report.version, generatedAt: report.generatedAt, sections } });
      state.financeSent = true;
    } catch (e) {
      if (e && e.transport) throw e;
      errors.push({ table: "financiar", error: String((e && e.message) || e).slice(0, 300) });
    }
  }
  await send({ type: "cycle", startedAt, finishedAt: new Date(now()).toISOString(), changes, errors: errors.slice(0, 30) });
  return { tables: tables.size, read, changes, errors };
}

module.exports = { VERSION, tablesFromCatalog, selectSql, normalize, rowHash, rowKey, runCycle };
