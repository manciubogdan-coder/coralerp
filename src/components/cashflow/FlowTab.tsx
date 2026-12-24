import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { computeFlow, critCat, diso, dnum, flowKpis, marja, monday, rateFor, rateOf, soldSet, type Cell, type Col } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, cell0, dayMon, dayRo, isoWeek, lei, money } from '@/lib/cashflow';
import { Chip, NUM, Note, Panel, Tile } from './ui';
import { cn } from '@/lib/utils';

const LUNI_L = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const num = (v: any) => v === '' || v == null ? null : Number(String(v).replace(/\s/g, '').replace(',', '.'));
const n2 = (v: number) => v.toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function FlowTab({ data, save, saving, go }: { data: CashflowData; save: (body: any) => void; saving: boolean; go: (tab: string, extra?: Record<string, string>) => void }) {
  const today = dnum(data.today)!, s = data.setari, est = s.estInc || {};
  const flow = useMemo(() => computeFlow(data, today), [data, today]);
  const k = useMemo(() => flowKpis(flow, data), [flow, data]);
  const [open, setOpen] = useState<{ title: string; cell: Cell } | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const W = flow.weeks, wk = (c: number) => isoWeek(W[c].start), lastWeek = W[W.length - 1];
  const colName = (c: Col | null) => c == null ? '' : c === 'R' ? 'restanțe' : c === 'U' ? 'după orizont' : `S${wk(c)} (${dayMon(W[c].start)})`;
  const colTitle = (c: Col | 'A') => c === 'R' ? 'Restanțe' : c === 'U' ? 'Ulterior' : c === 'A' ? `S${wk(0)} · achitat` : `S${wk(c)}`;
  const tone = (c: Col) => c === 'R' ? 'bg-destructive/5' : c === 0 ? 'bg-primary/5' : '';
  const fixed = data.fixe.filter(f => f.categorie !== 'Plăți diverse');
  const missing = [!fixed.some(f => f.categorie === 'Salarii') && 'salarii', !fixed.some(f => /^ANAF/.test(f.categorie || '')) && 'rate ANAF'].filter(Boolean);

  const accounts: any[] = s.conturi || [];
  const value = (a: any) => edit[a.id] ?? (a.sold == null ? '' : String(a.sold));
  const dirty = Object.keys(edit).length > 0;
  const saveBalances = () => {
    const conturi = accounts.map(a => ({ ...a, sold: num(value(a)) }));
    const next = computeFlow({ ...data, setari: { ...s, conturi, soldTs: new Date().toISOString() } }, today);
    save({ ops: [{ colectie: 'setari', id: 'main', patch: { conturi } }], sold: true, prognoza: { sigur: Math.round(next.chain['0'].end), estimat: Math.round(next.chainE['0'].end), sapt: diso(monday(today)) } });
    setEdit({});
  };

  const show = (label: string, c: Col | 'A', cell: Cell | undefined, unpaidOnly = false) => {
    if (!cell) return;
    const items = unpaidOnly ? cell.items.filter(i => !i.paid) : cell.items;
    setOpen({ title: `${label.replace(/^[+−]\s*/, '')} · ${colTitle(c)}`, cell: { sum: items.reduce((a, i) => a + (+i.ron || 0), 0), items } });
  };
  const amount = (v: number) => <span className={v < -0.5 ? 'text-destructive' : Math.abs(v) < 0.5 ? 'text-muted-foreground' : ''}>{cell0(v)}</span>;
  const cellBtn = (label: string, c: Col | 'A', cell: Cell | undefined, v: number, unpaidOnly = false) =>
    <button className="hover:underline decoration-dotted underline-offset-4" aria-label={`${label} · ${colTitle(c)}`} onClick={() => show(label, c, cell, unpaidOnly)}>{amount(v)}</button>;
  const totalCell = (t: number, a: number) => <td className={cn(NUM, 'px-3 py-2 bg-primary/10 font-semibold')}>{amount(t)}{t > 0.5 && a > 0.5 && <span className="block text-[10px] font-normal text-muted-foreground">{Math.round(a / t * 100)}% achitat</span>}</td>;

  const line = (label: React.ReactNode, name: string, rk: string, cls = '') => (
    <tr key={rk} className={cn('border-b', cls)}>
      <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-2 text-left font-normal whitespace-nowrap">{label}</th>
      {flow.cols.map(c => {
        const x = flow.rows[rk]?.[String(c)], A = flow.rows[rk]?.A, v = (x?.sum || 0) - (c === 0 ? A?.pend || 0 : 0), has = !!x && (c !== 0 || x.items.some(i => !i.paid));
        const outside = c === 'R' && rk.startsWith('inc') && Math.abs(v) >= 0.5 && !est.rInc;
        return <React.Fragment key={String(c)}>
          <td className={cn(NUM, 'px-3 py-2', tone(c))} title={outside ? 'Nu intră în sold: client fără zi fixă de plată. Mută facturile în săptămâna în care vin banii.' : undefined}>
            {outside ? <><span className="opacity-60">{has ? cellBtn(name, c, x, v) : amount(v)}</span><span className="block text-[10px] text-muted-foreground font-sans">în afara soldului</span></> : has ? cellBtn(name, c, x, v, c === 0) : amount(v)}
          </td>
          {c === 0 && <><td className={cn(NUM, 'px-3 py-2 bg-primary/10')}>{A ? cellBtn(name, 'A', A, A.sum) : amount(0)}</td>{totalCell(v + (A?.sum || 0), A?.sum || 0)}</>}
        </React.Fragment>;
      })}
    </tr>
  );
  const chainLine = (label: React.ReactNode, f: 'start' | 'net' | 'end', chain: typeof flow.chain, cls = '', pick?: (c: Col) => React.ReactNode) => (
    <tr className={cn('border-b', cls)}>
      <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-2 text-left whitespace-nowrap [font-weight:inherit]">{label}</th>
      {flow.cols.map(c => {
        const v = chain[String(c)][f], off = c === 'R' && s.includeR === false && f !== 'start', low = f === 'end' && !off && v < k.prag;
        return <td key={String(c)} colSpan={c === 0 ? 3 : 1} className={cn(NUM, 'px-3 py-2', tone(c), low && 'bg-destructive/15')}>{pick ? pick(c) : off ? <span className="text-muted-foreground">exclus</span> : amount(v)}</td>;
      })}
    </tr>
  );
  const fxA = flow.fxCats.reduce((a, c) => a + (flow.rows['fx:' + c]?.A?.sum || 0), 0);
  const month = new Date((today + 3) * 86400000).getUTCMonth(), med = Number(est.luni?.[month + 1]) || 0, M = med || 1000000;

  return <div className="space-y-4">
    <div className="space-y-2">
      {!soldSet(s) && <Note><strong>Soldurile din bancă lipsesc.</strong> Introdu-le pe fiecare cont în primul câmp de mai jos.</Note>}
      {missing.length > 0 && <Note><strong>Lipsesc plăți fixe:</strong> {missing.join(', ')}. <button className="underline" onClick={() => go('fixe')}>Adaugă</button></Note>}
      {k.paidCount > 0 && <Note><strong>{k.paidCount} plăți marcate achitate</strong> apar încă în săptămâna curentă, cu eticheta ACHITAT. După ce actualizezi soldurile din bancă, ies singure din cash flow.</Note>}
      {k.excluded > 0 && <Note><strong>{k.excluded} facturi excluse</strong> nu intră în cash flow. <button className="underline" onClick={() => go('facturi', { vedere: 'excluse' })}>Vezi și repune</button></Note>}
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
      <Tile label="Sold bancă azi" value={soldSet(s) ? `${lei(flow.sold)} RON` : '—'} className="sm:col-span-2 xl:col-span-1">
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1.5">
          {accounts.map(a => <React.Fragment key={a.id}>
            <span className="text-[11px] font-semibold text-muted-foreground whitespace-nowrap">{a.banca} · {a.moneda}</span>
            <Input aria-label={`Sold ${a.banca} ${a.moneda}`} inputMode="decimal" placeholder="0" className="h-8 text-right font-mono" value={value(a)} onChange={e => setEdit(v => ({ ...v, [a.id]: e.target.value }))} onKeyDown={e => e.key === 'Enter' && dirty && saveBalances()} />
            <span className="text-[11px] font-mono text-muted-foreground whitespace-nowrap">{a.moneda === 'RON' ? '' : `= ${lei((num(value(a)) || 0) * rateFor(s, a.moneda, 'in'))} RON`}</span>
          </React.Fragment>)}
        </div>
        {!accounts.length && <span className="text-sm text-muted-foreground">Niciun cont. <button className="underline" onClick={() => go('setari')}>Adaugă conturile în Setări</button></span>}
        {dirty && <div className="flex gap-2"><Button size="sm" disabled={saving} onClick={saveBalances}>Salvează soldurile de acum</Button><Button size="sm" variant="outline" onClick={() => setEdit({})}>Renunță</Button></div>}
        <span className="text-xs text-muted-foreground leading-snug">Curs BNR: EUR {n2(rateOf(s, 'EUR'))} · USD {n2(rateOf(s, 'USD'))} · 100 HUF {n2(rateOf(s, 'HUF') * 100)} · marjă schimb {n2(marja(s) * 100)}% (plăți EUR {n2(rateFor(s, 'EUR', 'out'))}, încasări și solduri EUR {n2(rateFor(s, 'EUR', 'in'))}){s.curs_data ? ` din ${dayRo(s.curs_data)}` : ''}</span>
        <span className="text-xs text-muted-foreground">Data soldului: {s.soldTs ? new Date(s.soldTs).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest', dateStyle: 'short', timeStyle: 'short' }) : 'neintrodus'}</span>
      </Tile>
      <Tile label="Restanțe de plătit" value={lei(k.rPay)} neg={k.rPay > 0} sub={<>furnizori + plăți fixe scadente
        {k.critR > 0 && <button className="block font-semibold text-destructive text-left" onClick={() => show('din care utilități și leasing', 'R', flow.rows.crit?.R)}><AlertTriangle className="inline h-3 w-3 mr-1" />din care utilități și leasing: {lei(k.critR)}</button>}
        {k.crit0 > 0 && <button className="block text-destructive text-left" onClick={() => show('utilități și leasing', 0, flow.rows.crit?.['0'])}>scadente săpt. aceasta: {lei(k.crit0)}</button>}</>} />
      <Tile label="Restanțe de încasat" value={lei(k.rInc)} sub="facturi clienți scadente" />
      <Tile label="Bani lipsă dacă achiți tot" value={k.lipsa > 0 ? lei(k.lipsa) : '0'} neg={k.lipsa > 0} sub={<>
        {k.lipsa > 0 ? `vârful lipsei în ${colName(k.aCol)} (restanțe + toate plățile la termen, până în S${isoWeek(lastWeek.start)})` : 'soldul acoperă toate plățile din orizont'}
        {k.esRest > 0 && <span className="block">cu eșalonările și creditele achitate integral (încă {lei(k.esRest)} RON după orizont): <strong>{lei(k.lipsaEs)} RON</strong></span>}
        {k.lipsaAzi > 0 && <span className="block">doar pentru restanțe, azi: {lei(k.lipsaAzi)} RON</span>}</>} />
      <Tile label="Prima săptămână sub prag" value={<span className="text-base">{k.firstLow == null ? 'niciuna' : colName(k.firstLow)}</span>} neg={k.firstLow != null} sub={<>prag {lei(k.prag)} RON
        {est.on && <span className="block">cu vânzări estimate: <strong>{k.firstLowE == null ? 'niciuna' : colName(k.firstLowE)}</strong> · sold minim {lei(k.minE)}</span>}</>} />
    </div>

    <Panel title="Cash flow pe săptămâni" hint="RON; valutele convertite la cursul BNR cu marja de schimb valutar. Apasă pe o sumă pentru detalii."
      actions={<label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Restanțele se plătesc acum" checked={s.includeR !== false} disabled={saving} onChange={e => save([{ colectie: 'setari', id: 'main', patch: { includeR: e.target.checked } }])} />Restanțele se plătesc acum</label>}>
      <div className="overflow-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-right">
            <th className="sticky left-0 z-10 bg-card" />
            {flow.cols.map(c => {
              const h = (top: string, sub: string, cls = '') => <th key={top} className={cn('px-3 py-2 font-mono text-[11px] uppercase whitespace-nowrap', cls)}><div className="font-semibold">{top}</div><div className="font-normal normal-case text-muted-foreground">{sub}</div></th>;
              if (c === 'R') return h('Restanțe', 'scadent în săpt. anterioare', tone(c));
              if (c === 'U') return h('Ulterior', `după ${dayMon(lastWeek.end)}`);
              const span = `${dayMon(W[c].start)} – ${dayMon(W[c].end)}`;
              return c === 0 ? <React.Fragment key="now">{h(`S${wk(0)} · de achitat`, span, tone(0))}{h(`S${wk(0)} · achitat`, 'plătit / încasat', 'bg-primary/10')}{h(`S${wk(0)} · total`, 'de achitat + achitat', 'bg-primary/10')}</React.Fragment> : h(`S${wk(c)}`, span);
            })}
          </tr></thead>
          <tbody>
            {chainLine('Sold început', 'start', flow.chain)}
            {['RON', 'EUR', 'USD', 'HUF'].filter(c => c === 'RON' || c === 'EUR' || flow.rows['inc' + c]).map(c => line(`+ Clienți ${c}${c === 'RON' ? '' : ' (în RON)'}`, `Clienți ${c}`, 'inc' + c))}
            {['RON', 'EUR', 'USD', 'HUF'].filter(c => c === 'RON' || c === 'EUR' || flow.rows['f' + c]).map(c => line(`− Furnizori ${c}${c === 'RON' ? '' : ' (în RON)'}`, `Furnizori ${c}`, 'f' + c))}
            {flow.rows.crit && line(<span className="font-semibold text-destructive"><AlertTriangle className="inline h-3.5 w-3.5 mr-1" />din care utilități și leasing</span>, 'din care utilități și leasing', 'crit', 'text-destructive')}
            {(data.esal.length > 0 || flow.rows.es) && line('− Eșalonări și credite', 'Eșalonări și credite', 'es')}
            {line(<>− Plăți diverse <button className="ml-1 text-xs text-primary underline" onClick={() => go('diverse')}>+ adaugă</button></>, 'Plăți diverse', 'div')}
            {flow.fxCats.length > 0 && <tr className="border-b font-semibold">
              <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-2 text-left whitespace-nowrap">− Plăți fixe</th>
              {flow.cols.map(c => {
                const fr = flow.fxCats.reduce((a, x) => a + (flow.rows['fx:' + x]?.[String(c)]?.sum || 0) - (c === 0 ? flow.rows['fx:' + x]?.A?.pend || 0 : 0), 0), all = flow.rows['fx:*']?.[String(c)];
                return <React.Fragment key={String(c)}><td className={cn(NUM, 'px-3 py-2', tone(c))}>{all?.items.length ? cellBtn('Plăți fixe', c, all, fr) : amount(fr)}</td>
                  {c === 0 && <><td className={cn(NUM, 'px-3 py-2 bg-primary/10')}>{amount(fxA)}</td>{totalCell(fxA + fr, fxA)}</>}</React.Fragment>;
              })}
            </tr>}
            {flow.fxCats.map(c => line(<span className={cn('pl-3 text-muted-foreground', critCat(c) && 'text-destructive font-medium')}>{critCat(c) && <AlertTriangle className="inline h-3.5 w-3.5 mr-1" />}{c}</span>, c, 'fx:' + c, 'text-[13px]'))}
            {chainLine('Flux net', 'net', flow.chain, 'font-semibold')}
            {chainLine(est.on ? <>Sold final sigur <small className="font-normal text-muted-foreground">(doar facturi)</small></> : 'Sold final', 'end', flow.chain, 'font-semibold')}
            {est.on && chainLine(<span className="italic text-muted-foreground font-normal">+ Vânzări estimate <small>(completare până la media lunii)</small></span>, 'net', flow.chainE, 'italic text-muted-foreground',
              c => c === 'R' || c === 0 || c === 'U' ? '–' : cell0(flow.estAdd[String(c)] || 0))}
            {est.on && chainLine(<span className="text-primary">Sold final estimat</span>, 'end', flow.chainE, 'font-semibold text-primary', c => amount(flow.chainE[String(c)].end))}
          </tbody>
        </table>
      </div>
      {est.on && <details className="border-t px-4 py-3 text-sm" open>
        <summary className="cursor-pointer font-semibold text-primary">Cum funcționează „Vânzări estimate” și cele două solduri</summary>
        <div className="mt-2 space-y-2">
          <p><strong>Vânzări estimate</strong> = cât lipsește ca încasările dintr-o săptămână viitoare să ajungă la media setată pentru luna respectivă (acum, {LUNI_L[month]}: <strong>{lei(med)} lei/săpt.</strong>).</p>
          <p><strong>Calcul:</strong> Vânzări estimate = media lunii − facturile clienților scadente în săptămâna respectivă. Dacă facturile sunt mai mari decât media, estimarea e 0, deci nu se adună nimic peste facturi.</p>
          <table className="text-xs"><thead><tr className="text-muted-foreground uppercase"><th className="pr-6 py-1 text-left">Exemplu (media {lei(M)})</th><th className="px-3 text-right">Facturi clienți</th><th className="px-3 text-right">Vânzări estimate</th><th className="px-3 text-right">Încasări folosite</th></tr></thead>
            <tbody>{[[0.4, 'săptămână apropiată'], [0, 'săptămână îndepărtată, încă nefacturată'], [1.3, 'săptămână cu multe facturi']].map(([x, t]) => { const f = Math.round(M * (x as number)); return <tr key={t as string} className="border-t"><td className="pr-6 py-1">{t}</td><td className={cn(NUM, 'px-3')}>{lei(f)}</td><td className={cn(NUM, 'px-3')}>{lei(Math.max(0, M - f))}</td><td className={cn(NUM, 'px-3')}>{lei(Math.max(M, f))}</td></tr>; })}</tbody></table>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Sold final sigur</strong>: doar din facturile existente. Pe el decizi ce plătești săptămâna aceasta și următoarea.</li>
            <li><strong>Sold final estimat</strong> (verde) = soldul sigur + toate vânzările estimate adunate până în săptămâna respectivă. Arată dacă peste câteva săptămâni apare o lipsă de bani.</li>
            <li>Săptămâna curentă nu are estimare: rămâne doar pe facturi și pe ce s-a încasat.</li>
            <li>Restanțele clienților fără zi fixă de plată apar estompat, „în afara soldului”. Când știi că vin banii, mută factura în săptămâna aceea. Restanțele clienților cu zi fixă de plată (ex. Metro, Auchan, Bamis) intră automat în săptămâna curentă.</li>
            <li>Mediile pe luni și săptămânile speciale (ex. Crăciun) se modifică în <button className="underline text-primary" onClick={() => go('setari')}>Setări → Estimare încasări</button>.</li>
          </ul>
        </div>
      </details>}
      <div className="flex flex-wrap gap-x-5 gap-y-1 border-t px-4 py-3 text-xs text-muted-foreground">
        <span><i className="mr-1 inline-block h-3 w-3 rounded-sm bg-destructive/15 align-middle" />sold sub prag</span>
        <span><i className="mr-1 inline-block h-3 w-3 rounded-sm bg-primary/10 align-middle" />săptămâna curentă</span>
        <span>Facturile fără scadență intră la restanțe.</span>
        {!est.rInc && <span>Restanțele clienților fără zi fixă de plată nu intră în sold. Mută-le în săptămâna în care vin banii.</span>}
      </div>
    </Panel>

    <Dialog open={!!open} onOpenChange={o => !o && setOpen(null)}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{open?.title} — {open ? money(open.cell.sum) : ''} RON</DialogTitle></DialogHeader>
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left"><th className="py-2">Partener / plată</th><th>Document</th><th>Scadență</th><th className="text-right">Sumă</th><th className="text-right">RON</th></tr></thead>
          <tbody>{open?.cell.items.slice().sort((a, b) => (a.due ?? a.date ?? 0) - (b.due ?? b.date ?? 0)).map((i, n) => <tr key={n} className="border-b">
            <td className="py-2 pr-2">{i.partener ?? i.f?.nume ?? i.es?.nume} {i.paid && <Chip tone="ok">ACHITAT {dayRo(String(i.paid))}</Chip>} {i.partial && <Chip tone="warn">parțial</Chip>}</td>
            <td className="pr-2">{i.doc ?? (i.es ? `rata ${i.r.n}` : i.f?.categorie)}</td>
            <td className="pr-2 whitespace-nowrap">{dayRo(i.due ?? i.date)}</td>
            <td className={NUM}>{money(i.rem ?? i.amt ?? i.r?.t)} {i.ccy ?? i.f?.moneda ?? i.es?.moneda ?? 'RON'}</td>
            <td className={NUM}>{money(i.ron)}</td>
          </tr>)}</tbody>
        </table>
      </DialogContent>
    </Dialog>
  </div>;
}
