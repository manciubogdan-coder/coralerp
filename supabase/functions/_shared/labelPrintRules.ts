export type LabelPrintOrder = {
  id: string;
  numar_comanda: string;
  magazin: string;
  punct_livrare?: string | null;
  produs_id: string;
  produs_nume: string;
  unitate_masura?: string | null;
  cantitate: number;
  baxare?: string | null;
  status: string;
  data_productie: string;
  tip_comanda?: string | null;
  tiparita: boolean;
  tiparita_la?: string | null;
  tiparita_de?: string | null;
};

export type LabelPrintGroup<T = LabelPrintOrder> = {
  store: string;
  orders: T[];
};

const excluded = new Set(['PRODUCTIE_AVANS', 'REAMBALARE']);
const upper = (value: unknown) => String(value ?? '').trim().toUpperCase();

/** Only real customer order lines need product labels; zero lines and internal work do not. */
export function isLabelPrintOrder(order: { cantitate?: unknown; magazin?: unknown; tip_comanda?: unknown }) {
  return Number(order.cantitate ?? 0) > 0
    && !excluded.has(upper(order.magazin))
    && !excluded.has(upper(order.tip_comanda));
}

export function labelStoreLabel(order: { magazin?: unknown; punct_livrare?: unknown }) {
  const store = String(order.magazin ?? '').replace(/\s+/g, ' ').trim() || 'Magazin neprecizat';
  const point = String(order.punct_livrare ?? '').replace(/\s+/g, ' ').trim();
  return point && point.toUpperCase() !== 'STANDARD' && point.toUpperCase() !== store.toUpperCase()
    ? `${store} · ${point}`
    : store;
}

/** One group per store/delivery point; every original order line stays a separate row. */
export function groupLabelOrders<T extends { magazin: string; punct_livrare?: string | null; numar_comanda: string; produs_nume: string }>(orders: T[]): LabelPrintGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const order of orders) {
    const store = labelStoreLabel(order);
    groups.set(store, [...(groups.get(store) ?? []), order]);
  }
  return [...groups.entries()]
    .map(([store, rows]) => ({
      store,
      orders: [...rows].sort((a, b) =>
        a.numar_comanda.localeCompare(b.numar_comanda, 'ro', { numeric: true })
        || a.produs_nume.localeCompare(b.produs_nume, 'ro')),
    }))
    .sort((a, b) => a.store.localeCompare(b.store, 'ro'));
}

export function labelPrintSummary(orders: { tiparita: boolean }[]) {
  const printed = orders.filter(order => order.tiparita).length;
  return { total: orders.length, printed, remaining: orders.length - printed };
}
