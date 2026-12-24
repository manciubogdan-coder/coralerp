// Reading the files the cash flow still accepts: partner details (IBAN, CUI, term) and payment schedules. Pure: rows in, records out.
const DAY = 86400000;
const iso = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 ? t.toISOString().slice(0, 10) : null; };
const head = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Amount as typed in Romania (1.234,56) or plain (1234.56). */
export function parseRo(v: unknown): number {
  if (typeof v === 'number') return v;
  const t = String(v ?? '').trim().replace(/\s/g, '');
  if (!t) return NaN;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) || /^-?\d+,\d+$/.test(t)) return parseFloat(t.replace(/\./g, '').replace(',', '.'));
  return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN;
}
/** Day from a sheet cell: a spreadsheet day number, 2026-12-25 or 25.12.2026. */
export function parseDay(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date((Math.round(v) - 25569) * DAY).toISOString().slice(0, 10) : null;
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/.exec(s);
  return m ? iso(+m[3] < 100 ? +m[3] + 2000 : +m[3], +m[2], +m[1]) : null;
}

function headerRow(aoa: any[][], need: (h: string[]) => boolean) {
  for (let r = 0; r < Math.min(30, aoa.length); r++) { const h = (aoa[r] || []).map(head); if (need(h)) return { r, h }; }
  return null;
}
export type PartnerLine = { nume: string; iban?: string; cui?: string; termen?: number; tip?: string };
/** Partner sheet: a Partener/Furnizor column and at least one of IBAN, CUI, termen. Null when the columns are not there. */
export function partnerLines(aoa: any[][]): PartnerLine[] | null {
  const col = (h: string[], re: RegExp) => h.findIndex(v => re.test(v));
  const P = /^(partener|furnizor|denumire|nume)/, found = headerRow(aoa, h => col(h, P) >= 0 && (col(h, /^iban/) >= 0 || col(h, /^(cui|cif|cod fiscal)/) >= 0 || col(h, /^termen/) >= 0));
  if (!found) return null;
  const c = { p: col(found.h, P), iban: col(found.h, /^iban/), cui: col(found.h, /^(cui|cif|cod fiscal)/), termen: col(found.h, /^termen/), tip: col(found.h, /^(tip|categorie)/) };
  const out: PartnerLine[] = [];
  for (const row of aoa.slice(found.r + 1)) {
    const nume = String(row?.[c.p] ?? '').trim().replace(/\s+/g, ' ');
    if (!nume) continue;
    const x: PartnerLine = { nume }, t = c.termen >= 0 ? parseRo(row[c.termen]) : NaN;
    if (c.iban >= 0 && row[c.iban]) x.iban = String(row[c.iban]).replace(/\s/g, '').toUpperCase();
    if (c.cui >= 0 && row[c.cui]) x.cui = String(row[c.cui]).trim();
    if (!isNaN(t) && t >= 0 && t <= 365) x.termen = Math.round(t);
    if (c.tip >= 0 && row[c.tip]) x.tip = String(row[c.tip]).trim();
    if (Object.keys(x).length > 1) out.push(x);
  }
  return out;
}

export type Rate = { n: number; d: string; t: number; det: [string, string, number][] };
export type Schedule = { rate: Rate[]; nr: string; data: string };
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Schedule sheet: columns Termen plată (or Data / Scadență) and Total (or Sumă / Valoare); optional Obligație and Cont, one row per obligation. */
export function scheduleFromSheet(aoa: any[][]): Schedule | null {
  const found = headerRow(aoa, h => h.some(v => /^(termen|data|scadenta)/.test(v)) && h.some(v => /^(total|suma|valoare|rata)/.test(v)));
  if (!found) return null;
  const f = (re: RegExp) => found.h.findIndex(v => re.test(v)), c = { d: f(/^(termen|data|scadenta)/), t: f(/^(total|suma|valoare)/), o: f(/^(obligati|impozit|denumire)/), k: f(/^cont/) };
  if (c.d < 0 || c.t < 0) return null;
  const by = new Map<string, Rate>();
  for (const r of aoa.slice(found.r + 1)) {
    const d = parseDay(r?.[c.d]), t = parseRo(r?.[c.t]);
    if (!d || isNaN(t) || !t) continue;
    const x = by.get(d) || { n: 0, d, t: 0, det: [] };
    x.t += t;
    if (c.o >= 0 && r[c.o]) x.det.push([String(r[c.o]).trim(), c.k >= 0 && r[c.k] ? String(r[c.k]).trim() : '', t]);
    by.set(d, x);
  }
  return { rate: [...by.values()].sort((a, b) => a.d.localeCompare(b.d)).map((r, i) => ({ ...r, n: i + 1, t: r2(r.t) })), nr: '', data: '' };
}
/** Text lines of an ANAF rescheduling decision: the summary schedule, with the split per tax when the document has it. */
export function scheduleFromLines(lines: string[]): Schedule {
  const syn = new Map<number, Rate>(), det = new Map<string, [string, string, number][]>();
  let mode: 'syn' | 'tax' | null = null, tax = '', cont = '', nr = '', data = '';
  for (const l of lines) {
    let m: RegExpExecArray | null;
    if (!nr && (m = /Decizi[ae].*?nr\.?\s*(\d+)\s*(?:\/|din data de)\s*(\d{2}\.\d{2}\.\d{4})/i.exec(l))) { nr = m[1]; data = m[2]; }
    if (/GRAFIC SINTETIC/i.test(l)) { mode = 'syn'; continue; }
    if ((m = /IMPOZIT:\s*\d*\s*-?\s*(.+)$/i.exec(l))) { mode = 'tax'; tax = m[1].trim(); cont = ''; continue; }
    if ((m = /Contul in care se pl[aă]te[sș]te:\s*(\S+)/i.exec(l))) { cont = m[1]; continue; }
    if ((m = /^(\d{1,3})\s+(\d{2})\.(\d{2})\.(\d{4})\s+(-?[\d.,]+)/.exec(l))) {
      const n = +m[1], d = `${m[4]}-${m[3]}-${m[2]}`, t = parseRo(m[5]);
      if (isNaN(t)) continue;
      if (mode === 'tax' && tax) { if (t) det.set(d, [...(det.get(d) || []), [tax, cont, t]]); } else syn.set(n, { n, d, t, det: [] });
    }
  }
  let rate = [...syn.values()].sort((a, b) => a.n - b.n);
  if (!rate.length) rate = [...det.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, x], i) => ({ n: i + 1, d, t: r2(x.reduce((s, y) => s + y[2], 0)), det: [] }));
  for (const r of rate) r.det = det.get(r.d) || [];
  return { rate, nr, data: data ? data.split('.').reverse().join('-') : '' };
}
/** Equal monthly instalments; the last one takes the rounding difference so the total stays exact. */
export function equalRates(total: number, count: number, first: string, lastDay = false): Rate[] {
  const [y, m, d] = first.split('-').map(Number), each = r2(total / count), out: Rate[] = [];
  for (let i = 0; i < count; i++) {
    const end = new Date(Date.UTC(y, m + i, 0)).getUTCDate(), day = lastDay ? end : Math.min(d, end);
    out.push({ n: i + 1, d: new Date(Date.UTC(y, m - 1 + i, day)).toISOString().slice(0, 10), t: i === count - 1 ? r2(total - each * (count - 1)) : each, det: [] });
  }
  return out;
}
