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
  /** Currency the prices are compared in: the documents' own currency (EUR…) or RON. */
  currency: string;
  /** Delivery note price in `currency`; null when the note has no price. */
  priceCur: number | null;
  /** Average price of the linked invoice lines, lei per unit without VAT; null when none has a price. */
  invoicePrice: number | null;
  /** Same average in `currency`; null when the invoice cannot be compared with the note (no price, other currency). */
  invoicePriceCur: number | null;
  /** Invoiced quantity × (invoice price − note price), in lei at the invoice's rate; positive = billed dearer. Null when not comparable. */
  priceDiffValue: number | null;
  /** The delivery note line has no NIR linked to it in Senior. */
  missing: boolean;
  note: string;
}

export interface SeniorAvizRow { id: number; partner: string | null; doc: string | null; day: string | null; product: string | null; unit: string | null; q: number | null; hid?: number | null; p?: number | null; pv?: number | null; cur?: string | null }
export interface SeniorAvizLink { src: number; kind: "nir" | "invoice"; q: number | null; doc: string | null; day: string | null; p?: number | null; pv?: number | null; cur?: string | null }

const round = (n: number) => Math.round(n * 1000) / 1000;
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const unique = (values: (string | null)[]) => [...new Set(values.map((v) => (v || "").trim()).filter(Boolean))];

type Priced = { p?: number | null; pv?: number | null; cur?: string | null };
/** A line is in a foreign currency only when its currency price differs from its lei price (RON documents repeat the lei price). */
function ownPrice(x: Priced): { cur: string; p: number; rate: number } {
  const cur = (x.cur || "").trim().toUpperCase(), lei = num(x.p), val = num(x.pv);
  return cur && cur !== "RON" && val > 0 && Math.abs(lei - val) > 0.001 ? { cur, p: val, rate: lei / val } : { cur: "RON", p: lei, rate: 1 };
}
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Note price against the prices of its linked invoice lines, in the documents' currency so the exchange rate is not a price change. */
export function comparePrices(row: Priced, invoices: (Priced & { q: number | null })[]) {
  const note = num(row.p) > 0 ? ownPrice(row) : null;
  const priced = invoices.filter((l) => num(l.p) > 0 && num(l.q) !== 0);
  const qty = priced.reduce((s, l) => s + num(l.q), 0);
  const out = { currency: note?.cur ?? "RON", priceCur: note ? r6(note.p) : null, invoicePrice: null as number | null, invoicePriceCur: null as number | null, priceDiffValue: null as number | null };
  if (!priced.length || Math.abs(qty) < 1e-9) return out;
  out.invoicePrice = r6(priced.reduce((s, l) => s + num(l.q) * num(l.p), 0) / qty);
  const own = priced.map((l) => ({ q: num(l.q), ...ownPrice(l) }));
  if (!note || own.some((l) => l.cur !== note.cur)) return out;
  out.invoicePriceCur = r6(own.reduce((s, l) => s + l.q * l.p, 0) / qty);
  out.priceDiffValue = Math.round(own.reduce((s, l) => s + l.q * (l.p - note.p) * l.rate, 0) * 100) / 100;
  return out;
}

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
      ...comparePrices(r, invoices),
      invoicedValue: priced.length ? Math.round(priced.reduce((s, l) => s + num(l.q) * num(l.p), 0) * 100) / 100 : null,
      missing: nirs.length === 0,
      note: notes.join("; "),
    };
  });
}
