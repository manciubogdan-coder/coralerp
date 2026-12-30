import { labelPartner, type LabelPrintOrder, type LabelPrintPartnerGroup } from '../../supabase/functions/_shared/labelPrintRules';
import { labelKind } from '../../supabase/functions/_shared/labelPhysicalQuantity';
import { physicalLabelCount } from '../../supabase/functions/_shared/labelPhysicalQuantity';
import { packagingUnits } from '../../supabase/functions/_shared/packagingRules';

/** Separate the case size from the case count, including legacy total-only values. */
export function labelPackagingDisplay(orders: LabelPrintOrder[]) {
  const sizes = orders.map(order => {
    const units = packagingUnits(order.baxare);
    if (units) return units.split('+').reduce((sum, value) => sum + Number(value), 0);
    const ratio = Number(order.etichete_per_bucata);
    return labelKind(order) === 'bax' && ratio > 0 && ratio <= 1 ? 1 / ratio : null;
  });
  const counts = orders.map(order => physicalLabelCount({ ...order, tip_eticheta: 'bax' }));
  return {
    sizes: [...new Set(sizes.filter((size): size is number => size !== null))],
    missingSize: sizes.some(size => size === null),
    cases: counts.some(count => count === null) ? null : counts.reduce((sum, count) => sum + count!, 0),
  };
}

export function visibleLabelOrders(orders: LabelPrintOrder[], hideHoreca: boolean) {
  return hideHoreca ? orders.filter(order => !String(order.horeca_group || '').trim() && !/^HoReCa\s*·/i.test(order.partener || '')) : orders;
}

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
