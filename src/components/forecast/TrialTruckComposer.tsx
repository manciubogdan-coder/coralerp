import React, { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useTruckOrigins } from '@/hooks/useTruckOrigins';
import { businessDay } from '@/lib/forecastReconciliation';
import { addDays } from '@/lib/achizitii/truckRadar';
import { proposedSupplier, supplierCountry, type OriginRow } from '@/lib/achizitii/truckOrigins';
import { trialWeek, type TrialLine, type TrialDay } from '@/lib/achizitii/trialComposer';
import { TRUCK_MAX, TRUCK_MIN } from '@/lib/achizitii/truckBuilder';
import ClientOrdersForecast from './ClientOrdersForecast';
const fmt=(n:number|null) => n==null?'—':n.toLocaleString('ro-RO',{maximumFractionDigits:1});
const date=(d:string|null)=>d?`${d.slice(8,10)}.${d.slice(5,7)}.${d.slice(0,4)}`:'—';
const HiddenForecast=React.memo(ClientOrdersForecast);
const WEEKDAYS=['Du','Lu','Ma','Mi','Jo','Vi','Sâ'];
const wd=(d:string)=>WEEKDAYS[new Date(`${d}T12:00:00Z`).getUTCDay()];
const short=(d:string)=>`${wd(d)} ${d.slice(8,10)}.${d.slice(5,7)}`;
/** What one day of the plan means, in the buyer's words. */
const dayLabel=(d:TrialDay)=>d.status==='noload'?'Nu se încarcă':d.status==='none'?'Fără camion':d.status==='merged'?`Fără camion · ${fmt(d.moved??0)} pal pe ${short(d.mergedInto!)}`
  :d.status==='closed'?(d.plan.pallets>0?`Închis · ${fmt(d.plan.pallets)} pal comandați`:'Închis')
  :d.status==='under'?`${fmt(d.plan.pallets)} pal · sub ${TRUCK_MIN}`:`${d.trucks} ${d.trucks===1?'camion':'camioane'} · ${fmt(d.plan.pallets)} pal`;

