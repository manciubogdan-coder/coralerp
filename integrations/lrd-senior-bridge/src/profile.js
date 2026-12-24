// Pasul 4: reconciliere contabila, costuri pe articole si tarife explicite.
// Lista centrelor, totaluri lunare in lei si denumiri de articole/servicii.
// Fara facturi individuale si fara nume de clienti, furnizori sau persoane.
const QUERIES = {
  // Lista centrelor de venit si cost (nomenclator).
  costCentres: `
SELECT TipVC AS tipVC, CodVC AS codVC, StructuraId AS structuraId, DescriereStructura AS structura,
       CentruId AS centruId, CodCentru AS cod, DescriereCentru AS denumire, ParinteId AS parinteId
FROM dbo.VCGetCentreVC`,

  // Ce inseamna fiecare tip de subiect (doar tipurile, fara nume).
  subjectTypes: `
SELECT TipSubiectId AS id, TipSubiect AS tip, COUNT(*) AS subiecti
FROM dbo.SubiectiContabili
GROUP BY TipSubiectId, TipSubiect`,

  // Totaluri lunare pe centru, tip de document si venit/cost.
  costCentreMonthly: `
SELECT c.TipVC AS tipVC, c.StructuraId AS structuraId, c.CentruId AS centruId,
       v.TipCostVenit AS tipCostVenit, v.TipSubiect AS tipSubiect, v.Stare AS stare,
       t.Cod AS document, YEAR(h.Data) AS an, MONTH(h.Data) AS luna,
       COUNT(*) AS inregistrari, SUM(v.ValoareROL) AS valoareLei
FROM dbo.CentreVCValori v
JOIN dbo.CentreVCValoriDetalii c ON c.FK_CentreValori = v.PK_CentreValori
LEFT JOIN dbo.C_H_Note_Contabile h ON h.H_Id = v.H_Id
LEFT JOIN dbo.C_Tipuri_Document t ON t.Tip_Document_Id = h.Tip_Document_Id
GROUP BY c.TipVC, c.StructuraId, c.CentruId, v.TipCostVenit, v.TipSubiect, v.Stare,
         t.Cod, YEAR(h.Data), MONTH(h.Data)`,

  // Totaluri lunare de facturi, ca sa vedem cat din ele este repartizat pe centre.
  invoicesMonthly: `
SELECT t.Cod AS document, YEAR(h.Data) AS an, MONTH(h.Data) AS luna,
       COUNT(*) AS facturi, SUM(f.Valoare_Neta_ROL) AS valoareNetaLei,
       SUM(CASE WHEN h.RevenueCostAllocated = 1 THEN 1 ELSE 0 END) AS repartizatePeCentre,
       SUM(CASE WHEN f.Delegat_Auto_Numar IS NOT NULL AND f.Delegat_Auto_Numar <> '' THEN 1 ELSE 0 END) AS cuNumarMasina,
       SUM(CASE WHEN h.ExtensionFields IS NOT NULL THEN 1 ELSE 0 END) AS cuCampuriSuplimentare
FROM dbo.C_H_Note_Contabile h
JOIN dbo.C_Tipuri_Document t ON t.Tip_Document_Id = h.Tip_Document_Id
JOIN dbo.C_H_Note_Contabile_Facturi f ON f.H_Id = h.H_Id
WHERE h.Anulat = 0 AND t.Cod IN ('FC', 'FCEC', 'FCE', 'FF', 'FFIC', 'FFA')
GROUP BY t.Cod, YEAR(h.Data), MONTH(h.Data)`,

  // Ce se factureaza si ce se cumpara (articole/servicii), ca sa grupam costurile:
  // motorina, reparatii, taxe, leasing, asigurari.
  invoiceArticles: `
SELECT TOP 300 t.Cod AS document, d.Cod AS cod, d.Denumire AS denumire,
       COUNT(*) AS linii, SUM(d.Valoare_Neta_ROL) AS valoareNetaLei,
       SUM(CASE WHEN d.ClasificareCentreVCId IS NOT NULL THEN 1 ELSE 0 END) AS cuCentru
FROM dbo.C_D_Note_Contabile d
JOIN dbo.C_H_Note_Contabile h ON h.H_Id = d.H_Id
JOIN dbo.C_Tipuri_Document t ON t.Tip_Document_Id = h.Tip_Document_Id
WHERE h.Anulat = 0 AND t.Cod IN ('FC', 'FCEC', 'FCE', 'FF', 'FFIC', 'FFA')
GROUP BY t.Cod, d.Cod, d.Denumire
ORDER BY SUM(d.Valoare_Neta_ROL) DESC`,

  // Explica identificatorii compusi din vedere; nu ghicim 177103 -> 1771.
  centreViewDefinition: `
SELECT OBJECT_DEFINITION(OBJECT_ID('dbo.VCGetCentreVC')) AS definitie`,

  // O singura valoare contabila per PK, fara multiplicare prin JOIN pe detalii.
  // Pastreaza documentele anulate/lipsa ca diagnostic, nu ca profit.
  accountingEntries: `
SELECT TOP 10001 v.PK_CentreValori AS id, v.H_Id AS documentId,
       v.DetaliuId AS detaliuId, v.TipCostVenit AS tipCostVenit,
       v.TipSubiect AS tipSubiect, v.SubiectId AS subiectId,
       v.Stare AS stare, v.Sursa AS sursa, v.ValoareROL AS valoareLei,
       h.Anulat AS anulat, t.Cod AS document, YEAR(h.Data) AS an, MONTH(h.Data) AS luna,
       (SELECT c.PK_CentreValoriDetalii AS id, c.TipVC AS tipVC,
               c.StructuraId AS structuraId, c.CentruId AS centruId
        FROM dbo.CentreVCValoriDetalii c
        WHERE c.FK_CentreValori = v.PK_CentreValori
        ORDER BY c.PK_CentreValoriDetalii FOR JSON PATH) AS centreJson
FROM dbo.CentreVCValori v
LEFT JOIN dbo.C_H_Note_Contabile h ON h.H_Id = v.H_Id
LEFT JOIN dbo.C_Tipuri_Document t ON t.Tip_Document_Id = h.Tip_Document_Id
ORDER BY v.PK_CentreValori`,

  // Sume pe luna/articol si clasificare, independente de alocarile contabile.
  // Cantitatea si preturile efective NU devin automat tarife contractuale.
  invoiceLinesMonthly: `
SELECT TOP 10001 t.Cod AS document, YEAR(h.Data) AS an, MONTH(h.Data) AS luna,
       d.Articol_Id AS articolId, d.Cod AS cod, d.Denumire AS denumire,
       d.UM_Id AS unitateId, d.ClasificareCentreVCId AS clasificareCentruId,
       COUNT(*) AS linii, SUM(d.Cantitate) AS cantitate,
       SUM(d.Valoare_Neta_ROL) AS valoareNetaLei,
       MIN(d.Pret_Final_ROL) AS pretMinLei, MAX(d.Pret_Final_ROL) AS pretMaxLei
FROM dbo.C_D_Note_Contabile d
JOIN dbo.C_H_Note_Contabile h ON h.H_Id = d.H_Id
JOIN dbo.C_Tipuri_Document t ON t.Tip_Document_Id = h.Tip_Document_Id
WHERE h.Anulat = 0 AND t.Cod IN ('FC', 'FCEC', 'FCE', 'FF', 'FFIC', 'FFA')
GROUP BY t.Cod, YEAR(h.Data), MONTH(h.Data), d.Articol_Id, d.Cod, d.Denumire,
         d.UM_Id, d.ClasificareCentreVCId
ORDER BY t.Cod, YEAR(h.Data), MONTH(h.Data), d.Articol_Id, d.Cod, d.Denumire,
         d.UM_Id, d.ClasificareCentreVCId`,

  // Tarife din liste de vanzare, cu moneda, valabilitate si unitate de masura.
  // Nu selectam partenerii sau salariile. Nu alegem automat o lista pentru o cursa.
  transportPriceLists: `
SELECT TOP 10001 h.D_Liste_Preturi_H_Id AS listaId, h.Descriere AS lista,
       h.Data_Start AS deLa, h.Data_End AS panaLa, h.IsActiv AS activ,
       h.AplicabilaLaTotiPartenerii AS totiPartenerii, h.IsPretBrut AS cuTVA,
       h.Prioritate AS prioritate, d.Articol_Id AS articolId,
       a.cod AS cod, a.denumire AS denumire, a.um_id AS unitateId,
       d.Valuta_Id AS monedaId, d.Pret AS pret, d.valoare_discount AS discount
FROM dbo.D_Liste_Preturi_H h
JOIN dbo.D_Liste_Preturi_D d ON d.D_Liste_Preturi_H_Id = h.D_Liste_Preturi_H_Id
JOIN dbo.D_Articole a ON a.articol_id = d.Articol_Id
WHERE h.IsIesire = 1 AND UPPER(a.denumire) LIKE '%TRANSPORT%'
ORDER BY h.D_Liste_Preturi_H_Id, d.Articol_Id, d.Valuta_Id`,
};

