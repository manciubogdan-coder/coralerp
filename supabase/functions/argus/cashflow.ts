// Cash flow module (admin only): Senior is read live, the app keeps only what Senior does not hold (Cloud `cashflow_docs`).
import { z } from 'npm:zod@3.25.76';
import { bucharestDay, fetchAll } from '../_shared/appData.ts';
import { seniorLive, seniorSqlAll } from '../_shared/senior.ts';
import { closedSince, EST_CORAL, historyItems, lrdDatabaseProblem, markOf, confirmedHistoryRead, rateFor, snapshotOf, normName, seniorOpenRow, soldTotal, staleMarks, withKeys } from '../_shared/cashflowRules.ts';

const firma = z.enum(['coral', 'lrd']);
/** Each company has its own Senior database on the same server, read with its own account: the request names the company and the program on the server picks the connection. */
const DB = 'dbo.';
const dbName = async (cloud: any, f?: string) => String((await seniorLive(cloud, 'sql', { sql: 'SELECT DB_NAME() db', ...(f ? { firma: f } : {}) }, 40000))?.[0]?.db ?? '');
const READ = ['setari', 'ajustari', 'parteneri', 'fixe', 'esalonari', 'plan', 'loturi', 'jurnal', 'stat', 'compensari'];
const WRITE = ['setari', 'ajustari', 'parteneri', 'fixe', 'esalonari', 'plan', 'loturi', 'compensari'];
const stateSchema = z.object({ firma });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const statementsSchema = z.object({ firma, from: day, to: day }).refine(p => p.from <= p.to && (Date.parse(p.to) - Date.parse(p.from)) / 86400000 <= 92, 'Alege o perioadă de cel mult 3 luni.');
const VALUTE: Record<string, string> = { '1': 'RON', '20': 'EUR', '19': 'USD', '50': 'HUF' };
const compact = (d: string, plus = 0) => new Date(Date.parse(d + 'T00:00:00Z') + plus * 86400000).toISOString().slice(0, 10).replaceAll('-', '');
/** Bank and cash movements as booked in Senior's treasury (statements, cash receipts, bank operations), one row per document. */
const statementsSql = (from: string, to: string) => `SELECT z.C_H_Note_Contabile_Trezorerie_Id id, CONVERT(char(10),h.Data,120) d, t.Cod td, t.Descriere tdn, z.Is_IN io, z.Banci_Conturi_Id bid,
  b.Cont cont, b.Descriere cd, k.Denumire banca, b.Valuta_Id bval, h.Valuta_Id val, CAST(h.Valoare_Valuta AS decimal(18,2)) v, CAST(h.Valoare_ROL AS decimal(18,2)) ron,
  h.Serie_Document_Primar ser, h.Numar_Document_Primar nr, h.Descriere ds, CAST(z.Comision AS decimal(18,2)) com, x.pn
  FROM ${DB}C_H_Note_Contabile_Trezorerie z JOIN ${DB}C_H_Note_Contabile h ON h.H_Id=z.H_Id LEFT JOIN ${DB}C_Tipuri_Document t ON t.Tip_Document_Id=h.Tip_Document_Id
  LEFT JOIN ${DB}D_Banci_Conturi_Bancare b ON b.Banci_Conturi_Bancare_Id=z.Banci_Conturi_Id LEFT JOIN ${DB}D_Banci k ON k.Banca_Id=b.Banca_Id
  OUTER APPLY (SELECT TOP 1 LTRIM(RTRIM(COALESCE(NULLIF(p.Partener_Central,''),p.Partener_Denumire))) pn FROM ${DB}C_H_Note_Contabile_Parteneri p WHERE p.H_Id=h.H_Id) x
  WHERE h.Anulat=0 AND h.Data>='${compact(from)}' AND h.Data<'${compact(to, 1)}'`;
async function proveLrd(cloud: any) {
  // An older program on the server ignores the company and would answer from the Coral database: prove the database first.
  const [own, coral] = await Promise.all([dbName(cloud, 'lrd'), dbName(cloud)]);
  const problem = lrdDatabaseProblem(own, coral);
  if (problem) throw new Error(problem);
}

