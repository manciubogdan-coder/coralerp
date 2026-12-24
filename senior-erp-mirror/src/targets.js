// Bazele Senior din care se poate citi direct. Coral este baza principala; LRD este a doua firma,
// pe acelasi server SQL, cu baza, user si parola proprii (LRD_DB_NAME / LRD_DB_USER / LRD_DB_PASSWORD in .env).
const TARGETS = { coral: "ERP", lrd: "LRD" };

function targetOf(payload) {
  const t = String((payload && payload.firma) || "coral").toLowerCase();
  if (!TARGETS[t]) throw new Error("Firma necunoscuta pentru citirea din Senior.");
  return t;
}

function targetDb(target, env) {
  const pre = TARGETS[target];
  if (!pre) throw new Error("Firma necunoscuta pentru citirea din Senior.");
  const db = { database: env[`${pre}_DB_NAME`], user: env[`${pre}_DB_USER`], password: env[`${pre}_DB_PASSWORD`] };
  // Nu cadem niciodata pe baza Coral cand lipsesc datele celeilalte firme: ar aparea cifrele gresite sub alt nume.
  if (target !== "coral" && (!db.database || !db.user || !db.password)) {
    throw new Error(`Baza ${pre} nu este configurata pe server: completeaza ${pre}_DB_NAME, ${pre}_DB_USER si ${pre}_DB_PASSWORD in fisierul .env si reporneste programul.`);
  }
  return db;
}

module.exports = { targetOf, targetDb };
