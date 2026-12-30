import { labelPartner, type LabelPrintOrder, type LabelPrintPartnerGroup } from '../../supabase/functions/_shared/labelPrintRules';
import { labelKind } from '../../supabase/functions/_shared/labelPhysicalQuantity';

export type LabelKindGroup = LabelPrintPartnerGroup & { kind: 'produs' | 'bax' };

/** Keep each central partner separate inside a label group, including its own print controls. */
export function labelPartnerDisplayRows(orders: LabelPrintOrder[]) {
  const groups = new Map<string, LabelPrintOrder[]>();
  for (const order of orders) {
    const partner = order.partener || labelPartner(order);
    groups.set(partner, [...(groups.get(partner) || []), order]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b, 'ro'));
}

/** Presentation-only grouping: product labels first, case labels after; a label never mixes the two roles. */
export function groupPrintOrdersByLabel(orders: LabelPrintOrder[]): LabelKindGroup[] {
  const groups = new Map<string, LabelKindGroup>();
  for (const order of orders) {
    const label = order.eticheta?.trim() || 'Etichetă neidentificată';
    const kind = labelKind(order);
    const key = `${kind}|${label}`;
    const group = groups.get(key) || { partner: label, kind, orders: [] };
    group.orders.push(order);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'produs' ? -1 : 1) || a.partner.localeCompare(b.partner, 'ro'));
}