export async function cashflowStatements(c: any, input: unknown) {
  const p = statementsSchema.parse(input), lrd = p.firma === 'lrd';
  try {
    if (lrd) await proveLrd(c.cloud);
    const raw = await seniorSqlAll(c.cloud, statementsSql(p.from, p.to), 'z.C_H_Note_Contabile_Trezorerie_Id', 55000, lrd ? 'lrd' : undefined);
    return { from: p.from, to: p.to, readAt: new Date().toISOString(), rows: raw.map((r: any) => ({
      id: r.id, zi: r.d, tip: String(r.td ?? ''), tipNume: String(r.tdn ?? ''), intrare: Number(r.io) > 0, contId: r.bid, cont: String(r.cont ?? '').trim(), contNume: String(r.cd ?? '').trim(),
      banca: String(r.banca ?? '').trim(), moneda: VALUTE[String(r.val)] || VALUTE[String(r.bval)] || '?', suma: Number(r.v) || 0, ron: Number(r.ron) || 0,
      doc: `${String(r.ser ?? '').trim()} ${String(r.nr ?? '').trim()}`.trim(), detalii: String(r.ds ?? '').trim(), comision: Number(r.com) || 0, partener: String(r.pn ?? '').trim(),
    })) };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    throw new Error(lrd ? `Baza Senior a firmei Long Road Distribution nu poate fi citită. ${m}` : `Extrasele nu au putut fi citite din Senior: ${m}`);
  }
}
const saveSchema = z.object({
  firma,
  ops: z.array(z.object({
    colectie: z.enum(WRITE as [string, ...string[]]), id: z.string().min(1).max(400),
    patch: z.record(z.any()).optional(), remove: z.boolean().optional(),
  })).min(1).max(500),
  /** Balances typed now: the server stamps the moment (4.2) and keeps the day's snapshot. */
  sold: z.boolean().optional(),
  prognoza: z.object({ sigur: z.number(), estimat: z.number(), sapt: z.string() }).optional(),
});

/** Open due lines, exactly as validated against the Senior export: own due lines, not cancelled, balance over 1 ban, client/supplier balances only. */
const openSql = (db: string, kind: '11' | '12') => `SELECT s.C_H_Note_Contabile_Scadentar_Id sid, s.TipSoldId ts, h.Valuta_Id val,
  LTRIM(RTRIM(COALESCE(NULLIF(x.Partener_Central,''),x.Partener_Denumire,dp.denumire))) pn, h.Serie_Document_Primar ser, h.Numar_Document_Primar nr,
  CONVERT(char(10),h.Data_Document_Primar,120) dd, CONVERT(char(10),s.data,120) sc, CAST(s.Valoare_Valuta AS decimal(18,2)) tot,
  CAST(s.ValoareNerepartizataValuta AS decimal(18,2)) rest, t.Cod td
  FROM ${db}C_H_Note_Contabile_Scadentar s JOIN ${db}C_H_Note_Contabile h ON h.H_Id=s.h_id
  LEFT JOIN ${db}C_Tipuri_Document t ON t.Tip_Document_Id=h.Tip_Document_Id LEFT JOIN ${db}D_Parteneri dp ON dp.partener_id=s.Partener_Id
  OUTER APPLY (SELECT TOP 1 Partener_Central, Partener_Denumire FROM ${db}C_H_Note_Contabile_Parteneri x WHERE x.H_Id=h.H_Id AND x.Partener_Id=s.Partener_Id) x
  WHERE s.IsScadentaProprie=1 AND ABS(ISNULL(s.ValoareNerepartizataValuta,0))>0.011 AND h.Anulat=0 AND s.TipSoldId LIKE '${kind}%'`;

async function docs(cloud: any, f: string, collections: string[]) {
  const rows = await fetchAll(cloud, 'cashflow_docs', 'colectie,id,data', (q: any) => q.eq('firma', f).in('colectie', collections).order('colectie').order('id'));
  const by: Record<string, { id: string; data: any }[]> = {};
  for (const r of rows) (by[r.colectie] ??= []).push({ id: r.id, data: r.data });
  return by;
}
const asMap = (list: { id: string; data: any }[] = [], key = (s: string) => s) => Object.fromEntries(list.map(d => [key(d.id), d.data]));

