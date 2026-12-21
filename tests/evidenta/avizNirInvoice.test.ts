import { describe, expect, it } from "vitest";
import { assembleAvizLines, comparePrices } from "../../supabase/functions/_shared/avizNirRules";
import {
  ageBucket, ageDays, avizMinusNir, filterLines, groupByAviz, groupByPartner, invoiceStatus, isDispute, kpis, lineIssues, moneyTotals, nirMinusInvoiced,
  priceDiff, priceDiffPct, priceDiffValue, priceStatus, receptionDiffValue, receptionStatus, totalsByUnit, uninvoicedValue, type AvizNirLine,
} from "@/lib/evidenta/avizNirInvoice";

const line = (o: Partial<AvizNirLine>): AvizNirLine => ({
  key: Math.random().toString(36), docKey: "h-1", price: null, invoicedValue: null, currency: "RON", priceCur: null, invoicePrice: null, invoicePriceCur: null, priceDiffValue: null, partner: "Furnizor A", documentNumber: "D1", day: "2026-01-10", nirNumber: "NIR 1", nirDay: "2026-01-10", product: "Produs",
  unit: "kg", avizQty: 100, nirQty: 100, invoicedQty: null, invoiceNumber: null, invoiceDay: null, missing: false, note: "", ...o,
});

