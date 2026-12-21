/**
 * Accounting report "Avize intrare – aviz / NIR / facturat": pure rules, no data access.
 * One row = one product line of a supplier delivery note read from Senior. Quantities that the data does not
 * hold stay null (shown as "—"); documents are never linked by product name, close dates or other guesses.
 */

import type { AvizNirLine } from "../../../supabase/functions/_shared/avizNirRules";
export type { AvizNirLine };

/** Quantities are stored with at most 2–3 decimals; anything below this is rounding noise. */
export const QTY_TOLERANCE = 0.005;

export type ReceptionStatus = "conform" | "diferenta" | "lipsa" | "fara_document";
export type InvoiceStatus = "nefacturat" | "partial" | "facturat" | "suprafacturat" | "necunoscut";

export const RECEPTION_STATUS_LABEL: Record<ReceptionStatus, string> = {
  conform: "Recepționat conform",
  diferenta: "Diferență la recepție",
  lipsa: "Fără NIR",
  fara_document: "Fără cantitate pe aviz",
};
export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  nefacturat: "Nefacturat",
  partial: "Parțial facturat",
  facturat: "Facturat",
  suprafacturat: "Facturat peste NIR",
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

/** Compared by size, so negative delivery notes (returns, corrections) get the same statuses. */
export function invoiceStatus(l: Pick<AvizNirLine, "nirQty" | "invoicedQty"> & { missing?: boolean }): InvoiceStatus {
  if (!known(l.invoicedQty)) return "necunoscut";
  if (Math.abs(l.invoicedQty) <= QTY_TOLERANCE) return "nefacturat";
  if (known(l.nirQty) && Math.abs(l.invoicedQty) < Math.abs(l.nirQty) - QTY_TOLERANCE) return "partial";
  // More invoiced than received; a note without NIR has nothing to compare with and is reported as "Fără NIR".
  if (known(l.nirQty) && !l.missing && Math.abs(l.invoicedQty) > Math.abs(l.nirQty) + QTY_TOLERANCE) return "suprafacturat";
  return "facturat";
}

/** Something received is still to be invoiced. */
export const awaitsInvoice = (l: AvizNirLine) => { const s = invoiceStatus(l); return s === "nefacturat" || s === "partial"; };

// ---- Age of the delivery note -------------------------------------------------------------------------------
export const AGE_WARN_DAYS = 10;
export const AGE_LATE_DAYS = 30;
/** From this age on, a note still waiting for its invoice counts as "old". */
export const OLD_UNINVOICED_DAYS = 15;
export type AgeBucket = "fresh" | "warn" | "late";
export const AGE_BUCKET_LABEL: Record<AgeBucket, string> = { fresh: `sub ${AGE_WARN_DAYS} zile`, warn: `${AGE_WARN_DAYS}–${AGE_LATE_DAYS} zile`, late: `peste ${AGE_LATE_DAYS} zile` };

/** Whole days from the delivery note date to `today` (both yyyy-MM-dd). */
export function ageDays(day: string, today: string): number | null {
  const a = Date.parse(day), b = Date.parse(today);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, Math.round((b - a) / 86400000)) : null;
}
export const ageBucket = (days: number | null): AgeBucket | null =>
  days == null ? null : days < AGE_WARN_DAYS ? "fresh" : days <= AGE_LATE_DAYS ? "warn" : "late";

// ---- Values in lei (delivery note price, without VAT) --------------------------------------------------------
const money = (n: number) => Math.round(n * 100) / 100;
const priced = (l: Pick<AvizNirLine, "price">): l is { price: number } => known(l.price) && l.price > 0;

export const avizValue = (l: AvizNirLine) => (priced(l) && known(l.avizQty) ? money(l.avizQty * l.price) : null);
/** Received and not yet invoiced, at the delivery note price; 0 once the line is fully invoiced. */
export function uninvoicedValue(l: AvizNirLine): number | null {
  if (!priced(l)) return null;
  return awaitsInvoice(l) ? money((nirMinusInvoiced(l) ?? 0) * l.price) : 0;
}
/** (Aviz − NIR) at the delivery note price: what the documents say came but was not received (negative = received more). */
export function receptionDiffValue(l: AvizNirLine): number | null {
  const d = avizMinusNir(l);
  return priced(l) && d != null ? money(d * l.price) : null;
}
/** Invoiced above the received quantity, at the delivery note price. */
export function overInvoicedValue(l: AvizNirLine): number | null {
  if (!priced(l)) return null;
  return invoiceStatus(l) === "suprafacturat" ? money((Math.abs(l.invoicedQty ?? 0) - Math.abs(l.nirQty ?? 0)) * l.price) : 0;
}

