import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { format } from 'date-fns';
import { ro } from 'date-fns/locale';
import { Truck, Leaf, Package, ArrowRightLeft, Pencil, Download, ShoppingCart, Plus, Trash2, RotateCcw, Check } from 'lucide-react';
import {
  arrivalFor, arrivalDayForOrders, composeWeek, isArrivalDay, isSturdy, orderDeadline, summarizeTruck, truckLines, truckProposalEdits, TINY, TRUCK_MAX, TRUCK_MIN,
  type TruckDay, type TruckItem, type TruckMove,
} from '@/lib/achizitii/truckBuilder';
import { addDays, isoWeekday } from '@/lib/achizitii/truckRadar';
import { palletQuantityFor } from '@/lib/forecastGroups';
import { exportTrucks, type TruckSheet } from '@/lib/achizitii/truckExport';
import TruckOrderDialog, { type TruckOrderLine } from './TruckOrderDialog';
import PdfLanguageMenu from './PdfLanguageMenu';
import type { PdfLanguage } from '@/lib/purchaseOrderPdf';
import { useTruckOrigins } from '@/hooks/useTruckOrigins';
import { rowsByCountry, manifestForItems, routeTransportEdits } from '@/lib/achizitii/truckOrigins';
import TruckOriginSettings from './TruckOriginSettings';
import TruckManifestDialog from './TruckManifestDialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

const WD = ['Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ', 'Du'];
const p1 = (n: number) => n.toLocaleString('ro-RO', { maximumFractionDigits: 1, minimumFractionDigits: 0 });
const kg = (n: number, unit = 'kg') => `${Math.round(n).toLocaleString('ro-RO')} ${unit}`;
const wd = (d: string) => WD[isoWeekday(d) - 1];
const dLabel = (d: string) => `${wd(d)} ${d.slice(8, 10)}.${d.slice(5, 7)}`;
const norm = (s: string) => s.trim().toLowerCase();
const planHorizon = (today: string, arrivals: string[]) => {
  const last = arrivals.reduce((a, b) => a > b ? a : b, addDays(today, 13));
  return Math.min(90, Math.max(14, Math.round((Date.parse(last) - Date.parse(today)) / 86400000) + 1));
};

/** Production days a truck arriving on `d` brings goods for (e.g. Sunday → Lu, Ma). */
const covers = (d: string, arrivalDay: (day: string) => boolean) => Array.from({ length: 7 }, (_, i) => addDays(d, i + 1)).filter((p) => arrivalFor(p, arrivalDay) === d).map(wd).join(', ');

/** A line of a truck the buyer edited by hand (replaces the proposed "to order" goods of that truck). */
interface EditLine { id: string; name: string; kg: number; due?: string }
const STORE = 'achizitii-truck-edits-v1';
const loadEdits = (today: string): Record<string, EditLine[]> => {
  try {
    const all = JSON.parse(localStorage.getItem(STORE) || '{}') as Record<string, EditLine[]>;
    return Object.fromEntries(Object.entries(all).filter(([d, l]) => (d.includes('|') ? d.split('|')[1] : d) >= today && Array.isArray(l)));
  } catch { return {}; }
};

const TONE: Record<TruckDay['status'], string> = {
  full: 'border-crm-green bg-crm-green/10',
  under: 'border-crm-warning bg-crm-warning/10',
  over: 'border-destructive bg-destructive/10',
  merged: 'border-dashed border-muted-foreground/40 bg-muted/40',
  empty: 'border-dashed border-muted-foreground/40',
};
type View = TruckDay & { edited: boolean; extra: { key: string; productId: string; name: string; kg: number }[] };
const statusText = (d: View) =>
  d.status === 'full' ? 'camion complet'
  : d.status === 'under' && d.pallets < TINY ? 'prea puțin pentru un camion'
  : d.status === 'under' ? `lipsesc ${p1(d.missing)} pal`
  : d.status === 'over' ? `nu încap ${p1(d.over)} pal · al 2-lea camion`
  : d.status === 'merged' ? `fără camion · merge pe ${wd(d.mergedInto || d.day)}`
  : 'nimic de adus';
