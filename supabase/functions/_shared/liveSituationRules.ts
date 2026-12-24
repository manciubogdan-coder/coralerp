export const remainingDelivery = (accepted: unknown, dispatched: unknown) => Math.max(0, (Number(accepted) || 0) - (Number(dispatched) || 0));
export function receivableTotals(rows: { balance: number; due: string | null }[], today: string) {
  return rows.reduce((a, r) => {
    if (r.balance > 0) { a.unpaid += r.balance; if (r.due && r.due < today) a.overdue += r.balance; }
    else a.credits += r.balance;
    return a;
  }, { unpaid: 0, overdue: 0, credits: 0 });
}
export function unitTotals(rows: { quantity: unknown; unit: string; warehouse?: string }[]) {
  const out = new Map<string, number>();
  for (const r of rows) {
    const k = [r.warehouse, r.unit || 'UM necunoscută'].filter(Boolean).join(' · ');
    out.set(k, (out.get(k) || 0) + (Number(r.quantity) || 0));
  }
  return [...out].map(([unit, quantity]) => ({ unit, quantity }));
}