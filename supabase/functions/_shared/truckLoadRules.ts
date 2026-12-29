// How the goods of one arrival day are split across trucks. Pure rules shared by the app and the server.
// Without a saved plan one truck is assumed; above the capacity the buyer is asked: next truck, or forced into one (taller pallets).
export const TRUCK_CAPACITY = 26.5;
export const MAX_TRUCKS = 6;
const EPS = 0.01;

export type LoadMode = 'split' | 'forced' | 'manual';
/** `split`: automatic, truck after truck. `forced`: everything in truck 1. `manual`: `split[key]` = quantity on truck 2, 3, …; the rest rides on truck 1. */
export interface LoadPlan { mode: LoadMode; trucks: number; split: Record<string, number[]> }
export interface LoadLine { orderId?: string | null; supplierId?: string | null; supplier: string; name: string; unit: string; qty: number; pallets: number | null }
export type LoadedLine<T> = T & { key: string };
export interface TruckLoad<T> { index: number; lines: LoadedLine<T>[]; pallets: number }
export type LoadState = 'single' | 'ask' | LoadMode;
export interface Loading<T> { trucks: TruckLoad<T>[]; pallets: number; state: LoadState }

const norm = (v: string) => v.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** Plans written before order-level identity used product + supplier; keep reading them. */
const legacyLoadKey = (l: Pick<LoadLine, 'name' | 'supplier' | 'supplierId'>) => `${norm(l.name)}|${l.supplierId || norm(l.supplier || '')}`;
/** A real order keeps its own place, even when another order has the same product and supplier. */
export const loadKey = (l: Pick<LoadLine, 'name' | 'supplier' | 'supplierId' | 'orderId'>) => l.orderId ? `order:${l.orderId}` : legacyLoadKey(l);
export const planKey = (country: string, day: string) => `${country}|${day}`;

export function distributeLoad<T extends LoadLine>(lines: T[], plan: LoadPlan | null | undefined, cap = TRUCK_CAPACITY): Loading<T> {
  const goods = lines.filter((l) => l.qty > 0);
  const pallets = goods.reduce((s, l) => s + (l.pallets ?? 0), 0);
  const trucks: TruckLoad<T>[] = [{ index: 0, lines: [], pallets: 0 }];
  const truck = (i: number) => { while (trucks.length <= i) trucks.push({ index: trucks.length, lines: [], pallets: 0 }); return trucks[i]; };
  const put = (i: number, line: T, qty: number) => {
    if (!(qty > 0)) return;
    const p = line.pallets === null ? null : line.pallets * qty / line.qty;
    const t = truck(i); t.lines.push({ ...line, qty, pallets: p, key: loadKey(line) }); t.pallets += p ?? 0;
  };

  if (plan?.mode === 'manual') {
    const used = Object.values(plan.split).reduce((m, v) => Math.max(m, v.reduce((n, q, i) => (q > 0 ? i + 2 : n), 1)), 1);
    truck(Math.min(MAX_TRUCKS, Math.max(1, plan.trucks, used)) - 1);
    const budget = new Map(Object.entries(plan.split).map(([k, v]) => [k, [...v]]));
    for (const line of goods) {
      let rest = line.qty;
      const specific = loadKey(line); const legacy = legacyLoadKey(line);
      const budgetKey = budget.has(specific) ? specific : legacy;
      const b = budget.get(budgetKey) || []; const parts: number[] = [];
      for (let t = 0; t < b.length && t + 1 < MAX_TRUCKS; t++) { const take = Math.min(rest, Math.max(0, b[t] || 0)); parts[t + 1] = take; b[t] -= take; rest -= take; }
      budget.set(budgetKey, b);
      put(0, line, rest); parts.forEach((q, i) => put(i, line, q));
    }
    return { trucks, pallets, state: 'manual' };
  }
  if (pallets <= cap + EPS || plan?.mode === 'forced') {
    goods.forEach((l) => put(0, l, l.qty));
    return { trucks, pallets, state: pallets <= cap + EPS ? 'single' : 'forced' };
  }
  // Automatic: fill each truck in list order; a product that crosses the limit is cut at a whole pallet.
  let cur = 0;
  for (const line of goods) {
    if (line.pallets === null) { put(cur, line, line.qty); continue; }
    const per = line.qty / line.pallets; let rest = line.qty;
    while (rest > 0) {
      const room = cap - truck(cur).pallets;
      if (rest / per <= room + EPS || cur + 1 >= MAX_TRUCKS) { put(cur, line, rest); break; }
      const fit = Math.floor(room + EPS);
      if (fit >= 1) { const q = Math.min(rest, Math.round(fit * per)); put(cur, line, q); rest -= q; }
      else if (truck(cur).pallets <= EPS) { put(cur, line, rest); break; }
      cur++;
    }
  }
  return { trucks, pallets, state: plan?.mode === 'split' ? 'split' : 'ask' };
}

/** Freeze what is shown now as the buyer's own arrangement. */
export function planFromLoading<T extends LoadLine>(loading: Loading<T>, trucks = loading.trucks.length): LoadPlan {
  const split: Record<string, number[]> = {};
  loading.trucks.slice(1).forEach((t) => t.lines.forEach((l) => {
    const v = (split[l.key] ||= []); v[t.index - 1] = (v[t.index - 1] || 0) + l.qty;
  }));
  for (const k of Object.keys(split)) split[k] = Array.from({ length: split[k].length }, (_, i) => split[k][i] || 0);
  return { mode: 'manual', trucks: Math.min(MAX_TRUCKS, Math.max(1, trucks, loading.trucks.length)), split };
}

