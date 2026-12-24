// What the ticked invoices do in the cash flow: paying a typed amount oldest first, netting credit notes against invoices, and the list of everything marked paid.
import { dnum, markOf, monday, normName, pendingAdjustment, type HistItem, type Item, type State } from '../../supabase/functions/_shared/cashflowRules';

const r2 = (n: number) => Math.round(n * 100) / 100;
export const EXCLUDE_REASONS = ['Plătită cu card / numerar', 'Încasată, neînregistrată în Senior', 'În litigiu', 'Așteaptă notă de credit', 'Altul'];
const open = (i: Item) => !i.paid;
const oldest = (a: Item, b: Item) => ((a.due ?? dnum(a.data) ?? 0) - (b.due ?? dnum(b.data) ?? 0)) || String(a.data || '').localeCompare(String(b.data || '')) || String(a.doc).localeCompare(String(b.doc), 'ro', { numeric: true });

/** A typed amount smaller than the ticked total closes the oldest invoices first; the last one reached stays partly paid, the rest untouched. */
export function payAlloc(items: Item[], typed?: number | null) {
  const up = items.filter(i => open(i) && i.rem > 0).sort(oldest), total = r2(up.reduce((a, i) => a + i.rem, 0));
  let left = !(Number(typed) > 0) || Number(typed) >= total - 0.005 ? total : Number(typed);
  const out: { item: Item; amount: number; full: boolean }[] = [];
  for (const i of up) { if (left <= 0.005) break; const amount = r2(Math.min(i.rem, left)); out.push({ item: i, amount, full: amount >= i.rem - 0.005 }); left -= amount; }
  return out;
}

/** The saved change for a payment mark; a part marked earlier is kept, so each part is judged by its own moment against the typed balance. */
export function markPatch(aj: any, amount: number, rem: number): Record<string, any> {
  const at = aj?.marcat_la || aj?.achitat;
  const parts: any[] = at && aj.suma != null ? [{ amt: aj.suma, ts: at, ...(aj.lot ? { lot: aj.lot } : {}) }] : !at ? aj?.achPart || [] : [];
  const full = Math.abs(amount) >= Math.abs(rem) - 0.005;
  if (parts.length) return { achPart: [...parts, { amt: full ? rem : amount, ts: '@now' }], marcat_la: null, achitat: null, suma: null, sursa_marcaj: 'manual' };
  return full ? { marcat_la: '@now', sursa_marcaj: 'manual', suma: null, restM: rem } : { marcat_la: '@now', sursa_marcaj: 'manual', suma: amount };
}

export type CompPlan = { total: number; rest: number; items: { key: string; doc: string; amount: number; rest?: number }[] };
/** Credit notes and unallocated payments (negative) close invoices (positive) of the same partner and currency, oldest first, up to the smaller side. */
export function compPlan(items: Item[]): CompPlan | null {
  const its = items.filter(open);
  if (new Set(its.map(i => `${i.src}|${normName(i.partener)}`)).size !== 1) return null;
  const neg = its.filter(i => i.rem < 0), pos = its.filter(i => i.rem > 0), N = -neg.reduce((a, i) => a + i.rem, 0), P = pos.reduce((a, i) => a + i.rem, 0), total = r2(Math.min(N, P));
  if (total < 0.005) return null;
  const byDate = (a: Item, b: Item) => String(a.data || '').localeCompare(String(b.data || '')), out: CompPlan['items'] = [];
  let r = total; for (const i of neg.sort(byDate)) { if (r < 0.005) break; const a = Math.min(-i.rem, r); out.push({ key: i.key, doc: i.doc, amount: -r2(a), rest: i.rest ?? i.rem }); r -= a; }
  r = total; for (const i of pos.sort(byDate)) { if (r < 0.005) break; const a = Math.min(i.rem, r); out.push({ key: i.key, doc: i.doc, amount: r2(a), rest: i.rest ?? i.rem }); r -= a; }
  return { total, rest: r2(P - N), items: out };
}

/** A credit note and an invoice of the same partner and source with exactly the same amount: each document is used in one pair only. */
export function autoPairs(items: Item[]): [Item, Item][] {
  const groups = new Map<string, Item[]>(), pairs: [Item, Item][] = [];
  for (const i of items.filter(open)) { const k = `${i.src}|${normName(i.partener)}`; groups.set(k, [...(groups.get(k) || []), i]); }
  for (const g of groups.values()) {
    const used = new Set<string>();
    for (const n of g.filter(i => i.rem < 0)) { const m = g.find(p => p.rem > 0 && !used.has(p.key) && Math.abs(p.rem + n.rem) < 0.01); if (m) { used.add(m.key); pairs.push([n, m]); } }
  }
  return pairs;
}

