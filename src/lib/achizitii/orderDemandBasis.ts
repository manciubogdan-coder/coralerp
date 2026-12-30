/**
 * Baza necesarului din comenzi: cantitatea comandată în Senior („Cantitate"), nu cea acceptată.
 * Comenzile Senior fără comandat verificat nu folosesc acceptatul ca înlocuitor.
 */
export interface OrderQuantityRow { id?: string | null; cantitate?: unknown; sursa?: string; status?: string }

/** Necesar brut zilnic, fără limitare la stoc sau înlocuire cu media consumului. */
export function grossCommandedDemand(netByDay: Record<string, number>, pt: number): Record<string, number> {
  return Object.fromEntries(Object.entries(netByDay).map(([day, quantity]) => [day, quantity * (1 + pt / 100)]));
}

/** Map comanda_id → cantitate comandată, din rândurile citite din Cloud. */
export function commandedQuantityMap(rows: { comanda_id?: unknown; cantitate_comandata?: unknown }[]) {
  const out = new Map<string, number>();
  for (const r of rows) {
    const id = r.comanda_id == null ? '' : String(r.comanda_id);
    const qty = r.cantitate_comandata == null ? NaN : Number(r.cantitate_comandata);
    if (id && Number.isFinite(qty) && qty >= 0) out.set(id, qty);
  }
  return out;
}

/** Senior folosește exclusiv comandatul; rândurile anulate/absorbite nu sunt redeschise. */
export function commandedOrderQuantities<T extends OrderQuantityRow>(orders: T[], commanded: Map<string, number>): T[] {
  return orders.map((o) => {
    const key = o.id == null ? '' : String(o.id);
    const value = key ? commanded.get(key) : undefined;
    if (o.sursa !== 'senior-erp') return o;
    if (o.status === 'canceled_by_erp' || Number(o.cantitate) === 0) return { ...o, cantitate: 0 };
    return { ...o, cantitate: value ?? 0 };
  });
}