// v7: aceleasi interogari, dar pentru perioada ceruta de aplicatie (@from inclusiv, @until exclusiv, format YYYYMMDD).
const PERIOD_QUERIES = {
  costCentres: QUERIES.costCentres,

  // Repartizari pe centre pentru documentele cu data in perioada.
  periodCentres: `
SELECT c.TipVC AS tipVC, c.CentruId AS centruId, v.TipCostVenit AS tipCostVenit, t.Cod AS document,
       COUNT(*) AS inregistrari, SUM(v.ValoareROL) AS valoareLei
FROM dbo.CentreVCValori v
JOIN dbo.CentreVCValoriDetalii c ON c.FK_CentreValori = v.PK_CentreValori
JOIN dbo.C_H_Note_Contabile h ON h.H_Id = v.H_Id
LEFT JOIN dbo.C_Tipuri_Document t ON t.Tip_Document_Id = h.Tip_Document_Id
WHERE h.Data >= @from AND h.Data < @until
GROUP BY c.TipVC, c.CentruId, v.TipCostVenit, t.Cod`,

  // Linii de facturi pe articol. inPerioada = 1 pentru perioada ceruta; facturile de furnizori din cele
  // 3 luni dinainte raman ca istoric (ultimul pret pe litru, ultima rata de leasing).
  periodLines: `
SELECT TOP 10001 t.Cod AS document, YEAR(h.Data) AS an, MONTH(h.Data) AS luna,
       p.inPerioada AS inPerioada,
       d.Denumire AS denumire, d.UM_Id AS unitateId,
       COUNT(*) AS linii, SUM(d.Cantitate) AS cantitate,
       SUM(d.Valoare_Neta_ROL) AS valoareNetaLei,
       MIN(d.Pret_Final_ROL) AS pretMinLei, MAX(d.Pret_Final_ROL) AS pretMaxLei
FROM dbo.C_D_Note_Contabile d
JOIN dbo.C_H_Note_Contabile h ON h.H_Id = d.H_Id
JOIN dbo.C_Tipuri_Document t ON t.Tip_Document_Id = h.Tip_Document_Id
CROSS APPLY (SELECT CASE WHEN h.Data >= @from THEN 1 ELSE 0 END AS inPerioada) p
WHERE h.Anulat = 0 AND h.Data < @until
  AND ((h.Data >= @from AND t.Cod IN ('FC', 'FCEC', 'FCE', 'FF', 'FFIC', 'FFA'))
    OR (h.Data >= @history AND t.Cod IN ('FF', 'FFIC', 'FFA')))
GROUP BY t.Cod, YEAR(h.Data), MONTH(h.Data), p.inPerioada, d.Denumire, d.UM_Id`,
};

// run(sql) -> Promise<rows>. O interogare refuzata nu opreste restul.
async function buildProfile(run, now = new Date()) {
  const sections = {};
  for (const [name, sql] of Object.entries(QUERIES)) {
    try {
      const rows = await run(sql);
      const limit = ["accountingEntries", "invoiceLinesMonthly", "transportPriceLists"].includes(name) ? 10000 : 2000;
      if (rows.length > limit) {
        throw new Error(`Raport incomplet: ${name} depaseste ${limit} randuri. Nu se importa totaluri partiale.`);
      }
      if (name === "centreViewDefinition" && !rows[0]?.definitie) {
        throw new Error("Definitia vederii nu este vizibila; contul SQL necesita VIEW DEFINITION pentru dbo.VCGetCentreVC.");
      }
      sections[name] = { ok: true, rows };
    } catch (e) {
      sections[name] = { ok: false, error: String((e && e.message) || e).slice(0, 300) };
    }
  }
  return { version: 1, generatedAt: now.toISOString(), sections };
}

module.exports = { QUERIES, PERIOD_QUERIES, buildProfile };