// ---- Invoice price against the delivery note price ---------------------------------------------------------------
/** Price differences up to this share of the note price are rounding (invoice total ÷ quantity), not a price change. */
export const PRICE_TOLERANCE_PCT = 0.5;
export type PriceStatus = "mai_scump" | "mai_ieftin" | "egal";
export const PRICE_STATUS_LABEL: Record<PriceStatus, string> = { mai_scump: "Facturat mai scump", mai_ieftin: "Facturat mai ieftin", egal: "Același preț ca pe aviz" };

/** Invoice price − note price per unit, in the documents' currency; null when they cannot be compared. */
export const priceDiff = (l: AvizNirLine) =>
  known(l.priceCur) && l.priceCur > 0 && known(l.invoicePriceCur) ? Math.round((l.invoicePriceCur - l.priceCur) * 1e6) / 1e6 : null;
export const priceDiffPct = (l: AvizNirLine) => { const d = priceDiff(l); return d == null ? null : Math.round((d / l.priceCur!) * 10000) / 100; };
export function priceStatus(l: AvizNirLine): PriceStatus | null {
  const pct = priceDiffPct(l);
  return pct == null ? null : Math.abs(pct) <= PRICE_TOLERANCE_PCT ? "egal" : pct > 0 ? "mai_scump" : "mai_ieftin";
}
/** Lei paid above (+) or below (−) the note price on the invoiced quantity; 0 when the price is the same. */
export function priceDiffValue(l: AvizNirLine): number | null {
  const s = priceStatus(l);
  return s == null ? null : s === "egal" ? 0 : l.priceDiffValue ?? 0;
}

export interface MoneyTotals { aviz: number; invoiced: number; uninvoiced: number; receptionDiff: number; overInvoiced: number; /** Billed above the note price. */ priceUp: number; /** Billed below the note price (negative). */ priceDown: number; /** Lines without a price on the note, left out of the lei totals. */ unpriced: number }
export function moneyTotals(lines: AvizNirLine[]): MoneyTotals {
  const t: MoneyTotals = { aviz: 0, invoiced: 0, uninvoiced: 0, receptionDiff: 0, overInvoiced: 0, priceUp: 0, priceDown: 0, unpriced: 0 };
  for (const l of lines) {
    if (!priced(l)) t.unpriced += 1;
    t.aviz += avizValue(l) ?? 0;
    t.invoiced += l.invoicedValue ?? 0;
    t.uninvoiced += uninvoicedValue(l) ?? 0;
    t.receptionDiff += receptionDiffValue(l) ?? 0;
    t.overInvoiced += overInvoicedValue(l) ?? 0;
    const pd = priceDiffValue(l) ?? 0;
    if (pd > 0) t.priceUp += pd; else t.priceDown += pd;
  }
  return { ...t, aviz: money(t.aviz), invoiced: money(t.invoiced), uninvoiced: money(t.uninvoiced), receptionDiff: money(t.receptionDiff), overInvoiced: money(t.overInvoiced), priceUp: money(t.priceUp), priceDown: money(t.priceDown) };
}

// ---- Automatic checks ------------------------------------------------------------------------------------------
export type IssueCode = "fara_nir" | "facturat_pe_aviz" | "suprafacturat" | "partial_vechi" | "nefacturat_vechi" | "pret_mai_mare" | "pret_mai_mic";
export interface LineIssue { code: IssueCode; text: string; /** In our favour (billed cheaper): shown calmly, not as a warning. */ good?: boolean }
const p4 = (n: number) => n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const plus = (n: number, text: string) => (n > 0 ? `+${text}` : text);
const q3 = (n: number) => n.toLocaleString("ro-RO", { maximumFractionDigits: 3 });

