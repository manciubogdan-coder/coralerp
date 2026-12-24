import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { computeFlow, dnum, type Cell, type Col } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, dayRo, dayShort, isoWeek, lei, money, rowLabel } from '@/lib/cashflow';

const colKey = (c: Col) => String(c);

export default function FlowTab({ data }: { data: CashflowData }) {
  const [params, setParams] = useSearchParams();
  const estimated = params.get('varianta') === 'estimat';
  const today = dnum(data.today)!;
  const flow = useMemo(() => computeFlow(data, today), [data, today]);
  const chain = estimated ? flow.chainE : flow.chain;
  const [open, setOpen] = useState<{ title: string; cell: Cell } | null>(null);
  const head = (c: Col) => c === 'R' ? { top: 'Restanțe', sub: 'înainte de luni' } : c === 'U' ? { top: 'Ulterior', sub: `după S${isoWeek(flow.weeks[flow.weeks.length - 1].start)}` }
    : { top: `S${isoWeek(flow.weeks[c].start)}${c === 0 ? ' · curentă' : ''}`, sub: `${dayShort(flow.weeks[c].start)}–${dayShort(flow.weeks[c].end)}` };
  const setVariant = (v: string) => setParams(p => { const n = new URLSearchParams(p); v ? n.set('varianta', v) : n.delete('varianta'); return n; });
  const line = (rk: string, sign: 1 | -1) => (
    <tr key={rk} className="border-b">
      <th scope="row" className="sticky left-0 bg-card text-left font-normal px-3 py-2 whitespace-nowrap">{rowLabel(rk)}</th>
      {flow.cols.map(c => {
        const cell = flow.rows[rk]?.[colKey(c)];
        return <td key={colKey(c)} className="px-3 py-2 text-right tabular-nums">
          {cell ? <button className="underline decoration-dotted" aria-label={`${rowLabel(rk)} · ${head(c).top}`} onClick={() => setOpen({ title: `${rowLabel(rk)} · ${head(c).top}`, cell })}>{lei(sign * cell.sum)}</button> : <span className="text-muted-foreground">—</span>}
        </td>;
      })}
    </tr>
  );
  const total = (label: string, pick: (c: string) => number, strong = false) => (
    <tr className={`border-b ${strong ? 'bg-muted/50 font-semibold' : 'font-medium'}`}>
      <th scope="row" className={`sticky left-0 text-left px-3 py-2 whitespace-nowrap ${strong ? 'bg-muted' : 'bg-card'}`}>{label}</th>
      {flow.cols.map(c => { const v = pick(colKey(c)); return <td key={colKey(c)} className={`px-3 py-2 text-right tabular-nums ${strong && v < 0 ? 'text-destructive' : ''}`}>{lei(v)}</td>; })}
    </tr>
  );
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <Button variant={!estimated ? 'default' : 'outline'} onClick={() => setVariant('')}>Sigur · doar facturi emise</Button>
      <Button variant={estimated ? 'default' : 'outline'} onClick={() => setVariant('estimat')}>Estimat · cu încasări estimate</Button>
      <span className="text-sm text-muted-foreground">Sume în lei, la cursul din Setări. Sold în bănci acum: <strong>{lei(flow.sold)} lei</strong>{data.setari.soldTs ? `, introdus ${new Date(data.setari.soldTs).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' })}` : ' (neintrodus)'}.</span>
    </div>
    <div className="overflow-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead><tr className="border-b bg-muted/50">
          <th className="sticky left-0 bg-muted text-left px-3 py-2">Lei</th>
          {flow.cols.map(c => <th key={colKey(c)} className="px-3 py-2 text-right whitespace-nowrap"><div>{head(c).top}</div><div className="text-xs font-normal text-muted-foreground">{head(c).sub}</div></th>)}
        </tr></thead>
        <tbody>
          {total('Sold inițial', c => chain[c].start, true)}
          {flow.incKeys.map(k => line(k, 1))}
          {estimated && total('Completare până la estimare', c => flow.chainE[c].inc - flow.chain[c].inc)}
          {total('Total încasări', c => chain[c].inc)}
          {flow.outKeys.map(k => line(k, -1))}
          {total('Total plăți', c => -chain[c].out)}
          {total('Sold final', c => chain[c].end, true)}
        </tbody>
      </table>
    </div>
    <p className="text-xs text-muted-foreground">Restanțe = tot ce era scadent înainte de luni; încasările restante nu se adună la sold{data.setari.estInc?.rInc ? '' : ' (se pot include din Setări)'}. În săptămâna curentă apar și plățile marcate după introducerea soldurilor, pentru că banca nu le-a scăzut încă din sold. Apasă pe o sumă ca să vezi documentele din ea.</p>
    <Dialog open={!!open} onOpenChange={o => !o && setOpen(null)}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{open?.title} — {open ? lei(open.cell.sum, 2) : ''} lei</DialogTitle></DialogHeader>
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left"><th className="py-2">Partener / plată</th><th>Document</th><th>Scadență</th><th className="text-right">Sumă</th><th className="text-right">Lei</th></tr></thead>
          <tbody>{open?.cell.items.slice().sort((a, b) => (a.due ?? a.date ?? 0) - (b.due ?? b.date ?? 0)).map((i, n) => <tr key={n} className="border-b">
            <td className="py-2 pr-2">{i.partener ?? i.f?.nume ?? i.es?.nume}{i.paid && <span className="ml-2 text-xs text-muted-foreground">marcată plătită, încă în sold</span>}</td>
            <td className="pr-2">{i.doc ?? (i.es ? `rata ${i.r.n}` : i.f?.categorie)}</td>
            <td className="pr-2 whitespace-nowrap">{dayRo(i.due ?? i.date)}</td>
            <td className="text-right tabular-nums whitespace-nowrap">{money(i.rem ?? i.amt ?? i.r?.t)} {i.ccy ?? i.f?.moneda ?? i.es?.moneda ?? 'RON'}</td>
            <td className="text-right tabular-nums">{money(i.ron)}</td>
          </tr>)}</tbody>
        </table>
      </DialogContent>
    </Dialog>
  </div>;
}
