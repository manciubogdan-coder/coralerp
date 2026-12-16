import { describe, expect, it } from "vitest";
import { avizMinusNir, filterLines, groupByPartner, invoiceStatus, nirMinusInvoiced, receptionStatus, totalsByUnit, type AvizNirLine } from "@/lib/evidenta/avizNirInvoice";

const line = (o: Partial<AvizNirLine>): AvizNirLine => ({
  key: Math.random().toString(36), partner: "Furnizor A", documentNumber: "D1", day: "2026-01-10", nirNumber: 1, product: "Produs",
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
});
