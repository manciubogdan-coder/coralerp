import { seniorSqlByWindow } from "../_shared/senior.ts";
import { assembleAvizLines, type SeniorAvizLink, type SeniorAvizRow } from "../_shared/avizNirRules.ts";

const day = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null;
const DOC = (h: string) => `LTRIM(RTRIM(ISNULL(${h}.Serie_Document_Primar,'')+' '+ISNULL(CAST(${h}.Numar_Document_Primar AS nvarchar(40)),'')))`;
/** Senior document types: 63 = supplier delivery note (AEF), 27 = NIR, 8/45/1102 = supplier invoices (FF/FFI/FFIC). */
const AVIZ = "h.Tip_Document_ID=63 AND ISNULL(h.Anulat,0)=0";
/** The period of one read window; the whole range is asked window by window, never in one statement. */
const period = (w: { start: string; end: string }) => `h.Data>='${w.start}' AND h.Data<DATEADD(day,1,'${w.end}')`;

const rowsSql = (w: { start: string; end: string }) => `SELECT d.D_Id id, pp.Partener_Denumire partner, ${DOC("h")} doc, CONVERT(char(10), h.Data, 120) day,
        d.Denumire product, COALESCE(um.Cod, CAST(d.UM_Id AS varchar(20))) unit, CAST(d.Cantitate AS float) q,
        h.H_Id hid, CAST(d.Pret_Final_ROL AS float) p, CAST(d.Pret_Final_Valuta AS float) pv, v.Simbol cur
      FROM dbo.C_H_Note_Contabile h WITH (NOLOCK) JOIN dbo.C_D_Note_Contabile d WITH (NOLOCK) ON d.H_Id=h.H_Id
      LEFT JOIN dbo.C_H_Note_Contabile_Parteneri pp WITH (NOLOCK) ON pp.H_Id=h.H_Id
      LEFT JOIN dbo.D_Articole_UM um WITH (NOLOCK) ON um.UM_ID=d.UM_Id
      LEFT JOIN dbo.D_Valuta v WITH (NOLOCK) ON v.Valuta_ID=d.Valuta_Id_Lista_Preturi
      WHERE ${AVIZ} AND ${period(w)}`;

const linksSql = (w: { start: string; end: string }) => `SELECT r.Documente_Repartizari_Id id, r.D_Id_Sursa src, CASE WHEN ht.Tip_Document_ID=27 THEN 'nir' ELSE 'invoice' END kind,
        CAST(r.Cantitate AS float) q, ${DOC("ht")} doc, CONVERT(char(10), ht.Data, 120) day,
        CAST(dt.Pret_Final_ROL AS float) p, CAST(dt.Pret_Final_Valuta AS float) pv, v.Simbol cur
      FROM dbo.C_Documente_Repartizari r WITH (NOLOCK) JOIN dbo.C_D_Note_Contabile d WITH (NOLOCK) ON d.D_Id=r.D_Id_Sursa
      JOIN dbo.C_H_Note_Contabile h WITH (NOLOCK) ON h.H_Id=d.H_Id
      JOIN dbo.C_D_Note_Contabile dt WITH (NOLOCK) ON dt.D_Id=r.D_Id JOIN dbo.C_H_Note_Contabile ht WITH (NOLOCK) ON ht.H_Id=dt.H_Id
      LEFT JOIN dbo.D_Valuta v WITH (NOLOCK) ON v.Valuta_ID=dt.Valuta_Id_Lista_Preturi
      WHERE ${AVIZ} AND ${period(w)} AND ISNULL(ht.Anulat,0)=0
        AND ((r.C_Documente_Repartizari_Tipuri_Id=2 AND ht.Tip_Document_ID=27) OR (r.C_Documente_Repartizari_Tipuri_Id=5 AND ht.Tip_Document_ID IN (8,45,1102)))`;

/**
 * Supplier delivery notes from Senior with the NIR and invoiced quantity of each line.
 * Prices are the lines' own lei prices without VAT (Pret_Final_ROL); lines without a price keep null values.
 * The currency price (Pret_Final_Valuta) is read too, so note and invoice prices are compared without the exchange rate.
 * Links are Senior's explicit line links: type 2 = NIR made from the note, type 5 = invoice made from the note.
 * Both reads go window by window: a wide period asked in one statement is aborted by the Senior bridge before it finishes.
 */
export async function avizNirReport(cloud: any, body: any) {
  const start = day(body?.start), end = day(body?.end);
  if (!start || !end || start > end) throw new Error("Perioadă invalidă.");
  if ((Date.parse(end) - Date.parse(start)) / 86400000 > 370) throw new Error("Perioada maximă este un an.");
  const [rows, links] = await Promise.all([
    seniorSqlByWindow<SeniorAvizRow>(cloud, rowsSql, "d.D_Id", start, end),
    seniorSqlByWindow<SeniorAvizLink & { id: number }>(cloud, linksSql, "r.Documente_Repartizari_Id", start, end),
  ]);
  // A page boundary can repeat a row when Senior changes during the read: keep each row once.
  const once = <T extends { id: number }>(list: T[]) => [...new Map(list.map((x) => [x.id, x])).values()];
  return { start, end, lines: assembleAvizLines(once(rows), once(links)) };
}
