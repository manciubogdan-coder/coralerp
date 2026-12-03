// Raport Calitate: pentru un produs MP într-o lună, fiecare lot intrat — pierderea calitativă estimată la recepție
// față de ce s-a pierdut de fapt la sortare (rebut) și ca pierdere tehnologică (diferența de cântar), plus ce s-a produs.
// Procentele de sortare/tehnologic/final sunt din MP dat în producție, deci se adună la 100%.
import type { LotJourney, JourneyDay } from "./lotJourney";

export interface LotQualityRow {
  receptionId: string;
  receiptDay: string;
  lot: string;
  supplier: string | null;
  producer: string | null;
  nirKg: number;
  receptionPct: number | null; // % (0–100) estimat la recepție
  creditKg: number | null;
  mpKg: number;
  rebutKg: number;
  techKg: number;
  finalKg: number;
  sortPct: number | null; // %
  techPct: number | null; // %
  finalPct: number | null; // %
  /** Sortare reală − estimarea de la recepție, în puncte procentuale. */
  gapPts: number | null;
  productionDays: number;
  piecesByGrams: Record<number, number>;
  products: { name: string; packGrams: number | null; pieces: number }[];
  /** Zilele în care s-a lucrat lotul, pentru detaliu. */
  days: JourneyDay[];
}

export interface ProductQualitySummary {
  lots: number;
  nirKg: number;
  mpKg: number;
  rebutKg: number;
  techKg: number;
  finalKg: number;
  /** Media recepției ponderată cu kg NIR, doar loturile cu procent. */
  receptionPct: number | null;
  sortPct: number | null;
  techPct: number | null;
  finalPct: number | null;
  gapPts: number | null;
  piecesByGrams: Record<number, number>;
  products: { name: string; packGrams: number | null; pieces: number }[];
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const pctOf = (part: number, whole: number) => (whole > 0 ? r2((part / whole) * 100) : null);

function mergeProducts(target: Map<string, { name: string; packGrams: number | null; pieces: number }>, list: { name: string; packGrams: number | null; pieces: number }[]) {
  for (const p of list) {
    const cur = target.get(p.name) || { name: p.name, packGrams: p.packGrams, pieces: 0 };
    cur.pieces += p.pieces;
    target.set(p.name, cur);
  }
}
const sortProducts = (m: Map<string, { name: string; packGrams: number | null; pieces: number }>) =>
  [...m.values()].map((p) => ({ ...p, pieces: Math.round(p.pieces) }))
    .sort((a, b) => (a.packGrams ?? 0) - (b.packGrams ?? 0) || a.name.localeCompare(b.name));

export function lotQualityRow(j: LotJourney): LotQualityRow {
  const t = j.totals;
  const products = new Map<string, { name: string; packGrams: number | null; pieces: number }>();
  for (const d of j.days) mergeProducts(products, d.products);
  const sortPct = pctOf(t.rebut, t.mpKg);
  const recPct = j.reception.qualityPct;
  return {
    receptionId: j.reception.id,
    receiptDay: j.reception.receiptDay,
    lot: j.reception.lot,
    supplier: j.reception.supplier,
    producer: j.reception.producer,
    nirKg: r2(j.reception.nirKg),
    receptionPct: recPct,
    creditKg: j.reception.creditKg,
    mpKg: t.mpKg,
    rebutKg: t.rebut,
    techKg: t.difCantar,
    finalKg: t.kgFinal,
    sortPct,
    techPct: pctOf(t.difCantar, t.mpKg),
    finalPct: pctOf(t.kgFinal, t.mpKg),
    gapPts: sortPct != null && recPct != null ? r2(sortPct - recPct) : null,
    productionDays: j.days.filter((d) => d.mpKg > 0).length,
    piecesByGrams: t.piecesByGrams,
    products: sortProducts(products),
    days: j.days.filter((d) => d.mpKg > 0),
  };
}

export function summarizeProduct(rows: LotQualityRow[]): ProductQualitySummary {
  const sum = (f: (r: LotQualityRow) => number) => r2(rows.reduce((a, r) => a + f(r), 0));
  const mpKg = sum((r) => r.mpKg);
  const rebutKg = sum((r) => r.rebutKg);
  const techKg = sum((r) => r.techKg);
  const finalKg = sum((r) => r.finalKg);
  const withPct = rows.filter((r) => r.receptionPct != null && r.nirKg > 0);
  const recW = withPct.reduce((a, r) => a + r.nirKg, 0);
  const receptionPct = recW > 0 ? r2(withPct.reduce((a, r) => a + r.receptionPct! * r.nirKg, 0) / recW) : null;
  // Diferența se compară doar pe loturile care au și procent la recepție și producție.
  const both = rows.filter((r) => r.receptionPct != null && r.mpKg > 0);
  const bothMp = both.reduce((a, r) => a + r.mpKg, 0);
  const gapPts = bothMp > 0 ? r2(both.reduce((a, r) => a + (r.rebutKg / r.mpKg * 100 - r.receptionPct!) * r.mpKg, 0) / bothMp) : null;
  const piecesByGrams: Record<number, number> = {};
  const products = new Map<string, { name: string; packGrams: number | null; pieces: number }>();
  for (const r of rows) {
    for (const [g, n] of Object.entries(r.piecesByGrams)) piecesByGrams[+g] = (piecesByGrams[+g] || 0) + n;
    mergeProducts(products, r.products);
  }
  return {
    lots: rows.length, nirKg: sum((r) => r.nirKg), mpKg, rebutKg, techKg, finalKg,
    receptionPct, sortPct: pctOf(rebutKg, mpKg), techPct: pctOf(techKg, mpKg), finalPct: pctOf(finalKg, mpKg),
    gapPts, piecesByGrams, products: sortProducts(products),
  };
}