const moveText = (m: TruckMove, day: string) => m.to === day
  ? (m.kind === 'merge' ? `+${p1(m.pallets)} pal de ${wd(m.from)} (comasat)` : `+${p1(m.pallets)} pal de ${wd(m.from)}${m.kind === 'level' ? ' (plin)' : ''}`)
  : (m.kind === 'merge' ? `totul pe ${wd(m.to)}` : `−${p1(m.pallets)} pal pe ${wd(m.to)}`);

const Block: React.FC<{ icon: React.ReactNode; title: string; hint: string; items: TruckItem[] }> = ({ icon, title, hint, items }) => {
  const list = truckLines(items);
  const total = list.reduce((s, l) => s + (l.ordered + l.toOrder) / l.per, 0);
  const ordPal = list.reduce((s, l) => s + l.ordered / l.per, 0);
  return (
    <div className="rounded-md border p-3">
      <div className="flex items-center gap-2 font-medium">{icon}{title}<span className="ml-auto text-lg tabular-nums">{p1(total)} pal</span></div>
      <p className="text-xs tabular-nums text-muted-foreground">comandat {p1(ordPal)} pal · propus {p1(total - ordPal)} pal</p>
      <p className="text-xs text-muted-foreground mb-2">{hint}</p>
      {list.length === 0 ? <p className="text-sm text-muted-foreground">—</p> : (
        <div className="space-y-1 text-sm">{list.map((l) => (
          <div key={l.key} className="flex items-baseline gap-2 border-b last:border-0 py-0.5">
            <span className="flex-1 truncate">{l.name}{l.from.length > 0 && <span className="text-xs text-muted-foreground"> · din {l.from.map(wd).join(', ')}</span>}</span>
            {l.toOrder > 0 && <span className="tabular-nums font-medium">{kg(l.toOrder, l.unit)}</span>}
            {l.ordered > 0 && <span className="text-xs text-muted-foreground tabular-nums">{kg(l.ordered, l.unit)} comandat</span>}
            <span className="w-14 text-right tabular-nums text-muted-foreground">{p1((l.ordered + l.toOrder) / l.per)} pal</span>
          </div>))}</div>)}
    </div>
  );
};

