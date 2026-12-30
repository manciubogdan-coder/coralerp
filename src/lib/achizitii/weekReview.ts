// Week review (tab „Verificare comenzi”): what really happened in a past week, day by day, next to what the
// forecast expected. Pure rules (no React); every figure comes from the same rows as the daily projection.
import { sevenDayBuffer, stockVariance, weekdayAverages } from '@/lib/forecastReconciliation';
import { addDays } from './truckRadar';
import type { CheckRow, OrderDecision } from './orderCheck';

export type DayState = 'trecut' | 'azi' | 'viitor';
export interface ReviewDay {
  day: string; state: DayState;
  /** Morning stock of the day and of the next morning; null when that snapshot is missing. */
  opening: number | null; closing: number | null;
  ordered: number; received: number | null;
  /** Returns into the warehouse and everything issued on transfer notes (all destinations). */
  returned: number; outbound: number;
  destruction: number;
  /** Original journal issues before returns; net transfer items remain the consumption basis. */
  stockOutbound: number;
  /** Weekday average of the 4 weeks before the week's Monday: what the projection showed that Monday morning. */
  estimated: number; actual: number | null;
  /** Gross need from customer orders × active recipes, including PT; independent of available stock. */
  orderDemand: number;
  /** Suggested and launched quantities kept when the order for this delivery day was placed. */
  suggested: number | null; launched: number | null;
  /** Next morning's stock − (morning stock + receipts + returns − everything issued); null when a snapshot is missing. */
  unexplained: number | null;
}
export type WeekFlag = 'receptie-minus' | 'receptie-plus' | 'consum-minus' | 'consum-plus';
export interface WeekTotals {
  /** Days already over; totals compare only these, so a running week is never judged on days still to come. */
  closedDays: number;
  ordered: number; received: number; estimated: number; orderDemand: number; actual: number; suggested: number | null;
  destruction: number; otherOutbound: number; returned: number;
  receiptDiff: number; consumptionDiff: number; consumptionPct: number | null;
  flags: WeekFlag[];
  /**
   * What had to arrive in the closed days, rebuilt from Monday morning only: estimated consumption + reserve
   * (average day of the 7 days before Monday) − Monday's real stock. Null when it cannot be rebuilt (see needWhy).
   */
  need: { value: number; estimated: number; buffer: number; opening: number } | null;
  needWhy: string | null;
}
export interface WeekReview { days: ReviewDay[]; totals: WeekTotals }

const noon = (day: string) => new Date(`${day}T12:00:00Z`);
/** Monday of the week that holds `day`. */
export const mondayOf = (day: string) => addDays(day, -((noon(day).getUTCDay() + 6) % 7));
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
/** First day the forecast must read so the estimate of that week can be rebuilt. */
export const historyStartFor = (monday: string) => addDays(monday, -28);

const decisionKey = (productId: string, day: string) => `${productId}|${day}`;
/** Launch snapshots per product and delivery day; a day with snapshots but no suggestion keeps suggested null. */
export function decisionsByDay(decisions: OrderDecision[]) {
  const out = new Map<string, { suggested: number | null; launched: number }>();
  decisions.forEach((d) => {
    const k = decisionKey(d.product_id, d.delivery_date), cur = out.get(k) || { suggested: null, launched: 0 };
    if (d.suggested_qty != null) cur.suggested = (cur.suggested || 0) + Number(d.suggested_qty);
    cur.launched += Number(d.ordered_qty) || 0;
    out.set(k, cur);
  });
  return out;
}

const sum = (list: number[]) => list.reduce((s, v) => s + (v || 0), 0);
/** A difference counts when it reaches thresholdPct of its reference (and is more than rounding). */
const beyond = (diff: number, reference: number, thresholdPct: number) =>
  Math.abs(diff) > 0.5 && (reference <= 0 || Math.abs(diff) >= reference * thresholdPct / 100 - 1e-9);

