/**
 * Accounting report "Avize intrare – aviz / NIR / facturat": how Senior rows become report lines.
 * One line = one product line of a supplier delivery note (AEF). NIR and invoice quantities come only from
 * Senior's own line-to-line links (C_Documente_Repartizari); nothing is matched by name or date.
 */
export interface AvizNirLine {
  key: string;
  partner: string;
  /** Series and number of the supplier delivery note. */
  documentNumber: string;
  /** Date of the delivery note (yyyy-MM-dd). */
  day: string;
  nirNumber: string | null;
  nirDay: string | null;
  product: string;
  unit: string;
  avizQty: number | null;
  nirQty: number | null;
  invoicedQty: number | null;
  invoiceNumber: string | null;
  invoiceDay: string | null;
  /** The delivery note line has no NIR linked to it in Senior. */
  missing: boolean;
  note: string;
}

export interface SeniorAvizRow { id: number; partner: string | null; doc: string | null; day: string | null; product: string | null; unit: string | null; q: number | null }
export interface SeniorAvizLink { src: number; kind: "nir" | "invoice"; q: number | null; doc: string | null; day: string | null }

const round = (n: number) => Math.round(n * 1000) / 1000;
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const unique = (values: (string | null)[]) => [...new Set(values.map((v) => (v || "").trim()).filter(Boolean))];

export function assembleAvizLines(rows: SeniorAvizRow[], links: SeniorAvizLink[]): AvizNirLine[] {
  const bySource = new Map<number, SeniorAvizLink[]>();
  for (const l of links) bySource.set(l.src, [...(bySource.get(l.src) || []), l]);
  return rows.map((r) => {
    const own = bySource.get(r.id) || [];
    const nirs = own.filter((l) => l.kind === "nir"), invoices = own.filter((l) => l.kind === "invoice");
    const sum = (list: SeniorAvizLink[]) => round(list.reduce((s, l) => s + num(l.q), 0));
    const days = (list: SeniorAvizLink[]) => unique(list.map((l) => l.day)).sort();
    const avizQty = round(num(r.q));
    const notes: string[] = [];
    if (!nirs.length) notes.push("Fără NIR legat în Senior");
    if (avizQty < 0) notes.push("Cantitate negativă (retur / corecție)");
    return {
      key: `aef-${r.id}`,
      partner: (r.partner || "").trim(),
      documentNumber: (r.doc || "").trim(),
      day: r.day || "",
      nirNumber: unique(nirs.map((l) => l.doc)).join(", ") || null,
      nirDay: days(nirs).at(-1) ?? null,
      product: (r.product || "").trim(),
      unit: (r.unit || "").trim(),
      avizQty,
      nirQty: sum(nirs),
      invoicedQty: sum(invoices),
      invoiceNumber: unique(invoices.map((l) => l.doc)).join(", ") || null,
      invoiceDay: days(invoices).at(-1) ?? null,
      missing: nirs.length === 0,
      note: notes.join("; "),
    };
  });
}
