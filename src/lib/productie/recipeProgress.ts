/**
 * Rețetar follow-up: what was printed and handed to the hall, what the hall made (the operator
 * interface's own figures, read from the shared orders projection) and what firm orders ask above
 * the advance production. Reads only; nothing here changes orders.
 */
import { canCompensateAdvance } from './advanceCompensation';
import type { BookProduct } from './recipeBook';

export type LiveOrder = {
  id: string; produs_id?: string | null; magazin?: string | null; tip_comanda?: string | null;
  cantitate: number; status?: string | null; created_at: string; data_productie?: string | null;
  cantitate_reala_produsa?: number; cantitate_din_restock?: number; cantitate_din_avans?: number;
  cantitate_initiala_avans?: number; cheie_avans?: string; avans_automat?: boolean; direct_picking?: boolean;
};

const n = (v: unknown) => Number(v) || 0;
const isAdvance = (o: LiveOrder) => o.magazin === 'PRODUCTIE_AVANS' || o.tip_comanda === 'PRODUCTIE_AVANS';
const isRepack = (o: LiveOrder) => o.magazin === 'REAMBALARE' || o.tip_comanda === 'REAMBALARE';

// ---------- What the hall made ----------

export type ProgressStatus = 'gata' | 'in_lucru' | 'partial' | 'neinceput' | 'inchis_lipsa';
export type ProductProgress = {
  comandat: number;
  /** Made in the hall for these orders, advance pieces included. */
  facut: number;
  dinAvans: number; dinRestoc: number; ramas: number; status: ProgressStatus;
  /** Orders of the row not found in the production list (not loaded yet, or removed). */
  necunoscute: number;
};

export function productProgress(orderIds: string[], byId: Map<string, LiveOrder>): ProductProgress {
  const found = orderIds.map(id => byId.get(id)).filter(Boolean) as LiveOrder[];
  let comandat = 0, facut = 0, dinAvans = 0, dinRestoc = 0, ramas = 0;
  for (const o of found) {
    const made = n(o.cantitate_reala_produsa), restock = n(o.cantitate_din_restock);
    comandat += n(o.cantitate); facut += made; dinAvans += n(o.cantitate_din_avans); dinRestoc += restock;
    // Goods received ready-packed never go to a line.
    if (!o.direct_picking) ramas += Math.max(0, n(o.cantitate) - made - restock);
  }
  const closed = found.length > 0 && found.every(o => o.status === 'completed');
  const status: ProgressStatus = ramas <= 0 && found.length ? 'gata'
    : closed ? 'inchis_lipsa'
    : found.some(o => o.status === 'in_progress') ? 'in_lucru'
    : facut + dinRestoc > 0 ? 'partial' : 'neinceput';
  return { comandat, facut, dinAvans, dinRestoc, ramas, status, necunoscute: orderIds.length - found.length };
}

// ---------- Firm orders above the advance ----------

export type SupplementRow = { key: string; avans: number; ferm: number; supliment: number };

/**
 * Pieces firm orders ask above the day's advance production, order by order.
 * Same pairing as the advance compensation: same product group and day; a manual advance
 * counts only for firm orders that came after it, an automatic one for all. Firm orders are
 * covered in the order they arrived, so the later, larger order carries the supplement.
 * An order with no advance to lean on is a plain order, not a supplement.
 */
export function advanceSupplements(orders: LiveOrder[]) {
  const groups = new Map<string, { advances: LiveOrder[]; firms: LiveOrder[] }>();
  for (const o of orders) {
    if (!o.produs_id || isRepack(o)) continue;
    const key = o.cheie_avans || `id:${o.produs_id}`;
    const g = groups.get(key) ?? { advances: [], firms: [] };
    if (isAdvance(o)) g.advances.push(o); else if (n(o.cantitate) > 0) g.firms.push(o);
    groups.set(key, g);
  }
  const byCreated = (a: LiveOrder, b: LiveOrder) => String(a.created_at).localeCompare(String(b.created_at));
  const byOrder = new Map<string, number>();
  const rows: SupplementRow[] = [];
  for (const [key, g] of groups) {
    if (!g.advances.length || !g.firms.length) continue;
    const left = g.advances.sort(byCreated).map(a => ({ a, qty: n(a.cantitate_initiala_avans ?? a.cantitate) }));
    let ferm = 0, supliment = 0;
    for (const f of g.firms.sort(byCreated)) {
      const eligible = left.filter(x => canCompensateAdvance(x.a, f, !!x.a.avans_automat));
      if (!eligible.length) continue;
      let need = n(f.cantitate);
      ferm += need;
      for (const x of eligible) { const take = Math.min(need, x.qty); x.qty -= take; need -= take; }
      if (need > 0) { byOrder.set(String(f.id), need); supliment += need; }
    }
    if (supliment > 0) rows.push({ key, avans: left.reduce((s, x) => s + n(x.a.cantitate_initiala_avans ?? x.a.cantitate), 0), ferm, supliment });
  }
  return { byOrder, rows };
}

// ---------- Printed and handed to the hall ----------

export type PrintTick = { produs_id: string; magazin: string; bucati: number; printed_by?: string | null; printed_at?: string | null };
export const printKey = (produsId: string, store: string) => `${produsId}|${store.replace(/\s+/g, ' ').trim()}`;
export const printItems = (p: BookProduct) => p.storeQty.map(q => ({ produs_id: p.produsId, magazin: q.store, bucati: q.bucati }));

export type PrintState = {
  /** 'changed' = ticked, but the order is no longer what was printed (more, less, or a new store). */
  state: 'none' | 'printed' | 'changed';
  printedBuc: number;
  /** Pieces now on the sheet minus pieces printed. */
  diff: number;
  last?: PrintTick;
};

/** A row is printed when every store on it was ticked with today's quantity; the tick is kept per store, so it holds in any summing mode. */
export function printState(p: BookProduct, ticks: Map<string, PrintTick>): PrintState {
  const found = p.storeQty.map(q => ({ q, t: ticks.get(printKey(p.produsId, q.store)) }));
  const printed = found.filter(x => x.t);
  if (!printed.length) return { state: 'none', printedBuc: 0, diff: p.bucati };
  const printedBuc = printed.reduce((s, x) => s + n(x.t!.bucati), 0);
  const same = printed.length === found.length && found.every(x => Math.abs(n(x.t!.bucati) - x.q.bucati) < 0.0005);
  const last = printed.map(x => x.t!).sort((a, b) => String(b.printed_at).localeCompare(String(a.printed_at)))[0];
  return { state: same ? 'printed' : 'changed', printedBuc, diff: p.bucati - printedBuc, last };
}
