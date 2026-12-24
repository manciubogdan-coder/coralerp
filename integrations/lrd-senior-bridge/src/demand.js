// Fixed, read-only operations. Never accept SQL from Cloud.
const { CATALOG_SQL } = require('./report');
const { PERIOD_QUERIES } = require('./profile');
const quote = (s) => '[' + String(s).replace(/]/g, ']]') + ']';
const forbidden = /parol|passw|pwd|secret|token|api.?key|credential/i;
const binary = /^(varbinary|binary|image|timestamp|rowversion|geography|geometry|hierarchyid|sql_variant)$/i;
async function catalog(db) {
  const rows = await db.query(CATALOG_SQL);
  const tables = new Map();
  for (const r of rows) {
    const name = `${r.SchemaName}.${r.ObjectName}`;
    if (!tables.has(name)) tables.set(name, { name, schema: r.SchemaName, object: r.ObjectName, columns: [], keys: [] });
    const t = tables.get(name);
    if (forbidden.test(r.ColumnName) || binary.test(r.TypeName)) continue;
    t.columns.push({ name: r.ColumnName, type: r.TypeName });
    if (r.PrimaryKey) t.keys.push(r.ColumnName);
  }
  return tables;
}
// Plati de salarii si diurne din extrasele de banca importate in Senior. Textul extrasului este rupt la 27 de
// caractere ("SEPTEMBR IE"), de aceea cautarea se face fara spatii. Doar plati, doar coloanele necesare.
const PAY_SQL = `
SELECT TOP 5001 Id AS id, ExtrasBancarId AS statement, DocumentDate AS date, Amount AS amount, Currency AS currency,
       PosiblePayer AS payee, PayerAccount AS account, Description AS text, AllInformations AS info
FROM BankStatement.TempMonetaryTransaction
WHERE IsPlata = 1 AND DocumentDate >= @from AND DocumentDate < @until
  AND (REPLACE(UPPER(Description), ' ', '') LIKE '%DIURN%' OR REPLACE(UPPER(Description), ' ', '') LIKE '%SALAR%')
ORDER BY Id`;
function range(request) {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (typeof request.from !== 'string' || typeof request.to !== 'string' || !day.test(request.from) || !day.test(request.to)) throw new Error('Perioada invalida.');
  const from = Date.parse(request.from + 'T00:00:00Z'), to = Date.parse(request.to + 'T00:00:00Z');
  if (!Number.isFinite(from) || !Number.isFinite(to) || from > to || to - from > 366 * 86400000) throw new Error('Perioada invalida.');
  return { from, to };
}
async function execute(db, tables, request) {
  if (request.kind === 'pay') {
    const { from, to } = range(request);
    const iso = (t) => new Date(t).toISOString().slice(0, 10);
    const rows = await db.query(PAY_SQL, { from: iso(from), until: iso(to + 86400000) });
    if (rows.length > 5000) throw new Error('Raport incomplet; nu afisam totaluri partiale.');
    return { rows, readAt: new Date().toISOString() };
  }
  if (request.kind === 'finance') {
    // Perioada vine din aplicatie doar ca doua date; se trimit ca parametri, niciodata in textul SQL.
    const { from, to } = range(request);
    const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
    const params = { from: ymd(from), until: ymd(to + 86400000), history: ymd(from - 93 * 86400000) };
    const sections = {};
    await Promise.all(Object.keys(PERIOD_QUERIES).map(async (key) => {
      const rows = await db.query(PERIOD_QUERIES[key], key === 'costCentres' ? {} : key === 'periodCentres' ? { from: params.from, until: params.until } : params);
      const limit = key === 'periodLines' ? 10000 : 2000;
      if (rows.length > limit) throw new Error('Raport incomplet; nu afisam totaluri partiale.');
      sections[key] = { ok: true, rows };
    }));
    return { sections, readAt: new Date().toISOString() };
  }
  if (request.kind !== 'rows') throw new Error('Operatie necunoscuta.');
  const t = tables.get(request.table);
  if (!t || !t.columns.length) throw new Error('Tabelul nu exista sau nu are coloane accesibile.');
  if (!Number.isInteger(request.page) || request.page < 1 || request.page > 100000 || typeof request.q !== 'string' || request.q.length > 100) throw new Error('Filtru invalid.');
  const params = { q: '%' + request.q.replace(/[\[\]%_]/g, (c) => '[' + c + ']') + '%', offset: (request.page - 1) * 50 };
  const from = `${quote(t.schema)}.${quote(t.object)}`;
  const where = request.q.trim() ? ' WHERE ' + t.columns.map((c) => `CONVERT(nvarchar(max),${quote(c.name)}) LIKE @q`).join(' OR ') : '';
  const order = (t.keys.length ? t.keys : t.columns.map(c => c.name)).map((k) => `CONVERT(nvarchar(4000),${quote(k)})`).join(',');
  const count = await db.query(`SELECT COUNT_BIG(*) AS total FROM ${from}${where}`, params);
  const rows = await db.query(`SELECT ${t.columns.map(c => quote(c.name)).join(',')} FROM ${from}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT 50 ROWS ONLY`, params);
  const normalized = rows.map(row => Object.fromEntries(t.columns.map(c => {
    let v = row[c.name];
    if (v == null) v = null;
    else if (v instanceof Date) v = v.toISOString();
    else if (typeof v === 'bigint') v = v.toString();
    else if (typeof v === 'string' && v.length > 20000) throw new Error('Un text depaseste limita; nu trimitem date trunchiate.');
    return [c.name, v];
  })));
  const result = { total: Number(count[0]?.total ?? 0), rows: normalized, readAt: new Date().toISOString() };
  if (Buffer.byteLength(JSON.stringify(result)) > 3500000) throw new Error('Pagina depaseste limita de transfer.');
  return result;
}
module.exports = { catalog, execute };
