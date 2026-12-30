import { labelPartner, type LabelPrintOrder, type LabelPrintPartnerGroup } from '../../supabase/functions/_shared/labelPrintRules';

/** Keep each central partner separate inside a label group, including its own print controls. */
export function labelPartnerDisplayRows(orders: LabelPrintOrder[]) {
  const groups = new Map<string, LabelPrintOrder[]>();
  for (const order of orders) {
    const partner = order.partener || labelPartner(order);
    groups.set(partner, [...(groups.get(partner) || []), order]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b, 'ro'));
}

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