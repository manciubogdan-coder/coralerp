import type { LabelPrintOrder, LabelPrintPartnerGroup } from '../../supabase/functions/_shared/labelPrintRules';

/** Presentation-only grouping: source orders and their printing state remain unchanged. */
export function groupPrintOrdersByLabel(orders: LabelPrintOrder[]): LabelPrintPartnerGroup[] {
  const groups = new Map<string, LabelPrintOrder[]>();
  for (const order of orders) {
    const label = order.eticheta?.trim() || 'Etichetă neidentificată';
    const rows = groups.get(label) || [];
    rows.push(order);
    groups.set(label, rows);
  }
  return [...groups].map(([partner, rows]) => ({ partner, orders: rows }))
    .sort((a, b) => a.partner.localeCompare(b.partner, 'ro'));
}