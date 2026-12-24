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

export type Settings = { curs?: number; curs_usd?: number; curs_huf?: number; saptamani?: number; termene?: Record<string, number | string>; soldTs?: string; conturi?: any[]; estInc?: any; includeR?: boolean; marja?: number | string | null; prag?: number | string; praguri?: { verde?: number; galben?: number } };
export function rateOf(s: Settings, ccy: string) {
  return ccy === 'EUR' ? Number(s.curs) || 0 : ccy === 'USD' ? Number(s.curs_usd) || 0 : ccy === 'HUF' ? (Number(s.curs_huf) || 0) / 100 : 1;
}
/** Exchange margin (percent in settings, 2% when not set): payments are counted dearer, collections and bank balances cheaper. */
export const marja = (s: Settings) => s.marja == null || s.marja === '' ? 0.02 : Number(s.marja) / 100;
export const rateFor = (s: Settings, ccy: string, dir: 'in' | 'out') => ccy === 'RON' ? 1 : rateOf(s, ccy) * (dir === 'out' ? 1 + marja(s) : 1 - marja(s));
export const soldTotal = (s: Settings) => (s.conturi || []).reduce((a, c) => a + (Number(c.sold) || 0) * rateFor(s, c.moneda, 'in'), 0);
export const soldSet = (s: Settings) => (s.conturi || []).some(c => c.sold != null && c.sold !== '');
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

const PAYDOC = /^(EC|IN|DIN|DPN|EXT|OP|OPI|CH|PN|ORD|CEC|BO|AV)/i;
/** A negative balance is an unallocated payment (advance) when its Senior type is a payment document, else a credit note. */
export const docKind = (i: { rem: number; tipd?: string }): 'factura' | 'avans' | 'storno' => i.rem < 0 ? (PAYDOC.test(i.tipd || '') ? 'avans' : 'storno') : 'factura';
const CRIT_RE: [RegExp, string][] = [[/LEASING|LEASE\b|PORSCHE|IMPULS/i, 'Leasing'], [/\bENEL\b|\bE\.?ON\b|ELECTRICA|ENGIE|HIDROELECTRICA|PPC|DELGAZ|DISTRIGAZ|COMPANIA DE APA|APAVITAL|APA NOVA|AQUATIM|SALUBR|RER |BRANTNER|DIGI|RCS|ORANGE|VODAFONE|TELEKOM|PREMIER ENERGY|CEZ|CET |TERMO|GAZ|ENERG/i, 'Utilități']];
/** Utilities and leasing must not be late: marked on the partner (critic), else recognised by name. */
export function critOf(part: Record<string, any>, name: string): string {
  const p = part[normName(name)];
  if (p?.critic) return p.critic === 'nu' ? '' : p.critic;
  for (const [re, l] of CRIT_RE) if (re.test(String(name || ''))) return l;
  return '';
}
export const critCat = (c: string) => /Leasing|Utilit/i.test(c || '');
const hasPayRule = (part: any) => Array.isArray(part?.plata?.zile) && part.plata.zile.length > 0;

/** Pending local compensations shrink as Senior's balance moves toward zero.
 * Legacy/bank amounts without a baseline remain fully deductible. */
export function pendingAdjustment(rest: number, aj: any): number {
  const total = Number(aj?.platit) || 0;
  const entries = (Array.isArray(aj?.compEntries) ? aj.compEntries : []).filter((e: any) => Number.isFinite(e.rest) && Number.isFinite(e.amount));
  let nominal = 0, pending = 0;
  for (const e of entries) {
    nominal += e.amount;
    const reduction = Math.sign(rest) === Math.sign(e.rest) || rest === 0 ? Math.max(0, Math.abs(e.rest) - Math.abs(rest)) : 0;
    const done = Math.min(Math.abs(e.amount), reduction);
    pending += e.amount - Math.sign(e.amount) * done;
  }
  return r2(total - nominal + pending);
}

export type Item = OpenRow & { ruleR?: boolean; rem: number; ron: number; due: number | null; how: string; col: Col; paid?: string | null; partial?: boolean; moved?: boolean };
export type State = { rows: OpenRow[]; aj: Record<string, any>; part: Record<string, any>; setari: Settings; fixe?: any[]; esal?: any[]; jurnal?: any[] };

