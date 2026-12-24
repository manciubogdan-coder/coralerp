// Cash flow rules (specification "Modulul Cash Flow în Coral ERP"). Pure: no React, no network, used by the server and the screens.
export type Firma = 'coral' | 'lrd';
export const FIRME: { id: Firma; nume: string }[] = [{ id: 'coral', nume: 'Coral Biogreens' }, { id: 'lrd', nume: 'Long Road Distribution' }];
export const CCYS = ['RON', 'EUR', 'USD', 'HUF'];
const VALUTE: Record<string, string> = { '1': 'RON', '20': 'EUR', '19': 'USD', '50': 'HUF' };
const DAY = 86400000;
export const r2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
export const dnum = (iso?: string | null) => iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? Math.floor(Date.parse(iso.slice(0, 10) + 'T00:00:00Z') / DAY) : null;
export const diso = (d: number) => new Date(d * DAY).toISOString().slice(0, 10);
/** Monday of the week (the specification counts weeks from Monday). */
export const monday = (d: number) => d - ((new Date(d * DAY).getUTCDay() + 6) % 7);
export const normName = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
export const fold = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export type OpenRow = { key: string; src: string; dir: 'in' | 'out'; ccy: string; partener: string; doc: string; data: string | null; scad: string | null; rest: number; tipd: string; val: number };

/** One Senior due line → cash flow row. Supplier balances change sign so that a debt is positive. Null = outside the module (not 11/12 or unknown currency). */
export function seniorOpenRow(r: any): Omit<OpenRow, 'key'> | null {
  const ts = String(r?.ts ?? ''), ccy = VALUTE[String(r?.val)];
  const dir = ts.startsWith('11') ? 'in' : ts.startsWith('12') ? 'out' : null;
  if (!dir || !ccy) return null;
  const sign = dir === 'out' ? -1 : 1;
  return {
    src: (dir === 'in' ? 'clienti_' : 'furnizori_') + ccy.toLowerCase(), dir, ccy,
    partener: String(r.pn ?? '').trim(), doc: `${r.ser ?? ''} / ${r.nr ?? ''}`,
    data: r.dd || null, scad: r.sc || null, rest: r2(sign * Number(r.rest)), tipd: String(r.td ?? ''), val: r2(sign * Number(r.tot)),
  };
}

/** Key = source|document|partner; documents listed twice for a partner also carry due date and balance, as in the old data. */
export function withKeys(rows: Omit<OpenRow, 'key'>[]): OpenRow[] {
  const count = new Map<string, number>();
  for (const r of rows) { const b = `${r.src}|${r.doc}|${r.partener}`; count.set(b, (count.get(b) || 0) + 1); }
  return rows.map(r => { const b = `${r.src}|${r.doc}|${r.partener}`; return { ...r, key: count.get(b)! > 1 ? `${b}|${r.scad || ''}|${r.rest}` : b }; });
}

export type Mark = { at: string; source: 'lot' | 'manual'; lot?: string; amount: number | null; conf?: string | null };
/** Payment mark on an invoice (4.3); reads the names used by the old data too. Amount null = whole remaining balance. */
export function markOf(aj: any): Mark | null {
  if (!aj) return null;
  const at = aj.marcat_la || aj.achitat;
  if (at) return { at, source: aj.sursa_marcaj || (aj.lot ? 'lot' : 'manual'), lot: aj.lot, amount: aj.suma ?? null, conf: aj.conf || null };
  const parts: any[] = aj.achPart || [];
  if (!parts.length) return null;
  const last = parts[parts.length - 1], lot = parts.find(p => p.lot)?.lot;
  return { at: last.ts, source: lot ? 'lot' : 'manual', lot, amount: r2(parts.reduce((a, p) => a + (+p.amt || 0), 0)), conf: aj.conf || null };
}
/** 4.2: a payment marked after the balances were typed is not in the balance yet, so it is still subtracted this week. */
export const paidPending = (ts: string | null | undefined, soldTs?: string | null) => !!ts && !(soldTs && soldTs > ts);

export type Settings = { curs?: number; curs_usd?: number; curs_huf?: number; saptamani?: number; termene?: Record<string, number | string>; soldTs?: string; conturi?: any[]; estInc?: any; includeR?: boolean; praguri?: { verde?: number; galben?: number } };
export function rateOf(s: Settings, ccy: string) {
  return ccy === 'EUR' ? Number(s.curs) || 0 : ccy === 'USD' ? Number(s.curs_usd) || 0 : ccy === 'HUF' ? (Number(s.curs_huf) || 0) / 100 : 1;
}
export const soldTotal = (s: Settings) => (s.conturi || []).reduce((a, c) => a + (Number(c.sold) || 0) * rateOf(s, c.moneda), 0);
export const weekCount = (s: Settings) => Math.min(26, Math.max(4, Number(s.saptamani) || 12));