/** A read-only trial beside the established forecast; no order, stock or load mutations. */
export default function TrialTruckComposer({ suppliedRows, suppliedOrigins }: { suppliedRows?: OriginRow[]; suppliedOrigins?: ReturnType<typeof useTruckOrigins>['origins'] } = {}) {
  const today=businessDay(new Date().toISOString());
  const [params,setParams]=useSearchParams();
  const put=(key:string,value:string)=>setParams(prev=>{const p=new URLSearchParams(prev);p.set(key,value);return p;},{replace:true});
  const asked=params.get('test_sosire')||'';
  const arrival=/^\d{4}-\d{2}-\d{2}$/.test(asked)&&asked>=addDays(today,1)&&asked<=addDays(today,14)?asked:addDays(today,2);
  const target=26;
  const maxDays=Number(params.get('test_zile'))===3?3:4;
  const half=params.get('test_jumatati')!=='0';
  const country=params.get('test_tara')||'Italia';
  const [rows,setRows]=useState<OriginRow[]>([]),[tick,setTick]=useState(0);
  const [state,setState]=useState({loading:true,error:null as string|null});
  const [detail,setDetail]=useState<TrialLine|null>(null);
  const onRows=useCallback((r:OriginRow[])=>setRows(r),[]);
  const onLoadState=useCallback((s:{loading:boolean;error:string|null})=>setState(s),[]);
  const originsRead=useTruckOrigins(!suppliedOrigins);
  const origins=suppliedOrigins||originsRead.origins;
  const source=suppliedRows||rows;
  const countries=useMemo(()=>[...new Set(['Italia',...source.map(r=>{const s=proposedSupplier(r);return supplierCountry(s.supplierId,s.supplier,origins);})])],[source,origins]);
  const week=useMemo(()=>trialWeek(source,today,arrival,{target,days:maxDays,half,country,origins}),[source,today,arrival,maxDays,half,country,origins]);
  const selected=week.find(d=>d.day===params.get('test_zi'))||week[0];
  const day=selected?.day||arrival;
  const plan=selected.plan;
  const loading=!suppliedRows&&(state.loading||originsRead.loading);
  const error=!suppliedRows&&(state.error||originsRead.error?.message);
  const shown=plan.lines.filter(l=>l.quantity>0||l.earlyShortage);
  return <section className="space-y-4 min-w-0">
    <div><h2 className="text-lg font-semibold">Comandă cumulată · Test</h2><p className="text-sm text-muted-foreground">Simulare, nu comandă reală. Proiecția actuală rămâne neschimbată.</p></div>
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-sm space-y-1">Prima zi din plan<Input aria-label="Prima zi din plan" type="date" min={addDays(today,1)} max={addDays(today,14)} value={arrival} onChange={e=>put('test_sosire',e.target.value)} /></label>
      <div className="w-40"><span className="text-sm">Țara camionului</span><Select value={country} onValueChange={v=>put('test_tara',v)}><SelectTrigger aria-label="Țara camionului"><SelectValue /></SelectTrigger><SelectContent className="max-h-64 overflow-y-auto">{countries.map(c=><SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>

      <div className="w-40"><span className="text-sm">Cumulare maximă</span><Select value={String(maxDays)} onValueChange={v=>put('test_zile',v)}><SelectTrigger aria-label="Cumulare maximă"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="3">3 zile</SelectItem><SelectItem value="4">4 zile</SelectItem></SelectContent></Select></div>
      <label className="flex items-center gap-2 text-sm pb-2"><Checkbox checked={half} onCheckedChange={v=>put('test_jumatati',v?'1':'0')} />½ palet la frunze</label>
      <Button variant="outline" disabled={loading} onClick={()=>{setRows([]);setState({loading:true,error:null});setTick(t=>t+1);void originsRead.reload();}}>Actualizează datele</Button>
    </div>
    {loading?<p role="status">Se citește proiecția zilnică…</p>:error?<p role="alert" className="text-destructive">{error}</p>:<>
      <div className="flex flex-wrap gap-2" aria-label="Plan pe 7 zile">{week.map(d=><Button key={d.day} variant={d.day===day?'default':'outline'} className={`h-auto flex-col items-start py-2 ${d.status==='under'&&d.day!==day?'border-destructive text-destructive':''} ${d.trucks===0&&d.day!==day?'text-muted-foreground':''}`} onClick={()=>{put('test_zi',d.day);setDetail(null);}} aria-label={`Plan ${date(d.day)}`}><span>{short(d.day)}</span><span>{dayLabel(d)}</span></Button>)}</div>
      <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
        <p className="text-lg font-semibold">{wd(day)} {date(day)} · {dayLabel(selected)}</p>
        {selected.trucks>0&&selected.status!=='closed'&&<p className="text-sm text-muted-foreground">Încărcare {short(addDays(day,-1))}, sosire {short(day)}, în producție din {short(addDays(day,1))}.</p>}
        <p className="text-sm">{selected.status==='noload'?'În ziua dinainte nu se încarcă în Italia, deci nu sosește camion. Necesarul acestor zile este pe camionul dinainte.'
          :selected.status==='none'?'Nimic urgent pentru această sosire: marfa necesară vine cu camioanele dinainte.'
          :selected.status==='merged'?`Erau urgenți doar ${fmt(selected.moved??0)} paleți. Au fost puși pe camionul de ${short(selected.mergedInto!)}, care avea loc.`
          :selected.status==='closed'?`Camionul acesta este deja închis (se încarcă azi sau mâine). Se arată doar ce este comandat: ${fmt(plan.existingPallets)} paleți; nu se propune nimic nou.`
          :selected.status==='under'?`Urgent până la următorul camion: ${fmt(plan.urgentPallets-plan.existingPallets)} paleți; deja comandat: ${fmt(plan.existingPallets)}. În zilele următoare nu mai este necesar care să poată veni mai devreme, iar camionul dinainte nu îl poate prelua. Rămâne sub minimul de ${TRUCK_MIN} paleți — hotărăști tu dacă îl aduci așa.`
          :`Deja comandat: ${fmt(plan.existingPallets)} paleți. Urgent până la următorul camion, cu aceștia: ${fmt(plan.urgentPallets)} paleți. ${plan.overflow?`Urgentul depășește ${fmt(TRUCK_MAX)} paleți și camioanele dinainte sunt pline: forțat într-un camion sau ${selected.trucks} camioane.`:plan.pallets>plan.urgentPallets+0.05?'Restul este necesarul zilelor următoare, adus acum ca să umple camionul.':''}`}</p>
        <p className="text-xs text-muted-foreground">Reguli aplicate: Italia încarcă Lu–Sâ și sosește Ma–Du (luni doar dacă există deja comandă); camionul de azi și de mâine este închis; camion {TRUCK_MIN}–{fmt(TRUCK_MAX)} paleți; pornește doar dacă există marfă urgentă și se completează cu necesarul zilelor următoare; sub 3 paleți sau sub minim, marfa trece pe camionul dinainte dacă are loc; frunze și aromate cel mult 3 zile înainte de folosire, căpățâni cel mult 5. Se scad stocul, comenzile lansate și propunerile camioanelor dinainte.</p>
      </div>
      {plan.unknown.length>0&&<p role="alert" className="text-destructive">Fără normă de palet: {plan.unknown.join(', ')}. Nu sunt incluse în totalul paleților.</p>}
      {plan.unavailable.length>0&&<p role="alert" className="text-destructive">Stoc proiectat necunoscut: {plan.unavailable.join(', ')}. Simularea este incompletă pentru aceste produse.</p>}
      {shown.some(l=>l.earlyShortage)&&<p role="alert" className="text-destructive">Există lipsuri înainte ca marfa nouă să poată fi folosită. Deschide calculul produselor marcate; această sosire nu rezolvă lipsurile anterioare.</p>}
      <div className="overflow-auto max-h-[65vh] rounded-md border"><Table>
        <TableHeader className="sticky top-0 bg-background z-10"><TableRow>{['Produs','Furnizor','Prima zi','Necesar cumulat','Propunere','Paleți','Ajunge până','Calcul'].map(h=><TableHead key={h} className="whitespace-nowrap">{h}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{shown.map(l=><TableRow key={l.row.key}><TableCell className="min-w-36">{l.row.name}{l.earlyShortage&&<span className="block text-xs text-destructive">Lipsă înainte de sosire</span>}</TableCell><TableCell>{l.supplier}</TableCell><TableCell className="whitespace-nowrap">{fmt(l.immediate)} {l.row.unit}</TableCell><TableCell className="whitespace-nowrap">{fmt(l.cumulative)} {l.row.unit}</TableCell><TableCell className="font-semibold whitespace-nowrap">{fmt(l.quantity)} {l.row.unit}</TableCell><TableCell>{l.per?fmt(l.pallets):'—'}</TableCell><TableCell className="whitespace-nowrap">{date(l.coveredUntil)}</TableCell><TableCell><Button size="sm" variant="outline" onClick={()=>setDetail(l)} aria-label={`Verifică ${l.row.name}`}>Verifică</Button></TableCell></TableRow>)}</TableBody>
      </Table></div>
      {!shown.length&&!plan.unavailable.length&&<p>Nu este necesar să aduci marfă pentru selecția aceasta.</p>}
      <p className="text-xs text-muted-foreground">„Ajunge până” este estimat pe consumul proiecției, nu o garanție de prospețime. Nu se salvează și nu se lansează nicio comandă din acest test.</p>
    </>}
    <Dialog open={!!detail} onOpenChange={open=>!open&&setDetail(null)}><DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Calcul · {detail?.row.name}</DialogTitle><DialogDescription>Sosire {date(day)}; disponibil pentru producție din {date(addDays(day,1))}. Stoc final fără propunere include comenzile lansate și propunerile zilelor anterioare.</DialogDescription></DialogHeader>{detail&&<>
      <p className="text-sm text-destructive">Lipsă anterioară sosirii: {fmt(detail.pastShortage)} {detail.row.unit}. Separată de necesarul viitor, nu este comandată din nou.</p>
      <p className="text-sm">Necesar = max(0, tampon − stoc final fără propunere), maximul din zilele cumulate, nu suma deficitelor. Tampon: {fmt(detail.row.buffer||0)} {detail.row.unit}.</p>
      <p className="text-sm">Rotunjire la {fmt(detail.step)} {detail.row.unit}; normă {fmt(detail.per)} {detail.row.unit}/palet. Propunere {fmt(detail.quantity)} {detail.row.unit}. {detail.quantity<detail.cumulative?'Cumularea a fost redusă pentru ținta camionului; zilele neacoperite se văd mai jos.':`Adaos de rotunjire: ${fmt(detail.rounding)} ${detail.row.unit}.`}</p>
      <div className="overflow-auto"><Table><TableHeader><TableRow>{['Zi','Consum estimat','Comandat pe zi','Stoc fără propunere','Stoc cu propunere'].map(h=><TableHead key={h} className="whitespace-nowrap">{h}</TableHead>)}</TableRow></TableHeader><TableBody>{detail.daily.slice(0,8).map(d=><TableRow key={d.day}><TableCell className="whitespace-nowrap">{date(d.day)}</TableCell><TableCell>{fmt(d.consumption)}</TableCell><TableCell>{fmt(d.ordered)}</TableCell><TableCell>{fmt(d.before)}</TableCell><TableCell className={d.after!=null&&d.after<0?'text-destructive font-semibold':''}>{fmt(d.after)}</TableCell></TableRow>)}</TableBody></Table></div>
    </>}</DialogContent></Dialog>
    {!suppliedRows&&<div className="hidden" aria-hidden><HiddenForecast key={tick} inventoryType="materii-prime" onRows={onRows} onLoadState={onLoadState} /></div>}
  </section>;
}