describe("aviz / NIR / facturat", () => {
  it("computes the differences and leaves them empty when a quantity is unknown", () => {
    expect(avizMinusNir(line({ avizQty: 100, nirQty: 96.5 }))).toBe(3.5);
    expect(avizMinusNir(line({ avizQty: null }))).toBeNull();
    expect(nirMinusInvoiced(line({ nirQty: 96.5, invoicedQty: 90 }))).toBe(6.5);
    expect(nirMinusInvoiced(line({ invoicedQty: null }))).toBeNull();
  });

  it("derives the reception status from quantities, ignoring decimal noise", () => {
    expect(receptionStatus(line({ avizQty: 100, nirQty: 100.004 }))).toBe("conform");
    expect(receptionStatus(line({ avizQty: 100, nirQty: 99.9 }))).toBe("diferenta");
    expect(receptionStatus(line({ avizQty: 100, nirQty: 101 }))).toBe("diferenta");
    expect(receptionStatus(line({ avizQty: null }))).toBe("fara_document");
    expect(receptionStatus(line({ avizQty: 50, nirQty: 0, missing: true }))).toBe("lipsa");
  });

  it("derives the invoicing status only when an invoiced quantity exists", () => {
    expect(invoiceStatus(line({ invoicedQty: null }))).toBe("necunoscut");
    expect(invoiceStatus(line({ invoicedQty: 0 }))).toBe("nefacturat");
    expect(invoiceStatus(line({ nirQty: 100, invoicedQty: 40 }))).toBe("partial");
    expect(invoiceStatus(line({ nirQty: 100, invoicedQty: 99.998 }))).toBe("facturat");
    expect(invoiceStatus(line({ nirQty: 100, invoicedQty: 100 }))).toBe("facturat");
    // Negative delivery notes (returns) follow the same rule by size.
    expect(invoiceStatus(line({ nirQty: -20, invoicedQty: -20 }))).toBe("facturat");
    expect(invoiceStatus(line({ nirQty: -20, invoicedQty: -5 }))).toBe("partial");
  });

  it("never adds quantities with different units", () => {
    const totals = totalsByUnit([
      line({ avizQty: 100, nirQty: 95 }), line({ avizQty: 20, nirQty: 20 }),
      line({ unit: "buc", avizQty: 1000, nirQty: 990 }), line({ unit: "buc", avizQty: null, nirQty: 500 }),
    ]);
    expect(totals.map((t) => t.unit)).toEqual(["buc", "kg"]);
    expect(totals[1]).toMatchObject({ lines: 2, aviz: 120, nir: 115, avizMinusNir: 5, linesWithoutAviz: 0, invoiced: null, toInvoice: null });
    // The row without a document quantity counts in NIR but not in the aviz total or the difference.
    expect(totals[0]).toMatchObject({ lines: 2, aviz: 1000, nir: 1490, avizMinusNir: 10, linesWithoutAviz: 1 });
  });

  it("totals invoiced quantities once they exist", () => {
    const [t] = totalsByUnit([line({ nirQty: 100, invoicedQty: 60 }), line({ nirQty: 50, invoicedQty: 50 })]);
    expect(t).toMatchObject({ invoiced: 110, toInvoice: 40 });
  });

  it("groups by partner with per-unit subtotals and filters by partner, status and text", () => {
    const rows = [
      line({ partner: "Zeta", documentNumber: "AV-9", product: "Ardei" }),
      line({ partner: "Alfa", documentNumber: "AV-2", product: "Țelină", nirQty: 90 }),
      line({ partner: "Alfa", documentNumber: "AV-1", product: "Morcov", day: "2026-01-09" }),
    ];
    const groups = groupByPartner(rows);
    expect(groups.map((g) => g.partner)).toEqual(["Alfa", "Zeta"]);
    expect(groups[0].lines.map((l) => l.documentNumber)).toEqual(["AV-1", "AV-2"]);
    expect(groups[0].totals[0]).toMatchObject({ unit: "kg", aviz: 200, nir: 190, avizMinusNir: 10 });
    expect(filterLines(rows, { partner: "Alfa" })).toHaveLength(2);
    expect(filterLines(rows, { reception: "diferenta" }).map((l) => l.product)).toEqual(["Țelină"]);
    expect(filterLines(rows, { search: "telina" })).toHaveLength(1);
    expect(filterLines(rows, { search: "av-9" })).toHaveLength(1);
    expect(filterLines(rows, { invoice: "nefacturat" })).toHaveLength(0);
    expect(filterLines([], {})).toEqual([]);
  });

  it("takes NIR and invoiced quantities only from the links Senior holds for that delivery note line", () => {
    const rows = [
      { id: 1, partner: "Furnizor A", doc: "AVIZ 10", day: "2026-01-05", product: "Morcov", unit: "KG", q: 100 },
      { id: 2, partner: "Furnizor A", doc: "AVIZ 10", day: "2026-01-05", product: "Țelină", unit: "KG", q: 40 },
      { id: 3, partner: "Furnizor B", doc: "AVIZ 7", day: "2026-01-06", product: "Morcov", unit: "KG", q: 30 },
    ];
    const lines = assembleAvizLines(rows, [
      { src: 1, kind: "nir", q: 100, doc: "NIR 5", day: "2026-01-05" },
      { src: 1, kind: "invoice", q: 60, doc: "FF 1", day: "2026-01-20" },
      { src: 1, kind: "invoice", q: 25, doc: "FF 2", day: "2026-01-28" },
      { src: 2, kind: "nir", q: 40, doc: "NIR 5", day: "2026-01-05" },
    ]);
    expect(lines[0]).toMatchObject({ avizQty: 100, nirQty: 100, invoicedQty: 85, nirNumber: "NIR 5", invoiceNumber: "FF 1, FF 2", invoiceDay: "2026-01-28", missing: false });
    expect(invoiceStatus(lines[0])).toBe("partial");
    expect(nirMinusInvoiced(lines[0])).toBe(15);
    // Same product from another supplier is not borrowed: no link, nothing received or invoiced.
    expect(lines[1]).toMatchObject({ nirQty: 40, invoicedQty: 0, invoiceNumber: null });
    expect(invoiceStatus(lines[1])).toBe("nefacturat");
    expect(lines[2]).toMatchObject({ nirQty: 0, invoicedQty: 0, nirNumber: null, missing: true });
    expect(receptionStatus(lines[2])).toBe("lipsa");
  });

  it("flags invoicing above the received quantity, but not notes without NIR", () => {
    expect(invoiceStatus(line({ nirQty: 100, invoicedQty: 104 }))).toBe("suprafacturat");
    expect(invoiceStatus(line({ nirQty: -20, invoicedQty: -25 }))).toBe("suprafacturat");
    expect(invoiceStatus(line({ nirQty: 0, invoicedQty: 40, missing: true }))).toBe("facturat");
  });

  it("ages a note from its date: under 10 days fresh, 10–30 warning, over 30 late", () => {
    expect(ageDays("2026-12-01", "2026-12-17")).toBe(16);
    expect([9, 10, 30, 31].map(ageBucket)).toEqual(["fresh", "warn", "warn", "late"]);
    expect(ageDays("", "2026-12-17")).toBeNull();
  });

  it("values what is not invoiced and the reception difference at the note price, leaving unpriced lines out", () => {
    const partial = line({ avizQty: 100, nirQty: 96, invoicedQty: 60, price: 5, invoicedValue: 312 });
    expect(uninvoicedValue(partial)).toBe(180);
    expect(receptionDiffValue(partial)).toBe(20);
    expect(uninvoicedValue(line({ invoicedQty: 100, price: 5 }))).toBe(0);
    expect(uninvoicedValue(line({ invoicedQty: 0 }))).toBeNull();
    const over = line({ nirQty: 100, invoicedQty: 104, price: 2.5, invoicedValue: 260 });
    expect(moneyTotals([partial, over, line({ invoicedQty: 0 })])).toEqual({ aviz: 750, invoiced: 572, uninvoiced: 180, receptionDiff: 20, overInvoiced: 10, priceUp: 0, priceDown: 0, unpriced: 1 });
  });

  it("explains what to check: no NIR, invoiced on the note quantity, invoiced above NIR, old partial or missing invoices", () => {
    const today = "2026-12-17";
    const codes = (o: Partial<AvizNirLine>) => lineIssues(line({ day: "2026-12-10", ...o }), today).map((i) => i.code);
    expect(codes({ invoicedQty: 100 })).toEqual([]);
    expect(codes({ nirQty: 0, invoicedQty: 0, missing: true })).toEqual(["fara_nir"]);
    expect(codes({ avizQty: 100, nirQty: 95, invoicedQty: 100 })).toEqual(["facturat_pe_aviz"]);
    expect(codes({ nirQty: 100, invoicedQty: 104 })).toEqual(["suprafacturat"]);
    expect(codes({ day: "2026-11-01", invoicedQty: 40 })).toEqual(["partial_vechi"]);
    expect(codes({ day: "2026-11-01", invoicedQty: 0 })).toEqual(["nefacturat_vechi"]);
    expect(codes({ day: "2026-12-01", invoicedQty: 0 })).toEqual([]);
    expect(isDispute(line({ nirQty: 95 }))).toBe(true);
    expect(isDispute(line({ invoicedQty: 0 }))).toBe(false);
  });

  it("counts the summary cards per delivery note and filters by them", () => {
    const today = "2026-12-17";
    const rows = [
      line({ docKey: "h-1", day: "2026-12-15", invoicedQty: 100, price: 2 }),
      line({ docKey: "h-1", day: "2026-12-15", invoicedQty: 100, price: 3 }),
      line({ docKey: "h-2", day: "2026-11-28", invoicedQty: 0, price: 4 }),
      line({ docKey: "h-3", day: "2026-11-01", invoicedQty: 50, price: 1 }),
      line({ docKey: "h-4", day: "2026-12-16", nirQty: 90, invoicedQty: 95, price: 10 }),
      line({ docKey: "h-5", day: "2026-12-16", invoicedQty: 0, price: 1 }),
    ];
    const k = kpis(rows, today);
    expect(k.conform).toMatchObject({ docs: 1, lines: 2, value: 500 });
    expect(k.vechi).toMatchObject({ docs: 2, lines: 2, value: 450 });
    expect(k.vechiLate).toMatchObject({ docs: 1, value: 50 });
    expect(k.suprafacturat).toMatchObject({ docs: 1, value: 50 });
    expect(k.receptie).toMatchObject({ docs: 1, value: 100 });
    expect(filterLines(rows, { quick: "vechi", today }).map((l) => l.docKey)).toEqual(["h-2", "h-3"]);
    expect(filterLines(rows, { age: "late", today }).map((l) => l.docKey)).toEqual(["h-3"]);
    expect(filterLines(rows, { age: "fresh", today }).map((l) => l.docKey)).toEqual(["h-5"]);
  });

  it("groups lines per delivery note with the worst status of its lines", () => {
    const groups = groupByAviz([
      line({ docKey: "h-9", partner: "Zeta", documentNumber: "AV 9", invoicedQty: 100, price: 1 }),
      line({ docKey: "h-2", partner: "Alfa", documentNumber: "AV 2", product: "Morcov", invoicedQty: 100, price: 2 }),
      line({ docKey: "h-2", partner: "Alfa", documentNumber: "AV 2", product: "Ardei", nirQty: 0, invoicedQty: 0, missing: true, price: 3 }),
    ], "2026-01-20");
    expect(groups.map((g) => g.documentNumber)).toEqual(["AV 2", "AV 9"]);
    expect(groups[0]).toMatchObject({ partner: "Alfa", age: 10, reception: "lipsa", invoice: "partial", awaiting: true, issues: 1 });
    expect(groups[0].lines.map((l) => l.product)).toEqual(["Ardei", "Morcov"]);
    expect(groups[0].money).toMatchObject({ aviz: 500, receptionDiff: 300 });
    expect(groups[1]).toMatchObject({ reception: "conform", invoice: "facturat", awaiting: false, issues: 0 });
  });

  it("takes prices from the note line and the invoiced value from the linked invoice lines", () => {
    const [a, b] = assembleAvizLines(
      [{ id: 1, hid: 77, partner: "F", doc: "AV 1", day: "2026-01-05", product: "Morcov", unit: "KG", q: 100, p: 4.8099 }, { id: 2, hid: 77, partner: "F", doc: "AV 1", day: "2026-01-05", product: "Lăzi", unit: "BUC", q: 50, p: 0 }],
      [{ src: 1, kind: "nir", q: 100, doc: "NIR 5", day: "2026-01-05", p: 4.8099 }, { src: 1, kind: "invoice", q: 60, doc: "FF 1", day: "2026-01-20", p: 4.5 }, { src: 1, kind: "invoice", q: 40, doc: "FF 2", day: "2026-01-21", p: 5 }],
    );
    expect(a).toMatchObject({ docKey: "h-77", price: 4.8099, invoicedValue: 470 });
    expect(b).toBeUndefined();
  });

  it("compares the invoice price with the note price in the documents' currency, not through the exchange rate", () => {
    // EUR: 1,60 on the note, 2,60 on the invoice, 99 kg at 5,3482 lei/EUR → +1 EUR/kg, +529,47 lei.
    const eur = comparePrices({ p: 8.5571, pv: 1.6, cur: "EUR" }, [{ q: 99, p: 13.9053, pv: 2.6, cur: "EUR" }]);
    expect(eur).toMatchObject({ currency: "EUR", priceCur: 1.6, invoicePriceCur: 2.6, invoicePrice: 13.9053 });
    expect(eur.priceDiffValue).toBeCloseTo(529.47, 1);
    // Same EUR price at another rate is not a price change.
    const rate = comparePrices({ p: 16.5794, pv: 3.1, cur: "EUR" }, [{ q: 450, p: 16.5779, pv: 3.1, cur: "EUR" }]);
    expect(rate).toMatchObject({ priceCur: 3.1, invoicePriceCur: 3.1, priceDiffValue: 0 });
    // RON documents repeat the lei price in the currency column; two invoices are averaged by quantity.
    const ron = comparePrices({ p: 5, pv: 5, cur: "RON" }, [{ q: 60, p: 4.5, pv: 4.5, cur: "RON" }, { q: 40, p: 5, pv: 5, cur: "RON" }]);
    expect(ron).toMatchObject({ currency: "RON", invoicePriceCur: 4.7, priceDiffValue: -30 });
    // Nothing to compare: no invoice price, no note price, or another currency.
    expect(comparePrices({ p: 5 }, [])).toMatchObject({ priceCur: 5, invoicePriceCur: null, priceDiffValue: null });
    expect(comparePrices({ p: null }, [{ q: 10, p: 4 }])).toMatchObject({ invoicePrice: 4, invoicePriceCur: null, priceDiffValue: null });
    expect(comparePrices({ p: 5, pv: 5, cur: "RON" }, [{ q: 10, p: 10.7, pv: 2, cur: "EUR" }])).toMatchObject({ invoicePriceCur: null, priceDiffValue: null });
  });

  it("says whether the invoice is dearer or cheaper than the note and how many lei that means", () => {
    const dearer = line({ invoicedQty: 100, price: 5, priceCur: 5, invoicePrice: 5.5, invoicePriceCur: 5.5, priceDiffValue: 50 });
    const cheaper = line({ invoicedQty: 100, price: 5, priceCur: 5, invoicePrice: 4, invoicePriceCur: 4, priceDiffValue: -100 });
    const rounding = line({ invoicedQty: 52, price: 88.52, priceCur: 88.52, invoicePrice: 88.536, invoicePriceCur: 88.536, priceDiffValue: 0.83 });
    expect([dearer, cheaper, rounding, line({ invoicedQty: 0, price: 5, priceCur: 5 })].map(priceStatus)).toEqual(["mai_scump", "mai_ieftin", "egal", null]);
    expect([priceDiff(dearer), priceDiffPct(dearer), priceDiffValue(dearer)]).toEqual([0.5, 10, 50]);
    expect([priceDiff(cheaper), priceDiffPct(cheaper), priceDiffValue(cheaper)]).toEqual([-1, -20, -100]);
    expect(priceDiffValue(rounding)).toBe(0);
    expect(moneyTotals([dearer, cheaper, rounding])).toMatchObject({ priceUp: 50, priceDown: -100 });
    const today = "2026-01-12";
    expect(lineIssues(dearer, today)).toMatchObject([{ code: "pret_mai_mare" }]);
    expect(lineIssues(dearer, today)[0].text).toContain("mai scump");
    expect(lineIssues(cheaper, today)).toMatchObject([{ code: "pret_mai_mic", good: true }]);
    expect(lineIssues(rounding, today)).toEqual([]);
    // Only the dearer invoice is something to clarify with the supplier.
    expect([dearer, cheaper, rounding].map(isDispute)).toEqual([true, false, false]);
    expect(filterLines([dearer, cheaper, rounding], { quick: "pret", today })).toHaveLength(2);
    expect(filterLines([dearer, cheaper, rounding], { price: "mai_ieftin" })).toEqual([cheaper]);
    const k = kpis([dearer, cheaper, rounding], today);
    expect(k.pret).toMatchObject({ lines: 2, value: 50 });
    expect(k.pretDown).toMatchObject({ lines: 1, value: -100 });
  });

  it("excludes explicit zero-price lines before cards, groups, totals and exports, but retains unknown and paid packaging", () => {
    const raw = (id: number, product: string, p?: number | null) => ({ id, hid: id, partner: "F", doc: `AV ${id}`, day: "2026-01-05", product, unit: "BUC", q: 10, p });
    const rows = assembleAvizLines([
      raw(1, "Lăzi", 0), raw(2, "Paleți", 0), raw(3, "Ambalaje", 0), raw(4, "Morcov", 0),
      raw(5, "Lăzi facturabile", 2), raw(6, "Preț lipsă", null), raw(7, "Preț necunoscut"),
    ], []);
    expect(rows.map((r) => r.key)).toEqual(["aef-5", "aef-6", "aef-7"]);
    expect(groupByAviz(rows, "2026-01-20")).toHaveLength(3);
    expect(groupByPartner(rows)[0].lines).toHaveLength(3);
    expect(totalsByUnit(rows)[0]).toMatchObject({ lines: 3, aviz: 30 });
    expect(kpis(rows, "2026-01-20").receptie).toMatchObject({ docs: 3, lines: 3 });
    expect(moneyTotals(rows)).toMatchObject({ aviz: 20, unpriced: 2 });
  });
});
