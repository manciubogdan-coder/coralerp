// Order check: warns when a supplier order still on its way is larger than today's consumption needs,
// and reviews each order decision (suggested vs ordered) against the consumption that really followed.
// Pure rules (no React); stock and consumption follow the same projection as the Achiziții forecast.
import { netPendingDeliveries, reconcileProjection } from '@/lib/forecastReconciliation';
import { projectionDemand } from '../../../supabase/functions/_shared/forecastProjectionRules';
import { addDays } from './truckRadar';

export const SURPLUS_CHOICES = [20, 25, 30];
export const DEFAULT_SURPLUS_PCT = 25;
/** Consumption history kept by the forecast: older days cannot be reviewed. */
export const REVIEW_DAYS = 27;

export interface CheckRow {
  key: string; name: string; unit: string; productId: string | null; group?: string;
  snapshots: Record<string, number>; received: Record<string, number>; returned: Record<string, number>;
  outbound: Record<string, number>; commitments: Record<string, number>; orderedPerDate: Record<string, number>;
  transferAvg: number[]; actualConsumption: Record<string, number>;
  buffer?: number; minOrder?: number; stock?: number;
}
export interface SurplusAlert {
  key: string; name: string; unit: string; productId: string | null; group: string;
  /** Arrival day of the order and the last day it is meant to cover (the day before the next delivery). */
  day: string; coverTo: string;
  ordered: number; needed: number; surplus: number; pct: number;
  stockAtArrival: number | null; consumption: number; keep: number;
}