/** Open documents as they enter the cash flow: excluded and fully marked ones leave it; marks newer than the balances stay in the current week. */
export function invoiceItems(st: State, today: number): Item[] {
  const n = weekCount(st.setari), out: Item[] = [];
  for (const row of st.rows) {
    const aj = st.aj[row.key] || {}, part = st.part[normName(row.partener)];
    if (aj.exclus || part?.viaFix) continue;
    const { due, how } = dueOf(row, aj, part, st.setari), rate = rateFor(st.setari, row.ccy, row.dir);
    const base = { ...row, due, how, moved: !!aj.to };
    const at = aj.marcat_la || aj.achitat, comp = pendingAdjustment(row.rest, aj);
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
    // An overdue client invoice of a partner with fixed pay days is expected this week, not lost among arrears.
    const col = colOf(due, today, n), ruleR = row.dir === 'in' && !aj.to && col === 'R' && hasPayRule(part);
    out.push({ ...base, rem, ron: rem * rate, col: aj.to === 'R' ? 'R' : ruleR ? 0 : col, ruleR });
  }
  return out;
}

export type Occ = { f: any; date: number | null; orig: string; amt: number; ron: number; col: Col; paid?: string; moved?: boolean };
/** Fixed and one-off payments spread over the weeks shown (monthly, weekly or single). */
export function fixedOccurrences(fixe: any[], s: Settings, today: number): Occ[] {
  const n = weekCount(s), m0 = monday(today), end = m0 + 7 * n - 1, out: Occ[] = [];
  const colFor = (d: number): Col => d < m0 ? 'R' : colOf(Math.max(d, today), today, n);
  for (const f of fixe) {
    const rate = rateFor(s, f.moneda || 'RON', 'out'), ps: any[] = f.platiteSal || [];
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

export const CATEG = ['Salarii', 'Rețineri salariale', 'Bonuri de masă', 'Contribuții salariale', 'ANAF eșalonare', 'ANAF curente', 'Bancă (rate și dobânzi)', 'Leasing', 'Grup', 'Utilități', 'Altele'];
export type Cell = { sum: number; items: any[]; pend?: number };
export type Chain = { start: number; inc: number; incAll: number; out: number; net: number; end: number };
export type Flow = { cols: Col[]; weeks: { i: number; start: number; end: number }[]; rows: Record<string, Record<string, Cell>>; incKeys: string[]; outKeys: string[]; fxCats: string[]; chain: Record<string, Chain>; chainE: Record<string, Chain>; estAdd: Record<string, number>; items: Item[]; sold: number };
/**
 * The weekly table: Restanțe, the weeks, Ulterior. "Sigur" counts issued invoices only; "estimat" lifts each future week's collections to the estimate.
 * Column "A" of a row = what was already paid/collected this week: marks still waiting for the bank balance (`pend`, also inside week 0) and the settled ones.
 */
export function computeFlow(st: State, today: number): Flow {
  const s = st.setari, n = weekCount(s), m0 = monday(today), w0 = diso(m0);
  const weeks = Array.from({ length: n }, (_, i) => ({ i, start: m0 + 7 * i, end: m0 + 7 * i + 6 }));
  const cols: Col[] = ['R', ...weeks.map(w => w.i), 'U'], rows: Flow['rows'] = {};
  const add = (rk: string, c: Col, v: number, item: any) => { const x = ((rows[rk] ??= {})[String(c)] ??= { sum: 0, items: [] }); x.sum += v; x.items.push(item); };
  const items = invoiceItems(st, today);
  for (const i of items) add((i.dir === 'in' ? 'inc' : 'f') + i.ccy, i.col, i.ron, i);
  for (const o of fixedOccurrences(st.fixe || [], s, today)) add(fixKey(o.f), o.col, o.ron, o);
  const done = (ts: any) => !!ts && String(ts).slice(0, 10) >= w0 && !paidPending(ts, s.soldTs);
  for (const e of st.esal || []) {
    const paid = new Set<number>(e.platite || []), rate = rateFor(s, e.moneda || 'RON', 'out');
    for (const r of e.rate || []) {
      const d = dnum(r.d), ron = (+r.t || 0) * rate, ts = e.platiteTs?.[r.n];
      if (paid.has(r.n)) { if (paidPending(ts, s.soldTs)) add('es', 0, ron, { es: e, r, date: d, ron, paid: ts }); continue; }
      if (d == null || d > weeks[n - 1].end) continue;
      add('es', d < m0 ? 'R' : colOf(Math.max(d, today), today, n), ron, { es: e, r, date: d, ron });
    }
  }
  for (const rk of Object.keys(rows)) {
    const pi = (rows[rk]['0']?.items || []).filter(i => i.paid);
    if (pi.length) { const sum = pi.reduce((a, i) => a + (+i.ron || 0), 0); rows[rk].A = { sum, items: [...pi], pend: sum }; }
  }
  const addA = (rk: string, v: number, item: any) => { const x = ((rows[rk] ??= {}).A ??= { sum: 0, items: [], pend: 0 }); x.sum += v; x.items.push(item); };
  const seen = new Set<string>();
  for (const row of st.rows) {
    const aj = st.aj[row.key];
    if (!aj || aj.exclus) continue;
    const at = aj.marcat_la || aj.achitat, rate = rateFor(s, row.ccy, row.dir), rk = (row.dir === 'in' ? 'inc' : 'f') + row.ccy, base = { ...row, due: null, how: '', col: 'A', info: true };
    if (at && aj.suma == null) { if (done(at)) { const rem = r2(row.rest - pendingAdjustment(row.rest, aj)); addA(rk, rem * rate, { ...base, rem, ron: rem * rate, paid: at }); seen.add(row.key); } continue; }
    for (const p of at ? [{ amt: aj.suma, ts: at }] : aj.achPart || []) if (done(p.ts)) { addA(rk, (+p.amt) * rate, { ...base, rem: r2(+p.amt), ron: (+p.amt) * rate, paid: p.ts, partial: true }); seen.add(row.key); }
  }
  // Marked here and since closed by Senior: still part of what was paid this week.
  for (const j of st.jurnal || []) {
    if (j.amt == null || seen.has(j.key) || String(j.paid).slice(0, 10) < w0) continue;
    const rate = rateFor(s, j.ccy, j.dir), ron = (+j.amt) * rate;
    addA((j.dir === 'in' ? 'inc' : 'f') + j.ccy, ron, { key: 'jurnal|' + j.key, dir: j.dir, ccy: j.ccy, partener: j.partener, doc: j.doc, rem: +j.amt, ron, paid: j.paid, info: true, closed: true });
  }
  for (const f of st.fixe || []) {
    const rate = rateFor(s, f.moneda || 'RON', 'out'), amt = (+f.suma || 0) - (+f.platit || 0), rk = fixKey(f);
    for (const x of f.platiteSal || []) if (done(x.ts)) addA(rk, +x.amt * rate, { f: { ...f, nume: `${f.nume}${x.numerar ? ' – plătit cash' : ' – trimis la bancă'}` }, date: dnum(f.data), orig: 'ps:' + x.lot, amt: +x.amt, ron: +x.amt * rate, paid: x.ts, info: true });
    if (f.tip === 'unic') { if (f.achitat && done(f.achitatTs)) addA(rk, amt * rate, { f, date: dnum(f.data), orig: f.data, amt, ron: amt * rate, paid: f.achitatTs, info: true }); }
    else for (const [orig, ts] of Object.entries(f.platiteOcc || {})) if (done(ts)) addA(rk, amt * rate, { f, date: dnum(orig), orig, amt, ron: amt * rate, paid: ts, info: true });
  }
  for (const e of st.esal || []) for (const r of e.rate || []) {
    const ts = e.platiteTs?.[r.n], ron = (+r.t || 0) * rateFor(s, e.moneda || 'RON', 'out');
    if ((e.platite || []).includes(r.n) && done(ts)) addA('es', ron, { es: e, r, date: dnum(r.d), ron, paid: ts, info: true });
  }
  for (const i of items) if (i.dir === 'out' && critOf(st.part, i.partener)) add('crit', i.col, i.ron, i);
  const fxCats = [...CATEG.filter(c => rows['fx:' + c]), ...Object.keys(rows).filter(k => k.startsWith('fx:') && k !== 'fx:*' && !CATEG.includes(k.slice(3))).map(k => k.slice(3)).sort()];
  const incKeys = CCYS.map(c => 'inc' + c), outKeys = [...CCYS.map(c => 'f' + c), 'es', 'div', ...fxCats.map(c => 'fx:' + c)];
  const agg: Record<string, Cell> = {};
  for (const k of fxCats) for (const [c, src] of Object.entries(rows['fx:' + k])) {
    if (c === 'A') continue;
    const its = src.items.filter(i => !i.paid);
    if (!its.length) continue;
    const x = (agg[c] ??= { sum: 0, items: [] }); x.sum += its.reduce((a, i) => a + (+i.ron || 0), 0); x.items.push(...its);
  }
  if (Object.keys(agg).length) rows['fx:*'] = agg;
  const v = (rk: string, c: Col) => rows[rk]?.[String(c)]?.sum || 0;
  const sold = soldTotal(s), est = s.estInc || {}, withR = s.includeR !== false;
  const chain: Flow['chain'] = {}, chainE: Flow['chainE'] = {}, estAdd: Record<string, number> = {};
  let a = sold, b = sold;
  for (const c of cols) {
    const incAll = incKeys.reduce((t, k) => t + v(k, c), 0), out = outKeys.reduce((t, k) => t + v(k, c), 0);
    const inc = c === 'R' && !est.rInc ? 0 : incAll;
    let incE = inc;
    if (est.on && typeof c === 'number' && c >= 1) { const e = estWeek(s, weeks[c].start); estAdd[String(c)] = Math.max(0, e - inc); incE = Math.max(inc, e); }
    const start = a, startE = b;
    if (c !== 'R' || withR) { a = start + inc - out; b = startE + incE - out; }
    chain[String(c)] = { start, inc, incAll, out, net: inc - out, end: a }; chainE[String(c)] = { start: startE, inc: incE, incAll, out, net: incE - out, end: b };
  }
  return { cols, weeks, rows, incKeys, outKeys, fxCats, chain, chainE, estAdd, items, sold };
}

/** The figures of the five tiles above the weekly table. */
export function flowKpis(flow: Flow, st: State) {
  const s = st.setari, prag = Number(s.prag) || 0, last = flow.weeks[flow.weeks.length - 1].end, skipR = s.includeR === false;
  let run = flow.sold, aMin = Infinity, aCol: Col | null = null;
  for (const c of flow.cols) { if (c === 'U') continue; run += flow.chain[String(c)].net; if (run < aMin) { aMin = run; aCol = c; } }
  let esRest = 0;
  for (const e of st.esal || []) { const paid = new Set<number>(e.platite || []); for (const r of e.rate || []) if (!paid.has(r.n) && (dnum(r.d) ?? 0) > last) esRest += (+r.t || 0) * rateFor(s, e.moneda || 'RON', 'out'); }
  let firstLow: Col | null = null, firstLowE: Col | null = null, minE = Infinity;
  for (const c of flow.cols) {
    if (c === 'R' && skipR) continue;
    if (firstLow == null && flow.chain[String(c)].end < prag) firstLow = c;
    if (c === 'U') continue;
    const e = flow.chainE[String(c)].end; if (e < minE) minE = e; if (firstLowE == null && e < prag) firstLowE = c;
  }
  const at = (keys: string[], c: string) => keys.reduce((t, k) => t + (flow.rows[k]?.[c]?.sum || 0), 0);
  let paidCount = 0;
  for (const r of Object.values(flow.rows)) for (const [c, cell] of Object.entries(r)) if (c !== 'A') paidCount += cell.items.filter(i => i.paid).length;
  return { prag, lipsa: Math.max(0, -aMin), aCol, esRest, lipsaEs: Math.max(0, -Math.min(aMin, run - esRest)), lipsaAzi: Math.max(0, -(flow.sold + flow.chain.R.net)),
    firstLow, firstLowE, minE, rPay: at(flow.outKeys, 'R'), rInc: at(flow.incKeys, 'R'), critR: flow.rows.crit?.R?.sum || 0, crit0: flow.rows.crit?.['0']?.sum || 0, paidCount,
    excluded: st.rows.filter(r => st.aj[r.key]?.exclus || st.part[normName(r.partener)]?.viaFix).length };
}

/** Money left for suppliers this week: balance + expected collections − fixed/instalments/other (arrears included) − what is already sent to the bank. */
export function planCash(flow: Flow) {
  const v = (rk: string, c: string) => flow.rows[rk]?.[c]?.sum || 0, sup = CCYS.map(c => 'f' + c);
  const other = flow.outKeys.filter(k => !sup.includes(k)).reduce((a, k) => a + v(k, '0') + v(k, 'R'), 0);
  const week = sup.flatMap(k => flow.rows[k]?.['0']?.items || []);
  const sent = week.filter(i => i.paid).reduce((a, i) => a + i.ron, 0), due = week.filter(i => !i.paid).reduce((a, i) => a + i.ron, 0);
  return { sold: flow.sold, inc: flow.chain['0'].inc, other, sent, disp: flow.sold + flow.chain['0'].inc - other - sent, due, rest: sup.reduce((a, k) => a + v(k, 'R'), 0) };
}
/** Working days offered for a planned payment: from today, at most six, within two weeks. */
export function planDays(today: number) {
  const m = monday(today), out: number[] = [];
  for (let d = today; d <= m + 13 && out.length < 6; d++) if (((new Date(d * DAY).getUTCDay() + 6) % 7) < 5) out.push(d);
  return out;
}
/** Planned supplier payments still open in Senior; a planned amount never exceeds what is left to pay. */
export function planItems(flow: Flow, plan: Record<string, any>, today: number) {
  const open = new Map(flow.items.filter(i => i.dir === 'out' && !i.paid && i.rem > 0).map(i => [i.key, i])), def = diso(planDays(today)[0] ?? today);
  return Object.entries(plan?.main?.items || {}).flatMap(([k, v]: [string, any]) => { const i = open.get(k); return i ? [{ ...i, amt: Math.min(Number(v.amt) || i.rem, i.rem), zi: v.zi || def }] : []; });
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
      amt: r2(m.amount ?? row.rest - pendingAdjustment(row.rest, aj)), full: m.amount == null, color: reconColor(age, { ...RECON_DEFAULT, ...(st.setari.praguri || {}) }) });
  }
  return out.sort((a, b) => b.age - a.age || a.partener.localeCompare(b.partener, 'ro'));
}