export type Col = 'R' | 'U' | number;
export function colOf(d: number | null, today: number, n: number): Col {
  if (d == null || d < monday(today)) return 'R';
  const i = Math.floor((monday(d) - monday(today)) / 7);
  return i >= n ? 'U' : i;
}

const term = (v: unknown) => v == null || v === '' || isNaN(Number(v)) ? null : Number(v);
/**
 * 4.1 — first rule that applies: moved by hand, partner's own term + invoice date, default term of the source, Senior due date.
 * The partner's term applies to suppliers, and to clients only when marked "force" (as the saved partner settings were built).
 * A pay-day rule then moves the date to the next allowed weekday (0 = Sunday … 6 = Saturday).
 */
export function dueOf(row: Pick<OpenRow, 'src' | 'dir' | 'data' | 'scad'>, aj: any, part: any, s: Settings): { due: number | null; how: 'mutat' | 'termen' | 'implicit' | 'senior' | 'regula' | 'lipsa' } {
  const to = aj?.to && aj.to !== 'R' ? dnum(aj.to) : null;
  if (to != null) return { due: to, how: 'mutat' };
  const dd = dnum(row.data), pt = row.dir === 'out' || part?.force ? term(part?.termen) : null, df = term(s.termene?.[row.src]), sc = dnum(row.scad);
  const base: { due: number | null; how: any } = pt != null && dd != null ? { due: dd + pt, how: 'termen' }
    : df != null && dd != null ? { due: dd + df, how: 'implicit' }
    : sc != null ? { due: sc, how: 'senior' } : { due: null, how: 'lipsa' };
  const zile: number[] = Array.isArray(part?.plata?.zile) ? part.plata.zile.map(Number) : [];
  const from = part?.plata?.baza === 'emitere' ? dd : base.due;
  if (zile.length && from != null) for (let k = 1; k <= 7; k++) if (zile.includes(new Date((from + k) * DAY).getUTCDay())) return { due: from + k, how: 'regula' };
  return base;
}

export type Item = OpenRow & { rem: number; ron: number; due: number | null; how: string; col: Col; paid?: string | null; partial?: boolean; moved?: boolean };
export type State = { rows: OpenRow[]; aj: Record<string, any>; part: Record<string, any>; setari: Settings; fixe?: any[]; esal?: any[] };

/** Open documents as they enter the cash flow: excluded and fully marked ones leave it; marks newer than the balances stay in the current week. */
export function invoiceItems(st: State, today: number): Item[] {
  const n = weekCount(st.setari), out: Item[] = [];
  for (const row of st.rows) {
    const aj = st.aj[row.key] || {}, part = st.part[normName(row.partener)];
    if (aj.exclus || part?.viaFix) continue;
    const { due, how } = dueOf(row, aj, part, st.setari), rate = rateOf(st.setari, row.ccy);
    const base = { ...row, due, how, moved: !!aj.to };
    const at = aj.marcat_la || aj.achitat, comp = Number(aj.platit) || 0;
    const partial = at && aj.suma != null ? [{ amt: Number(aj.suma), ts: at }] : !at ? (aj.achPart || []) : [];
    if (at && aj.suma == null) {
      const rem = r2(row.rest - comp);
      if (paidPending(at, st.setari.soldTs) && Math.abs(rem) > 0.005) out.push({ ...base, rem, ron: rem * rate, col: 0, paid: at });
      continue;
    }
    let marked = 0;
    for (const p of partial) { marked += +p.amt || 0; if (paidPending(p.ts, st.setari.soldTs)) out.push({ ...base, rem: r2(+p.amt), ron: (+p.amt) * rate, col: 0, paid: p.ts, partial: true }); }
    const rem = r2(row.rest - comp - marked);
    if (Math.abs(rem) <= 0.005) continue;
    out.push({ ...base, rem, ron: rem * rate, col: aj.to === 'R' ? 'R' : colOf(due, today, n) });
  }
  return out;
}

