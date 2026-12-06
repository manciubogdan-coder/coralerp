// Conectare & citire COMENZI REALE din Senior ERP (C_H_Note_Contabile & C_D_Note_Contabile)
require("dotenv").config();

const type = (process.env.ERP_DB_TYPE || "mssql").toLowerCase();

let query;
let close;

if (type === "mssql" || type === "sqlserver") {
  const mssql = require("mssql");
  let pool;

  const getPool = async () => {
    if (!pool) {
      const config = {
        server: process.env.ERP_DB_HOST,
        database: process.env.ERP_DB_NAME,
        user: process.env.ERP_DB_USER,
        password: process.env.ERP_DB_PASSWORD,
        options: {
          encrypt: process.env.ERP_DB_SSL === "true",
          trustServerCertificate: true,
          enableArithAbort: true,
          connectTimeout: 30000,
        },
        pool: { max: 5, min: 0, idleTimeoutMillis: 30000 },
      };
      pool = await mssql.connect(config);
    }
    return pool;
  };

  query = async (sql, params) => {
    const p = await getPool();
    const request = p.request();
    if (params && params.length) {
      params.forEach((param, index) => {
        request.input(`param${index}`, param);
      });
    }
    const res = await request.query(sql);
    return res.recordset;
  };

  close = async () => {
    if (pool) await pool.close();
  };
} else {
  throw new Error(`Suport exclusiv mssql.`);
}

async function fetchAvizeSince(sinceDate) {
  // 1. Antet comenzi CC. Filtrăm după h.Data (data documentului) ca să refetch-uim
  //    și avizele deja existente dar cu Data >= sinceDate (permite update la modificări).
  //    INNER JOIN pe C_H_Note_Contabile_Parteneri: dacă nu are partener, sărim complet.
  const sqlAntet = `
    SELECT
      h.H_Id                        AS nr_aviz,
      h.Data                        AS data_aviz,
      h.Numar_Document_Primar       AS nr_document_text,
      hp.Partener_Id                AS cod_magazin,
      hp.Partener_Denumire          AS nume_magazin,
      h.Descriere                   AS observatie
    FROM [dbo].[C_H_Note_Contabile] h
    -- Avizele (AEC) și bonurile de producție (BIP) poartă și ele seria CC; doar tipul CC e comandă.
    INNER JOIN [dbo].[C_Tipuri_Document] t ON t.Tip_Document_ID = h.Tip_Document_ID AND t.Cod = 'CC'
    INNER JOIN [dbo].[C_H_Note_Contabile_Parteneri] hp ON hp.H_Id = h.H_Id
    WHERE h.[Anulat] = 0
      AND h.[Serie_Document_Primar] = 'CC'
      AND h.[Data] >= @param0
      AND hp.[Partener_Denumire] IS NOT NULL
      AND LTRIM(RTRIM(hp.[Partener_Denumire])) <> ''
    ORDER BY h.[Data] ASC
  `;

  const antete = await query(sqlAntet, [sinceDate]);
  if (!antete || !antete.length) return [];

  const nrs = antete.map((a) => a.nr_aviz);

  // Chunking pentru clauza IN (SQL Server limitează la 2100 parametri per query)
  const IN_CHUNK = 1000;
  let linii = [];
  for (let i = 0; i < nrs.length; i += IN_CHUNK) {
    const chunk = nrs.slice(i, i + IN_CHUNK);
    const placeholders = chunk.map((_, j) => `@param${j}`).join(",");
    const sqlLinii = `
      SELECT
        l.H_Id                        AS nr_aviz,
        l.Cod                         AS cod_produs,
        l.Denumire                    AS denumire_produs,
        l.Cantitate                   AS cantitate,
        l.Cantitate_Disponibila       AS cantitate_acceptata,
        COALESCE(um.Cod, CAST(l.UM_Id AS varchar(20))) AS um,
        l.Descriere                   AS observatie,
        bx.ContinutBAX                AS baxare
      FROM [dbo].[C_D_Note_Contabile] l
      LEFT JOIN [dbo].[D_Articole_UM] um ON um.UM_ID = l.UM_Id
      OUTER APPLY (SELECT TOP 1 b.ContinutBAX FROM [extensions].[CT_CantitateBAX] b
        WHERE b.CodArticol=l.D_ID ORDER BY b.LastModifiedOn DESC,b.Id DESC) bx
      WHERE l.H_Id IN (${placeholders})
    `;
    const rows = await query(sqlLinii, chunk);
    if (rows && rows.length) linii = linii.concat(rows);
  }

  const byAviz = new Map();
  antete.forEach((a) => {
    const nume = String(a.nume_magazin || "").trim();
    if (!nume) return; // aviz fără client — sărim
    byAviz.set(a.nr_aviz, {
      nr_aviz: String(a.nr_document_text || a.nr_aviz),
      data_aviz:
        a.data_aviz instanceof Date
          ? a.data_aviz.toISOString()
          : String(a.data_aviz),
      cod_magazin: a.cod_magazin ? String(a.cod_magazin) : "",
      nume_magazin: nume,
      observatie: a.observatie || null,
      linii: [],
    });
  });

  if (linii && linii.length) {
    linii.forEach((l) => {
      const aviz = byAviz.get(l.nr_aviz);
      if (!aviz) return;
      aviz.linii.push({
        cod_produs: String(l.cod_produs || "").trim(),
        denumire_produs: l.denumire_produs || "Produs Fără Nume",
        cantitate: Number(l.cantitate) || 0,
        cantitate_acceptata:
          l.cantitate_acceptata != null ? Number(l.cantitate_acceptata) : null,
        um: l.um ? String(l.um) : null,
        observatie: l.observatie || null,
        baxare: l.baxare || null,
      });
    });
  }

  return Array.from(byAviz.values()).filter((a) => a.linii.length > 0);
}

module.exports = { fetchAvizeSince, close };