/** Two weeks of daily trucks from Italy: one glance per day; on click details, manual edits, Excel and supplier orders. */
const TruckComposer: React.FC<{ rows: any[]; today: string; onOrdered?: () => void }> = ({ rows, today, onOrdered }) => {
  const [refused, setRefused] = useState<Set<string>>(new Set());
  const {origins,loading:originsLoading,error:originsError,reload:reloadOrigins} = useTruckOrigins();
  const [country,setCountry] = useState('Italia');
  const [manifestOpen,setManifestOpen] = useState(false);
  const [allEdits, setAllEdits] = useState<Record<string, EditLine[]>>(() => loadEdits(today));
  const routedEdits = useMemo(() => routeTransportEdits(allEdits,rows,origins),[allEdits,rows,origins]);
  const edits = useMemo(() => Object.fromEntries(Object.entries(routedEdits).filter(([key]) => key.startsWith(country+'|')).map(([key,value]) => [key.split('|')[1],value])),[routedEdits,country]);
  const setEdits = (update: (previous: Record<string,EditLine[]>) => Record<string,EditLine[]>) => setAllEdits(previous => {
    const routed=routeTransportEdits(previous,rows,origins);
    const scoped=Object.fromEntries(Object.entries(routed).filter(([key])=>key.startsWith(country+'|')).map(([key,value])=>[key.split('|')[1],value]));
    const keep=Object.fromEntries(Object.entries(routed).filter(([key])=>!key.startsWith(country+'|')));
    return {...keep,...Object.fromEntries(Object.entries(update(scoped)).map(([d,l]) => [country+'|'+d,l]))};
  });
  const [editing, setEditing] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [pdfLanguageIntent, setPdfLanguageIntent] = useState<PdfLanguage | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(allEdits)); } catch { /* storage full or blocked */ } }, [allEdits]);

  const extraArrivals = useMemo(() => Object.keys(edits).filter((d) => d >= today), [edits, today]);
  const countryRows = useMemo(() => rowsByCountry(rows,origins,today,planHorizon(today,extraArrivals)),[rows,origins,today,extraArrivals]);
  const planRows = countryRows.get(country) || [];
  const countryOptions = country === 'Italia' ? {} : {arrivalDay: () => true, consolidate: false, min: 0};
  const arrivalDay = useMemo(() => arrivalDayForOrders(planRows, country === 'Italia' ? isArrivalDay : () => true, extraArrivals), [planRows, country, extraArrivals]);
  const week = useMemo(() => composeWeek(planRows, today, {
    refused, extraArrivals, horizon: planHorizon(today, extraArrivals), ...countryOptions,
  }), [planRows, today, refused, extraArrivals, country]);
  const kgRows = useMemo(() => rows.filter((r) => r.productId && ((r.unit || 'kg').toLowerCase() === 'kg' || palletQuantityFor(r.name, r.unit))), [rows]);
  const rowByName = useMemo(() => new Map(kgRows.map((r) => [norm(r.name), r])), [kgRows]);
  const rowByKey = useMemo(() => new Map(kgRows.map((r) => [r.key, r])), [kgRows]);

  // What each truck really carries: the proposal, or the buyer's own list for the goods still to order.
  const makeView = (d: TruckDay, lines: EditLine[] | undefined, c: string): View => {
    if (!lines) return {...d,edited:false,extra:[]};
    const items=d.items.filter(i=>i.ordered);const extra:View['extra']=[];const noNorm:string[]=[];
    for (const l of lines) {
      const r=rowByName.get(norm(l.name));if (!r || !(l.kg>0)) continue;
      const per=palletQuantityFor(r.name,r.unit);
      if (!per) {extra.push({key:r.key,productId:r.productId,name:r.name,kg:l.kg});noNorm.push(r.name);continue;}
      items.push({key:r.key,name:r.name,unit:r.unit||'kg',kg:l.kg,per,sturdy:isSturdy(r.name),ordered:false,due:l.due||addDays(d.day,1)});
    }
    return {...d,items,...summarizeTruck(items,false,c==='Italia'?TRUCK_MIN:0),mergedInto:undefined,edited:true,extra,noNorm,movesIn:[],movesOut:[]};
  };
  const views:View[] = useMemo(()=>week.map(d=>makeView(d,edits[d.day],country)),[week,edits,rowByName,country]);
  const countryPlans = useMemo(() => new Map([...countryRows].map(([c,rs]) => {
    if(c===country)return [c,views] as const;
    const draft=Object.fromEntries(Object.entries(routedEdits).filter(([k])=>k.startsWith(c+'|')).map(([k,v])=>[k.split('|')[1],v]));
    const extra=Object.keys(draft).filter(d=>d>=today);
    return [c,composeWeek(rs,today,{horizon:planHorizon(today,extra),extraArrivals:extra,...(c==='Italia'?{}:{arrivalDay:()=>true,consolidate:false,min:0})}).map(d=>makeView(d,draft[d.day],c))] as const;
  })),[countryRows,today,country,views,routedEdits,rowByName]);
  const summaryDays=[...new Set([...countryPlans.values()].flatMap(ds=>ds.filter(d=>d.pallets>0).map(d=>d.day)))].sort();
  if (!rows.length) return null;
  if (originsLoading || originsError) return <div className="border rounded-md p-4 mb-4">{originsLoading ? 'Se încarcă țările camioanelor…' : <><p className="text-destructive">{originsError.message}</p><Button variant="outline" onClick={() => void reloadOrigins()}>Reîncearcă</Button></>}</div>;
  const sel = views.find((d) => d.day === day);
  const weeks = views.reduce<View[][]>((acc, d) => {
    const last = acc[acc.length - 1];
    if (last && isoWeekday(d.day) > isoWeekday(last[last.length - 1].day)) last.push(d); else acc.push([d]);
    return acc;
  }, []);
  const toggle = (id: string) => setRefused((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const refusedHere = sel ? [...refused].filter((id) => id.includes(sel.day)) : [];

  const setLines = (d: string, f: (l: EditLine[]) => EditLine[]) => setEdits((e) => ({ ...e, [d]: f(e[d] || []) }));
  const startEdit = (v: View) => {
    if (!edits[v.day]) {
      setEdits((e) => ({ ...e, [v.day]: truckProposalEdits(v.items) }));
    }
    setEditing(true);
  };
  const resetEdit = (d: string) => { setEdits((e) => { const n = { ...e }; delete n[d]; return n; }); setEditing(false); };
  const sheetOf = (v: View): TruckSheet => ({ day: v.day, covers: covers(v.day, arrivalDay), deadline: orderDeadline(v.day), lines: truckLines(v.items),
    noNorm: [...v.noNorm, ...v.extra.map((x) => `${x.name} ${kg(x.kg)}`)], edited: v.edited });
  const orderLines = (v: View): TruckOrderLine[] => [
    ...truckLines(v.items).filter((l) => l.toOrder > 0 && rowByKey.get(l.key)).map((l) => ({ key: l.key, productId: rowByKey.get(l.key).productId, name: l.name, unit: l.unit || 'kg', kg: l.toOrder })),
    ...v.extra,
  ];

  return (
    <Card className="mb-4">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base flex items-center gap-2"><Truck className="h-5 w-5" /> Camioane — următoarele 2 săptămâni</CardTitle>
          <Select value={country} onValueChange={c => {setCountry(c);setDay(null);setEditing(false);}}><SelectTrigger className="w-40"><SelectValue/></SelectTrigger><SelectContent>{[...new Set(['Italia',...countryRows.keys()])].map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select><TruckOriginSettings/>
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger asChild><Button size="sm" variant="outline"><Plus className="h-4 w-4 mr-1" /> Alege ziua camionului</Button></PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" locale={ro} defaultMonth={new Date(`${day || today}T12:00:00`)}
                selected={day ? new Date(`${day}T12:00:00`) : undefined}
                disabled={(d) => format(d, 'yyyy-MM-dd') < today || format(d, 'yyyy-MM-dd') > addDays(today, 89)}
                onSelect={(d) => {
                  if (!d) return;
                  const selectedDay = format(d, 'yyyy-MM-dd');
                  const arrivals = extraArrivals.includes(selectedDay) ? extraArrivals : [...extraArrivals, selectedDay];
                  const proposedDay = composeWeek(planRows, today, {
                    refused, extraArrivals: arrivals, horizon: planHorizon(today, arrivals), ...countryOptions,
                  }).find((truck) => truck.day === selectedDay);
                  const proposedLines = truckProposalEdits(proposedDay?.items || []);
                  setEdits((e) => ({ ...e, [selectedDay]: e[selectedDay] || proposedLines }));
                  setDay(selectedDay); setEditing(true); setCalendarOpen(false);
                }} initialFocus className="pointer-events-auto" />
            </PopoverContent>
          </Popover>
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => exportTrucks(views.filter((v) => v.status !== 'merged' && v.pallets > 0).map(sheetOf), `Camioane_${today.replace(/-/g, '')}.xlsx`)}>
            <Download className="h-4 w-4 mr-1" /> Export camioane · {country}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{country === 'Italia' ? `Italia · sosire marți–duminică · ${TRUCK_MIN}–${TRUCK_MAX} paleți/camion` : `${country} · transport separat · livrările își păstrează ziua`} · excepțiile păstrează data livrării</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {countryPlans.size > 1 && <Table><TableHeader><TableRow><TableHead>Sosire</TableHead>{[...countryPlans.keys()].map(c=><TableHead key={c} className="text-right whitespace-nowrap">{c} · paleți</TableHead>)}</TableRow></TableHeader><TableBody>{summaryDays.map(d=><TableRow key={d}><TableCell className="whitespace-nowrap">{dLabel(d)}</TableCell>{[...countryPlans].map(([c,ds])=>{const v=ds.find(v=>v.day===d);return <TableCell key={c} className="text-right"><Button variant="ghost" size="sm" className="tabular-nums" onClick={()=>{setCountry(c);setDay(d);setEditing(false);}}>{p1(v?.pallets||0)}</Button></TableCell>;})}</TableRow>)}<TableRow className="font-semibold"><TableCell>Total</TableCell>{[...countryPlans].map(([c,ds])=><TableCell key={c} className="text-right">{p1(ds.reduce((sum,d)=>sum+d.pallets,0))}</TableCell>)}</TableRow></TableBody></Table>}

        {weeks.map((w, wi) => {
          const live = w.filter((d) => d.status !== 'merged');
          const sum = live.reduce((s, d) => s + d.pallets, 0); const ordSum = live.reduce((s, d) => s + d.ordered, 0); const cap = live.filter((d) => d.pallets > 0).length * TRUCK_MAX;
          return (
          <div key={w[0].day} className="space-y-1">
            <div className="flex flex-wrap gap-x-3 text-xs">
              <span className="font-medium text-muted-foreground">{wi === 0 ? 'Săptămâna aceasta' : wi === 1 ? 'Săptămâna viitoare' : 'Mai departe'}</span>
              <span className={cn('tabular-nums', sum > cap + 0.05 ? 'text-destructive font-medium' : 'text-muted-foreground')}>
                {p1(sum)} pal în total (comandat {p1(ordSum)} · propus {p1(sum - ordSum)}) · {live.filter((d) => d.pallets > 0).length} camioane duc cel mult {cap} pal{sum > cap + 0.05 ? ` · ${p1(sum - cap)} pal nu încap în câte un camion pe zi` : ''}
              </span>
            </div>
            <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
              {w.map((d) => (
                <Button variant="ghost" key={d.day} type="button" onClick={() => { setDay(day === d.day ? null : d.day); setEditing(false); }}
                  className={cn('h-auto block w-full rounded-md border-2 p-2 text-left whitespace-normal transition-shadow', TONE[d.status], day === d.day && 'ring-2 ring-ring')}>
                  <div className="text-xs text-muted-foreground">{dLabel(d.day)} <span className="text-[10px]">· pt. {covers(d.day, arrivalDay)}</span></div>
                  {!isArrivalDay(d.day) && <div className="text-[10px] font-medium text-primary">Sosire excepțională</div>}
                  <div className="text-2xl font-semibold tabular-nums leading-tight">{d.status === 'merged' ? '—' : p1(d.pallets)}<span className="text-xs font-normal"> pal</span></div>
                  {d.status !== 'merged' && d.pallets > 0 && <div className="text-[11px] tabular-nums"><span className="font-medium">comandat {p1(d.ordered)}</span> · propus {p1(d.pallets - d.ordered)}</div>}
                  <div className="text-xs font-medium">{statusText(d)}</div>
                  {[...countryPlans].filter(([c]) => c !== country).map(([c,ds]) => {const other=ds.find(v=>v.day===d.day);return other && other.pallets>0 ? <div key={c} className="text-[11px] text-muted-foreground border-t mt-1 pt-1">{c}: {p1(other.pallets)} pal separat</div> : null;})}
                  {d.edited && <div className="text-[11px] font-medium text-primary">modificat de tine</div>}
                  {[...d.movesIn, ...d.movesOut].map((m) => <div key={m.id} className="text-[11px] text-muted-foreground">{moveText(m, d.day)}</div>)}
                </Button>))}
            </div>
          </div>);
        })}

        {sel && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 p-2">
              <div className="text-sm"><b>Camion {dLabel(sel.day)}</b> · pentru {covers(sel.day, arrivalDay)} · comanda se poate schimba până pe <b>{dLabel(orderDeadline(sel.day))}</b></div>
              <div className="ml-auto flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setManifestOpen(true)}><Truck className="h-4 w-4 mr-1"/>Vezi camion</Button>
                {!editing && <Button size="sm" variant="outline" onClick={() => startEdit(sel)}><Pencil className="h-4 w-4 mr-1" /> Modifică</Button>}
                <Button size="sm" variant="outline" onClick={() => exportTrucks([sheetOf(sel)], `Camion_${sel.day.replace(/-/g, '')}.xlsx`)}><Download className="h-4 w-4 mr-1" /> Export Excel</Button>
                <PdfLanguageMenu size="sm" label="Export PDF" disabled={orderLines(sel).length === 0} onSelect={(language) => { setPdfLanguageIntent(language); setOrdering(true); }} />
                <Button size="sm" onClick={() => { setPdfLanguageIntent(null); setOrdering(true); }} disabled={orderLines(sel).length === 0}><ShoppingCart className="h-4 w-4 mr-1" /> Generează comanda</Button>
              </div>
            </div>

            {editing && edits[sel.day] ? (
              <div className="rounded-md border p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">Ce comanzi pentru camionul acesta</span>
                  <span className="ml-auto text-sm tabular-nums">{p1(sel.pallets)} pal · {statusText(sel)}</span>
                </div>
                {sel.items.some((i) => i.ordered) && (
                  <p className="text-xs text-muted-foreground">Deja comandat (rămâne): {truckLines(sel.items.filter((i) => i.ordered)).map((l) => `${l.name} ${kg(l.ordered, l.unit)}`).join(' · ')}</p>)}
                <datalist id="truck-products">{kgRows.map((r) => <option key={r.key} value={r.name} />)}</datalist>
                <div className="divide-y">
                  {edits[sel.day].map((l) => {
                    const r = rowByName.get(norm(l.name)); const per = r ? palletQuantityFor(r.name, r.unit) : null;
                    return (
                      <div key={l.id} className="flex flex-wrap items-center gap-2 py-1.5">
                        <div className="flex-1 min-w-[160px]">
                          <Input list="truck-products" value={l.name} placeholder="Alege produsul…" aria-label="Produs"
                            onChange={(e) => setLines(sel.day, (ls) => ls.map((x) => x.id === l.id ? { ...x, name: e.target.value } : x))} />
                          {l.name && !r && <span className="text-[11px] text-destructive">produs necunoscut în forecast</span>}
                        </div>
                        <Input type="number" min={0} className="w-24 text-right" value={l.kg || ''} aria-label={`Cantitate ${l.name} (${r?.unit || 'kg'})`}
                          onChange={(e) => setLines(sel.day, (ls) => ls.map((x) => x.id === l.id ? { ...x, kg: Number(e.target.value) || 0 } : x))} />
                        <span className="text-sm text-muted-foreground">{r?.unit || 'kg'}</span>
                        <span className="w-20 text-right text-sm tabular-nums text-muted-foreground">{per ? `${p1(l.kg / per)} pal` : r ? 'fără normă' : '—'}</span>
                        <Button size="icon" variant="ghost" aria-label={`Scoate ${l.name}`} onClick={() => setLines(sel.day, (ls) => ls.filter((x) => x.id !== l.id))}><Trash2 className="h-4 w-4" /></Button>
                      </div>);
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setLines(sel.day, (ls) => [...ls, { id: `new-${Date.now()}`, name: '', kg: 0 }])}><Plus className="h-4 w-4 mr-1" /> Adaugă produs</Button>
                  <Button size="sm" variant="ghost" onClick={() => resetEdit(sel.day)}><RotateCcw className="h-4 w-4 mr-1" /> Revino la propunere</Button>
                  <Button size="sm" className="ml-auto" onClick={() => setEditing(false)}><Check className="h-4 w-4 mr-1" /> Gata</Button>
                </div>
                <p className="text-xs text-muted-foreground">Ca să înlocuiești un produs, scrie alt nume pe rândul lui. Modificările rămân salvate pe acest calculator până generezi comanda; tabelul de jos arată în continuare calculul, iar după ce comanda e salvată o vede și el.</p>
              </div>
            ) : sel.status !== 'merged' && (
              <div className="grid gap-3 md:grid-cols-2">
                <Block icon={<Leaf className="h-4 w-4" />} title="Perisabile" hint="Salate, frunze, aromate — vin cu camionul dinaintea zilei de producție (cel mult cu o zi mai devreme când camionul ei e plin)." items={sel.items.filter((i) => !i.sturdy)} />
                <Block icon={<Package className="h-4 w-4" />} title="Rezistente" hint="Căpățâni și radicchio — pot veni cu câteva zile mai devreme ca să umple camioanele." items={sel.items.filter((i) => i.sturdy)} />
              </div>)}

            {!sel.edited && (sel.movesIn.length > 0 || sel.movesOut.length > 0 || refusedHere.length > 0) && (
              <div className="rounded-md border p-3 space-y-2">
                <div className="flex items-center gap-2 font-medium"><ArrowRightLeft className="h-4 w-4" /> Mutări propuse</div>
                {[...sel.movesIn, ...sel.movesOut].map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="flex-1">{m.kind === 'merge' ? `Comanda de ${dLabel(m.from)} vine pe camionul de ${dLabel(m.to)}` : `${p1(m.pallets)} pal (${kg(m.kg)}) ${m.names.join(', ')} vin ${dLabel(m.to)} în loc de ${dLabel(m.from)}${m.kind === 'level' ? ` (camionul de ${wd(m.from)} era plin)` : ''}`}</span>
                    <Button size="sm" variant="outline" onClick={() => toggle(m.id)}>Nu muta</Button>
                  </div>))}
                {refusedHere.map((id) => (
                  <div key={id} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span className="flex-1">Mutare refuzată ({id.split(':')[1].split('>').map(wd).join(' → ')})</span>
                    <Button size="sm" variant="ghost" onClick={() => toggle(id)}>Mută totuși</Button>
                  </div>))}
              </div>)}
            {!editing && sel.status === 'over' && (
              <p className="text-sm rounded-md border border-destructive bg-destructive/10 p-2">Nici după mutarea pe camioanele de dinainte nu încap {p1(sel.over)} paleți. Apasă „Modifică” ca să tai sau să înlocuiești din marfă, altfel trebuie al doilea camion.</p>)}
            {!editing && sel.status === 'under' && sel.pallets < TINY && (
              <p className="text-sm rounded-md border border-crm-warning bg-crm-warning/10 p-2">Ziua aceasta are doar {p1(sel.pallets)} paleți și nu încape pe camionul din ziua dinainte (acela e deja plin cu marfă comandată). Adaug-o la comanda din ziua dinainte dacă furnizorul mai poate încărca, altfel pleacă un camion aproape gol.</p>)}
            {sel.status === 'merged' && !editing && (
              <div className="flex flex-wrap items-center gap-2 text-sm rounded-md border p-3">
                <span className="flex-1">Ziua aceasta are sub 3 paleți, așa că vine pe camionul de {dLabel(sel.mergedInto || sel.day)}.</span>
                <Button size="sm" variant="outline" onClick={() => toggle(`merge:${sel.day}>${sel.mergedInto}`)}>Nu comasa</Button>
              </div>)}
            {sel.noNorm.length > 0 && <p className="text-xs text-muted-foreground">Fără normă de palet (nu intră în paleți): {sel.noNorm.join(', ')}</p>}
            <TruckManifestDialog open={manifestOpen} onOpenChange={setManifestOpen} day={sel.day} lines={[...manifestForItems(sel.items.filter(i=>i.ordered),planRows),...manifestForItems(sel.items.filter(i=>!i.ordered),rows)]}/>
            <TruckOrderDialog open={ordering} onOpenChange={setOrdering} day={sel.day} dayLabel={dLabel(sel.day)} lines={ordering ? orderLines(sel) : []}
              autoPreparePdf={pdfLanguageIntent} onCreated={() => { resetEdit(sel.day); onOrdered?.(); }} />
          </div>)}
      </CardContent>
    </Card>
  );
};
export default TruckComposer;
