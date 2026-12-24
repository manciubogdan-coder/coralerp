// "Marcate plătite": everything that left the unpaid list and how, plus the compensations made, each with its way back.
import React, { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { dnum, fold } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, type SaveOp, dayRo, fmtSums, isoWeek, money, sumsByCcy, UNMARK, useCashflowHistory } from '@/lib/cashflow';
import { inPeriod, PAID_HOW, paidJournal, uncompOps, type PaidHow } from '@/lib/cashflowSelection';
import { Chip, Field, NUM, Panel, Pick, TD, TH, useUrlState } from './ui';
import { cn } from '@/lib/utils';

const TONE: Record<PaidHow, 'ok' | 'warn' | 'bad' | 'plain'> = { bank: 'ok', manual: 'ok', part: 'warn', exclus: 'bad', comp: 'plain', senior: 'plain' };
const PERIODS = [['1', 'Săptămâna curentă'], ['2', 'Ultimele 2 săptămâni'], ['4', 'Ultimele 4 săptămâni'], ['tot', 'Tot istoricul']];
const SHOWN = 500;
type Props = { data: CashflowData; save: (ops: SaveOp[]) => void; saving: boolean };

export default function PaidJournal({ data, save, saving }: Props) {
  const { get, set } = useUrlState();
  const hist = useCashflowHistory(data.firma), today = dnum(data.today)!;
  const all = useMemo(() => paidJournal(data, hist.data?.items || []), [data, hist.data]);
  const dir = get('ptip') || 'out', how = get('cum'), per = get('perioada') || '4', q = fold(get('pcauta'));
  const ofDir = all.filter(e => dir === 'toate' || e.dir === dir);
  const count = (h: string) => ofDir.filter(e => e.how === h).length;
  const list = ofDir.filter(e => (!how || e.how === how) && (!q || fold(e.partener).includes(q) || fold(e.doc).includes(q)) && inPeriod(e, today, per === 'tot' ? null : Number(per)))
    .sort((a, b) => (b.day ?? -1) - (a.day ?? -1) || a.partener.localeCompare(b.partener, 'ro'));
  return <Panel title="Facturi marcate plătite" hint="Toate facturile ieșite din „de plată”, cu felul în care au fost închise.">
    <div className="flex flex-wrap items-end gap-3 px-4 py-3">
      <Field label="Caută"><Input aria-label="Caută în marcate plătite" className="h-9 w-56 text-foreground" placeholder="partener sau document" value={get('pcauta')} onChange={e => set({ pcauta: e.target.value })} /></Field>
      <Pick label="Tip" value={dir} onChange={v => set({ ptip: v === 'out' ? '' : v })} options={[['out', 'Plăți la furnizori'], ['in', 'Încasări de la clienți'], ['toate', 'Toate']]} />
      <Pick label="Cum a fost închisă" value={how} onChange={v => set({ cum: v })} all={`Toate (${ofDir.length})`} options={Object.entries(PAID_HOW).map(([k, l]) => [k, `${l} (${count(k)})`])} />
      <Pick label="Perioada" value={per} onChange={v => set({ perioada: v === '4' ? '' : v })} options={PERIODS} />
    </div>
    <p className="px-4 pb-3 text-sm text-muted-foreground">{list.length} înregistrări · {fmtSums(sumsByCcy(list, e => e.ccy, e => e.amt))}
      {hist.isPending && ' · se citesc și cele închise în Senior…'}{hist.isError && <span className="text-destructive"> · cele închise în Senior nu au putut fi citite: {hist.error.message}</span>}</p>
    <div className="overflow-auto border-t"><table className="w-full text-sm">
      <thead><tr className="border-b">{['Data', 'Partener', 'Document'].map(h => <th key={h} className={cn(TH, 'text-left')}>{h}</th>)}<th className={cn(TH, 'text-right')}>Sumă</th><th className={cn(TH, 'text-left')}>Cum</th><th className={cn(TH, 'text-left')}>Detalii</th><th /></tr></thead>
      <tbody>{list.slice(0, SHOWN).map((e, x) => <tr key={`${e.key}|${e.how}|${x}`} className="border-b">
        <td className={cn(TD, 'whitespace-nowrap')}>{e.day != null ? <>{dayRo(e.day)} <span className="text-xs text-muted-foreground">S{isoWeek(e.day)}</span></> : '–'}</td>
        <td className={TD}>{e.partener}</td><td className={cn(TD, 'whitespace-nowrap')}>{e.doc}</td>
        <td className={cn(TD, NUM)}>{e.amt != null ? `${money(e.amt)} ${e.ccy}` : '–'}</td>
        <td className={TD}><Chip tone={TONE[e.how]}>{PAID_HOW[e.how]}</Chip></td><td className={cn(TD, 'text-xs text-muted-foreground')}>{e.det}</td>
        <td className={TD}>{e.undo === 'excl' ? <Button size="sm" variant="outline" disabled={saving} aria-label={`Repune ${e.doc}`} onClick={() => save([{ colectie: 'ajustari', id: e.key, patch: { exclus: null, nota: null } }])}>Repune</Button>
          : e.undo ? <Button size="sm" variant="outline" disabled={saving} title="Factura revine la de plată" aria-label={`Anulează marcajul ${e.doc}`} onClick={() => save([{ colectie: 'ajustari', id: e.key, patch: UNMARK }])}>Anulează</Button>
          : e.how === 'bank' ? <Button size="sm" variant="ghost" onClick={() => set({ tab: 'banca', vedere: '' })}>Vezi lotul</Button> : null}</td>
      </tr>)}
      {!list.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Nimic pentru filtrele alese.</td></tr>}</tbody>
    </table></div>
    {list.length > SHOWN && <p className="px-4 py-3 text-sm text-muted-foreground">Sunt afișate primele {SHOWN} din {list.length}; restrânge perioada sau caută un partener ca să le vezi pe celelalte. Totalul de sus le include pe toate.</p>}
  </Panel>;
}

export function Compensations({ data, save, saving }: Props) {
  const list = (data.comp || []).slice().sort((a, b) => String(b.creat).localeCompare(String(a.creat)));
  if (!list.length) return null;
  return <Panel title="Compensări efectuate" hint={`${list.length} · documentele compensate nu mai apar în cash flow`}>
    <div className="max-h-96 overflow-auto"><table className="w-full text-sm">
      <thead><tr className="border-b">{['Data', 'Partener', 'Documente'].map(h => <th key={h} className={cn(TH, 'text-left')}>{h}</th>)}<th className={cn(TH, 'text-right')}>Compensat</th><th /></tr></thead>
      <tbody>{list.map(c => <tr key={c.id} className="border-b">
        <td className={cn(TD, 'whitespace-nowrap')}>{dayRo(String(c.creat || '').slice(0, 10))}</td><td className={TD}>{c.partener}{c.nota ? <span className="text-xs text-muted-foreground"> · {c.nota}</span> : null}</td>
        <td className={cn(TD, 'text-muted-foreground')}>{(c.items || []).map((x: any) => `${x.doc} (${money(x.amount)})`).join(', ')}</td>
        <td className={cn(TD, NUM)}>{money(c.total)} {c.ccy}</td>
        <td className={TD}><Button size="sm" variant="outline" disabled={saving} aria-label={`Anulează compensarea ${c.partener} ${money(c.total)}`} onClick={() => { if (window.confirm(`Anulezi compensarea de ${money(c.total)} ${c.ccy} la ${c.partener}? Documentele revin în cash flow.`)) save(uncompOps(c, data.aj)); }}>Anulează</Button></td>
      </tr>)}</tbody>
    </table></div>
  </Panel>;
}