export async function cashflowState(c: any, input: unknown) {
  const { firma: f } = stateSchema.parse(input);
  const by = await docs(c.cloud, f, READ);
  const saved = by.setari?.find(d => d.id === 'main')?.data;
  const setari = { saptamani: 12, conturi: [], curs: 0, curs_usd: 0, curs_huf: 0, ...(saved || {}) };
  if (!setari.estInc && f === 'coral') setari.estInc = EST_CORAL;
  let aj = asMap(by.ajustari), rows: any[] = [], skipped = 0, seniorError: string | null = null, closed = 0;
  try {
    if (f === 'lrd') await proveLrd(c.cloud);
    const raw = (await Promise.all((['11', '12'] as const).map(k => seniorSqlAll(c.cloud, openSql(DB, k), 's.C_H_Note_Contabile_Scadentar_Id', 55000, f === 'lrd' ? 'lrd' : undefined)))).flat();
    const mapped = raw.map(seniorOpenRow);
    skipped = mapped.filter(r => !r).length;
    rows = withKeys(mapped.filter(Boolean) as any[]);
    await recordHistory(c.cloud, f, rows, aj, asMap(by.parteneri, normName), setari);
    // 4.3: a marked invoice that Senior no longer lists is closed there; its mark is finished.
    const stale = staleMarks(aj, new Set(rows.map(r => r.key)));
    for (const s of stale) {
      const q = c.cloud.from('cashflow_docs');
      // Keep what was paid: the invoice is gone from Senior's open list, but it still counts as paid this week.
      const old = aj[s.key], mark = markOf(old), [src, doc, partener] = s.key.split('|'), amt = mark?.amount ?? old?.restM ?? null;
      if (mark && amt != null) {
        const entry = { key: s.key, dir: src.startsWith('clienti') ? 'in' : 'out', ccy: src.split('_')[1]?.toUpperCase() || 'RON', partener, doc, amt: Number(amt), paid: mark.at, lot: mark.lot || null, inchis: new Date().toISOString() };
        const { error: journalError } = await c.cloud.from('cashflow_docs').upsert({ firma: f, colectie: 'jurnal', id: `${s.key}|${mark.at}`.slice(0, 400), data: entry, updated_at: entry.inchis, updated_by: 'închis în Senior' });
        if (journalError) throw new Error(journalError.message);
        (by.jurnal ??= []).push({ id: s.key, data: entry });
      }
      const { error } = s.data ? await q.update({ data: s.data, updated_at: new Date().toISOString(), updated_by: 'închis în Senior' }).match({ firma: f, colectie: 'ajustari', id: s.key })
        : await q.delete().match({ firma: f, colectie: 'ajustari', id: s.key });
      if (error) throw new Error(error.message);
      if (s.data) aj[s.key] = s.data; else delete aj[s.key];
    }
    closed = stale.length;
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    seniorError = f === 'lrd' ? `Baza Senior a firmei Long Road Distribution nu poate fi citită. ${m}` : `Senior nu a putut fi citit: ${m}`;
    rows = [];
  }
  return {
    firma: f, readAt: new Date().toISOString(), today: bucharestDay(), seniorError, skipped, closed, rows, setari, aj,
    part: asMap(by.parteneri, normName), fixe: (by.fixe || []).map(d => ({ ...d.data, id: d.id })), esal: (by.esalonari || []).map(d => ({ ...d.data, id: d.id })),
    plan: asMap(by.plan), loturi: (by.loturi || []).map(d => ({ ...d.data, id: d.id })),
    comp: (by.compensari || []).map(d => ({ ...d.data, id: d.id })),
    // Only what the weekly table needs: payments closed by Senior in the last two weeks.
    jurnal: (by.jurnal || []).map(d => d.data).filter(j => String(j.paid) >= new Date(Date.now() - 14 * 86400000).toISOString()),
    // Names for salary lots; the pay amounts of the payroll stay on the server.
    angNume: Object.fromEntries((by.stat || []).flatMap(d => (d.data.angajati || []).map((a: any[]) => [String(a[0]), String(a[1] ?? '')]))),
  };
}

