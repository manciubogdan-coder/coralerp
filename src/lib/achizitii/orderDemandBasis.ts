/**
 * Baza necesarului din comenzi: cantitatea comandată în Senior („Cantitate"), nu cea acceptată.
 * Comenzile importate înainte ca aplicația să salveze comandatul păstrează cantitatea planificată,
 * deci coloana nu rămâne niciodată fără cifre.
 */
export interface OrderQuantityRow { id?: string | null; cantitate?: unknown }

/** Map comanda_id → cantitate comandată, din rândurile citite din Cloud. */
export function commandedQuantityMap(rows: { comanda_id?: unknown; cantitate_comandata?: unknown }[]) {
  const out = new Map<string, number>();
  for (const r of rows) {
    const id = r.comanda_id == null ? '' : String(r.comanda_id);
    const qty = Number(r.cantitate_comandata);
    if (id && Number.isFinite(qty) && qty > 0) out.set(id, qty);
  }
  return out;
}

/** Înlocuiește cantitatea planificată cu cea comandată, doar unde aceasta este cunoscută. */
export function commandedOrderQuantities<T extends OrderQuantityRow>(orders: T[], commanded: Map<string, number>): T[] {
  return orders.map((o) => {
    const key = o.id == null ? '' : String(o.id);
    const value = key ? commanded.get(key) : undefined;
    return value != null && Number.isFinite(value) && value > 0 ? { ...o, cantitate: value } : o;
  });
}
