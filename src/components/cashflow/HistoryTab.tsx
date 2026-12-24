import React, { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { dnum, fold, monday, normName, type Firma } from '../../../supabase/functions/_shared/cashflowRules';
import { dayMon, dayRo, isoWeek, lei, money, useCashflowHistory } from '@/lib/cashflow';
import { NUM, Panel, TD, TH, useUrlState } from './ui';
import { cn } from '@/lib/utils';

const sign = (n: number) => (n >= 0 ? '+' : '') + lei(n);
const weekName = (w: number) => `S${isoWeek(w)} · ${dayMon(w)} – ${dayMon(w + 6)}`;

export default function HistoryTab({ firma }: { firma: Firma }) {
  const { get, set } = useUrlState();
  const query = useCashflowHistory(firma), dir = get('directie') === 'in' ? 'in' : 'out', q = fold(get('cautare'));
  const L: any[] = query.data?.solduri || [];
  const cols = useMemo(() => [...new Set(L.flatMap(s => (s.conturi || []).map((c: any) => `${c.banca} ${c.moneda}`)))].sort(), [L]);
  // The first balance typed in a week carries the forecast the later ones are compared with.
  const first = useMemo(() => { const m = new Map<number, any>(); for (const s of L.slice().reverse()) { const w = monday(dnum(s.data)!); if (!m.has(w)) m.set(w, s); } return m; }, [L]);
  const all = useMemo(() => (query.data?.items || []).filter(i => i.dir === dir).map(i => ({ ...i, wk: monday(dnum(i.day)!) })), [query.data, dir]);
  const weeks = useMemo(() => { const m = new Map<number, { n: number; ron: number }>(); for (const i of all) { const w = m.get(i.wk) || { n: 0, ron: 0 }; w.n++; w.ron += i.ron; m.set(i.wk, w); } return [...m.entries()].sort((a, b) => b[0] - a[0]); }, [all]);
  const sel = weeks.some(([w]) => String(w) === get('sapt')) ? Number(get('sapt')) : weeks[0]?.[0] ?? null;
  const items = all.filter(i => i.wk === sel && (!q || fold(i.partener).includes(q) || fold(i.doc).includes(q))).sort((a, b) => b.ron - a.ron);
  const byPartner = useMemo(() => { const m = new Map<string, { name: string; n: number; ron: number }>(); for (const i of items) { const x = m.get(normName(i.partener)) || { name: i.partener, n: 0, ron: 0 }; x.n++; x.ron += i.ron; m.set(normName(i.partener), x); } return [...m.values()].sort((a, b) => b.ron - a.ron); }, [items]);
  const verb = dir === 'out' ? 'plătite' : 'încasate';

  if (query.isPending) return <p className="rounded-lg border bg-card p-4">Se citește istoricul…</p>;
  if (query.isError) return <div role="alert" className="rounded-lg border bg-card p-4 text-destructive space-y-2"><p>{query.error.message}</p><Button variant="outline" onClick={() => query.refetch()}>Reîncearcă</Button></div>;
  return <div className="space-y-4">
    <Panel title="Solduri bancă" hint="Se salvează automat la fiecare actualizare a soldurilor (ultima variantă din zi).">
      {L.length ? <><div className="overflow-auto"><table className="w-full text-sm">
        <thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Data</th>{cols.map(k => <th key={k} className={cn(TH, 'text-right')}>{k}</th>)}<th className={cn(TH, 'text-right')}>Total RON</th><th className={cn(TH, 'text-right')}>Prognoză sold final săpt.</th><th className={cn(TH, 'text-right')}>Real față de prognoza din prima zi a săpt.</th></tr></thead>
        <tbody>{L.map((s, i) => {
          const w = monday(dnum(s.data)!), f = first.get(w), prev = L[i + 1], diff = f && f !== s && f.prognoza ? s.totalRon - f.prognoza.sigur : null;
          const by: Record<string, any> = Object.fromEntries((s.conturi || []).map((c: any) => [`${c.banca} ${c.moneda}`, c]));
          return <tr key={s.data} className="border-b">
            <td className={TD}>{dayRo(s.data)} <span className="text-xs text-muted-foreground">{s.ts ? new Date(s.ts).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' }) : ''}</span><div className="text-[11px] text-muted-foreground">S{isoWeek(w)}</div></td>
            {cols.map(k => <td key={k} className={cn(TD, NUM)}>{by[k]?.sold != null ? money(by[k].sold) : '–'}</td>)}
            <td className={cn(TD, NUM)}><strong>{lei(s.totalRon)}</strong>{prev && <div className={cn('text-[11px]', s.totalRon - prev.totalRon < 0 ? 'text-destructive' : 'text-muted-foreground')}>{sign(s.totalRon - prev.totalRon)}</div>}</td>
            <td className={cn(TD, NUM)}>{s.prognoza ? <>{lei(s.prognoza.sigur)}<div className="text-[11px] text-muted-foreground">estimat {lei(s.prognoza.estimat)}</div></> : '–'}</td>
            <td className={cn(TD, NUM)}>{diff != null ? <><span className={cn(diff < 0 && 'text-destructive')}>{sign(diff)}</span><div className="text-[11px] text-muted-foreground">față de {dayRo(f.data)}</div></> : '–'}</td>
          </tr>; })}</tbody>
      </table></div>
        <p className="px-4 py-3 text-xs text-muted-foreground">„Prognoză sold final săpt.” = ce estima aplicația, în momentul actualizării, că vei avea la sfârșitul săptămânii (sold sigur, iar dedesubt cu vânzări estimate). Ultima coloană compară soldul real cu prognoza făcută la prima actualizare din aceeași săptămână: un minus mare arată încasări întârziate sau plăți neprevăzute.</p></>
        : <p className="px-4 py-6 text-center text-muted-foreground">Istoricul începe de la următoarea actualizare a soldurilor din bancă.</p>}
    </Panel>
    <Panel title="Istoric" hint={`Se completează la fiecare actualizare din Senior: facturile care au dispărut sau au scăzut față de citirea anterioară apar aici ca ${verb}.`}
      actions={<div className="flex gap-1" role="group" aria-label="Fel istoric"><Button size="sm" variant={dir === 'out' ? 'default' : 'outline'} onClick={() => set({ directie: '', sapt: '' })}>Plăți la furnizori</Button><Button size="sm" variant={dir === 'in' ? 'default' : 'outline'} onClick={() => set({ directie: 'in', sapt: '' })}>Încasări de la clienți</Button></div>}>
      {weeks.length ? <div className="overflow-auto"><table className="w-full text-sm">
        <thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Săptămâna</th><th className={cn(TH, 'text-right')}>Facturi</th><th className={cn(TH, 'text-right')}>Total RON</th><th className={TH} /></tr></thead>
        <tbody>{weeks.map(([w, x]) => <tr key={w} className={cn('border-b', w === sel && 'bg-primary/10')}>
          <td className={TD}>{weekName(w)}</td><td className={cn(TD, NUM)}>{x.n}</td><td className={cn(TD, NUM)}>{lei(x.ron)}</td>
          <td className={TD}><button className="text-primary underline underline-offset-2" aria-label={`Vezi ${weekName(w)}`} onClick={() => set({ sapt: String(w) })}>{w === sel ? 'afișat' : 'vezi'}</button></td></tr>)}</tbody>
      </table></div> : <p className="px-4 py-6 text-center text-muted-foreground">Nicio factură {dir === 'out' ? 'plătită' : 'încasată'} în istoric încă.</p>}
    </Panel>
    {sel != null && <Panel title={weekName(sel)} hint={`${items.length} facturi · ${lei(items.reduce((a, i) => a + i.ron, 0))} RON`}
      actions={<Input aria-label="Caută partener sau document" placeholder="Caută partener sau document" className="h-9 w-64" value={get('cautare')} onChange={e => set({ cautare: e.target.value })} />}>
      <h3 className="px-4 pt-3 text-sm font-semibold">Pe parteneri</h3>
      <div className="overflow-auto"><table className="w-full text-sm">
        <thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Partener</th><th className={cn(TH, 'text-right')}>Facturi</th><th className={cn(TH, 'text-right')}>Total RON</th></tr></thead>
        <tbody>{byPartner.map(x => <tr key={x.name} className="border-b"><td className={TD}>{x.name}</td><td className={cn(TD, NUM)}>{x.n}</td><td className={cn(TD, NUM)}>{lei(x.ron)}</td></tr>)}</tbody>
      </table></div>
      <h3 className="px-4 pt-4 text-sm font-semibold">Pe facturi</h3>
      <div className="overflow-auto"><table className="w-full text-sm">
        <thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Partener</th><th className={cn(TH, 'text-left')}>Document</th><th className={cn(TH, 'text-left')}>Data</th><th className={cn(TH, 'text-left')}>Scadență</th><th className={cn(TH, 'text-right')}>Sumă</th><th className={cn(TH, 'text-left')}>Detectat</th></tr></thead>
        <tbody>{items.map((i, x) => <tr key={`${i.doc}|${i.partener}|${x}`} className="border-b">
          <td className={TD}>{i.partener}</td><td className={cn(TD, 'whitespace-nowrap')}>{i.doc}{i.partial && <span className="text-muted-foreground"> (parțial)</span>}</td>
          <td className={TD}>{dayRo(i.data)}</td><td className={TD}>{dayRo(i.scad)}</td><td className={cn(TD, NUM)}>{money(i.amt)} {i.ccy}</td><td className={TD}>{dayRo(i.day)}</td></tr>)}
          {!items.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">Nimic pentru această căutare.</td></tr>}</tbody>
      </table></div>
    </Panel>}
  </div>;
}