export type Occ = { f: any; date: number | null; orig: string; amt: number; ron: number; col: Col; paid?: string; moved?: boolean };
/** Fixed and one-off payments spread over the weeks shown (monthly, weekly or single). */
export function fixedOccurrences(fixe: any[], s: Settings, today: number): Occ[] {
  const n = weekCount(s), m0 = monday(today), end = m0 + 7 * n - 1, out: Occ[] = [];
  const colFor = (d: number): Col => d < m0 ? 'R' : colOf(Math.max(d, today), today, n);
  for (const f of fixe) {
    const rate = rateOf(s, f.moneda || 'RON'), ps: any[] = f.platiteSal || [];
    for (const x of ps) if (paidPending(x.ts, s.soldTs)) out.push({ f: { ...f, nume: `${f.nume}${x.numerar ? ' – plătit cash' : ' – trimis la bancă'}` }, date: dnum(f.data) ?? today, orig: 'ps:' + x.lot, amt: +x.amt, ron: +x.amt * rate, col: 0, paid: x.ts });
    const amt = r2((+f.suma || 0) - (+f.platit || 0) - ps.reduce((a, x) => a + (+x.amt || 0), 0));
    if (Math.abs(amt) < 0.5) continue;
    const ron = amt * rate, from = Math.max(m0, dnum(f.de_la) ?? 0), to = Math.min(end, dnum(f.pana_la) ?? end);
    const push = (d0: number) => {
      const orig = diso(d0), pt = f.platiteOcc?.[orig], mv = f.tip !== 'unic' ? f.mutari?.[orig] : null, d = mv ? dnum(mv)! : d0;
      if (pt) { if (paidPending(pt, s.soldTs)) out.push({ f, date: d, orig, amt, ron, col: 0, paid: pt }); return; }
      out.push({ f, date: d, orig, moved: !!mv, amt, ron, col: colFor(d) });
    };
    if (f.tip === 'unic') {
      const d = dnum(f.data); if (d == null) continue;
      if (f.achitat) { if (paidPending(f.achitatTs, s.soldTs)) out.push({ f, date: d, orig: diso(d), amt, ron, col: 0, paid: f.achitatTs }); continue; }
      if (d <= end) push(d);
    } else if (f.tip === 'saptamanal') {
      const wd = (+f.zi || 1) % 7;
      for (let d = from; d <= to; d++) if (new Date(d * DAY).getUTCDay() === wd) push(d);
    } else {
      const zi = +f.zi || 1, a = new Date(from * DAY); let y = a.getUTCFullYear(), m = a.getUTCMonth();
      for (let k = 0; k < 14; k++, m++) {
        const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), x = Math.floor(Date.UTC(y, m, Math.min(zi, dim)) / DAY);
        if (x > to) break; if (x >= from) push(x);
        if (m === 11) { m = -1; y++; }
      }
    }
  }
  return out;
}

export const DIVERSE = 'Plăți diverse';
const fixKey = (f: any) => f.categorie === DIVERSE ? 'div' : 'fx:' + (f.categorie || 'Altele');
/** Estimated collections of a week: the week's own figure, else the month's figure from settings. */
export function estWeek(s: Settings, weekStart: number) {
  const e = s.estInc || {}, k = diso(weekStart);
  if (e.sapt?.[k] != null && e.sapt[k] !== '') return Number(e.sapt[k]) || 0;
  return Number(e.luni?.[new Date((weekStart + 3) * DAY).getUTCMonth() + 1]) || 0;
}

export type Cell = { sum: number; items: any[] };
export type Flow = { cols: Col[]; weeks: { i: number; start: number; end: number }[]; rows: Record<string, Record<string, Cell>>; incKeys: string[]; outKeys: string[]; chain: Record<string, { start: number; inc: number; out: number; end: number }>; chainE: Record<string, { start: number; inc: number; out: number; end: number }>; items: Item[]; sold: number };
/** The weekly table: Restanțe, the weeks, Ulterior. "Sigur" counts issued invoices only; "estimat" lifts each future week's collections to the estimate. */
export function computeFlow(st: State, today: number): Flow {
  const s = st.setari, n = weekCount(s), m0 = monday(today);
  const weeks = Array.from({ length: n }, (_, i) => ({ i, start: m0 + 7 * i, end: m0 + 7 * i + 6 }));
  const cols: Col[] = ['R', ...weeks.map(w => w.i), 'U'], rows: Flow['rows'] = {};
  const add = (rk: string, c: Col, v: number, item: any) => { const x = ((rows[rk] ??= {})[String(c)] ??= { sum: 0, items: [] }); x.sum += v; x.items.push(item); };
  const items = invoiceItems(st, today);
  for (const i of items) add((i.dir === 'in' ? 'inc' : 'f') + i.ccy, i.col, i.ron, i);
  for (const o of fixedOccurrences(st.fixe || [], s, today)) add(fixKey(o.f), o.col, o.ron, o);
  for (const e of st.esal || []) {
    const paid = new Set<number>(e.platite || []), rate = rateOf(s, e.moneda || 'RON');
    for (const r of e.rate || []) {
      const d = dnum(r.d), ron = (+r.t || 0) * rate, ts = e.platiteTs?.[r.n];
      if (paid.has(r.n)) { if (paidPending(ts, s.soldTs)) add('es', 0, ron, { es: e, r, date: d, ron, paid: ts }); continue; }
      if (d == null || d > weeks[n - 1].end) continue;
      add('es', d < m0 ? 'R' : colOf(Math.max(d, today), today, n), ron, { es: e, r, date: d, ron });
    }
  }
  const incKeys = CCYS.map(c => 'inc' + c).filter(k => rows[k]);
  const outKeys = [...CCYS.map(c => 'f' + c), 'es', 'div', ...Object.keys(rows).filter(k => k.startsWith('fx:')).sort()].filter(k => rows[k]);
  const v = (rk: string, c: Col) => rows[rk]?.[String(c)]?.sum || 0;
  const sold = soldTotal(s), est = s.estInc || {}, withR = s.includeR !== false;
  const chain: Flow['chain'] = {}, chainE: Flow['chainE'] = {};
  let a = sold, b = sold;
  for (const c of cols) {
    const incAll = incKeys.reduce((t, k) => t + v(k, c), 0), out = outKeys.reduce((t, k) => t + v(k, c), 0);
    const inc = c === 'R' && !est.rInc ? 0 : incAll;
    const incE = est.on && typeof c === 'number' && c >= 1 ? Math.max(inc, estWeek(s, weeks[c].start)) : inc;
    const start = a, startE = b;
    if (c !== 'R' || withR) { a = start + inc - out; b = startE + incE - out; }
    chain[String(c)] = { start, inc, out, end: a }; chainE[String(c)] = { start: startE, inc: incE, out, end: b };
  }
  return { cols, weeks, rows, incKeys, outKeys, chain, chainE, items, sold };
}