/** 4.3 — a mark whose invoice Senior no longer lists is finished: the mark goes away by itself. Returns the patch per key (null = drop the row). */
export function staleMarks(aj: Record<string, any>, openKeys: Set<string>) {
  const out: { key: string; data: any | null }[] = [];
  for (const [key, v] of Object.entries(aj)) {
    if (openKeys.has(key) || !markOf(v)) continue;
    const { marcat_la: _a, achitat: _b, achPart: _c, sursa_marcaj: _d, suma: _e, lot: _f, conf: _g, restM: _h, ...rest } = v;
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

/** IBAN check: country, two digits, 10–30 characters, remainder 1 modulo 97. */
export const cleanIban = (s: unknown) => String(s ?? '').replace(/\s/g, '').toUpperCase();
export function ibanOk(iban: unknown) {
  const s = cleanIban(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  let m = 0;
  for (const ch of (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55))) m = (m * 10 + Number(ch)) % 97;
  return m === 1;
}

/** Open balance per document (source|document|partner) at one complete Senior read: [balance, invoice date, due date]. */
export type Snapshot = { at: string; rows: Record<string, [number, string | null, string | null]> };
export function snapshotOf(rows: OpenRow[], at: string): Snapshot {
  const m: Snapshot['rows'] = {};
  for (const r of rows.slice().sort((a, b) => a.key < b.key ? -1 : 1)) {
    const k = `${r.src}|${r.doc}|${r.partener}`, x = m[k];
    m[k] = x ? [r2(x[0] + r.rest), x[1], x[2] && r.scad ? (x[2] < r.scad ? x[2] : r.scad) : x[2] || r.scad] : [r.rest, r.data, r.scad];
  }
  return { at, rows: m };
}
export type Closed = { src: string; partener: string; doc: string; data: string | null; scad: string | null; amt: number; rest: number };
/** Invoices that left Senior's open list, or whose balance went down, between two complete reads. Credit notes and advances are not payments. */
export function closedSince(prev: Snapshot, now: Snapshot): Closed[] {
  const out: Closed[] = [];
  for (const [k, [was, data, scad]] of Object.entries(prev.rows)) {
    const rest = now.rows[k]?.[0] ?? 0;
    if (was <= 0 || rest < 0 || rest > was - 0.005) continue;
    const [src, doc, ...p] = k.split('|');
    out.push({ src, doc, partener: p.join('|'), data, scad, amt: r2(was - rest), rest: r2(rest) });
  }
  return out;
}
/** A large wave of closures needs confirmation by a second complete read. */
export const plausibleClose = (prev: Snapshot, closed: Closed[]) => closed.filter(c => c.rest === 0).length <= Math.max(50, Object.keys(prev.rows).length * 0.3);

/** A rejected large change must not freeze history forever; a subsequent agreeing read confirms it. */
export function confirmedHistoryRead(prev: Snapshot, next: Snapshot, candidate?: Snapshot | null) {
  if (plausibleClose(prev, closedSince(prev, next))) return true;
  return !!candidate?.rows && Object.keys(candidate.rows).length > 0 &&
    plausibleClose(candidate, closedSince(candidate, next));
}

export type HistItem = { dir: 'in' | 'out'; ccy: string; partener: string; doc: string; data: string | null; scad: string | null; amt: number; partial: boolean; ron: number; day: string };
/** The day a payment detected at a read most likely happened: a weekend or Monday-morning read belongs to the last working day. */
export function detectedDay(at: string, from?: string | null) {
  const local = new Date(new Date(at).toLocaleString('en-US', { timeZone: 'Europe/Bucharest' }));
  let d = Math.floor(Date.UTC(local.getFullYear(), local.getMonth(), local.getDate()) / DAY);
  const w = local.getDay();
  if (w === 6) d -= 1; else if (w === 0) d -= 2; else if (w === 1 && local.getHours() < 14) d -= 3;
  const f = dnum(from || null);
  return diso(f != null && d < f ? f : d);
}
/** History documents (the old per-file lists and the ones recorded at each Senior read) as one list of paid and collected invoices. */
export function historyItems(docs: any[], st: Pick<State, 'aj' | 'part' | 'setari'>, lots: any[] = []): HistItem[] {
  const lotAt = new Map<string, string>();
  for (const l of lots) for (const it of l.items || []) if (it.key && l.creat) lotAt.set(it.key, l.creat);
  const out: HistItem[] = [];
  for (const d of docs) {
    const day0 = detectedDay(d.importat, d.deLa);
    for (const r of d.items || []) {
      const old = Array.isArray(r), src = old ? d.sursa : r.src, partener = old ? r[0] : r.partener, doc = old ? r[1] : r.doc, key = `${src}|${doc}|${partener}`;
      if (st.aj[key]?.exclus || st.part[normName(partener)]?.viaFix) continue;
      const dir = String(src).startsWith('clienti') ? 'in' : 'out', ccy = String(src).split('_')[1]?.toUpperCase() || 'RON', amt = Number(old ? r[4] : r.amt) || 0;
      const ts = old ? markOf(st.aj[key])?.at || r[6] || lotAt.get(key) : r.paid;
      out.push({ dir, ccy, partener, doc, data: old ? r[2] : r.data, scad: old ? r[3] : r.scad, amt, partial: !!(old ? r[5] : r.rest),
        ron: old ? (ccy === 'EUR' && d.curs ? amt * d.curs : amt * rateFor(st.setari, ccy, dir)) : Number(r.ron) || 0, day: ts ? String(ts).slice(0, 10) : day0 });
    }
  }
  return out;
}