/** Move selected real orders to another arrival day without merging their trucks with the trucks already there. */
export function relocateOrderLoads<T extends LoadLine>(
  sourceLines: T[], targetLines: T[], movedOrderIds: Set<string>,
  sourcePlan: LoadPlan | null | undefined, targetPlan: LoadPlan | null | undefined,
): { sourcePlan: LoadPlan | null; targetPlan: LoadPlan | null } {
  const isMoved = (l: LoadedLine<T>) => !!l.orderId && movedOrderIds.has(l.orderId);
  if (!sourceLines.some((l) => !!l.orderId && movedOrderIds.has(l.orderId))) {
    return { sourcePlan: sourcePlan ?? null, targetPlan: targetPlan ?? null };
  }
  const source = distributeLoad(sourceLines, sourcePlan);
  const target = distributeLoad(targetLines, targetPlan);
  const part = (truck: TruckLoad<T>, moved: boolean): TruckLoad<T> => {
    const lines = truck.lines.filter((l) => isMoved(l) === moved);
    return { ...truck, lines, pallets: lines.reduce((sum, l) => sum + (l.pallets ?? 0), 0) };
  };
  const remaining = source.trucks.map((t) => part(t, false)).filter((t) => t.lines.length > 0);
  const moved = source.trucks.map((t) => part(t, true)).filter((t) => t.lines.length > 0);
  const targetTrucks = targetLines.some((l) => l.qty > 0) ? target.trucks : [];
  const combined = [...targetTrucks, ...moved].map((t, index) => ({ ...t, index }));
  if (combined.length > MAX_TRUCKS) throw new Error(`Mutarea ar depăși ${MAX_TRUCKS} camioane în ziua aleasă. Mută mai întâi o parte din marfă.`);
  const asLoading = (trucks: TruckLoad<T>[]): Loading<T> => ({
    trucks: trucks.map((t, index) => ({ ...t, index })),
    pallets: trucks.reduce((sum, t) => sum + t.pallets, 0), state: 'manual',
  });
  return {
    sourcePlan: remaining.length ? planFromLoading(asLoading(remaining)) : null,
    targetPlan: combined.length ? planFromLoading(asLoading(combined)) : null,
  };
}

/** Move a product (all of it, or `qty`) from one truck to another. */
export function moveLoad<T extends LoadLine>(loading: Loading<T>, key: string, from: number, to: number, qty?: number): LoadPlan {
  const n = Math.min(MAX_TRUCKS, Math.max(loading.trucks.length, to + 1));
  const plan = planFromLoading(loading, n);
  if (from === to || to < 0 || to >= n) return plan;
  const per = Array.from({ length: n }, () => 0);
  loading.trucks.forEach((t) => t.lines.forEach((l) => { if (l.key === key) per[t.index] += l.qty; }));
  const q = Math.min(per[from], qty && qty > 0 ? qty : per[from]);
  if (!(q > 0)) return plan;
  per[from] -= q; per[to] += q;
  plan.split[key] = per.slice(1);
  if (!plan.split[key].some((v) => v > 0)) delete plan.split[key];
  return plan;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function cleanLoadTarget(value: unknown): { country: string; day: string } {
  const v = value as { country?: unknown; day?: unknown } | null;
  const country = typeof v?.country === 'string' ? v.country.trim() : '';
  if (!country || country.length > 60 || /[\x00-\x1f|]/.test(country)) throw new Error('Țară invalidă.');
  if (typeof v?.day !== 'string' || !DAY.test(v.day) || Number.isNaN(Date.parse(v.day))) throw new Error('Zi invalidă.');
  return { country, day: v.day };
}
export function cleanLoadPlan(value: unknown): LoadPlan {
  const v = value as Partial<LoadPlan> | null;
  if (!v || !['split', 'forced', 'manual'].includes(v.mode as string)) throw new Error('Mod de încărcare necunoscut.');
  const trucks = Number(v.trucks);
  if (!Number.isInteger(trucks) || trucks < 1 || trucks > MAX_TRUCKS) throw new Error(`Numărul de camioane trebuie să fie între 1 și ${MAX_TRUCKS}.`);
  const split: Record<string, number[]> = {};
  const entries = v.mode === 'manual' && v.split && typeof v.split === 'object' && !Array.isArray(v.split) ? Object.entries(v.split) : [];
  if (entries.length > 400) throw new Error('Prea multe produse în camion.');
  for (const [k, list] of entries) {
    if (!k || k.length > 300 || !Array.isArray(list) || list.length >= MAX_TRUCKS) throw new Error('Împărțire invalidă pe camioane.');
    const q = list.map((n) => Number(n));
    if (q.some((n) => !Number.isFinite(n) || n < 0 || n > 1e7)) throw new Error('Cantitate invalidă pe camion.');
    if (q.some((n) => n > 0)) split[k] = q;
  }
  return { mode: v.mode as LoadMode, trucks, split };
}
