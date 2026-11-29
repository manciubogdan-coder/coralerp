import { expect, test } from "bun:test";
import { sheetFor } from "../../src/components/argus/PartnerMirror";
import { mirrorLine, projectLine, targetCost } from "../../supabase/functions/_shared/partnerMirrorMath";

const item: any = {
  product: { id: 1, name: "SPANAC 500 GR", unitsPerCase: 5 },
  components: [{ id: 10, name: "SPANAC", qty: 2.5, unit: "kg", kind: "mp", price: 6, annualPrice: 6, lossPct: 0, kgPerPallet: 220, priceSource: "test", lossSource: "test" }],
  defaults: { route: "România", labourLine: "Giostra", supplyBasis: "pallet", supplyPerPallet: 440, distributionPerPallet: 100, piecesPerPallet: 500, feePct: 10, rates: { marginPct: 15 }, components: {} },
};
const result: any = { logistics: {}, eur: { rate: 5 } };
const month = { year: 2026, month: 10 };

test("marja editată se aplică fișei fără să schimbe costurile sau facturile", () => {
  const original = sheetFor(item, result, "CLIENT", month, { marginPct: 15, profitPct: 5 });
  const edited = sheetFor(item, result, "CLIENT", month, { marginPct: 20, profitPct: 5 });
  expect(edited.factoryGate).toBe(original.factoryGate);
  expect(edited.grossMargin / edited.delivered).toBeCloseTo(0.20, 4);
  expect(edited.perPiece.clientPrice).toBeGreaterThan(original.perPiece.clientPrice);
  expect(mirrorLine(edited, 100, 800).value).toBe(800);
  expect(projectLine(edited, { qty: 100, value: 800 }, 1, 3, "period").revenue).toBe(2400);
});

test("profitabilitatea editată se reflectă în prețul propus și costul țintă", () => {
  const sheet = sheetFor(item, result, "CLIENT", month, { marginPct: 15, profitPct: 10 });
  expect(sheet.profitPct).toBe(10);
  const line = mirrorLine(sheet, 100, 800);
  expect(line.proposedProfit / (line.proposedRevenue * 0.9)).toBeCloseTo(0.10, 4);
  expect(targetCost(sheet.perPiece.clientPrice, 10, 15, 10)).toBeCloseTo(sheet.perPiece.factoryGate, 3);
});

test("zero este o valoare explicită, nu revine la procentele din reguli", () => {
  const sheet = sheetFor(item, result, "CLIENT", month, { marginPct: 0, profitPct: 0 });
  expect(sheet.grossMargin).toBe(0);
  expect(sheet.profit).toBe(0);
  expect(sheet.minPrice).toBe(sheet.factoryGate);
});