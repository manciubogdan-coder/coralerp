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
import { trialWeek, idleProductionDays, firstOpenArrival, type TrialLine, type TrialDay } from '@/lib/achizitii/trialComposer';
import { DEFAULT_RADAR_BY_TYPE } from '@/lib/achizitii/truckRadar';
import { argusFetch } from '@/lib/argusApi';
import { useQuery } from '@tanstack/react-query';
import { formatInTimeZone } from 'date-fns-tz';
import { TRUCK_MAX, TRUCK_MIN } from '@/lib/achizitii/truckBuilder';
import ClientOrdersForecast from './ClientOrdersForecast';
import TruckOrderDialog, { type TruckOrderLine } from './TruckOrderDialog';
import { trialOrders, trialOrderStatus, trialComparison, trialWorkbook, trialOrderFingerprint, trialOpeningStock } from '@/lib/achizitii/trialOperations';
import { supabase } from '@/integrations/supabase/client';
import { deliverFile } from '@/lib/fileDownload';
import XLSX from 'xlsx-js-style';
import { decisionContext } from '@/lib/achizitii/orderCheck';
import { toast } from '@/hooks/use-custom-toast';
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

/** Trial suggestions stay separate; explicit launches use the existing supplier-order flow. */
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
  const [ordering,setOrdering]=useState(false),[compare,setCompare]=useState(false),[showOrders,setShowOrders]=useState(false);
  const onRows=useCallback((r:OriginRow[])=>setRows(r),[]);
  const onLoadState=useCallback((s:{loading:boolean;error:string|null})=>setState(s),[]);
  const originsRead=useTruckOrigins(!suppliedOrigins);
  const origins=suppliedOrigins||originsRead.origins;
  const source=suppliedRows||rows;
  const countries=useMemo(()=>[...new Set(['Italia',...source.map(r=>{const s=proposedSupplier(r);return supplierCountry(s.supplierId,s.supplier,origins);})])],[source,origins]);
  // Order deadline from the purchasing radar rules (order day + advance days + transit), not a fixed "tomorrow".
  const radar=useQuery({queryKey:['radar-settings'],queryFn:()=>argusFetch<{settings:Record<string,any>}>('radar_settings'),staleTime:600000,retry:1,enabled:!suppliedRows});
  const rule={...DEFAULT_RADAR_BY_TYPE['materii-prime'],...(radar.data?.settings?.['materii-prime']||{})};
  const firstOpen=firstOpenArrival(today,formatInTimeZone(new Date(),'Europe/Bucharest','HH:mm'),rule);
  const useIdle=params.get('test_inchise')!=='0';
  const idleKey=useMemo(()=>useIdle?idleProductionDays(today,addDays(arrival,9)).join(','):'',[useIdle,today,arrival]);
  const idle=useMemo(()=>idleKey?idleKey.split(','):[],[idleKey]);
  const week=useMemo(()=>trialWeek(source,today,arrival,{target,days:maxDays,half,country,origins,firstOpen,idleDays:idle}),[source,today,arrival,maxDays,half,country,origins,firstOpen,idle]);
  const selected=week.find(d=>d.day===params.get('test_zi'))||week[0];
  const day=selected?.day||arrival;
  const plan=selected.plan;
  const loading=!suppliedRows&&(state.loading||originsRead.loading);
  const error=!suppliedRows&&(state.error||originsRead.error?.message);
  const actual=trialOrders(source,day,country,origins);
  const orderedByKey=useMemo(()=>{
    const map=new Map<string,{qty:number;supplier:string;row:OriginRow}>();
    for(const {row,order} of actual){const cur=map.get(row.key);if(cur)cur.qty+=order.qty;else map.set(row.key,{qty:order.qty,supplier:order.supplier,row});}
    return map;
  },[actual]);
  const openingByKey=useMemo(()=>new Map(source.map(r=>[r.key,trialOpeningStock(r,today,day)])),[source,today,day]);
  const shown=plan.lines.filter(l=>l.quantity>0||l.earlyShortage||(orderedByKey.get(l.row.key)?.qty||0)>0);
  const extraOrdered=useMemo(()=>{const keys=new Set(plan.lines.map(l=>l.row.key));return [...orderedByKey.values()].filter(o=>!keys.has(o.row.key));},[orderedByKey,plan.lines]);
  const proposed=plan.lines.reduce((s,l)=>s+l.quantity,0);
  const comparison=useMemo(()=>trialComparison(source,selected,today,country,origins),[source,selected,today,country,origins]);
  const orderLines=useMemo<TruckOrderLine[]>(()=>plan.lines.filter(l=>l.quantity>0&&l.row.productId).map(l=>({key:l.row.key,productId:l.row.productId!,name:l.row.name,unit:l.row.unit,kg:l.quantity,suggested:l.quantity,supplierId:proposedSupplier(l.row).supplierId})),[plan]);
  const refresh=()=>{setRows([]);setState({loading:true,error:null});setTick(t=>t+1);void originsRead.reload();};
  const exportPlan=async(days:TrialDay[])=>{
    try { const wb=trialWorkbook(source,days,today,country,origins); const data=XLSX.write(wb,{bookType:'xlsx',type:'array'});
      await deliverFile(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`Camioane_Test_${country}_${days[0].day}.xlsx`);
    } catch(e) {toast({title:'Exportul nu a putut fi generat',description:e instanceof Error?e.message:String(e),variant:'destructive'});}
  };
  const verifyOrders=async()=>{
    const ids=[...new Set(orderLines.map(l=>l.productId))], until=addDays(day,14);
    const fresh:any[]=[];
    for(let i=0;i<ids.length;i+=50) for(let off=0;;) {
      const {data,error}=await supabase.from('product_orders').select('id,product_id,supplier_id,quantity_ordered,expected_delivery_date,status').in('product_id',ids.slice(i,i+50)).gte('expected_delivery_date',today).lte('expected_delivery_date',until).order('id').range(off,off+999);
      if(error)throw error; if(!data?.length)break; fresh.push(...data);off+=data.length;
    }
    const known=source.filter(r=>ids.includes(r.productId!)).flatMap(r=>(r.orderLines||[]).filter(o=>o.day>=today&&o.day<=until).map(o=>({id:o.id,product_id:r.productId,supplier_id:o.supplierId,quantity_ordered:o.qty,expected_delivery_date:o.day,status:o.status})));
    if(trialOrderFingerprint(known)!==trialOrderFingerprint(fresh)) {refresh();throw new Error('Comenzile s-au schimbat între timp. Închide această fereastră, așteaptă recalcularea și verifică noul supliment înainte de lansare.');}
  };
  return <section className="space-y-4 min-w-0">
    <div><h2 className="text-lg font-semibold">Comandă cumulată · Test</h2><p className="text-sm text-muted-foreground">Propunerile nu sunt comenzi. Starea arată comenzile reale; exportul nu le lansează.</p></div>
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-sm space-y-1">Prima zi din plan<Input aria-label="Prima zi din plan" type="date" min={addDays(today,1)} max={addDays(today,14)} value={arrival} onChange={e=>put('test_sosire',e.target.value)} /></label>
      <div className="w-40"><span className="text-sm">Țara camionului</span><Select value={country} onValueChange={v=>put('test_tara',v)}><SelectTrigger aria-label="Țara camionului"><SelectValue /></SelectTrigger><SelectContent className="max-h-64 overflow-y-auto">{countries.map(c=><SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>

      <div className="w-40"><span className="text-sm">Cumulare maximă</span><Select value={String(maxDays)} onValueChange={v=>put('test_zile',v)}><SelectTrigger aria-label="Cumulare maximă"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="3">3 zile</SelectItem><SelectItem value="4">4 zile</SelectItem></SelectContent></Select></div>
      <label className="flex items-center gap-2 text-sm pb-2"><Checkbox checked={half} onCheckedChange={v=>put('test_jumatati',v?'1':'0')} />½ palet la frunze</label>
      <label className="flex items-center gap-2 text-sm pb-2"><Checkbox checked={useIdle} onCheckedChange={v=>put('test_inchise',v?'1':'0')} />Fără consum pe 24 dec și 1 ian</label>
      <Button variant="outline" disabled={loading} onClick={refresh}>Actualizează datele</Button>
    </div>
    <p className="text-sm text-muted-foreground">Se mai poate comanda pentru sosiri din <b>{short(firstOpen)}</b> încolo (comanda se dă cu {rule.advanceDays} zile înainte de încărcare, până la ora {rule.cutoff}; tranzit {rule.transitDays} zi). {idle.length>0?<>Producție oprită (24 dec / 1 ian): <b>{idle.map(short).join(', ')}</b> — nu se scade consum în ele.</>:useIdle?'În acest interval producția lucrează în fiecare zi (se oprește doar pe 24 dec și 1 ian).':'Consumul mediu se scade și pe 24 dec / 1 ian.'}</p>
    {loading?<p role="status">Se citește proiecția zilnică…</p>:error?<p role="alert" className="text-destructive">{error}</p>:<>
      <div className="flex flex-wrap gap-2" aria-label="Plan pe 7 zile">{week.map(d=>{
        const dayOrders=trialOrders(source,d.day,country,origins), proposedQty=d.plan.lines.reduce((s,l)=>s+l.quantity,0), proposedPal=d.plan.lines.reduce((s,l)=>s+l.pallets,0);
        const showSplit=d.plan.existingPallets>0||proposedPal>0||dayOrders.length>0||proposedQty>0;
        return <Button key={d.day} variant={d.day===day?'default':'outline'} className={`h-auto flex-col items-start text-left py-2 ${d.status==='under'&&d.day!==day?'border-destructive text-destructive':''} ${d.trucks===0&&d.day!==day?'text-muted-foreground':''}`} onClick={()=>{put('test_zi',d.day);setDetail(null);}} aria-label={`Plan ${date(d.day)}`}><span>{short(d.day)}</span><span>{dayLabel(d)}</span>{showSplit&&<span className="text-xs">Comandat {fmt(d.plan.existingPallets)} · Propus {fmt(proposedPal)} pal</span>}<span className="text-xs">{trialOrderStatus(dayOrders,proposedQty)}</span></Button>;
      })}</div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={()=>setShowOrders(v=>!v)}>Comenzi existente ({actual.length})</Button>
        <Button variant="outline" onClick={()=>setCompare(v=>!v)}>Compară cu proiecția</Button>
        <Button variant="outline" onClick={()=>void exportPlan([selected])}>Excel camionul zilei</Button>
        <Button variant="outline" onClick={()=>void exportPlan(week)}>Excel plan 7 zile</Button>
        <Button onClick={()=>setOrdering(true)} disabled={!orderLines.length||selected.status==='closed'||plan.unavailable.length>0||plan.unknown.length>0||plan.lines.some(l=>l.quantity>0&&!l.row.productId)}>Lansează suplimentul</Button>
      </div>
      <p className="text-sm"><b>{trialOrderStatus(actual,proposed)}</b> · {actual.length} linii reale pentru sosirea din {date(day)}, {country}. Propunerea este doar suplimentul peste ce este deja comandat.</p>
      {showOrders&&<div className="overflow-auto rounded-md border"><Table><TableHeader><TableRow>{['Produs','Furnizor','Cantitate comandată','Stare','Lansată la'].map(h=><TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{actual.map(({row,order})=><TableRow key={order.id}><TableCell>{row.name}</TableCell><TableCell>{order.supplier}</TableCell><TableCell>{fmt(order.qty)} {row.unit}</TableCell><TableCell>{order.status==='ordered'?'Lansată':order.status==='delivered'?'Recepționată':order.status==='pending'?'În pregătire':order.status}</TableCell><TableCell>{date(order.orderDate?.slice(0,10)||null)}</TableCell></TableRow>)}</TableBody></Table>{!actual.length&&<p className="p-3 text-sm">Nu există comenzi pentru această zi și țară.</p>}</div>}
      {compare&&<div className="space-y-2"><p className="text-sm">Pentru sosirea {date(day)}, comparăm cu „Comandă sugerată” din coloana {date(addDays(day,-1))} a proiecției zi cu zi. Diferența compară doar cantitățile suplimentare; ambele calcule țin cont de comenzile lansate. Testul poate muta marfa între zile pentru a completa camioanele{idle.length>0?` și nu scade consum în ${idle.map(short).join(', ')}, pe când proiecția scade media zilei`:''}.</p><div className="overflow-auto rounded-md border"><Table><TableHeader><TableRow>{['Produs','UM','Deja comandat','Sugerat proiecție','Propunere test','Diferență','Total cu propunere'].map(h=><TableHead key={h} className="whitespace-nowrap">{h}</TableHead>)}</TableRow></TableHeader><TableBody>{comparison.map(c=><TableRow key={c.key}><TableCell>{c.name}</TableCell><TableCell>{c.unit}</TableCell><TableCell>{fmt(c.ordered)}</TableCell><TableCell>{fmt(c.projected)}</TableCell><TableCell>{fmt(c.proposed)}</TableCell><TableCell>{fmt(c.difference)}</TableCell><TableCell>{fmt(c.total)}</TableCell></TableRow>)}</TableBody></Table></div></div>}
      <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
        <p className="text-lg font-semibold">{wd(day)} {date(day)} · {dayLabel(selected)}</p>
        {selected.trucks>0&&selected.status!=='closed'&&<p className="text-sm text-muted-foreground">Încărcare {short(addDays(day,-1))}, sosire {short(day)}, în producție din {short(addDays(day,1))}.</p>}
        <p className="text-sm">{selected.status==='noload'?'Duminica nu se încarcă în Italia, deci luni nu sosește camion. Necesarul acestor zile este pe camionul dinainte.'
          :selected.status==='none'?'Nimic urgent pentru această sosire: marfa necesară vine cu camioanele dinainte.'
          :selected.status==='merged'?`Erau urgenți doar ${fmt(selected.moved??0)} paleți. Au fost puși pe camionul de ${short(selected.mergedInto!)}, care avea loc.`
          :selected.status==='closed'?`Pentru această sosire nu se mai poate comanda: termenul a fost ${short(addDays(day,-rule.advanceDays-rule.transitDays))}, ora ${rule.cutoff}. Se arată doar ce este deja comandat: ${fmt(plan.existingPallets)} paleți; nu se propune nimic nou.`
          :selected.status==='under'?`Urgent până la următorul camion: ${fmt(plan.urgentPallets-plan.existingPallets)} paleți; deja comandat: ${fmt(plan.existingPallets)}. În zilele următoare nu mai este necesar care să poată veni mai devreme, iar camionul dinainte nu îl poate prelua. Rămâne sub minimul de ${TRUCK_MIN} paleți — hotărăști tu dacă îl aduci așa.`
          :`Deja comandat: ${fmt(plan.existingPallets)} paleți. Urgent până la următorul camion, cu aceștia: ${fmt(plan.urgentPallets)} paleți. ${plan.overflow?`Urgentul depășește ${fmt(TRUCK_MAX)} paleți și camioanele dinainte sunt pline: forțat într-un camion sau ${selected.trucks} camioane.`:plan.pallets>plan.urgentPallets+0.05?'Restul este necesarul zilelor următoare, adus acum ca să umple camionul.':''}`}</p>
        <p className="text-xs text-muted-foreground">Reguli aplicate: Italia încarcă Lu–Sâ și sosește Ma–Du (luni doar dacă există deja comandă); sosirile al căror termen de comandă a trecut sunt închise; producția se oprește doar pe 24 dec și 1 ian (nu se scade consum în aceste două zile); camion {TRUCK_MIN}–{fmt(TRUCK_MAX)} paleți; pornește doar dacă există marfă urgentă și se completează cu necesarul zilelor următoare; sub 3 paleți sau sub minim, marfa trece pe camionul dinainte dacă are loc; frunze și aromate cel mult 3 zile înainte de folosire, căpățâni cel mult 5. Se scad stocul, comenzile lansate și propunerile camioanelor dinainte.</p>
      </div>
      {plan.unknown.length>0&&<p role="alert" className="text-destructive">Fără normă de palet: {plan.unknown.join(', ')}. Nu sunt incluse în totalul paleților.</p>}
      {plan.unavailable.length>0&&<p role="alert" className="text-destructive">Stoc proiectat necunoscut: {plan.unavailable.join(', ')}. Simularea este incompletă pentru aceste produse.</p>}
      {shown.some(l=>l.earlyShortage)&&<p role="alert" className="text-destructive">Produsele marcate ajung pe minus înainte ca marfa de pe acest camion să poată fi folosită, iar camioanele dinainte nu mai pot fi comandate. Planul nu le poate acoperi singur: cere azi supliment pe un camion deja comandat sau ia din altă sursă. Deschide calculul ca să vezi ziua și cantitatea.</p>}
      <p className="text-sm text-muted-foreground"><b>Stoc început zi livrare ({date(day)})</b>: aceeași valoare ca „Stoc înc.” din Proiecție zi cu zi, înainte de intrările și consumul zilei, fără propunerile nelansate ale testului. Proiecția zilnică rămâne neschimbată, inclusiv consumul mediu pe 24 dec și 1 ian; testul poate exclude aceste două zile.</p>
      <p className="text-sm text-muted-foreground"><b>Necesar urgent</b> (fosta coloană „Prima zi”): cantitatea suplimentară necesară până când poate fi folosită marfa următorului camion; poate acoperi mai multe zile, nu este o dată. <b>Necesar cumulat</b>: necesarul extins pe zilele următoare.</p>
      <div className="overflow-auto max-h-[65vh] rounded-md border"><Table>
        <TableHeader className="sticky top-0 bg-background z-10"><TableRow>{['Produs','Furnizor','Stoc început zi livrare','Necesar urgent','Necesar cumulat','Deja comandat','Propunere','Paleți propuși','Ajunge până','Calcul'].map(h=><TableHead key={h} className="whitespace-nowrap">{h}</TableHead>)}</TableRow></TableHeader>
        <TableBody>
          {shown.map(l=>{const ordered=orderedByKey.get(l.row.key)?.qty||0; return <TableRow key={l.row.key}><TableCell className="min-w-36">{l.row.name}{l.earlyShortage&&<span className="block text-xs text-destructive">Lipsă înainte de sosire</span>}</TableCell><TableCell>{l.supplier}</TableCell><TableCell className="whitespace-nowrap" title={`Stoc la începutul zilei ${date(day)}, înainte de intrări și consum`}>{fmt(openingByKey.get(l.row.key)??null)} {l.row.unit}</TableCell><TableCell className="whitespace-nowrap">{fmt(l.immediate)} {l.row.unit}</TableCell><TableCell className="whitespace-nowrap">{fmt(l.cumulative)} {l.row.unit}</TableCell><TableCell className={`whitespace-nowrap ${ordered>0?'font-medium':'text-muted-foreground'}`}>{fmt(ordered)} {l.row.unit}</TableCell><TableCell className={`whitespace-nowrap ${l.quantity>0?'font-semibold':'text-muted-foreground'}`}>{fmt(l.quantity)} {l.row.unit}</TableCell><TableCell>{l.per?fmt(l.pallets):'—'}</TableCell><TableCell className="whitespace-nowrap">{date(l.coveredUntil)}</TableCell><TableCell><Button size="sm" variant="outline" onClick={()=>setDetail(l)} aria-label={`Verifică ${l.row.name}`}>Verifică</Button></TableCell></TableRow>;})}
          {extraOrdered.map(o=><TableRow key={o.row.key}><TableCell className="min-w-36">{o.row.name}</TableCell><TableCell>{o.supplier}</TableCell><TableCell className="whitespace-nowrap">{fmt(openingByKey.get(o.row.key)??null)} {o.row.unit}</TableCell><TableCell>—</TableCell><TableCell>—</TableCell><TableCell className="whitespace-nowrap font-medium">{fmt(o.qty)} {o.row.unit}</TableCell><TableCell className="whitespace-nowrap text-muted-foreground">0 {o.row.unit}</TableCell><TableCell>—</TableCell><TableCell>—</TableCell><TableCell>—</TableCell></TableRow>)}
        </TableBody>
      </Table></div>
      {!shown.length&&!extraOrdered.length&&!plan.unavailable.length&&<p>Nu este necesar să aduci marfă pentru selecția aceasta.</p>}
      <p className="text-xs text-muted-foreground">„Ajunge până” este estimat pe consumul proiecției, nu o garanție de prospețime. Excel și PDF nu lansează comenzi. „Lansează suplimentul” deschide verificarea furnizorilor și cantităților; salvarea se face numai cu „Lansează comanda”.</p>
    </>}
    <Dialog open={!!detail} onOpenChange={open=>!open&&setDetail(null)}><DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Calcul · {detail?.row.name}</DialogTitle><DialogDescription>Sosire {date(day)}; disponibil pentru producție din {date(addDays(day,1))}. Stoc final fără propunere include comenzile lansate și propunerile zilelor anterioare.</DialogDescription></DialogHeader>{detail&&<>
      <p className="text-sm text-destructive">Lipsă anterioară sosirii: {fmt(detail.pastShortage)} {detail.row.unit}. Separată de necesarul viitor, nu este comandată din nou.</p>
      <p className="text-sm">Necesar = max(0, tampon − stoc final fără propunere), maximul din zilele cumulate, nu suma deficitelor. Tampon: {fmt(detail.row.buffer||0)} {detail.row.unit}.</p>
      <p className="text-sm">Rotunjire la {fmt(detail.step)} {detail.row.unit}; normă {fmt(detail.per)} {detail.row.unit}/palet. Propunere {fmt(detail.quantity)} {detail.row.unit}. {detail.quantity<detail.cumulative?'Cumularea a fost redusă pentru ținta camionului; zilele neacoperite se văd mai jos.':`Adaos de rotunjire: ${fmt(detail.rounding)} ${detail.row.unit}.`}</p>
      <div className="overflow-auto"><Table><TableHeader><TableRow>{['Zi','Consum estimat','Comandat pe zi','Stoc fără propunere','Stoc cu propunere'].map(h=><TableHead key={h} className="whitespace-nowrap">{h}</TableHead>)}</TableRow></TableHeader><TableBody>{detail.daily.slice(0,8).map(d=><TableRow key={d.day}><TableCell className="whitespace-nowrap">{date(d.day)}</TableCell><TableCell>{fmt(d.consumption)}</TableCell><TableCell>{fmt(d.ordered)}</TableCell><TableCell>{fmt(d.before)}</TableCell><TableCell className={d.after!=null&&d.after<0?'text-destructive font-semibold':''}>{fmt(d.after)}</TableCell></TableRow>)}</TableBody></Table></div>
    </>}</DialogContent></Dialog>
    {ordering&&<TruckOrderDialog open={ordering} onOpenChange={setOrdering} day={day} dayLabel={date(day)} lines={orderLines}
      beforeLaunch={verifyOrders} supplierAllowed={(id,name)=>supplierCountry(id,name,origins)===country}
      contextFor={(id,d)=>{const r=source.find(r=>r.productId===id);return r?decisionContext(r,d,today,false):null;}}
      onCreated={()=>{setOrdering(false);refresh();}}/>}
    {!suppliedRows&&<div className="hidden" aria-hidden><HiddenForecast key={tick} inventoryType="materii-prime" onRows={onRows} onLoadState={onLoadState} /></div>}
  </section>;
}