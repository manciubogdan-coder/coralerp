import { compensateAdvanceQuantities } from './advanceCompensation';

export interface ConsumptionOrder {
  id: string;
  produs_id: string;
  magazin: string;
  tip_comanda?: string;
  cantitate: number;
  cantitate_din_restock?: number;
  created_at: string;
  data_productie?: string | null;
  status: string;
  productie_produse?: { nume: string };
}

const positive = (value: unknown) => Math.max(0, Number(value) || 0);

// Keep physical production on its original recipe; projected coverage is not
// another consumption on the customer order that receives the advance.
export function consumptionQuantities(
  orders: ConsumptionOrder[],
  produced: ReadonlyMap<string, number>,
  groups: ReadonlyMap<string, string>,
  automatic: ReadonlySet<string>,
  cuts: ReadonlyMap<string, { cantitate_taiata: number }>,
) {
  const projected = orders.map(order => ({
    ...order,
    cantitate: positive(order.cantitate),
    cantitate_reala_produsa: Math.min(positive(produced.get(order.id)),
      Math.max(0, positive(order.cantitate) - positive(order.cantitate_din_restock))),
  }));
  const byGroup = new Map<string, typeof projected>();
  for (const order of projected) {
    if (order.magazin === 'REAMBALARE' || order.tip_comanda === 'REAMBALARE') continue;
    const group = groups.get(order.produs_id)?.trim().toLowerCase();
    const name = order.productie_produse?.nume?.toLowerCase().replace(/\s+/g, ' ').trim();
    const key = group ? `group:${group}` : name ? `name:${name}` : `id:${order.produs_id}`;
    const rows = byGroup.get(key) || [];
    rows.push(order);
    byGroup.set(key, rows);
  }
  const isAdvance = (order: ConsumptionOrder) =>
    order.magazin === 'PRODUCTIE_AVANS' || order.tip_comanda === 'PRODUCTIE_AVANS';
  for (const rows of byGroup.values()) {
    rows.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    compensateAdvanceQuantities(
      rows.filter(isAdvance).map(order => ({ order, automatic: automatic.has(order.id) })),
      rows.filter(order => !isAdvance(order) && order.cantitate > 0),
    );
  }
  return new Map(projected.map(order => {
    const consumed = positive(produced.get(order.id));
    const pending = order.status === 'completed' ? 0 : Math.max(0,
      order.cantitate - positive(order.cantitate_din_restock) - order.cantitate_reala_produsa);
    const original = consumed + pending;
    const cut = Math.min(original, positive(cuts.get(order.id)?.cantitate_taiata));
    // A manual cut removes unmet demand first, then the recipe estimate of work.
    const remaining = Math.max(0, pending - cut);
    const worked = Math.max(0, consumed - Math.max(0, cut - pending));
    return [order.id, { consumed: worked, pending: remaining, total: worked + remaining, original, cut }];
  }));
}