/** History of payments and collections: what left Senior's open list since the previous complete read. A failure here never blocks the cash flow. */
async function recordHistory(cloud: any, f: string, rows: any[], aj: Record<string, any>, part: Record<string, any>, setari: any) {
  try {
    const table = () => cloud.from('cashflow_docs'), now = new Date().toISOString(), next = snapshotOf(rows, now);
    const { data: saved, error } = await table().select('data').match({ firma: f, colectie: 'surse', id: 'senior' }).maybeSingle();
    if (error) throw new Error(error.message);
    const prev = saved?.data;
    if (prev?.rows) {
      if (JSON.stringify(prev.rows) === JSON.stringify(next.rows)) return;
      const closed = closedSince(prev, next);
      const { data: candidate, error: candidateError } = await table().select('data').match({ firma: f, colectie: 'surse', id: 'senior-candidat' }).maybeSingle();
      if (candidateError) throw new Error(candidateError.message);
      if (!confirmedHistoryRead(prev, next, candidate?.data)) {
        const { error: e } = await table().upsert({ firma: f, colectie: 'surse', id: 'senior-candidat', data: next, updated_at: now, updated_by: 'citire Senior' });
        if (e) throw new Error(e.message);
        console.error(`cashflow ${f}: ${closed.length} documente dispărute deodată; istoric în așteptarea unei citiri de confirmare`);
        return;
      }
      const items = closed.filter(x => !aj[`${x.src}|${x.doc}|${x.partener}`]?.exclus && !part[normName(x.partener)]?.viaFix).map(x => {
        const dir = x.src.startsWith('clienti') ? 'in' : 'out', ccy = x.src.split('_')[1]?.toUpperCase() || 'RON';
        return { ...x, ron: Math.round(x.amt * rateFor(setari, ccy, dir) * 100) / 100, paid: markOf(aj[`${x.src}|${x.doc}|${x.partener}`])?.at || null };
      });
      if (items.length) {
        const { error: e } = await table().upsert({ firma: f, colectie: 'istoric', id: `senior-${prev.at}`, data: { importat: now, deLa: prev.at, items }, updated_at: now, updated_by: 'citire Senior' });
        if (e) throw new Error(e.message);
      }
    }
    const { error: e } = await table().upsert({ firma: f, colectie: 'surse', id: 'senior', data: next, updated_at: now, updated_by: 'citire Senior' });
    if (e) throw new Error(e.message);
    const { error: cleanupError } = await table().delete().match({ firma: f, colectie: 'surse', id: 'senior-candidat' });
    if (cleanupError) throw new Error(cleanupError.message);
  } catch (e) { console.error('cashflow istoric:', e instanceof Error ? e.message : e); }
}

/** Saved bank balances per day and the invoices paid or collected, per week. */
export async function cashflowHistory(c: any, input: unknown) {
  const { firma: f } = stateSchema.parse(input);
  const by = await docs(c.cloud, f, ['solduri', 'istoric', 'ajustari', 'parteneri', 'setari', 'loturi']);
  const setari = by.setari?.find(d => d.id === 'main')?.data || {};
  return {
    solduri: (by.solduri || []).map(d => d.data).sort((a, b) => String(b.data).localeCompare(String(a.data))),
    items: historyItems((by.istoric || []).map(d => d.data), { aj: asMap(by.ajustari), part: asMap(by.parteneri, normName), setari }, (by.loturi || []).map(d => d.data)),
  };
}

const stamp = (v: any, now: string): any => v === '@now' ? now : Array.isArray(v) ? v.map(x => stamp(x, now)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stamp(x, now)])) : v;

export async function cashflowSave(c: any, input: unknown, email: string) {
  const p = saveSchema.parse(input), now = new Date().toISOString(), table = () => c.cloud.from('cashflow_docs');
  if (JSON.stringify(p.ops).length > 400000) throw new Error('Prea multe date într-o singură salvare.');
  const out: any[] = [];
  for (const op of p.ops) {
    const match = { firma: p.firma, colectie: op.colectie, id: op.id };
    if (op.remove) { const { error } = await table().delete().match(match); if (error) throw new Error(error.message); out.push({ ...match, data: null }); continue; }
    const { data: cur, error: readError } = await table().select('data').match(match).maybeSingle();
    if (readError) throw new Error(readError.message);
    // A key set to null is removed; a document left empty disappears, so the invoice returns to its plain Senior state.
    const next: Record<string, any> = { ...(cur?.data || {}) };
    for (const [k, v] of Object.entries(stamp(op.patch || {}, now))) if (v === null) delete next[k]; else next[k] = v;
    if (op.colectie === 'setari' && p.sold) { next.soldTs = now; next.dataSold = bucharestDay(); }
    if (!Object.keys(next).length) { const { error } = await table().delete().match(match); if (error) throw new Error(error.message); out.push({ ...match, data: null }); continue; }
    const { error } = await table().upsert({ ...match, data: next, updated_at: now, updated_by: email });
    if (error) throw new Error(error.message);
    out.push({ ...match, data: next });
    if (op.colectie === 'setari' && p.sold) {
      const day = bucharestDay(), conturi = (next.conturi || []).map((a: any) => ({ id: a.id, banca: a.banca, moneda: a.moneda, sold: a.sold === '' || a.sold == null ? null : Number(a.sold) }));
      const { error: snapError } = await table().upsert({ firma: p.firma, colectie: 'solduri', id: day, updated_at: now, updated_by: email,
        data: { data: day, ts: now, conturi, totalRon: Math.round(soldTotal(next)), curs: next.curs, prognoza: p.prognoza || null } });
      if (snapError) throw new Error(snapError.message);
    }
  }
  return { saved: out, at: now };
}
