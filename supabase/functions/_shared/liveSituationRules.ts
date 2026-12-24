export const remainingDelivery = (accepted: unknown, dispatched: unknown) => Math.max(0, (Number(accepted) || 0) - (Number(dispatched) || 0));
/** Presentation-only threshold in lei, applied before totals and exports. */
export function visibleInvoiceBalances<T extends { balance: number }>(rows: T[]): T[] {
  return rows.filter(r => Math.round(Math.abs(Number(r.balance)) * 100) > 5);
}
export function receivableTotals(rows: { balance: number; due: string | null }[], today: string) {
  return rows.reduce((a, r) => {
    if (r.balance > 0) { a.unpaid += r.balance; if (r.due && r.due < today) a.overdue += r.balance; }
    else a.credits += r.balance;
    return a;
  }, { unpaid: 0, overdue: 0, credits: 0 });
}
export function balanceSchedule(rows: { balance: number; due: string | null }[], today: string) {
  const next = new Date(today + 'T12:00:00Z');
  next.setUTCDate(next.getUTCDate() + 7);
  const end = next.toISOString().slice(0, 10);
  const totals = { unpaid: 0, overdue: 0, today: 0, next7: 0, later: 0, unknown: 0, credits: 0 };
  for (const r of rows) {
    if (r.balance <= 0) { totals.credits += r.balance; continue; }
    totals.unpaid += r.balance;
    if (!r.due) totals.unknown += r.balance;
    else if (r.due < today) totals.overdue += r.balance;
    else if (r.due === today) totals.today += r.balance;
    else if (r.due <= end) totals.next7 += r.balance;
    else totals.later += r.balance;
  }
  return totals;
}
export function balanceStatus(balance: number, due: string | null, today: string) {
  if (balance < 0) return 'Credit nealocat';
  if (!due) return 'Fără scadență';
  if (due < today) return 'Întârziată';
  if (due === today) return 'Scadentă azi';
  const days = Math.round((Date.parse(due) - Date.parse(today)) / 86400000);
  return days <= 7 ? 'În următoarele 7 zile' : 'În termen';
}
export function unitTotals(rows: { quantity: unknown; unit: string; warehouse?: string }[]) {
  const out = new Map<string, number>();
  for (const r of rows) {
    const k = [r.warehouse, r.unit || 'UM necunoscută'].filter(Boolean).join(' · ');
    out.set(k, (out.get(k) || 0) + (Number(r.quantity) || 0));
  }
  return [...out].map(([unit, quantity]) => ({ unit, quantity }));
}