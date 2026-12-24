import React, { useMemo } from 'react';
import * as XLSX from 'xlsx';
import { ArrowLeft, ArrowRight, Download, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { diso, dnum, fold, type Firma } from '../../../supabase/functions/_shared/cashflowRules';
import { dayRo, fmtSums, money, sumsByCcy, useCashflowStatements, type Movement } from '@/lib/cashflow';
import { Chip, Field, NUM, Panel, Pick, TD, TH, useUrlState } from './ui';
import { cn } from '@/lib/utils';

const PAGE = 100;
const accountName = (m: Movement) => [m.banca && m.banca.replace(/ S\.?A\.?$/i, ''), m.contNume, m.cont && m.cont !== m.contNume ? m.cont : ''].filter(Boolean).join(' · ') || 'Cont necunoscut';

/** Bank statements are no longer uploaded: accounting books them in Senior and the screen shows every movement recorded there. */
export default function StatementsTab({ firma, today }: { firma: Firma; today: string }) {
  const { get, set: setUrl } = useUrlState();
  const set = (v: Record<string, string>) => setUrl({ epag: '', ...v });
  const t = dnum(today)!, from = get('edin') || diso(t - 6), to = get('epana') || today;
  const valid = from <= to && dnum(to)! - dnum(from)! <= 92;
  const query = useCashflowStatements(firma, valid ? from : diso(t - 6), valid ? to : today), all = query.data?.rows || [];
  const accounts = useMemo(() => { const m = new Map<string, { id: string; name: string; ccy: string; rows: Movement[] }>(); for (const r of all) { const k = String(r.contId); (m.get(k) || m.set(k, { id: k, name: accountName(r), ccy: r.moneda, rows: [] }).get(k)!).rows.push(r); } return [...m.values()].sort((a, b) => b.rows.length - a.rows.length); }, [all]);
  const types = useMemo(() => [...new Map(all.map(r => [r.tip, r.tipNume])).entries()].sort(), [all]);
  const q = fold(get('ecaut'));
  const rows = useMemo(() => all.filter(r => (!get('econt') || String(r.contId) === get('econt')) && (!get('esens') || (get('esens') === 'in') === r.intrare) && (!get('etip') || r.tip === get('etip'))
    && (!q || fold([r.partener, r.doc, r.detalii, r.tipNume, r.suma, dayRo(r.zi)].join(' ')).includes(q))).sort((a, b) => b.zi.localeCompare(a.zi) || b.id - a.id), [all, get('econt'), get('esens'), get('etip'), q]); // eslint-disable-line react-hooks/exhaustive-deps
  const page = Math.min(Math.max(0, Number(get('epag')) || 0), Math.max(0, Math.ceil(rows.length / PAGE) - 1));
  const side = (list: Movement[], inc: boolean) => sumsByCcy(list.filter(r => r.intrare === inc), r => r.moneda, r => r.suma);
  const excel = () => {
    const sheet = XLSX.utils.aoa_to_sheet([[`Mișcări de bancă și casă înregistrate în Senior – ${dayRo(from)} – ${dayRo(to)}`], [], ['Data', 'Cont', 'Sens', 'Partener', 'Document', 'Tip', 'Detalii', 'Sumă', 'Monedă', 'Sumă RON', 'Comision'],
      ...rows.map(r => [dayRo(r.zi), accountName(r), r.intrare ? 'intrare' : 'ieșire', r.partener, r.doc, r.tipNume || r.tip, r.detalii, r.suma, r.moneda, r.ron, r.comision])]);
    sheet['!cols'] = [12, 44, 9, 40, 22, 34, 30, 14, 8, 14, 10].map(wch => ({ wch }));
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Extrase'); XLSX.writeFile(book, `extrase_senior_${from}_${to}.xlsx`);
  };
  return <div className="space-y-4">
    <Panel title="Extrase de cont" hint="Extrasele nu se mai încarcă aici: sunt cele înregistrate de contabilitate în Senior. Mai jos sunt toate mișcările de bancă și de casă din perioada aleasă, pe fiecare cont."
      actions={<>
        <Field label="Din"><Input type="date" aria-label="Din" className="h-9 w-40 text-foreground" value={from} max={to} onChange={e => set({ edin: e.target.value })} /></Field>
        <Field label="Până la"><Input type="date" aria-label="Până la" className="h-9 w-40 text-foreground" value={to} onChange={e => set({ epana: e.target.value })} /></Field>
        <Button variant="outline" size="sm" className="h-9" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={cn('h-4 w-4 mr-1', query.isFetching && 'animate-spin')} />Recitește</Button>
        <Button variant="outline" size="sm" className="h-9" disabled={!rows.length} onClick={excel}><Download className="h-4 w-4 mr-1" />Excel</Button>
      </>}>
      {!valid && <p role="alert" className="px-4 py-3 text-sm text-destructive">Alege o perioadă de cel mult 3 luni, cu începutul înaintea sfârșitului.</p>}
      {query.isPending && <p className="px-4 py-6 text-sm text-muted-foreground">Se citesc mișcările din Senior…</p>}
      {query.isError && <div role="alert" className="px-4 py-4 space-y-2 text-sm text-destructive"><p>{query.error.message}</p><Button variant="outline" size="sm" onClick={() => query.refetch()}>Reîncearcă</Button></div>}
      {query.data && <>
        <div className="overflow-auto"><table className="w-full text-sm">
          <thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Cont</th><th className={cn(TH, 'text-right')}>Mișcări</th><th className={cn(TH, 'text-right')}>Intrări</th><th className={cn(TH, 'text-right')}>Ieșiri</th><th className={cn(TH, 'text-left')}>Ultima zi înregistrată în perioadă</th></tr></thead>
          <tbody>{accounts.map(a => <tr key={a.id} className={cn('border-b', get('econt') === a.id && 'bg-primary/10')}>
            <td className={TD}><button className="text-left text-primary underline underline-offset-2" aria-pressed={get('econt') === a.id} onClick={() => set({ econt: get('econt') === a.id ? '' : a.id })}>{a.name}</button></td>
            <td className={cn(TD, NUM)}>{a.rows.length}</td><td className={cn(TD, NUM)}>{fmtSums(side(a.rows, true))}</td><td className={cn(TD, NUM)}>{fmtSums(side(a.rows, false))}</td>
            <td className={TD}>{dayRo(a.rows.reduce((m, r) => r.zi > m ? r.zi : m, ''))}</td></tr>)}
            {!accounts.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">Nicio mișcare înregistrată în Senior în perioada aleasă.</td></tr>}</tbody>
        </table></div>
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">Citit din Senior la {new Date(query.data.readAt).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' })}. O zi care lipsește aici înseamnă că extrasul ei nu a fost încă înregistrat în Senior.</p>
      </>}
    </Panel>
    {query.data && all.length > 0 && <Panel title="Mișcări" hint={`${rows.length} din ${all.length} · intrări ${fmtSums(side(rows, true))} · ieșiri ${fmtSums(side(rows, false))}`}>
      <div className="flex flex-wrap items-end gap-3 px-4 py-3">
        <Pick label="Cont" value={get('econt')} onChange={v => set({ econt: v })} all="Toate conturile" options={accounts.map(a => [a.id, a.name])} />
        <Pick label="Sens" value={get('esens')} onChange={v => set({ esens: v })} all="Intrări și ieșiri" options={[['in', 'Intrări'], ['out', 'Ieșiri']]} />
        <Pick label="Tip operațiune" value={get('etip')} onChange={v => set({ etip: v })} all="Toate" options={types.map(([c, n]) => [c, n || c])} />
        <Field label="Caută" className="grow"><Input aria-label="Caută în mișcări" className="h-9 text-foreground" placeholder="partener, document, sumă" value={get('ecaut')} onChange={e => set({ ecaut: e.target.value })} /></Field>
        <Button variant="outline" size="sm" className="h-9" onClick={() => set({ econt: '', esens: '', etip: '', ecaut: '' })}>Șterge filtrele</Button>
      </div>
      <div className="overflow-auto border-t"><table className="w-full text-sm">
        <thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Data</th><th className={cn(TH, 'text-left')}>Cont</th><th className={cn(TH, 'text-left')}>Partener</th><th className={cn(TH, 'text-left')}>Document</th><th className={cn(TH, 'text-left')}>Operațiune</th><th className={cn(TH, 'text-right')}>Intrare</th><th className={cn(TH, 'text-right')}>Ieșire</th></tr></thead>
        <tbody>{rows.slice(page * PAGE, page * PAGE + PAGE).map(r => <tr key={r.id} className="border-b">
          <td className={cn(TD, 'whitespace-nowrap')}>{dayRo(r.zi)}</td><td className={TD}>{accountName(r)}</td><td className={TD}>{r.partener || <span className="text-muted-foreground">—</span>}{r.detalii && <div className="text-xs text-muted-foreground">{r.detalii}</div>}</td>
          <td className={cn(TD, 'whitespace-nowrap')}>{r.doc}</td><td className={TD}><Chip title={r.tip}>{r.tipNume || r.tip}</Chip></td>
          <td className={cn(TD, NUM, 'text-primary')}>{r.intrare ? `${money(r.suma)} ${r.moneda}` : ''}</td><td className={cn(TD, NUM)}>{r.intrare ? '' : `${money(r.suma)} ${r.moneda}`}</td></tr>)}
          {!rows.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Nicio mișcare pentru filtrele alese.</td></tr>}</tbody>
      </table></div>
      <div className="flex items-center justify-end gap-3 px-4 py-3 text-sm"><Button variant="outline" size="sm" aria-label="Pagina anterioară" disabled={!page} onClick={() => setUrl({ epag: String(page - 1) })}><ArrowLeft className="h-4 w-4" /></Button>Pagina {page + 1} / {Math.max(1, Math.ceil(rows.length / PAGE))}<Button variant="outline" size="sm" aria-label="Pagina următoare" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setUrl({ epag: String(page + 1) })}><ArrowRight className="h-4 w-4" /></Button></div>
    </Panel>}
  </div>;
}