/** 4.4 A — marked in the app, still open in Senior. Colour by age of the mark; thresholds assume statements are booked in Senior daily. */
export const RECON_DEFAULT = { verde: 2, galben: 5 };
export function reconColor(age: number, p = RECON_DEFAULT): 'verde' | 'galben' | 'rosu' {
  return age <= (p.verde ?? 2) ? 'verde' : age <= (p.galben ?? 5) ? 'galben' : 'rosu';
}
export function reconList(st: State, today: number) {
  const out: any[] = [];
  for (const row of st.rows) {
    const aj = st.aj[row.key], m = markOf(aj);
    if (!m || aj.exclus) continue;
    const day = dnum(String(m.at)), age = day == null ? 0 : Math.max(0, today - day);
    out.push({ key: row.key, dir: row.dir, ccy: row.ccy, partener: row.partener, doc: row.doc, day, age, source: m.source, lot: m.lot, conf: m.conf,
      amt: r2(m.amount ?? row.rest - (Number(aj.platit) || 0)), full: m.amount == null, color: reconColor(age, { ...RECON_DEFAULT, ...(st.setari.praguri || {}) }) });
  }
  return out.sort((a, b) => b.age - a.age || a.partener.localeCompare(b.partener, 'ro'));
}

/** 4.3 — a mark whose invoice Senior no longer lists is finished: the mark goes away by itself. Returns the patch per key (null = drop the row). */
export function staleMarks(aj: Record<string, any>, openKeys: Set<string>) {
  const out: { key: string; data: any | null }[] = [];
  for (const [key, v] of Object.entries(aj)) {
    if (openKeys.has(key) || !markOf(v)) continue;
    const { marcat_la: _a, achitat: _b, achPart: _c, sursa_marcaj: _d, suma: _e, lot: _f, conf: _g, ...rest } = v;
    out.push({ key, data: Object.keys(rest).length ? rest : null });
  }
  return out;
}

/** Default estimated collections per month, as used until now for Coral; editable in settings. */
export const EST_CORAL = { on: true, rInc: false, luni: { 1: 1100000, 2: 1250000, 3: 1250000, 4: 1250000, 5: 1250000, 6: 1000000, 7: 800000, 8: 800000, 9: 950000, 10: 950000, 11: 1000000, 12: 1000000 }, sapt: {} };

/** LRD is read with its own account from its own database; an answer from the Coral database means the server program is not set up for LRD. */
export function lrdDatabaseProblem(lrdDb: string, coralDb: string): string | null {
  const a = lrdDb.trim().toLowerCase(), b = coralDb.trim().toLowerCase();
  if (!a) return 'Serverul Senior nu a spus din ce bază citește pentru LRD.';
  if (a === b) return 'Programul de pe serverul Senior citește tot baza Coral: trebuie actualizat la versiunea 2.2 și completat cu datele bazei LRD (LRD_DB_NAME, LRD_DB_USER, LRD_DB_PASSWORD).';
  return null;
}
