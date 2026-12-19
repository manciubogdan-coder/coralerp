// Order decision snapshots: saved through Argus the moment a supplier order is launched, read back by „Verificare comenzi”.
import { argusFetch } from '@/lib/argusApi';
import type { DecisionContext, OrderDecision } from './orderCheck';

export type DecisionInventoryType = 'materii-prime' | 'ambalaje' | 'etichete';
export interface DecisionInput {
  productId: string; name: string; unit: string; supplier: string | null; deliveryDay: string;
  suggested: number | null; ordered: number; context: DecisionContext | null;
}

/** Never throws: the order itself is already saved; returns false when the snapshot could not be kept. */
export async function recordOrderDecisions(inventoryType: DecisionInventoryType, source: 'forecast' | 'camion', items: DecisionInput[]): Promise<boolean> {
  if (!items.length) return true;
  try {
    await argusFetch('order_decisions_save', {}, {
      inventory_type: inventoryType, source,
      decisions: items.map((i) => ({
        product_id: i.productId, product_name: i.name, unit: i.unit, supplier_name: i.supplier, delivery_date: i.deliveryDay,
        suggested_qty: i.suggested, ordered_qty: i.ordered, stock_now: i.context?.stockNow ?? null, expected: i.context?.expected ?? [],
      })),
    });
    return true;
  } catch (e) {
    console.warn('[orderDecisions] snapshot nesalvat', e);
    return false;
  }
}

export async function loadOrderDecisions(inventoryType: DecisionInventoryType, from: string, to: string): Promise<OrderDecision[]> {
  const r = await argusFetch<{ decisions: OrderDecision[] }>('order_decisions', {}, { inventory_type: inventoryType, from, to });
  return r.decisions || [];
}
