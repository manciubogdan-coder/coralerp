// Fara acces la SQL aici: doar forma raportului si semnatura, ca sa poata fi testate.
const crypto = require("crypto");

const MAX_TABLES = 5000;
const MAX_COLUMNS = 25000;
const MAX_BYTES = 4 * 1024 * 1024;

// Doar cataloagele sistem: nume de tabele si coloane, niciun rand de business.
const CATALOG_SQL = `
SELECT s.name AS SchemaName, o.name AS ObjectName,
       CASE o.type WHEN 'V' THEN 'view' ELSE 'table' END AS ObjectKind,
       c.name AS ColumnName, t.name AS TypeName, c.is_nullable AS Nullable,
       CAST(CASE WHEN EXISTS (
         SELECT 1 FROM sys.indexes ix JOIN sys.index_columns ic
           ON ic.object_id = ix.object_id AND ic.index_id = ix.index_id
         WHERE ix.object_id = o.object_id AND ix.is_primary_key = 1
           AND ic.column_id = c.column_id
       ) THEN 1 ELSE 0 END AS bit) AS PrimaryKey
FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
JOIN sys.columns c ON c.object_id = o.object_id
JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE o.type IN ('U', 'V') AND o.is_ms_shipped = 0
ORDER BY s.name, o.name, c.column_id`;

function buildReport(rows) {
  if (rows.length > MAX_COLUMNS) throw new Error("Structura depaseste limita de coloane.");
  const tables = [];
  let key = null;
  let current = null;
  for (const r of rows) {
    const k = JSON.stringify([r.SchemaName, r.ObjectName]);
    if (k !== key) {
      if (tables.length >= MAX_TABLES) throw new Error("Structura depaseste limita de tabele.");
      key = k;
      current = { schema: r.SchemaName, name: r.ObjectName, kind: r.ObjectKind, columns: [] };
      tables.push(current);
    }
    current.columns.push({
      name: r.ColumnName,
      type: r.TypeName,
      nullable: Boolean(r.Nullable),
      primaryKey: Boolean(r.PrimaryKey),
    });
  }
  if (!tables.length) throw new Error("Nu exista tabele vizibile pentru acest cont SQL.");
  const body = JSON.stringify({ version: 1, tables });
  if (Buffer.byteLength(body) > MAX_BYTES) throw new Error("Raportul depaseste limita de 4 MB.");
  return { body, tables: tables.length, columns: rows.length };
}

function signedHeaders(body, token, nowMs = Date.now()) {
  const timestamp = String(Math.floor(nowMs / 1000));
  return {
    "content-type": "application/json",
    "x-lrd-timestamp": timestamp,
    "x-lrd-signature": crypto
      .createHmac("sha256", token)
      .update(timestamp + "." + body)
      .digest("hex"),
  };
}

module.exports = { CATALOG_SQL, buildReport, signedHeaders };
