export type LabelPrintOrder = {
  eticheta?: string;
  horeca_group?: string | null;
  versiune_id?: string;
  modificare?: { diferenta: number; eticheta_schimbata: boolean; versiune_id: string; tiparita: boolean; tiparita_la?: string | null; tiparita_de?: string | null } | null;
  istoric?: { cantitate: number; eticheta: string; tiparita_la: string | null; tiparita_de: string | null }[];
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
export function groupLabelOrders<T extends { magazin: string; punct_livrare?: string | null; numar_comanda: string; produs_nume: string; horeca_group?: string | null }>(orders: T[]): LabelPrintGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const order of orders) {
    const store = order.horeca_group ? `HoReCa · ${order.horeca_group}` : labelStoreLabel(order);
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

export function canUnmarkLabel(isAdmin: boolean) { return isAdmin; }
export function labelSnapshot(order: any) {
  return { cantitate: Number(order.cantitate), eticheta: String(order.eticheta || ''), unitate_masura: String(order.unitate_masura || 'buc'), magazin: String(order.magazin || ''), punct_livrare: String(order.punct_livrare || ''), data_productie: String(order.data_productie || ''), baxare: String(order.baxare || '') };
}
export function labelChange(before: ReturnType<typeof labelSnapshot>, after: ReturnType<typeof labelSnapshot>) {
  return { diferenta: after.cantitate - before.cantitate, eticheta_schimbata: before.eticheta !== after.eticheta };
}
/** HoReCa sums only the same product/unit/label; individual source marks stay independent. */
export function labelDisplayRows(orders: LabelPrintOrder[], horeca: boolean): { key: string; orders: LabelPrintOrder[]; quantity: number; name: string; label: string }[] {
  const grouped = new Map<string, LabelPrintOrder[]>();
  for (const order of orders) {
    const key = horeca ? JSON.stringify([order.produs_id,order.unitate_masura,order.eticheta]) : order.id;
    grouped.set(key,[...(grouped.get(key) || []),order]);
  }
  return [...grouped].map(([key, rows]) => ({ key, orders: rows, quantity: rows.reduce((n,o) => n+o.cantitate,0), name: rows[0].produs_nume, label: rows[0].eticheta || '—' }));
}

export function nextLabelFingerprint(snapshot: ReturnType<typeof labelSnapshot>, fingerprint: string, last?: { id: string; amprenta: string; continut: any }) {
  if (!last) return fingerprint;
  return JSON.stringify(labelSnapshot(last.continut)) === JSON.stringify(snapshot) ? last.amprenta : `${fingerprint}:${last.id}`;
}

export function labelVersionState(history: any[], latest: any) {
  const base = history.find(v => v.tiparita_la) || latest;
  const reference = history.filter(v => v.tiparita_la && v.id !== latest.id).at(-1) || base;
  return { base, reference, changed: base.id !== latest.id };
}