/** What accounting should look at on this line, in plain words; empty when nothing stands out. */
export function lineIssues(l: AvizNirLine, today: string): LineIssue[] {
  const out: LineIssue[] = [];
  const rs = receptionStatus(l), is = invoiceStatus(l), age = ageDays(l.day, today), unit = l.unit || "";
  if (l.missing) out.push({ code: "fara_nir", text: "Aviz fără NIR în Senior: marfa nu apare recepționată." });
  const onAviz = rs === "diferenta" && known(l.invoicedQty) && known(l.avizQty) && Math.abs(l.invoicedQty) > QTY_TOLERANCE && Math.abs(l.invoicedQty - l.avizQty) <= QTY_TOLERANCE;
  if (onAviz) out.push({ code: "facturat_pe_aviz", text: `Facturat pe cantitatea din aviz (${q3(l.avizQty!)} ${unit}), nu pe cea recepționată (${q3(l.nirQty!)} ${unit}).` });
  else if (is === "suprafacturat") out.push({ code: "suprafacturat", text: `Facturat cu ${q3(Math.abs(l.invoicedQty!) - Math.abs(l.nirQty!))} ${unit} peste cantitatea recepționată.` });
  if (age != null && age > AGE_LATE_DAYS) {
    if (is === "partial") out.push({ code: "partial_vechi", text: `Facturat parțial: restul de ${q3(nirMinusInvoiced(l) ?? 0)} ${unit} este nefacturat de ${age} zile.` });
    else if (is === "nefacturat" && !l.missing) out.push({ code: "nefacturat_vechi", text: `Recepționat și nefacturat de ${age} zile.` });
  }
  const ps = priceStatus(l);
  if (ps === "mai_scump" || ps === "mai_ieftin") {
    const pct = priceDiffPct(l)!, value = priceDiffValue(l) ?? 0;
    out.push({
      code: ps === "mai_scump" ? "pret_mai_mare" : "pret_mai_mic", good: ps === "mai_ieftin",
      text: `Facturat ${ps === "mai_scump" ? "mai scump" : "mai ieftin"} decât pe aviz: ${p4(l.invoicePriceCur!)} față de ${p4(l.priceCur!)} ${l.currency}/${unit || "u.m."} (${plus(pct, pct.toLocaleString("ro-RO", { maximumFractionDigits: 1 }))}%), adică ${plus(value, value.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} lei.`,
    });
  }
  return out;
}

/** Lines to discuss with the supplier: quantity differences, notes without NIR, invoiced above the received quantity or above the note price. */
export function isDispute(l: AvizNirLine): boolean {
  const rs = receptionStatus(l);
  return rs === "diferenta" || rs === "lipsa" || invoiceStatus(l) === "suprafacturat" || priceStatus(l) === "mai_scump";
}

// ---- Quick filters behind the summary cards ----------------------------------------------------------------------
export type QuickFilter = "conform" | "suprafacturat" | "vechi" | "receptie" | "pret";
export function matchesQuick(l: AvizNirLine, quick: QuickFilter, today: string): boolean {
  if (quick === "conform") return receptionStatus(l) === "conform" && invoiceStatus(l) === "facturat";
  if (quick === "suprafacturat") return invoiceStatus(l) === "suprafacturat";
  if (quick === "pret") { const s = priceStatus(l); return s === "mai_scump" || s === "mai_ieftin"; }
  if (quick === "vechi") return awaitsInvoice(l) && (ageDays(l.day, today) ?? 0) > OLD_UNINVOICED_DAYS;
  const rs = receptionStatus(l);
  return rs === "diferenta" || rs === "lipsa";
}

export interface Kpi { lines: number; docs: number; /** Lei, see each card. */ value: number; unpriced: number }
export interface Kpis { conform: Kpi; suprafacturat: Kpi; vechi: Kpi; receptie: Kpi; /** Part of `vechi` older than AGE_LATE_DAYS. */ vechiLate: Kpi; /** Billed at another price than the note; value = lei paid above it. */ pret: Kpi; /** Part of `pret` billed cheaper; value is negative. */ pretDown: Kpi }

