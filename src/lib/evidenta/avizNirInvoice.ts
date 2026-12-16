/**
 * Accounting report "Avize intrare – aviz / NIR / facturat": pure rules, no data access.
 * One row = one product line of a supplier document. Quantities that the data does not hold stay null
 * (shown as "—"); documents are never linked by product name, close dates or other guesses.
 */

export interface AvizNirLine {
  key: string;
  partner: string;
  /** Supplier document number typed at reception (delivery note or invoice; the type is not stored). */
  documentNumber: string;
  /** Bucharest day of the reception (yyyy-MM-dd); the date written on the supplier document is not stored. */
  day: string;
  nirNumber: number | null;
  product: string;
  unit: string;
  avizQty: number | null;
  nirQty: number | null;
  invoicedQty: number | null;
  invoiceNumber: string | null;
  invoiceDay: string | null;
  /** Goods on the document that never arrived (closed as "lipsă marfă"). */
  missing: boolean;
  note: string;
}

/** Quantities are stored with at most 2–3 decimals; anything below this is rounding noise. */
export const QTY_TOLERANCE = 0.005;

export type ReceptionStatus = "conform" | "diferenta" | "lipsa" | "fara_document";
export type InvoiceStatus = "nefacturat" | "partial" | "facturat" | "necunoscut";

export const RECEPTION_STATUS_LABEL: Record<ReceptionStatus, string> = {
  conform: "Recepționat conform",
  diferenta: "Diferență la recepție",
  lipsa: "Marfă nesosită",
  fara_document: "Fără cantitate pe aviz",
};
export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  nefacturat: "Nefacturat",
  partial: "Parțial facturat",
  facturat: "Facturat",
  necunoscut: "Fără date de facturare",
};

const round = (n: number) => Math.round(n * 1000) / 1000;
const known = (n: number | null | undefined): n is number => n != null && Number.isFinite(n);

/** Aviz − NIR; null when either quantity is unknown. */
export const avizMinusNir = (l: Pick<AvizNirLine, "avizQty" | "nirQty">) =>
  known(l.avizQty) && known(l.nirQty) ? round(l.avizQty - l.nirQty) : null;

/** NIR − invoiced (what is still to be invoiced); null when either quantity is unknown. */
export const nirMinusInvoiced = (l: Pick<AvizNirLine, "nirQty" | "invoicedQty">) =>
  known(l.nirQty) && known(l.invoicedQty) ? round(l.nirQty - l.invoicedQty) : null;

export function receptionStatus(l: Pick<AvizNirLine, "avizQty" | "nirQty" | "missing">): ReceptionStatus {
  if (l.missing) return "lipsa";
  const diff = avizMinusNir(l);
  if (diff == null) return "fara_document";
  return Math.abs(diff) > QTY_TOLERANCE ? "diferenta" : "conform";
}

export function invoiceStatus(l: Pick<AvizNirLine, "nirQty" | "invoicedQty">): InvoiceStatus {
  if (!known(l.invoicedQty)) return "necunoscut";
  if (l.invoicedQty <= QTY_TOLERANCE) return "nefacturat";
  if (known(l.nirQty) && l.invoicedQty < l.nirQty - QTY_TOLERANCE) return "partial";
  return "facturat";
}

export interface UnitTotal {
  unit: string;
  lines: number;
  aviz: number;
  nir: number;
  /** Sum of the known differences only (rows with both quantities). */
  avizMinusNir: number;
  /** Rows whose document quantity is unknown and are therefore left out of `aviz` and `avizMinusNir`. */
  linesWithoutAviz: number;
  /** null while no row in the group has an invoiced quantity. */
  invoiced: number | null;
  toInvoice: number | null;
}

/** Totals kept separate per unit of measure: kg, pieces and rolls are never added together. */
export function totalsByUnit(lines: AvizNirLine[]): UnitTotal[] {
  const map = new Map<string, UnitTotal>();
  for (const l of lines) {
    const unit = (l.unit || "").trim() || "—";
    let t = map.get(unit);
    if (!t) map.set(unit, (t = { unit, lines: 0, aviz: 0, nir: 0, avizMinusNir: 0, linesWithoutAviz: 0, invoiced: null, toInvoice: null }));
    t.lines += 1;
    if (known(l.avizQty)) t.aviz += l.avizQty; else t.linesWithoutAviz += 1;
    if (known(l.nirQty)) t.nir += l.nirQty;
    t.avizMinusNir += avizMinusNir(l) ?? 0;
    if (known(l.invoicedQty)) {
      t.invoiced = (t.invoiced ?? 0) + l.invoicedQty;
      t.toInvoice = (t.toInvoice ?? 0) + (nirMinusInvoiced(l) ?? 0);
    }
  }
  return [...map.values()]
    .map((t) => ({ ...t, aviz: round(t.aviz), nir: round(t.nir), avizMinusNir: round(t.avizMinusNir), invoiced: t.invoiced == null ? null : round(t.invoiced), toInvoice: t.toInvoice == null ? null : round(t.toInvoice) }))
    .sort((a, b) => a.unit.localeCompare(b.unit, "ro"));
}

export interface PartnerGroup { partner: string; lines: AvizNirLine[]; totals: UnitTotal[] }

/** Lines grouped by partner (A→Z), each partner ordered by day, document and product. */
export function groupByPartner(lines: AvizNirLine[]): PartnerGroup[] {
  const map = new Map<string, AvizNirLine[]>();
  for (const l of lines) {
    const p = l.partner.trim() || "Fără partener";
    map.set(p, [...(map.get(p) || []), l]);
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "ro"))
    .map(([partner, rows]) => ({
      partner,
      lines: [...rows].sort((a, b) => a.day.localeCompare(b.day) || a.documentNumber.localeCompare(b.documentNumber, "ro", { numeric: true }) || a.product.localeCompare(b.product, "ro")),
      totals: totalsByUnit(rows),
    }));
}

export interface AvizNirFilters { partner?: string; reception?: ReceptionStatus | ""; invoice?: InvoiceStatus | ""; search?: string }

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function filterLines(lines: AvizNirLine[], f: AvizNirFilters): AvizNirLine[] {
  const q = fold(f.search || "");
  return lines.filter((l) => {
    if (f.partner && (l.partner.trim() || "Fără partener") !== f.partner) return false;
    if (f.reception && receptionStatus(l) !== f.reception) return false;
    if (f.invoice && invoiceStatus(l) !== f.invoice) return false;
    if (!q) return true;
    return [l.documentNumber, l.product, l.nirNumber != null ? String(l.nirNumber) : "", l.invoiceNumber || ""].some((v) => fold(v).includes(q));
  });
}
