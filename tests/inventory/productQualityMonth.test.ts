import { describe, expect, it } from 'bun:test';
import { lotQualityRow, summarizeProduct } from '../../src/lib/evidenta/productQualityMonth';

const journey = (id: string, nirKg: number, qualityPct: number | null, mpKg: number, rebut: number, kgFinal: number) => ({
  reception: { id, entryNumber: 1, receiptDay: '2026-11-03', product: 'Menta', lot: id, supplier: 'X', producer: null, nirKg, remainingKg: 0, qualityPct, creditKg: null, inventoryIds: [] },
  days: [{ day: '2026-11-04', mpKg, products: [{ name: 'Menta 30 g', grams: 30, packGrams: 30, pieces: 100 }] }],
  totals: { mpKg, rebut, kgFinal, pusInCaserole: mpKg - rebut, difCantar: mpKg - rebut - kgFinal, pctNc: null, pctCantar: null, piecesByGrams: { 30: 100 }, firstAgeDays: 1, lastAgeDays: 1 },
}) as any;

describe('product quality per month', () => {
  it('splits 100 kg into 20% sorting, 5% technological and 75% final, 8 points above the 12% reception estimate', () => {
    const r = lotQualityRow(journey('A', 100, 12, 100, 20, 75));
    expect([r.sortPct, r.techPct, r.finalPct, r.gapPts]).toEqual([20, 5, 75, 8]);
  });
  it('weights the month by kg, not by lot count', () => {
    const s = summarizeProduct([lotQualityRow(journey('A', 100, 10, 100, 10, 85)), lotQualityRow(journey('B', 300, 30, 300, 90, 200))]);
    expect(s.receptionPct).toBe(25);
    expect(s.sortPct).toBe(25);
    expect(s.gapPts).toBe(0);
    expect(s.piecesByGrams[30]).toBe(200);
  });
  it('leaves the gap unknown for lots without a reception percentage', () => {
    const s = summarizeProduct([lotQualityRow(journey('A', 100, null, 100, 20, 75))]);
    expect(s.receptionPct).toBeNull();
    expect(s.gapPts).toBeNull();
  });
});
