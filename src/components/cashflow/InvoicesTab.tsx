import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CCYS, colOf, dnum, dueOf, fold, markOf, normName, r2, weekCount, type OpenRow } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, type SaveOp, dayRo, money, UNMARK } from '@/lib/cashflow';

const HOW: Record<string, string> = { mutat: 'mutată de tine', termen: 'termenul partenerului', implicit: 'termen implicit', senior: 'scadența Senior', regula: 'zi de plată a partenerului', lipsa: 'fără scadență' };
type Line = OpenRow & { due: number | null; how: string; col: string; state: 'deschis' | 'marcat' | 'exclus' | 'credit'; open: number; aj: any };
const ALL = '__toate';

export default function InvoicesTab({ data, save, saving }: { data: CashflowData; save: (ops: SaveOp[]) => void; saving: boolean }) {
  const [params, setParams] = useSearchParams();
  const today = dnum(data.today)!, n = weekCount(data.setari);
  const get = (k: string) => params.get(k) || '';
  const set = (values: Record<string, string>) => setParams(p => { const next = new URLSearchParams(p); Object.entries({ pagina: '', ...values }).forEach(([k, v]) => v && v !== ALL ? next.set(k, v) : next.delete(k)); return next; });
  const [active, setActive] = useState<Line | null>(null);
  const [moveTo, setMoveTo] = useState(''), [reason, setReason] = useState(''), [amount, setAmount] = useState('');

  const lines = useMemo<Line[]>(() => data.rows.map(row => {
    const aj = data.aj[row.key] || {}, part = data.part[normName(row.partener)], { due, how } = dueOf(row, aj, part, data.setari), mark = markOf(aj);
    const open = r2(row.rest - (Number(aj.platit) || 0) - (mark ? mark.amount ?? row.rest - (Number(aj.platit) || 0) : 0));
    const state = aj.exclus || part?.viaFix ? 'exclus' : mark && Math.abs(open) <= 0.005 ? 'marcat' : row.rest < 0 ? 'credit' : 'deschis';
    return { ...row, due, how, col: aj.to === 'R' ? 'R' : String(colOf(due, today, n)), state, open, aj };
  }), [data, today, n]);

  const tipuri = useMemo(() => [...new Set(lines.map(l => l.tipd).filter(Boolean))].sort(), [lines]);
  const q = fold(get('cautare')), partner = fold(get('partener')), stare = get('stare') || 'deschis';
  const rows = useMemo(() => lines.filter(l =>
    (!get('tip') || l.dir === get('tip')) && (!get('moneda') || l.ccy === get('moneda')) && (!get('sapt') || l.col === get('sapt')) &&
    (!get('tipdoc') || l.tipd === get('tipdoc')) && (!get('luna') || (l.data || '').startsWith(get('luna'))) &&
    (stare === 'toate' || l.state === stare || (stare === 'deschis' && l.state === 'credit')) &&
    (!partner || fold(l.partener).includes(partner)) &&
    (!q || fold([l.partener, l.doc, l.tipd, l.data, l.scad, dayRo(l.due), l.ccy, l.rest, l.aj.nota].join(' ')).includes(q)),
  ).sort((a, b) => (a.due ?? 1e9) - (b.due ?? 1e9) || a.partener.localeCompare(b.partener, 'ro')), [lines, params]); // eslint-disable-line react-hooks/exhaustive-deps

  const totals = useMemo(() => { const t: Record<string, { n: number; plus: number; minus: number }> = {}; for (const l of rows) { const x = (t[`${l.dir}|${l.ccy}`] ??= { n: 0, plus: 0, minus: 0 }); x.n++; if (l.rest > 0) x.plus += l.rest; else x.minus += l.rest; } return t; }, [rows]);
  const page = Math.min(Math.max(0, Number(get('pagina')) || 0), Math.max(0, Math.ceil(rows.length / 50) - 1));
  const openDialog = (l: Line) => { setActive(l); setMoveTo(l.aj.to && l.aj.to !== 'R' ? l.aj.to : ''); setReason(l.aj.nota || ''); setAmount(''); };
  const act = (patch: Record<string, any>) => { if (active) { save([{ colectie: 'ajustari', id: active.key, patch }]); setActive(null); } };
  const partial = Number(amount.replace(',', '.'));
  const weekOptions = [['R', 'Restanțe'], ...Array.from({ length: n }, (_, i) => [String(i), i === 0 ? 'Săptămâna curentă' : `Săptămâna +${i}`]), ['U', 'Ulterior']];
  const chip = (l: Line) => l.state === 'exclus' ? <span className="rounded border px-2 py-0.5 text-xs text-muted-foreground">exclusă</span>
    : l.state === 'marcat' ? <span className="rounded border border-primary px-2 py-0.5 text-xs text-primary">marcată plătită</span>
    : l.state === 'credit' ? <span className="rounded border px-2 py-0.5 text-xs">avans / storno</span>
    : <span className="text-xs text-muted-foreground">{l.dir === 'in' ? 'de încasat' : 'de plată'}{markOf(l.aj) ? ' · parțial marcată' : ''}</span>;
  const pick = (label: string, key: string, options: string[][], all = 'Toate') => (
    <label className="text-sm">{label}
      <Select value={get(key) || ALL} onValueChange={v => set({ [key]: v })}>
        <SelectTrigger aria-label={label} className="w-44"><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-72 overflow-y-auto"><SelectItem value={ALL}>{all}</SelectItem>{options.map(([v, t]) => <SelectItem key={v} value={v}>{t}</SelectItem>)}</SelectContent>
      </Select>
    </label>
  );
  return <div className="space-y-4">
    <div className="flex flex-wrap items-end gap-3">
      {pick('Tip', 'tip', [['out', 'Plăți (furnizori)'], ['in', 'Încasări (clienți)']])}
      {pick('Monedă', 'moneda', CCYS.map(c => [c, c]))}
      {pick('Săptămână', 'sapt', weekOptions)}
      {pick('Tip document', 'tipdoc', tipuri.map(t => [t, t]))}
      <label className="text-sm">Stare
        <Select value={stare} onValueChange={v => set({ stare: v === 'deschis' ? '' : v })}>
          <SelectTrigger aria-label="Stare" className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="deschis">Deschise</SelectItem><SelectItem value="marcat">Marcate plătite</SelectItem><SelectItem value="exclus">Excluse</SelectItem><SelectItem value="toate">Toate</SelectItem></SelectContent>
        </Select>
      </label>
      <label className="text-sm">Luna emiterii<Input type="month" aria-label="Luna emiterii" className="w-40" value={get('luna')} onChange={e => set({ luna: e.target.value })} /></label>
      <label className="text-sm">Partener<Input aria-label="Partener" className="w-48" placeholder="Nume partener…" value={get('partener')} onChange={e => set({ partener: e.target.value })} /></label>
      <label className="text-sm grow">Caută în tot<Input aria-label="Caută în tot" placeholder="Document, sumă, dată, notă… (fără diacritice)" value={get('cautare')} onChange={e => set({ cautare: e.target.value })} /></label>
      <Button variant="outline" onClick={() => set({ tip: '', moneda: '', sapt: '', tipdoc: '', stare: '', luna: '', partener: '', cautare: '' })}>Resetează</Button>
    </div>
    <div className="flex flex-wrap gap-2 text-sm" aria-label="Totaluri selecție">
      {Object.entries(totals).sort().map(([k, t]) => { const [dir, ccy] = k.split('|'); return <span key={k} className="rounded-md border px-3 py-2">{dir === 'in' ? 'De încasat' : 'De plată'} <strong>{money(t.plus)} {ccy}</strong>{t.minus < 0 && <> · avansuri/storno {money(t.minus)} {ccy}</>} · {t.n} doc.</span>; })}
      {!rows.length && <span className="text-muted-foreground">Niciun document pentru filtrele alese.</span>}
    </div>
    <div className="overflow-auto rounded-lg border bg-card max-h-[640px]">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted"><tr className="text-left">
          <th className="px-3 py-2">Partener</th><th className="px-3 py-2">Document</th><th className="px-3 py-2">Tip</th><th className="px-3 py-2">Data</th><th className="px-3 py-2">Scadență Senior</th><th className="px-3 py-2">Scadență cash flow</th><th className="px-3 py-2 text-right">Rest</th><th className="px-3 py-2">Stare</th><th className="px-3 py-2" />
        </tr></thead>
        <tbody>{rows.slice(page * 50, page * 50 + 50).map(l => <tr key={l.key} className="border-t">
          <td className="px-3 py-2">{l.partener}</td><td className="px-3 py-2 whitespace-nowrap">{l.doc}</td><td className="px-3 py-2">{l.tipd}</td>
          <td className="px-3 py-2 whitespace-nowrap">{dayRo(l.data)}</td><td className="px-3 py-2 whitespace-nowrap">{dayRo(l.scad)}</td>
          <td className="px-3 py-2 whitespace-nowrap">{dayRo(l.due)} <span className="text-xs text-muted-foreground">{HOW[l.how]}</span></td>
          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{money(l.rest)} {l.ccy}</td>
          <td className="px-3 py-2">{chip(l)}{l.aj.nota && <div className="text-xs text-muted-foreground">{l.aj.nota}</div>}</td>
          <td className="px-3 py-2"><Button size="sm" variant="outline" aria-label={`Acțiuni ${l.doc} ${l.partener}`} onClick={() => openDialog(l)}>Acțiuni</Button></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{rows.length} din {lines.length} documente deschise în Senior. Totalurile includ toate paginile.</span>
      <span className="flex items-center gap-3"><Button variant="outline" aria-label="Pagina anterioară" disabled={!page} onClick={() => set({ pagina: String(page - 1) })}><ArrowLeft className="h-4 w-4" /></Button>Pagina {page + 1} / {Math.max(1, Math.ceil(rows.length / 50))}<Button variant="outline" aria-label="Pagina următoare" disabled={(page + 1) * 50 >= rows.length} onClick={() => set({ pagina: String(page + 1) })}><ArrowRight className="h-4 w-4" /></Button></span>
    </div>
    <Dialog open={!!active} onOpenChange={o => !o && setActive(null)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {active && <>
          <DialogHeader><DialogTitle>{active.partener} · {active.doc}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Rest în Senior: <strong>{money(active.rest)} {active.ccy}</strong> · emisă {dayRo(active.data)} · scadență Senior {dayRo(active.scad)} · în cash flow {dayRo(active.due)} ({HOW[active.how]}).</p>
          <section className="space-y-2 border-t pt-3">
            <h3 className="font-medium">Mută scadența</h3>
            <div className="flex flex-wrap gap-2"><Input type="date" aria-label="Scadență nouă" className="w-44" value={moveTo} onChange={e => setMoveTo(e.target.value)} />
              <Button disabled={!moveTo || saving} onClick={() => act({ to: moveTo })}>Mută</Button>
              {active.aj.to && <Button variant="outline" disabled={saving} onClick={() => act({ to: null })}>Revino la scadența calculată</Button>}</div>
          </section>
          <section className="space-y-2 border-t pt-3">
            <h3 className="font-medium">Plată</h3>
            {markOf(active.aj) ? <div className="space-y-2"><p className="text-sm">Marcată plătită pe {dayRo(String(markOf(active.aj)!.at))}{markOf(active.aj)!.amount != null ? `, ${money(markOf(active.aj)!.amount!)} ${active.ccy}` : ', integral'}. Rămâne în „De verificat” până o închide Senior.</p>
              <Button variant="outline" disabled={saving} onClick={() => act(UNMARK)}>Nu e plătită · pune-o înapoi în cash flow</Button></div>
              : <div className="space-y-2"><div className="flex flex-wrap gap-2">
                <Button disabled={saving} onClick={() => act({ marcat_la: '@now', sursa_marcaj: 'manual', suma: null })}>Marchează achitată integral</Button>
                <Input aria-label="Sumă parțială" className="w-40" inputMode="decimal" placeholder="sumă parțială" value={amount} onChange={e => setAmount(e.target.value)} />
                <Button variant="outline" disabled={saving || !(partial > 0) || partial >= Math.abs(active.rest)} onClick={() => act({ marcat_la: '@now', sursa_marcaj: 'manual', suma: active.rest < 0 ? -partial : partial })}>Marchează parțial</Button></div>
                <p className="text-xs text-muted-foreground">Marcajul e temporar: factura iese din cash flow și apare în „De verificat” până când plata e înregistrată în Senior.</p></div>}
          </section>
          <section className="space-y-2 border-t pt-3">
            <h3 className="font-medium">Exclude din cash flow</h3>
            {active.aj.exclus ? <Button variant="outline" disabled={saving} onClick={() => act({ exclus: null, nota: null })}>Include la loc</Button>
              : <div className="flex flex-wrap gap-2"><Input aria-label="Motivul excluderii" className="grow" placeholder="Motiv (obligatoriu)" value={reason} onChange={e => setReason(e.target.value)} />
                <Button variant="outline" disabled={saving || !reason.trim()} onClick={() => act({ exclus: true, nota: reason.trim() })}>Exclude</Button></div>}
          </section>
        </>}
      </DialogContent>
    </Dialog>
  </div>;
}
