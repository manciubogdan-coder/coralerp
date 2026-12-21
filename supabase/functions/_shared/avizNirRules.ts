/**
 * Accounting report "Avize intrare – aviz / NIR / facturat": how Senior rows become report lines.
 * One line = one product line of a supplier delivery note (AEF). NIR and invoice quantities come only from
 * Senior's own line-to-line links (C_Documente_Repartizari); nothing is matched by name or date.
 */
export interface AvizNirLine {
  key: string;
  /** Identifies the delivery note the line belongs to (Senior header id). */
  docKey: string;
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
  /** Price on the delivery note line, lei per unit without VAT; null when Senior holds no price (crates, pallets). */
  price: number | null;
  /** Linked invoice quantities × their invoice line price, lei without VAT; null when no linked invoice line has a price. */
  invoicedValue: number | null;
  /** The delivery note line has no NIR linked to it in Senior. */
  missing: boolean;
  note: string;
}

export interface SeniorAvizRow { id: number; partner: string | null; doc: string | null; day: string | null; product: string | null; unit: string | null; q: number | null; hid?: number | null; p?: number | null }
export interface SeniorAvizLink { src: number; kind: "nir" | "invoice"; q: number | null; doc: string | null; day: string | null; p?: number | null }

const round = (n: number) => Math.round(n * 1000) / 1000;
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const unique = (values: (string | null)[]) => [...new Set(values.map((v) => (v || "").trim()).filter(Boolean))];

export function assembleAvizLines(rows: SeniorAvizRow[], links: SeniorAvizLink[]): AvizNirLine[] {
  const bySource = new Map<number, SeniorAvizLink[]>();
  for (const l of links) bySource.set(l.src, [...(bySource.get(l.src) || []), l]);
  // Free delivery-note lines (returnable packaging etc.) are not invoiceable.
  // A missing price is unknown, not zero: keep it visible for accounting review.
  return rows.filter((r) => !(r.p != null && Number.isFinite(Number(r.p)) && Number(r.p) === 0)).map((r) => {
    const own = bySource.get(r.id) || [];
    const nirs = own.filter((l) => l.kind === "nir"), invoices = own.filter((l) => l.kind === "invoice");
    const sum = (list: SeniorAvizLink[]) => round(list.reduce((s, l) => s + num(l.q), 0));
    const days = (list: SeniorAvizLink[]) => unique(list.map((l) => l.day)).sort();
    const avizQty = round(num(r.q));
    const priced = invoices.filter((l) => num(l.p) > 0);
    const notes: string[] = [];
    if (!nirs.length) notes.push("Fără NIR legat în Senior");
    if (avizQty < 0) notes.push("Cantitate negativă (retur / corecție)");
    return {
      key: `aef-${r.id}`,
      docKey: r.hid != null ? `h-${r.hid}` : `${(r.partner || "").trim()}|${(r.doc || "").trim()}|${r.day || ""}`,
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
      price: num(r.p) > 0 ? Math.round(num(r.p) * 1e6) / 1e6 : null,
      invoicedValue: priced.length ? Math.round(priced.reduce((s, l) => s + num(l.q) * num(l.p), 0) * 100) / 100 : null,
      missing: nirs.length === 0,
      note: notes.join("; "),
    };
  });
}