export function reviewWeek(row: CheckRow, monday: string, today: string, thresholdPct: number,
  decisions: Map<string, { suggested: number | null; launched: number }> = new Map(), weekly = false): WeekReview {
  const reference = Array.from({ length: 28 }, (_, i) => addDays(monday, i - 28));
  const average = weekdayAverages(row.actualConsumption || {}, reference);
  const days: ReviewDay[] = weekDays(monday).map((day, i) => {
    const state: DayState = day < today ? 'trecut' : day === today ? 'azi' : 'viitor';
    const opening = row.snapshots?.[day] ?? null, closing = row.snapshots?.[addDays(day, 1)] ?? null;
    const received = state === 'viitor' ? null : row.received?.[day] || 0;
    const kept = row.productId ? decisions.get(decisionKey(row.productId, day)) : undefined;
    return {
      day, state, opening, closing, ordered: row.commitments?.[day] || 0, received,
      returned: row.returned?.[day] || 0, outbound: row.outbound?.[day] || 0,
      destruction: row.destruction?.[day] || 0,
      stockOutbound: row.stockOutbound?.[day] ?? row.outbound?.[day] ?? 0,
      estimated: average[(noon(day).getUTCDay() + 6) % 7] || 0, actual: state === 'viitor' ? null : row.actualConsumption?.[day] || 0,
      orderDemand: row.perDate?.[day] || 0,
      suggested: kept?.suggested ?? null, launched: kept?.launched ?? null,
      unexplained: state === 'trecut' ? stockVariance(opening, closing, (received || 0) + (row.returned?.[day] || 0), row.stockOutbound?.[day] ?? row.outbound?.[day] ?? 0) : null,
    };
  });
  const closed = days.filter((d) => d.state === 'trecut');
  const ordered = sum(closed.map((d) => d.ordered)), received = sum(closed.map((d) => d.received || 0));
  const estimated = sum(closed.map((d) => d.estimated)), actual = sum(closed.map((d) => d.actual || 0));
  const orderDemand = sum(closed.map((d) => d.orderDemand));
  const kept = closed.filter((d) => d.suggested != null);
  const receiptDiff = received - ordered, consumptionDiff = actual - estimated;
  const openingMonday = days[0].opening, buffer = sevenDayBuffer(row.actualConsumption || {}, monday).average;
  const needWhy = weekly ? 'La ambalaje și etichete sugestia ține de acoperirea pe 4 săptămâni și de comanda minimă a furnizorului, nu de o singură săptămână, așa că nu o recalculez aici.'
    : !closed.length ? 'Nicio zi din săptămână nu s-a încheiat încă.'
    : openingMonday == null ? 'Stocul din prima dimineață a perioadei nu a fost păstrat, deci necesarul săptămânii nu se poate recalcula.' : null;
  const need = needWhy ? null : { value: Math.max(0, estimated + buffer - (openingMonday as number)), estimated, buffer, opening: openingMonday as number };
  const flags: WeekFlag[] = [];
  if (beyond(receiptDiff, ordered, thresholdPct)) flags.push(receiptDiff < 0 ? 'receptie-minus' : 'receptie-plus');
  if (beyond(consumptionDiff, estimated, thresholdPct)) flags.push(consumptionDiff < 0 ? 'consum-minus' : 'consum-plus');
  return {
    days,
    totals: {
      closedDays: closed.length, ordered, received, estimated, orderDemand, actual,
      destruction: sum(closed.map((d) => d.destruction)),
      otherOutbound: sum(closed.map((d) => d.outbound - (d.actual || 0) - d.destruction)),
      returned: sum(closed.map((d) => d.returned)),
      suggested: kept.length ? sum(kept.map((d) => d.suggested as number)) : null,
      receiptDiff, consumptionDiff, consumptionPct: estimated > 0 ? (consumptionDiff / estimated) * 100 : null, flags, need, needWhy,
    },
  };
}

/** A product belongs in the week when anything happened to it: stock, an order, a receipt or consumption. */
export const hasActivity = (r: WeekReview) => r.days.some((d) => (d.opening || 0) > 0 || d.ordered > 0 || (d.received || 0) > 0 || (d.actual || 0) > 0 || d.estimated > 0 || d.orderDemand > 0 || d.outbound > 0 || d.destruction > 0);
