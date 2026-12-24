import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CCYS, critOf, diso, dnum, docKind, fold, invoiceItems, markOf, monday, normName, planDays, reconList, weekCount, type Item } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, type SaveOp, cell0, dayMon, dayRo, fmtSums, isoWeek, lei, money, sumsByCcy, UNMARK, weekday } from '@/lib/cashflow';
import { autoPairs, compOps, compPlan, EXCLUDE_REASONS, markPatch, payAlloc } from '@/lib/cashflowSelection';
import PaidJournal, { Compensations } from './PaidJournal';
import ReconTab from './ReconTab';
import { ALL, Chip, Field, NUM, Note, Panel, Pick, TD, TH, Tile, nativeSelect, useUrlState } from './ui';
import { cn } from '@/lib/utils';

const LUNI_L = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const KINDS = [['in', 'factura', 'Facturi de încasat'], ['out', 'factura', 'Facturi de plată'], ['in', 'avans', 'Avansuri încasate nealocate'], ['out', 'avans', 'Avansuri plătite nealocate'], ['in', 'storno', 'Storno clienți'], ['out', 'storno', 'Storno furnizori']];
const PAGE = 100;
type Row = Item & { id: string };

export default function InvoicesTab({ data, save, saving }: { data: CashflowData; save: (ops: SaveOp[]) => void; saving: boolean }) {
  const { get, set: setUrl } = useUrlState();
  const set = (values: Record<string, string>) => setUrl({ pagina: '', ...values });
  const today = dnum(data.today)!, n = weekCount(data.setari), m0 = monday(today);
  const all = useMemo<Row[]>(() => invoiceItems(data, today).map((i, x) => ({ ...i, id: `${i.key}|${i.paid || ''}|${x}` })), [data, today]);
  const excluded = useMemo(() => data.rows.filter(r => data.aj[r.key]?.exclus || data.part[normName(r.partener)]?.viaFix), [data]);
  const toCheck = useMemo(() => reconList(data, today).length, [data, today]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<Row | null>(null);
  const [excl, setExcl] = useState<Row[] | null>(null);
  const [moveTo, setMoveTo] = useState(''), [reason, setReason] = useState(''), [amount, setAmount] = useState('');
  const [bulkMove, setBulkMove] = useState(''), [bulkReason, setBulkReason] = useState(EXCLUDE_REASONS[0]), [payAmt, setPayAmt] = useState(''), [pairsOpen, setPairsOpen] = useState(false);
  useEffect(() => setPayAmt(''), [sel]);
  const view = get('vedere'), dir = get('tip'), kind = get('fel'), q = fold(get('cautare')), partner = fold(get('partener')), mode = get('mod');
  const sort = get('sort') || 'due', asc = get('asc') !== '0';
  const crit = (i: Item) => i.dir === 'out' ? critOf(data.part, i.partener) : '';
  const weekLabel = (c: any) => c === 'R' ? 'Restanțe' : c === 'U' ? 'Ulterior' : `S${isoWeek(m0 + 7 * c)} · ${dayMon(m0 + 7 * c)}`;
  const plan: Record<string, any> = data.plan?.main?.items || {};

  const base0 = useMemo(() => all.filter(i => (!dir || i.dir === dir) && (!get('moneda') || i.ccy === get('moneda')) && (!get('sapt') || String(i.col) === get('sapt'))), [all, dir, get('moneda'), get('sapt')]); // eslint-disable-line react-hooks/exhaustive-deps
  const tipds = useMemo(() => [...new Set(base0.map(i => i.tipd).filter(Boolean))].sort(), [base0]);
  const base = base0.filter(i => (!kind || docKind(i) === kind) && (!get('tipdoc') || i.tipd === get('tipdoc')));
  const years = [...new Set(base.map(i => (i.data || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const partners = useMemo(() => [...new Set(base.map(i => i.partener))].sort((a, b) => a.localeCompare(b, 'ro')), [base]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = base.filter(i => (!get('an') || (i.data || '').slice(0, 4) === get('an')) && (!get('luna') || (i.data || '').slice(5, 7) === get('luna'))
    && (!partner || fold(i.partener).includes(partner)) && (!q || fold(i.partener).includes(q) || fold(i.doc).includes(q)));
  const sum = (d: string) => items.filter(i => i.dir === d).reduce((a, i) => a + i.ron, 0), pay = sum('out'), inc = sum('in');
  const sortVal = (i: Row) => sort === 'partener' ? normName(i.partener) : sort === 'doc' ? i.doc : sort === 'data' ? i.data || '' : sort === 'due' ? i.due ?? -1e9
    : sort === 'col' ? (i.col === 'R' ? -1 : i.col === 'U' ? 999 : i.col) * 1e6 + (i.due ?? 0) : sort === 'dir' ? i.dir + docKind(i) : sort === 'val' ? i.val : i.ron;
  const sorted = useMemo(() => items.slice().sort((a, b) => { const x = sortVal(a), y = sortVal(b); return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1) || (a.due ?? 0) - (b.due ?? 0); }), [items, sort, asc]); // eslint-disable-line react-hooks/exhaustive-deps
  const page = Math.min(Math.max(0, Number(get('pagina')) || 0), Math.max(0, Math.ceil(sorted.length / PAGE) - 1)), shown = sorted.slice(page * PAGE, page * PAGE + PAGE);
  const picked = all.filter(i => sel.has(i.id));
  const planable = picked.filter(i => i.dir === 'out' && !i.paid && i.rem > 0);
  /** One change per document, even when a part of it paid earlier is ticked too. */
  const pickedKeys = [...new Set(picked.map(i => i.key))];
  const payable = picked.filter(i => !i.paid && i.rem > 0), payCcy = [...new Set(payable.map(i => i.ccy))], payTotal = payable.reduce((a, i) => a + i.rem, 0);
  const typed = payAmt === '' ? payTotal : Number(payAmt.replace(/\s/g, '').replace(',', '.'));
  const comp = compPlan(picked), pairs = useMemo(() => autoPairs(all), [all]);
  const marked = pickedKeys.filter(k => markOf(data.aj[k]));

  const patch = (i: Item, p: Record<string, any>) => save([{ colectie: 'ajustari', id: i.key, patch: p }]);
  /** A remainder marked after an earlier partial mark keeps that part, so each part is judged by its own moment against the typed balance. */
  const mark = (i: Item) => patch(i, markPatch(data.aj[i.key] || {}, i.rem, i.rem));
  const clear = () => setSel(new Set());
  const bulkMoveDo = () => { save(pickedKeys.map(k => ({ colectie: 'ajustari', id: k, patch: { to: bulkMove === '__orig' ? null : bulkMove } }))); toast.success(`${pickedKeys.length} facturi ${bulkMove === '__orig' ? 'readuse la scadența inițială' : bulkMove === 'R' ? 'mutate la restanțe' : 'mutate în săptămâna aleasă'}.`); setBulkMove(''); clear(); };
  const bulkExclude = () => {
    if (bulkReason === 'Altul') { setReason(''); setExcl(picked.filter((i, x) => picked.findIndex(o => o.key === i.key) === x)); return; }
    save(pickedKeys.map(k => ({ colectie: 'ajustari', id: k, patch: { exclus: true, nota: bulkReason } }))); toast.success(`${pickedKeys.length} facturi excluse (${bulkReason}). Le găsești în „Scoase din cash flow”.`); clear();
  };
  /** Positive invoices take the typed amount, oldest first; ticked credit notes and advances are closed whole only when nothing else is ticked with an amount. */
  const bulkMark = () => {
    if (payable.length && payCcy.length === 1) {
      if (!(typed > 0)) { toast.error('Introdu suma achitată.'); return; }
      const al = payAlloc(payable, typed), part = al.find(a => !a.full), full = al.filter(a => a.full).length, skip = payable.length - al.length;
      save(al.map(a => ({ colectie: 'ajustari', id: a.item.key, patch: markPatch(data.aj[a.item.key] || {}, a.amount, a.item.rem) })));
      toast.success([full && `${full} facturi achitate integral`, part && `${part.item.doc} parțial ${money(part.amount)} (rămân ${money(part.item.rem - part.amount)} ${part.item.ccy})`, skip && `${skip} rămase neachitate`].filter(Boolean).join(', ') + '.');
    } else {
      const its = picked.filter(i => !i.paid && Math.abs(i.rem) > 0.005);
      if (!its.length) { toast.error('Nicio factură neachitată bifată.'); return; }
      save(its.map(i => ({ colectie: 'ajustari', id: i.key, patch: markPatch(data.aj[i.key] || {}, i.rem, i.rem) })));
      toast.success(`${its.length} documente marcate achitate. Rămân în săptămâna curentă până actualizezi soldurile din bancă.`);
    }
    clear();
  };
  const bulkUnmark = () => { save(marked.map(k => ({ colectie: 'ajustari', id: k, patch: UNMARK }))); toast.success(`${marked.length} facturi readuse la neachitat.`); clear(); };
  const compensate = () => { if (!comp) return; save(compOps(comp, picked[0], data.aj)); toast.success(`Compensat ${money(comp.total)} ${picked[0].ccy}: ${comp.items.length} documente.`); clear(); };
  const compensatePairs = () => {
    const aj = { ...data.aj }, ops: SaveOp[] = [];
    for (const p of pairs) { const plan = compPlan(p); if (!plan) continue; const o = compOps(plan, p[0], aj, 'automat'); ops.push(...o); for (const x of o.slice(1)) aj[x.id] = { ...aj[x.id], ...x.patch }; }
    if (ops.length) save(ops); setPairsOpen(false); clear();
  };
  const move = (i: Item, v: string) => v && patch(i, { to: v === '__orig' ? null : v });
  const addPlan = () => {
    const zi = diso(planDays(today)[0] ?? today), next = { ...plan };
    for (const i of planable) next[i.key] ??= { amt: i.rem, zi };
    save([{ colectie: 'plan', id: 'main', patch: { items: next } }]); setSel(new Set());
  };
  const doExclude = () => { if (!excl) return; save(excl.map(i => ({ colectie: 'ajustari', id: i.key, patch: { exclus: true, nota: reason.trim() } }))); setExcl(null); setActive(null); setSel(new Set()); };
  const openDialog = (l: Row) => { const aj = data.aj[l.key] || {}; setActive(l); setMoveTo(aj.to && aj.to !== 'R' ? aj.to : ''); setReason(''); setAmount(''); };
  const th = (k: string, label: string, right = false) => <th className={cn(TH, right ? 'text-right' : 'text-left')} aria-sort={sort === k ? (asc ? 'ascending' : 'descending') : 'none'}>
    <button className={cn('uppercase', sort === k && 'text-foreground')} onClick={() => set({ sort: k, asc: sort === k && asc ? '0' : '' })}>{label}{sort === k ? (asc ? ' ▲' : ' ▼') : ''}</button></th>;
  const tipChip = (i: Item) => { const k = docKind(i); return k === 'avans' ? <Chip tone="warn">{i.dir === 'in' ? 'avans încasat' : 'avans plătit'}</Chip> : k === 'storno' ? <Chip>storno</Chip> : i.dir === 'in' ? <Chip tone="ok">încasare</Chip> : <Chip>plată</Chip>; };
  const header = (title: string) => <div className="flex flex-wrap items-center gap-2"><Button variant="outline" size="sm" onClick={() => set({ vedere: '' })}><ArrowLeft className="h-4 w-4 mr-1" />Înapoi la facturile neachitate</Button><span className="text-sm text-muted-foreground">{title}</span></div>;

  if (view === 'verificat') return <div className="space-y-4">{header('De verificat cu Senior')}<div className="rounded-lg border bg-card p-4"><ReconTab data={data} save={save} saving={saving} /></div></div>;
  if (view === 'platite') return <div className="space-y-4">{header('Marcate plătite')}<PaidJournal data={data} save={save} saving={saving} /></div>;
  if (view === 'excluse') return <div className="space-y-4">{header('Scoase din cash flow')}
    <Panel title="Facturi scoase din cash flow" hint={`${excluded.length} facturi. Repune-le ca să intre din nou în calcule.`}>
      <div className="overflow-auto"><table className="w-full text-sm">
        <thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Partener</th><th className={cn(TH, 'text-left')}>Document</th><th className={cn(TH, 'text-left')}>Scadență Senior</th><th className={cn(TH, 'text-right')}>Rest</th><th className={cn(TH, 'text-left')}>Motiv</th><th /></tr></thead>
        <tbody>{excluded.map(r => { const aj = data.aj[r.key] || {}; return <tr key={r.key} className="border-b">
          <td className={TD}>{r.partener}</td><td className={TD}>{r.doc}</td><td className={TD}>{dayRo(r.scad)}</td><td className={cn(TD, NUM)}>{money(r.rest)} {r.ccy}</td>
          <td className={TD}>{aj.exclus ? aj.nota || '—' : 'partener plătit printr-o plată fixă'}</td>
          <td className={TD}>{aj.exclus && <Button size="sm" variant="outline" disabled={saving} aria-label={`Repune ${r.doc}`} onClick={() => save([{ colectie: 'ajustari', id: r.key, patch: { exclus: null, nota: null } }])}>Repune</Button>}</td></tr>; })}
          {!excluded.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">Nicio factură exclusă.</td></tr>}</tbody>
      </table></div>
    </Panel></div>;

  const groups = (() => {
    const g = new Map<string, any>();
    for (const i of items) {
      const k = i.dir + '|' + normName(i.partener), x = g.get(k) || { k, dir: i.dir, name: i.partener, n: 0, ron: 0, val: 0, r: 0, n4: 0, next: null, oldest: null, ccy: new Set<string>() };
      x.n++; x.ron += i.ron; x.val += i.val * (i.rem ? i.ron / i.rem : 1); x.ccy.add(i.ccy); if (i.col === 'R') x.r += i.ron; if (typeof i.col === 'number' && i.col < 4) x.n4 += i.ron;
      if (i.due != null && i.due >= today && (x.next == null || i.due < x.next)) x.next = i.due; if (i.due != null && i.due < today && (x.oldest == null || i.due < x.oldest)) x.oldest = i.due;
      g.set(k, x);
    }
    const gs = get('gsort') || 'ron', up = get('gasc') === '1', val = (x: any) => gs === 'name' ? x.name.toLowerCase() : gs === 'n' ? x.n : gs === 'r' ? x.r : gs === 'n4' ? x.n4 : gs === 'old' ? x.oldest ?? 1e9 : gs === 'next' ? x.next ?? 1e9 : x.ron;
    return [...g.values()].sort((a, b) => { const p = val(a), r = val(b); return (p < r ? -1 : p > r ? 1 : 0) * (up ? 1 : -1); });
  })();
  const gth = (k: string, label: string, right = false) => <th className={cn(TH, right ? 'text-right' : 'text-left')}><button className="uppercase" onClick={() => set({ gsort: k, gasc: get('gsort') === k && get('gasc') !== '1' ? '1' : '' })}>{label}{(get('gsort') || 'ron') === k ? (get('gasc') === '1' ? ' ▲' : ' ▼') : ''}</button></th>;
  const one = partner && new Set(items.map(i => normName(i.partener))).size === 1;
  const activeAj = active ? data.aj[active.key] || {} : {}, partial = Number(amount.replace(',', '.'));

  return <div className="space-y-4">
    <Panel title="Facturi neachitate" hint="Apasă pe capul de coloană ca să sortezi, pe partener ca să-i vezi doar facturile."
      actions={<><Button variant="outline" size="sm" onClick={() => set({ vedere: 'verificat' })}>De verificat cu Senior ({toCheck})</Button><Button variant="outline" size="sm" onClick={() => set({ vedere: 'platite' })}>Marcate plătite</Button><Button variant="outline" size="sm" onClick={() => set({ vedere: 'excluse' })}>Scoase din cash flow ({excluded.length})</Button></>}>
      <div className="flex flex-wrap items-end gap-3 px-4 py-3">
        <Pick label="Tip" value={dir} onChange={v => set({ tip: v })} all="Plăți și încasări" options={[['out', 'Plăți la furnizori'], ['in', 'Încasări de la clienți']]} />
        <Field label={`Partener (${partners.length})`}><Input aria-label="Partener" list="cf-parteneri" className="h-9 w-56 text-foreground" placeholder="Caută (orice parte din nume)" value={get('partener')} onChange={e => set({ partener: e.target.value })} /><datalist id="cf-parteneri">{partners.map(p => <option key={p} value={p} />)}</datalist></Field>
        <Pick label="Săptămâna" value={get('sapt')} onChange={v => set({ sapt: v })} all="Toate săptămânile" options={[['R', 'Restanțe'], ...Array.from({ length: n }, (_, i) => [String(i), `S${isoWeek(m0 + 7 * i)} · ${dayMon(m0 + 7 * i)} – ${dayMon(m0 + 7 * i + 6)}`]), ['U', 'Ulterior']]} />
        <Pick label="Fel document" value={kind} onChange={v => set({ fel: v })} all="Toate" options={[['factura', 'Facturi'], ['avans', 'Avansuri (plăți / încasări nealocate)'], ['storno', 'Storno']]} />
        <Pick label="Tip document (Senior)" value={get('tipdoc')} onChange={v => set({ tipdoc: v })} all="Toate" options={tipds.map(t => [t, t])} />
        <Pick label="An emitere" value={get('an')} onChange={v => set({ an: v })} all="Toți" options={years.map(y => [y, y])} />
        <Pick label="Luna emiterii" value={get('luna')} onChange={v => set({ luna: v })} all="Toate" options={LUNI_L.map((l, i) => [String(i + 1).padStart(2, '0'), l])} />
        <Pick label="Monedă" value={get('moneda')} onChange={v => set({ moneda: v })} all="Toate" options={CCYS.map(c => [c, c])} />
        <Field label="Caută"><Input aria-label="Caută" className="h-9 w-56 text-foreground" placeholder="partener sau document" value={get('cautare')} onChange={e => set({ cautare: e.target.value })} /></Field>
        <Button variant="outline" size="sm" onClick={() => set({ tip: '', partener: '', sapt: '', fel: '', tipdoc: '', an: '', luna: '', moneda: '', cautare: '' })}>Șterge filtrele</Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pb-3 text-sm">
        <div className="flex gap-1" role="group" aria-label="Mod de afișare"><Button size="sm" variant={mode !== 'parteneri' ? 'default' : 'outline'} onClick={() => set({ mod: '' })}>Pe facturi</Button><Button size="sm" variant={mode === 'parteneri' ? 'default' : 'outline'} onClick={() => set({ mod: 'parteneri' })}>Pe {dir === 'in' ? 'clienți' : dir === 'out' ? 'furnizori' : 'parteneri'}</Button></div>
        <span>{items.length} facturi</span>
        {dir !== 'in' && <span>Plăți <strong className="font-mono">{lei(pay)} RON</strong></span>}
        {dir !== 'out' && <span>Încasări <strong className="font-mono">{lei(inc)} RON</strong></span>}
        {!dir && <span>Net <strong className={cn('font-mono', inc - pay < 0 && 'text-destructive')}>{lei(inc - pay)} RON</strong></span>}
      </div>
      {pairs.length > 0 && <div className="mx-4 mb-3"><Note><strong>{pairs.length} perechi storno / încasare nealocată = factură</strong> cu aceeași sumă la același partener. <button className="text-primary underline underline-offset-2" onClick={() => setPairsOpen(true)}>Compensează-le automat</button></Note></div>}
      <div className="flex flex-wrap gap-2 px-4 pb-3">{KINDS.map(([d, k, label]) => { const its = items.filter(i => i.dir === d && docKind(i) === k); return its.length ? <button key={d + k} aria-pressed={dir === d && kind === k} onClick={() => set(dir === d && kind === k ? { tip: '', fel: '' } : { tip: d, fel: k })}
        className={cn('flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm', dir === d && kind === k && 'border-primary bg-primary/10')}><span>{label}</span><strong className="font-mono">{lei(its.reduce((a, i) => a + i.ron, 0))}</strong><span className="text-muted-foreground">{its.length}</span></button> : null; })}</div>
      {one && mode !== 'parteneri' && <div className="grid gap-3 px-4 pb-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Valoare inițială" value={<span className="text-base">{fmtSums(sumsByCcy(items, i => i.ccy, i => i.val))}</span>} />
        <Tile label={`Rest de ${items[0]?.dir === 'in' ? 'încasat' : 'plată'}`} value={<span className="text-base">{fmtSums(sumsByCcy(items, i => i.ccy, i => i.rem))}</span>} />
        <Tile label="Din care restant" neg={items.some(i => i.col === 'R' && i.rem > 0.5)} value={<span className="text-base">{fmtSums(sumsByCcy(items.filter(i => i.col === 'R'), i => i.ccy, i => i.rem))}</span>} />
        <Tile label="Scadent în următoarele 4 săpt." value={<span className="text-base">{fmtSums(sumsByCcy(items.filter(i => typeof i.col === 'number' && i.col < 4), i => i.ccy, i => i.rem))}</span>} />
      </div>}
      {mode !== 'parteneri' && !picked.length && <div className="px-4 pb-3 text-sm text-muted-foreground">Bifează facturile ca să le muți, să le excluzi din cash flow (de ex. plătite cu cardul), să le marchezi achitate sau să compensezi storno-urile cu facturile unui partener.</div>}
      {picked.length > 0 && mode !== 'parteneri' && <div role="region" aria-label="Facturi selectate" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-y bg-primary/10 px-4 py-3 text-sm">
        <span>{picked.length} selectate · <strong className="font-mono text-base">{fmtSums(sumsByCcy(picked, i => i.ccy, i => i.rem))}</strong>{picked.some(i => i.ccy !== 'RON') && <span className="text-muted-foreground"> (≈ {lei(picked.reduce((a, i) => a + i.ron, 0))} RON)</span>}</span>
        <span className="flex items-center gap-1"><select aria-label="Mută selectatele în" className={nativeSelect} value={bulkMove} onChange={e => setBulkMove(e.target.value)}><option value="">Mută în săptămâna…</option><option value="__orig">scadența inițială</option><option value="R">Restanțe</option>{Array.from({ length: n }, (_, w) => <option key={w} value={diso(m0 + 7 * w + 4)}>S{isoWeek(m0 + 7 * w)} ({dayMon(m0 + 7 * w)} – {dayMon(m0 + 7 * w + 6)})</option>)}</select>
          <Button size="sm" variant="outline" disabled={saving || !bulkMove} onClick={bulkMoveDo}>Mută</Button></span>
        <span className="flex items-center gap-1"><select aria-label="Motiv excludere" className={nativeSelect} value={bulkReason} onChange={e => setBulkReason(e.target.value)}>{EXCLUDE_REASONS.map(r => <option key={r}>{r}</option>)}</select>
          <Button size="sm" disabled={saving} onClick={bulkExclude}>Exclude din cash flow</Button></span>
        {comp && <span className="flex items-center gap-2"><span className="text-muted-foreground">Compensare: se închid {money(comp.total)} {picked[0].ccy}</span><Button size="sm" variant="outline" disabled={saving} onClick={compensate}>Compensează</Button></span>}
        {payable.length > 0 && payCcy.length === 1 && <label className="flex items-center gap-2" title={payable.length > 1 ? 'Dacă plătești mai puțin decât totalul, se închid întâi facturile cele mai vechi, iar ultima rămâne plătită parțial' : undefined}>{payable.length > 1 ? 'Sumă plătită (total)' : 'Sumă achitată'}
          <Input aria-label="Sumă achitată" inputMode="decimal" className="h-8 w-32 text-right font-mono text-foreground" value={payAmt === '' ? payTotal.toFixed(2) : payAmt} onChange={e => setPayAmt(e.target.value)} /> {payCcy[0]}</label>}
        {planable.length > 0 && <Button size="sm" variant="outline" disabled={saving} title="Pui facturile în planul de plăți al săptămânii" onClick={addPlan}>+ Adaugă în planul de plăți ({planable.length})</Button>}
        <Button size="sm" disabled={saving} onClick={bulkMark}>Marchează achitat{picked.length > 1 ? 'e' : ''}</Button>
        <Button size="sm" variant="outline" disabled={saving || !marked.length} onClick={bulkUnmark}>Anulează achitat</Button>
        <Button size="sm" variant="outline" onClick={clear}>Golește selecția</Button>
      </div>}

      {mode === 'parteneri' ? <div className="overflow-auto border-t"><table className="w-full text-sm">
        <thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Tip</th>{gth('name', 'Partener')}{gth('n', 'Facturi', true)}<th className={cn(TH, 'text-right')}>Valoare inițială (RON)</th>{gth('ron', 'Rest (RON)', true)}{gth('r', 'Din care restant', true)}{gth('n4', 'Următoarele 4 săpt.', true)}{gth('old', 'Cea mai veche restanță')}{gth('next', 'Următoarea scadență')}</tr></thead>
        <tbody>{groups.map(x => <tr key={x.k} className="border-b">
          <td className={TD}>{x.dir === 'in' ? <Chip tone="ok">client</Chip> : <Chip>furnizor</Chip>}</td>
          <td className={TD}><button className="text-left text-primary underline underline-offset-2" onClick={() => set({ partener: x.name, tip: x.dir, mod: '' })}>{x.name}</button> <span className="text-xs text-muted-foreground">{[...x.ccy].join('/')}</span></td>
          <td className={cn(TD, NUM)}>{x.n}</td><td className={cn(TD, NUM)}>{lei(x.val)}</td><td className={cn(TD, NUM, x.ron < 0 && 'text-destructive')}>{lei(x.ron)}</td>
          <td className={cn(TD, NUM, x.r > 0.5 && 'text-destructive')}>{cell0(x.r)}</td><td className={cn(TD, NUM)}>{cell0(x.n4)}</td>
          <td className={TD}>{x.oldest != null ? <>{dayRo(x.oldest)} <Chip tone="bad">{today - x.oldest} zile</Chip></> : '–'}</td><td className={TD}>{x.next != null ? dayRo(x.next) : '–'}</td></tr>)}</tbody>
        <tfoot><tr className="bg-muted/50 font-semibold"><td /><td className={TD}>Total {groups.length} parteneri</td><td className={cn(TD, NUM)}>{groups.reduce((a, x) => a + x.n, 0)}</td><td /><td className={cn(TD, NUM)}>{lei(groups.reduce((a, x) => a + x.ron, 0))}</td><td className={cn(TD, NUM)}>{lei(groups.reduce((a, x) => a + x.r, 0))}</td><td className={cn(TD, NUM)}>{lei(groups.reduce((a, x) => a + x.n4, 0))}</td><td /><td /></tr></tfoot>
      </table></div>
      : <><div className="overflow-auto border-t"><table className="w-full text-sm">
        <thead><tr className="border-b">
          <th className="w-9 px-3"><input type="checkbox" aria-label="Selectează tot ce e afișat" checked={shown.length > 0 && shown.every(i => sel.has(i.id))} onChange={e => setSel(s => { const next = new Set(s); shown.forEach(i => e.target.checked ? next.add(i.id) : next.delete(i.id)); return next; })} /></th>
          {!dir && th('dir', 'Tip')}{th('partener', 'Partener')}{th('doc', 'Document')}{th('data', 'Data')}{th('due', 'Scadență')}{th('col', 'Săptămâna')}{th('val', 'Valoare inițială', true)}<th className={cn(TH, 'text-right')}>Achitat</th>{th('ron', 'Rest', true)}<th />
        </tr></thead>
        <tbody>{shown.map(i => <tr key={i.id} className={cn('border-b', i.paid && 'opacity-70', crit(i) && 'bg-destructive/5')}>
          <td className={TD}><input type="checkbox" aria-label={`Selectează ${i.doc} ${i.partener}`} checked={sel.has(i.id)} onChange={e => setSel(s => { const next = new Set(s); e.target.checked ? next.add(i.id) : next.delete(i.id); return next; })} /></td>
          {!dir && <td className={TD}>{tipChip(i)}</td>}
          <td className={cn(TD, 'min-w-40')}><button className="text-left text-primary underline underline-offset-2" onClick={() => set({ partener: i.partener })}>{i.partener}</button> {crit(i) && <Chip tone="bad">{crit(i)}</Chip>}</td>
          <td className={cn(TD, 'whitespace-nowrap')}>{i.doc}</td><td className={cn(TD, 'whitespace-nowrap')}>{dayRo(i.data)}</td>
          <td className={cn(TD, 'whitespace-nowrap')}>{i.due != null ? dayRo(i.due) : <Chip tone="warn">fără</Chip>} {i.moved ? <Chip>mutat</Chip> : i.how === 'regula' ? <Chip tone="ok" title="Mutată pe ziua de plată a partenerului">plată {weekday(i.due!).toLowerCase()}</Chip> : i.how === 'termen' ? <Chip tone="ok" title="Scadență calculată din termenul partenerului">termen {data.part[normName(i.partener)]?.termen}z</Chip> : i.how === 'implicit' ? <Chip>calculat</Chip> : null}
            {i.due != null && i.due < today && (i.col === 'R' ? <> <Chip tone="bad">{today - i.due} zile</Chip></> : <> <Chip tone="warn">scadent {weekday(i.due).toLowerCase()}</Chip></>)}</td>
          <td className={cn(TD, 'whitespace-nowrap')}>{plan[i.key] && <><Chip tone="ok" title="În planul de plăți">în plan</Chip> </>}{i.paid ? <>{i.partial && <><Chip tone="warn">parțial</Chip> </>}<Chip tone="ok" title="Rămâne în săptămâna curentă până actualizezi soldurile din bancă">ACHITAT {dayRo(String(i.paid))}</Chip></> : weekLabel(i.col)}</td>
          <td className={cn(TD, NUM)}>{money(i.val)}</td><td className={cn(TD, NUM, 'text-muted-foreground')}>{money(i.val - i.rem)}</td>
          <td className={cn(TD, NUM, i.rem < 0 && 'text-destructive')}>{money(i.rem)} {i.ccy}{i.rem < 0 && <div className="font-sans"><Chip>{docKind(i) === 'avans' ? (i.dir === 'in' ? 'avans încasat, nealocat' : 'avans plătit, nealocat') : 'storno'}{i.tipd ? ` · ${i.tipd}` : ''}</Chip></div>}</td>
          <td className={TD}><div className="flex flex-nowrap gap-1">
            <select aria-label={`Mută ${i.doc}`} className={nativeSelect} value="" disabled={saving} onChange={e => move(i, e.target.value)}><option value="">mută în…</option><option value="__orig">scadența inițială</option><option value="R">Restanțe</option>{Array.from({ length: n }, (_, w) => <option key={w} value={diso(m0 + 7 * w + 4)}>S{isoWeek(m0 + 7 * w)} ({dayMon(m0 + 7 * w)})</option>)}</select>
            {i.paid ? <Button size="sm" variant="outline" disabled={saving} aria-label={`Nu e plătită ${i.doc}`} onClick={() => patch(i, UNMARK)}>Nu e plătită</Button>
              : <Button size="sm" variant="outline" disabled={saving} title="Plătită direct din bancă / cu cardul, fără fișier de plată: apare la achitat azi" aria-label={`Achitat ${i.doc}`} onClick={() => mark(i)}>Achitat</Button>}
            <Button size="sm" variant="outline" disabled={saving} title="Scoate din cash flow (ex. factură în litigiu)" aria-label={`Exclude ${i.doc}`} onClick={() => { setReason(''); setExcl([i]); }}>Exclude</Button>
            <Button size="sm" variant="ghost" aria-label={`Detalii ${i.doc} ${i.partener}`} title="Dată exactă, plată parțială" onClick={() => openDialog(i)}>…</Button>
          </div></td>
        </tr>)}
        {!sorted.length && <tr><td colSpan={11} className="px-3 py-8 text-center text-muted-foreground">Nicio factură pentru filtrele alese.</td></tr>}</tbody>
        {sorted.length > 0 && <tfoot><tr className="bg-muted/50 font-semibold"><td />{!dir && <td />}<td className={TD} colSpan={5}>Total {sorted.length} documente{new Set(sorted.map(i => i.ccy)).size > 1 && <span className="font-normal text-muted-foreground"> (≈ {lei(sorted.reduce((a, i) => a + i.ron, 0))} RON)</span>}</td>
          <td className={cn(TD, NUM)}>{fmtSums(sumsByCcy(sorted, i => i.ccy, i => i.val))}</td><td className={cn(TD, NUM)}>{fmtSums(sumsByCcy(sorted, i => i.ccy, i => i.val - i.rem))}</td><td className={cn(TD, NUM)}>{fmtSums(sumsByCcy(sorted, i => i.ccy, i => i.rem))}</td><td /></tr></tfoot>}
      </table></div>
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
        <span className="text-muted-foreground">Totalurile includ toate paginile. {all.length} documente în cash flow, din {data.rows.length} deschise în Senior.</span>
        <span className="flex items-center gap-3"><Button variant="outline" size="sm" aria-label="Pagina anterioară" disabled={!page} onClick={() => setUrl({ pagina: String(page - 1) })}><ArrowLeft className="h-4 w-4" /></Button>Pagina {page + 1} / {Math.max(1, Math.ceil(sorted.length / PAGE))}<Button variant="outline" size="sm" aria-label="Pagina următoare" disabled={(page + 1) * PAGE >= sorted.length} onClick={() => setUrl({ pagina: String(page + 1) })}><ArrowRight className="h-4 w-4" /></Button></span>
      </div></>}
    </Panel>
    <Compensations data={data} save={save} saving={saving} />

    <Dialog open={pairsOpen} onOpenChange={setPairsOpen}>
      <DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Compensează {pairs.length} perechi cu aceeași sumă</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">Fiecare storno sau încasare nealocată se închide cu factura de aceeași sumă a aceluiași partener. Ambele ies din cash flow; le poți readuce din „Compensări efectuate”. În Senior nu se schimbă nimic.</p>
        <table className="w-full text-sm"><thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Partener</th><th className={cn(TH, 'text-left')}>Storno / avans</th><th className={cn(TH, 'text-left')}>Factură</th><th className={cn(TH, 'text-right')}>Sumă</th></tr></thead>
          <tbody>{pairs.map(([a, b]) => <tr key={a.key} className="border-b"><td className={TD}>{a.partener}</td><td className={TD}>{a.doc}</td><td className={TD}>{b.doc}</td><td className={cn(TD, NUM)}>{money(b.rem)} {b.ccy}</td></tr>)}</tbody></table>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setPairsOpen(false)}>Renunță</Button><Button disabled={saving || !pairs.length} onClick={compensatePairs}>Compensează {pairs.length} perechi</Button></div>
      </DialogContent>
    </Dialog>
    <Dialog open={!!excl} onOpenChange={o => !o && setExcl(null)}>
      <DialogContent><DialogHeader><DialogTitle>Exclude din cash flow · {excl?.length === 1 ? `${excl[0].partener} ${excl[0].doc}` : `${excl?.length} facturi`}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">Factura rămâne în Senior, dar nu mai intră în cash flow până o repui din „Scoase din cash flow”.</p>
        <div className="flex gap-2"><Input aria-label="Motivul excluderii" autoFocus placeholder="Motiv (obligatoriu) — ex. plătită cu cardul, în litigiu" value={reason} onChange={e => setReason(e.target.value)} /><Button disabled={saving || !reason.trim()} onClick={doExclude}>Exclude</Button></div>
      </DialogContent>
    </Dialog>
    <Dialog open={!!active} onOpenChange={o => !o && setActive(null)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {active && <>
          <DialogHeader><DialogTitle>{active.partener} · {active.doc}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Rest: <strong>{money(active.rem)} {active.ccy}</strong> · emisă {dayRo(active.data)} · scadență Senior {dayRo(active.scad)} · în cash flow {dayRo(active.due)}.</p>
          <section className="space-y-2 border-t pt-3">
            <h3 className="font-medium">Mută scadența pe o zi anume</h3>
            <div className="flex flex-wrap gap-2"><Input type="date" aria-label="Scadență nouă" className="w-44" value={moveTo} onChange={e => setMoveTo(e.target.value)} />
              <Button disabled={!moveTo || saving} onClick={() => { patch(active, { to: moveTo }); setActive(null); }}>Mută</Button>
              {activeAj.to && <Button variant="outline" disabled={saving} onClick={() => { patch(active, { to: null }); setActive(null); }}>Revino la scadența calculată</Button>}</div>
          </section>
          <section className="space-y-2 border-t pt-3">
            <h3 className="font-medium">Plată parțială</h3>
            {markOf(activeAj) ? <div className="space-y-2"><p className="text-sm">Marcată plătită pe {dayRo(String(markOf(activeAj)!.at))}{markOf(activeAj)!.amount != null ? `, ${money(markOf(activeAj)!.amount!)} ${active.ccy}` : ', integral'}. Rămâne în „De verificat cu Senior” până o închide Senior.</p>
              <Button variant="outline" disabled={saving} onClick={() => { patch(active, UNMARK); setActive(null); }}>Nu e plătită · pune-o înapoi în cash flow</Button></div>
              : <div className="flex flex-wrap gap-2"><Input aria-label="Sumă parțială" className="w-40" inputMode="decimal" placeholder="sumă plătită" value={amount} onChange={e => setAmount(e.target.value)} />
                <Button variant="outline" disabled={saving || !(partial > 0) || partial >= Math.abs(active.rem)} onClick={() => { patch(active, { marcat_la: '@now', sursa_marcaj: 'manual', suma: active.rem < 0 ? -partial : partial }); setActive(null); }}>Marchează parțial</Button></div>}
            <p className="text-xs text-muted-foreground">Marcajul e temporar: suma iese din cash flow și apare în „De verificat cu Senior” până când plata e înregistrată în Senior.</p>
          </section>
        </>}
      </DialogContent>
    </Dialog>
  </div>;
}