export function kpis(lines: AvizNirLine[], today: string): Kpis {
  const card = (rows: AvizNirLine[], pick: (t: MoneyTotals) => number): Kpi => {
    const t = moneyTotals(rows);
    return { lines: rows.length, docs: new Set(rows.map((l) => l.docKey)).size, value: pick(t), unpriced: t.unpriced };
  };
  const of = (quick: QuickFilter) => lines.filter((l) => matchesQuick(l, quick, today));
  const old = of("vechi");
  return {
    conform: card(of("conform"), (t) => t.aviz),
    suprafacturat: card(of("suprafacturat"), (t) => t.overInvoiced),
    vechi: card(old, (t) => t.uninvoiced),
    vechiLate: card(old.filter((l) => (ageDays(l.day, today) ?? 0) > AGE_LATE_DAYS), (t) => t.uninvoiced),
    receptie: card(of("receptie"), (t) => t.receptionDiff),
    pret: card(of("pret"), (t) => t.priceUp),
    pretDown: card(lines.filter((l) => priceStatus(l) === "mai_ieftin"), (t) => t.priceDown),
  };
}

// ---- One row per delivery note -------------------------------------------------------------------------------------
export interface AvizGroup {
  key: string; partner: string; documentNumber: string; day: string; age: number | null;
  lines: AvizNirLine[]; reception: ReceptionStatus; invoice: InvoiceStatus; awaiting: boolean; issues: number; money: MoneyTotals;
}

/** Delivery notes ordered by partner, day and number; statuses are the worst of their lines. */
export function groupByAviz(lines: AvizNirLine[], today: string): AvizGroup[] {
  const map = new Map<string, AvizNirLine[]>();
  for (const l of lines) map.set(l.docKey, [...(map.get(l.docKey) || []), l]);
  return [...map.entries()].map(([key, rows]) => {
    const rs = new Set(rows.map(receptionStatus)), is = new Set(rows.map((l) => invoiceStatus(l)));
    const reception: ReceptionStatus = rs.has("lipsa") ? "lipsa" : rs.has("diferenta") ? "diferenta" : rs.has("conform") ? "conform" : "fara_document";
    const invoice: InvoiceStatus = is.has("suprafacturat") ? "suprafacturat" : is.size === 1 ? [...is][0] : "partial";
    const first = rows[0];
    return {
      key, partner: first.partner.trim() || "Fără partener", documentNumber: first.documentNumber, day: first.day, age: ageDays(first.day, today),
      lines: [...rows].sort((a, b) => a.product.localeCompare(b.product, "ro")), reception, invoice, awaiting: rows.some(awaitsInvoice),
      issues: rows.filter((l) => lineIssues(l, today).length > 0).length, money: moneyTotals(rows),
    };
  }).sort((a, b) => a.partner.localeCompare(b.partner, "ro") || a.day.localeCompare(b.day) || a.documentNumber.localeCompare(b.documentNumber, "ro", { numeric: true }));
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

export interface AvizNirFilters {
  partner?: string; reception?: ReceptionStatus | ""; invoice?: InvoiceStatus | ""; search?: string;
  /** Summary card filter and age of notes still waiting for an invoice; both need `today` (yyyy-MM-dd). */
  quick?: QuickFilter | ""; age?: AgeBucket | ""; today?: string;
  /** Invoice price against the note price. */
  price?: PriceStatus | "";
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function filterLines(lines: AvizNirLine[], f: AvizNirFilters): AvizNirLine[] {
  const q = fold(f.search || "");
  return lines.filter((l) => {
    if (f.partner && (l.partner.trim() || "Fără partener") !== f.partner) return false;
    if (f.reception && receptionStatus(l) !== f.reception) return false;
    if (f.invoice && invoiceStatus(l) !== f.invoice) return false;
    if (f.price && priceStatus(l) !== f.price) return false;
    if (f.quick && !matchesQuick(l, f.quick, f.today || "")) return false;
    if (f.age && !(awaitsInvoice(l) && ageBucket(ageDays(l.day, f.today || "")) === f.age)) return false;
    if (!q) return true;
    return [l.documentNumber, l.product, l.nirNumber || "", l.invoiceNumber || ""].some((v) => fold(v).includes(q));
  });
}