/** Saved changes of one compensation: the record first, then the compensated amount on each document. */
export function compOps(plan: CompPlan, first: Item, aj: Record<string, any>, nota = '', id = `CMP${crypto.randomUUID()}`) {
  return [{ colectie: 'compensari', id, patch: { creat: '@now', partener: first.partener, ccy: first.ccy, total: plan.total, nota, items: plan.items } },
    ...plan.items.map(x => {
      const a = aj[x.key] || {}, entries = a.compEntries || [], total = Number(a.platit) || 0;
      const legacy = total - entries.reduce((sum: number, e: any) => sum + e.amount, 0);
      // Existing pending compensations occupy the earlier part of the balance.
      const rest = x.rest == null ? undefined : r2(x.rest - (pendingAdjustment(x.rest, a) - legacy));
      return { colectie: 'ajustari', id: x.key, patch: { platit: r2(total + x.amount), comp: id, compEntries: [...entries, { id, amount: x.amount, rest }] } };
    })];
}
/** Undo: the documents get their amounts back and the record goes away. */
export function uncompOps(comp: { id: string; items?: { key: string; amount: number }[] }, aj: Record<string, any>) {
  return [...(comp.items || []).filter(x => aj[x.key]).map(x => { const left = r2((Number(aj[x.key].platit) || 0) - x.amount);
    return { colectie: 'ajustari', id: x.key, patch: { platit: Math.abs(left) < 0.005 ? null : left, ...(aj[x.key].compEntries ? { compEntries: aj[x.key].compEntries.filter((e: any) => e.id !== comp.id) } : {}), ...(aj[x.key].comp === comp.id ? { comp: null } : {}) } }; }),
    { colectie: 'compensari', id: comp.id, remove: true }];
}

export type PaidHow = 'bank' | 'manual' | 'part' | 'exclus' | 'comp' | 'senior';
export const PAID_HOW: Record<PaidHow, string> = { bank: 'Trimisă la bancă', manual: 'Marcată achitată', part: 'Plată parțială', exclus: 'Scoasă din cash flow', comp: 'Compensată', senior: 'Închisă în Senior' };
export type PaidEntry = { key: string; dir: 'in' | 'out'; ccy: string; partener: string; doc: string; day: number | null; amt: number | null; how: PaidHow; det: string; undo?: 'paid' | 'excl' };

/** Every invoice that left "to pay", with the way it was closed: bank file, manual mark, part payment, exclusion, compensation or closed in Senior. */
export function paidJournal(st: Pick<State, 'rows' | 'aj'> & { loturi?: any[] }, hist: HistItem[] = []): PaidEntry[] {
  const out: PaidEntry[] = [], seen = new Set<string>(), rows = new Map(st.rows.map(r => [r.key, r]));
  const meta = (k: string) => { const p = k.split('|'), row = rows.get(k); return { key: k, dir: (row?.dir || (p[0].startsWith('clienti') ? 'in' : 'out')) as 'in' | 'out', ccy: row?.ccy || p[0].split('_')[1]?.toUpperCase() || 'RON', partener: row?.partener || p[2] || '', doc: row?.doc || p[1] || '' }; };
  const day = (ts: any) => ts ? dnum(String(ts).slice(0, 10)) : null;
  for (const l of st.loturi || []) { if (l.tip === 'salarii' || l.tip === 'fixe') continue;
    for (const it of l.items || []) if (it.key) { out.push({ ...meta(it.key), day: day(l.creat), amt: Number(it.amount) || 0, how: 'bank', det: [l.cont, `lot ${l.id}`].filter(Boolean).join(' · ') }); seen.add(it.key); } }
  for (const [k, a] of Object.entries<any>(st.aj)) {
    const row = rows.get(k), rest = row ? r2(row.rest - pendingAdjustment(row.rest, a)) : null, at = a.marcat_la || a.achitat, viaLot = a.lot && seen.has(k);
    if (at && !viaLot) { out.push(a.suma != null ? { ...meta(k), day: day(at), amt: Number(a.suma), how: 'part', det: rest != null ? `rămas de plată ${r2(rest - Number(a.suma)).toFixed(2)}` : '', undo: 'paid' } : { ...meta(k), day: day(at), amt: rest, how: 'manual', det: '', undo: 'paid' }); seen.add(k); }
    if (!at) for (const x of a.achPart || []) if (!(x.lot && seen.has(k))) { out.push({ ...meta(k), day: day(x.ts), amt: Number(x.amt) || 0, how: 'part', det: '', undo: 'paid' }); seen.add(k); }
    if (a.exclus) { out.push({ ...meta(k), day: null, amt: rest, how: 'exclus', det: a.nota || '', undo: 'excl' }); seen.add(k); }
    if (a.comp && a.platit) { out.push({ ...meta(k), day: null, amt: Number(a.platit), how: 'comp', det: `compensare ${a.comp}` }); seen.add(k); }
  }
  const known = new Set(out.map(e => `${e.dir}|${e.doc}|${e.partener}`));
  for (const h of hist) if (!known.has(`${h.dir}|${h.doc}|${h.partener}`)) out.push({ key: `${h.dir}|${h.doc}|${h.partener}|${h.day}`, dir: h.dir, ccy: h.ccy, partener: h.partener, doc: h.doc, day: dnum(h.day), amt: h.amt, how: 'senior', det: h.partial ? 'scăzută parțial în Senior' : 'nu mai apare deschisă în Senior' });
  return out;
}
/** Entries without a day (exclusions, compensations) are always listed; the others from the Monday of the first week kept. */
export const inPeriod = (e: PaidEntry, today: number, weeks: number | null) => weeks == null || e.day == null || e.day >= monday(today) - 7 * (weeks - 1);