const range = (from: string, to: string) => { const out: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
const sum = (a: number[]) => a.reduce((s, v) => s + (v || 0), 0);
const demandOf = (row: CheckRow, day: string, today: string) => projectionDemand(row.actualConsumption || {}, row.transferAvg || [], day, today);

/**
 * Orders arriving after today whose goods will not be needed: surplus = stock left right before the next
 * delivery, above what the forecast itself keeps (raw materials: next day's consumption + buffer;
 * packaging/labels: the generous 4-week cover). Surplus already blamed on an earlier order is not counted twice,
 * and a packaging order at the supplier minimum is never flagged. Alert when surplus ≥ thresholdPct of the order.
 */
export function surplusAlerts(row: CheckRow, today: string, opts: { thresholdPct: number; weekly: boolean; horizon?: number }): SurplusAlert[] {
  const cover = opts.weekly ? 28 : 7, ahead = opts.weekly ? 28 : 1;
  const horizon = opts.horizon ?? (opts.weekly ? 84 : 21);
  const dates = range(today, addDays(today, horizon + cover + ahead));
  const demand = dates.map((d) => demandOf(row, d, today));
  const ordered = netPendingDeliveries({ ordered: row.orderedPerDate || {}, received: row.received || {}, commitments: row.commitments || {}, today });
  const proj = reconcileProjection({
    dates, today, anchor: row.snapshots?.[today] ?? null, snapshots: row.snapshots || {}, ordered,
    received: row.received || {}, returned: row.returned || {}, outbound: row.outbound || {}, demand, allowNegative: opts.weekly,
  });
  const buffer = row.buffer || 0;
  const keepAfter = (e: number) => sum(demand.slice(e + 1, e + 1 + ahead)) + buffer * ahead;
  const arrivals: number[] = [];
  for (let i = 1; i <= horizon; i++) if ((ordered[dates[i]] || 0) > 0) arrivals.push(i);
  const out: SurplusAlert[] = [];
  let blamed = 0;
  arrivals.forEach((i, k) => {
    const e = Math.min((arrivals[k + 1] ?? i + cover) - 1, i + cover - 1);
    const closing = proj[e]?.closing;
    if (closing == null) return;
    const keep = keepAfter(e), qty = ordered[dates[i]];
    const excess = Math.max(0, closing - keep);
    const surplus = Math.min(qty, Math.max(0, excess - blamed));
    blamed = excess;
    if (opts.weekly && (row.minOrder || 0) > 0 && qty <= (row.minOrder || 0) + 1e-9) return;
    const pct = (surplus / qty) * 100;
    if (surplus <= 0 || pct < opts.thresholdPct - 1e-9) return;
    out.push({
      key: row.key, name: row.name, unit: row.unit, productId: row.productId, group: row.group || 'Altele',
      day: dates[i], coverTo: dates[e], ordered: qty, needed: qty - surplus, surplus, pct,
      stockAtArrival: proj[i]?.opening ?? null, consumption: sum(demand.slice(i, e + 1)), keep,
    });
  });
  return out;
}

export interface ExpectedDay { day: string; qty: number }
export interface DecisionContext { stockNow: number | null; expected: ExpectedDay[] }

/** What the forecast believed when the order was launched: stock and the consumption expected each day until the goods are used. */
export function decisionContext(row: CheckRow, deliveryDay: string, today: string, weekly: boolean): DecisionContext {
  const days = range(today, addDays(deliveryDay, weekly ? 28 : 7)).slice(0, 90);
  return {
    stockNow: row.snapshots?.[today] ?? row.stock ?? null,
    expected: days.map((day) => ({ day, qty: Math.round(demandOf(row, day, today) * 100) / 100 })),
  };
}

export interface OrderDecision {
  id: string; product_id: string; product_name: string; unit: string; supplier_name: string | null;
  delivery_date: string; order_day: string; suggested_qty: number | null; ordered_qty: number;
  stock_now: number | null; expected: ExpectedDay[]; source: string; created_by: string | null; created_at: string;
}
export type Verdict = 'prea-mult' | 'prea-putin' | 'bine' | 'fara-sugestie' | 'necunoscut';
export interface DecisionReview {
  decision: OrderDecision;
  /** Total still ordered for this product on that delivery day (null when the product left the forecast). */
  orderedNow: number | null;
  expected: number; actual: number | null; shiftPct: number | null;
  /** Days of the window already real, and whether the whole window has passed. */
  realDays: number; closed: boolean;
  /** Needed in hindsight = suggested + (consumption now − consumption expected); balance = ordered − needed. */
  neededNow: number | null; balance: number | null; verdict: Verdict;
}

/** Compares each launched order with what the app suggested that day and with the consumption seen since. */
export function reviewDecisions(decisions: OrderDecision[], rows: CheckRow[], today: string, thresholdPct: number): DecisionReview[] {
  const byProduct = new Map(rows.filter((r) => r.productId).map((r) => [r.productId as string, r]));
  const oldest = addDays(today, -REVIEW_DAYS);
  return decisions.map((decision) => {
    const row = byProduct.get(decision.product_id);
    const days = (decision.expected || []).filter((d) => d.day >= decision.order_day);
    const expected = sum(days.map((d) => Number(d.qty) || 0));
    const known = !!row && days.length > 0 && days.every((d) => d.day >= oldest);
    const actual = known ? sum(days.map((d) => demandOf(row as CheckRow, d.day, today))) : null;
    const realDays = days.filter((d) => d.day < today).length;
    const ordered = Number(decision.ordered_qty) || 0;
    const suggested = decision.suggested_qty == null ? null : Number(decision.suggested_qty);
    const neededNow = suggested == null || actual == null ? null : Math.max(0, suggested + actual - expected);
    const balance = neededNow == null ? null : ordered - neededNow;
    const t = thresholdPct / 100;
    const verdict: Verdict = actual == null ? 'necunoscut' : suggested == null ? 'fara-sugestie'
      : (balance as number) > 0 && (balance as number) >= ordered * t - 1e-9 ? 'prea-mult'
      : (balance as number) < 0 && -(balance as number) >= (neededNow as number) * t - 1e-9 ? 'prea-putin' : 'bine';
    return {
      decision, orderedNow: row ? row.commitments?.[decision.delivery_date] ?? 0 : null,
      expected, actual, shiftPct: actual == null || expected <= 0 ? null : ((actual - expected) / expected) * 100,
      realDays, closed: days.length > 0 && realDays === days.length, neededNow, balance, verdict,
    };
  });
}

/** The inputs one read of the forecast used for a product; two reads are compared to explain why figures moved. */
export interface InputDigest {
  name: string; unit: string; stock: number | null; received: number; consumed: number; average: number;
  ordered: number; deliveries: string;
}
export interface InputChange { key: string; name: string; unit: string; changes: { label: string; from: number | null; to: number | null }[] }

const r1 = (n: number) => Math.round((n || 0) * 10) / 10;
export function inputDigest(rows: CheckRow[], today: string): Record<string, InputDigest> {
  const out: Record<string, InputDigest> = {};
  rows.forEach((r) => {
    const future = Object.entries(r.orderedPerDate || {}).filter(([d, q]) => d >= today && (q || 0) > 0).sort(([a], [b]) => a.localeCompare(b));
    out[r.key] = {
      name: r.name, unit: r.unit, stock: r.snapshots?.[today] == null ? null : r1(r.snapshots[today]),
      received: r1(r.received?.[today] || 0), consumed: r1(r.actualConsumption?.[today] || 0), average: r1(sum(r.transferAvg || [])),
      ordered: r1(sum(future.map(([, q]) => q))), deliveries: future.map(([d, q]) => `${d}:${r1(q)}`).join('|'),
    };
  });
  return out;
}
/** Which inputs differ between two reads of the same day (products present in both). */
export function digestChanges(prev: Record<string, InputDigest>, next: Record<string, InputDigest>): InputChange[] {
  const fields: [keyof InputDigest, string][] = [
    ['stock', 'stoc de început al zilei'], ['received', 'recepționat azi'], ['consumed', 'consum înregistrat azi'],
    ['average', 'consum mediu pe săptămână'], ['ordered', 'comenzi în drum'],
  ];
  const out: InputChange[] = [];
  Object.entries(next).forEach(([key, n]) => {
    const p = prev[key]; if (!p) return;
    const changes = fields.filter(([f]) => p[f] !== n[f]).map(([f, label]) => ({ label, from: p[f] as number | null, to: n[f] as number | null }));
    if (!changes.some((c) => c.label === 'comenzi în drum') && p.deliveries !== n.deliveries) changes.push({ label: 'zilele de livrare ale comenzilor', from: null, to: null });
    if (changes.length) out.push({ key, name: n.name, unit: n.unit, changes });
  });
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ro'));
}
