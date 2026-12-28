import React, { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Download, ArrowLeft, ArrowRight, Info, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import * as XLSX from 'xlsx-js-style';
import { argusFetch } from '@/lib/argusApi';
import { scopeLiveReport, selectLiveRows, selectionTotals, partnerSubtotals, type ViewFilters, type LiveReport } from '@/lib/liveSituationView';
import { periodLabel, shiftDay } from '@/lib/argusDashboardPeriod';
import BackToHubButton from '@/components/BackToHubButton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Report = LiveReport;
const sections = [{id:'orders',name:'Comenzi deschise',scope:'Data planificată în interval'}, {id:'invoices',name:'Facturi neîncasate',scope:'Scadențe în interval'}, {id:'payables',name:'Facturi de plătit',scope:'Scadențe în interval'}, {id:'stock',name:'Stoc în depozite',scope:'Stoc scriptic acum · nu depinde de interval'}, {id:'deliveries',name:'Livrări rămase',scope:'Data livrării în interval'}];
const n = (value:number) => value.toLocaleString('ro-RO',{maximumFractionDigits:2});
const display = (value:unknown) => value == null || value === '' ? '—' : typeof value === 'number' ? n(value) : String(value);
export default function LiveSituationPage() {
  const [params,setParams] = useSearchParams();
  const today = new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Bucharest'});
  const weekday = (new Date(today+'T12:00:00Z').getUTCDay()+6)%7;
  const validDay = (v:string|null) => v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? v : null;
  const from = validDay(params.get('de_la')) || today, to = validDay(params.get('pana_la')) || shiftDay(today,6-weekday);
  const invalid = from>to || Date.parse(to)-Date.parse(from)>370*86400000;
  const section = sections.find(s => s.id===params.get('sectiune')) || sections[0];
  const financial = section.id === 'invoices' || section.id === 'payables';
  const status = financial ? params.get('stare') || '' : '';
  const statuses = ['Întârziată','Scadentă azi','În următoarele 7 zile','În termen','Fără scadență','Credit nealocat'];
  const search = params.get('cautare') || '', page = Math.max(0,Number(params.get('pagina'))||0);
  const [detail,setDetail] = useState<(string|number|null)[]|null>(null);
  const update = (values:Record<string,string>) => setParams(prev => {const next=new URLSearchParams(prev);Object.entries(values).forEach(([k,v])=>v?next.set(k,v):next.delete(k));return next;});
  const queries = useQueries({queries:sections.map(s => ({queryKey:['live-situation',s.id,from,to],queryFn:()=>argusFetch<Report>('live_situation',{}, {section:s.id,from,to}),enabled:!invalid,staleTime:60000,refetchInterval:5*60000,refetchIntervalInBackground:false}))});
  const reports=queries.map((q,i)=>q.data?scopeLiveReport(q.data,sections[i].id,from,to,today):undefined);
  const index=sections.indexOf(section), query=queries[index], report=reports[index];
  const partner = params.get('partener') || '';
  const minDays = financial ? params.get('min_zile') || '' : '', maxDays = financial ? params.get('max_zile') || '' : '';
  const sortColumn = report ? report.columns.indexOf(params.get('sortare') || '') : -1;
  const descending = params.get('sens') === 'desc';
  const filters: ViewFilters = {search, partner: section.id === 'stock' ? '' : partner, status, minDays, maxDays, sortColumn:sortColumn<0?undefined:sortColumn, descending};
  const rows=selectLiveRows(report?.rows || [],section.id,filters);
  const filteredTotals = selectionTotals(rows,section.id);
  const subtotals = financial ? partnerSubtotals(rows) : [];
  const invalidDays = financial && minDays !== '' && maxDays !== '' && Number(minDays)>Number(maxDays);
  const sortBy = (column:string) => update({sortare:column,sens:params.get('sortare')===column&&!descending?'desc':'asc',pagina:'0'});
  const filterNote = `Căutare: ${search||'—'}; Partener: ${partner||'—'}; Stare: ${status||'Toate'}; Zile întârziere: ${minDays||'—'}–${maxDays||'—'}; Sortare: ${params.get('sortare')||'implicită'} ${descending?'descrescător':'crescător'}`;
  const safePage=Math.min(page,Math.max(0,Math.ceil(rows.length/50)-1));
  const choose=(start:string,end:string)=>update({de_la:start,pana_la:end,pagina:'0'});
  const exportExcel=()=>{
    const book=XLSX.utils.book_new();
    queries.forEach((q,i)=>{if(!q.data)return;const r=reports[i], active=i===index;
      const data=active?rows:r.rows, totals=active?filteredTotals:r.totals;
      const groups=active?subtotals:[];
      const sheet=XLSX.utils.aoa_to_sheet([[sections[i].name],['Interval ales',from,to],['Citit la',r.readAt],[r.note],[active?'Secțiunea activă: filtrele și sortarea din ecran, toate paginile.':'Toate liniile din intervalul ales; stocul este actual.'],[active?filterNote:''],[],r.columns,...data,[],[active?'Subtotaluri selecție':'Totaluri separate'],...totals.map(t=>[t.unit,t.quantity]),...(groups.length?[[],['Subtotaluri pe partener'],['Partener','Linii','Sold pozitiv (lei)','Credite nealocate (lei)'],...groups.map(g=>[g.partner,g.count,g.positive,g.credits])]:[])]);
      sheet['!cols']=r.columns.map(()=>({wch:24}));XLSX.utils.book_append_sheet(book,sheet,sections[i].name.slice(0,31));});
    XLSX.writeFile(book,`Situatie-live_${today}.xlsx`);
  };
  return <div className="container mx-auto p-3 md:p-6 space-y-5">
    <div className="flex flex-wrap justify-between gap-3"><div><h1 className="text-2xl font-bold">Situație live</h1><p className="text-muted-foreground">Ce avem deschis, de încasat, de plătit și de livrat — calculat din date, fără AI.</p></div><BackToHubButton/></div>
    <Card className="p-4 space-y-3"><div className="flex flex-wrap gap-2 items-end">
      <label className="text-sm">Început orizont<Input type="date" aria-label="Început orizont" value={from} onChange={e=>update({de_la:e.target.value,pagina:'0'})}/></label>
      <label className="text-sm">Sfârșit orizont<Input type="date" aria-label="Sfârșit orizont" value={to} onChange={e=>update({pana_la:e.target.value,pagina:'0'})}/></label>
      <Button variant="outline" onClick={()=>choose(today,today)}>Azi</Button>
      <Button variant="outline" onClick={()=>choose(shiftDay(today,-weekday),shiftDay(today,6-weekday))}>Săptămâna aceasta</Button>
      <Button variant="outline" onClick={()=>choose(today.slice(0,7)+'-01',new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7)),0)).toISOString().slice(0,10))}>Luna aceasta</Button>
      <Button variant="outline" onClick={()=>choose(today,today.slice(0,4)+'-12-31')}>Până la 31 decembrie</Button>
      <Button variant="outline" disabled={invalid||queries.some(q=>q.isFetching)} onClick={()=>queries.forEach(q=>q.refetch())}><RefreshCw className="w-4 h-4 mr-2"/>Reîncarcă</Button>
      <Button disabled={invalid||queries.some(q=>!q.data||q.isError||q.isFetching)} onClick={exportExcel}><Download className="w-4 h-4 mr-2"/>Export Excel · 5 foi</Button>
    </div><p className="text-sm text-muted-foreground flex gap-2"><Info className="w-4 h-4 shrink-0"/>Interval ales: {periodLabel(from,to)}. Facturile sunt filtrate după scadență, comenzile după data planificată și livrările după data livrării. Pentru restanțe mai vechi, mută data de început în trecut. Doar stocul rămâne situația actuală, indiferent de interval. Recitire automată la 5 minute cât pagina este deschisă.</p>{invalid&&<p role="alert" className="text-destructive">Alege date în ordine, pentru cel mult un an.</p>}</Card>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">{sections.map((s,i)=><button key={s.id} onClick={()=>update({sectiune:s.id,pagina:'0',cautare:'',stare:'',partener:'',min_zile:'',max_zile:'',sortare:'',sens:''})} className={`rounded-lg border p-4 text-left bg-card ${s.id===section.id?'border-primary ring-1 ring-primary':''}`}><div className="font-semibold">{s.name}</div><div className="text-xs text-muted-foreground mt-1">{s.scope}</div><div className="text-2xl font-semibold mt-3">{queries[i].isPending?'…':queries[i].isError?'Indisponibil':(s.id==='invoices'||s.id==='payables'||s.id==='stock')?`${n(reports[i]?.totals[0]?.quantity||0)} lei`:reports[i]?.rows.length??'—'}</div><div className="text-xs text-muted-foreground">{s.id==='invoices'?'Sold pozitiv de încasat':s.id==='payables'?'Sold pozitiv de plătit':s.id==='stock'?`${reports[i]?.rows.length ?? 0} loturi · evaluare la ultimul NIR${(reports[i]?.totals.find(t=>t.unit==='loturi fără preț verificat')?.quantity || 0)>0?' · total parțial':''}`:'linii / loturi · clic pentru detalii'}</div></button>)}</div>
    <Card className="p-4 space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">{section.name}</h2><Input aria-label="Caută în secțiune" className="max-w-sm" placeholder="Client, furnizor, produs, document…" value={search} onChange={e=>update({cautare:e.target.value,pagina:'0'})}/></div>
      {financial&&<div className="flex flex-wrap gap-2" aria-label="Filtre scadențe"><Button variant={!status?'default':'outline'} onClick={()=>update({stare:'',pagina:'0'})}>Toate scadențele</Button>{statuses.map(value=><Button key={value} variant={status===value?'default':'outline'} onClick={()=>update({stare:value,pagina:'0'})}>{value}</Button>)}</div>}
      <div className="flex flex-wrap gap-3 items-end">
        {section.id!=='stock'&&<label className="text-sm">{section.id==='payables'?'Furnizor':section.id==='invoices'||section.id==='deliveries'?'Client':'Partener'}<Input aria-label="Caută după partener" placeholder={section.id==='payables'?'Numele furnizorului…':'Numele clientului / partenerului…'} value={partner} onChange={e=>update({partener:e.target.value,pagina:'0'})}/></label>}
        {financial&&<><label className="text-sm">Întârziere minimă (zile)<Input type="number" min="0" step="1" aria-label="Întârziere minimă (zile)" value={minDays} onChange={e=>update({min_zile:e.target.value,pagina:'0'})}/></label><label className="text-sm">Întârziere maximă (zile)<Input type="number" min="0" step="1" aria-label="Întârziere maximă (zile)" value={maxDays} onChange={e=>update({max_zile:e.target.value,pagina:'0'})}/></label><Button variant="outline" onClick={()=>update({sortare:'Zile întârziere',sens:'desc',pagina:'0'})}>Cele mai întârziate</Button></>}
        <Button variant="outline" onClick={()=>update({cautare:'',stare:'',partener:'',min_zile:'',max_zile:'',sortare:'',sens:'',pagina:'0'})}>Resetează filtrele și sortarea</Button>
      </div>
      {invalidDays&&<p role="alert" className="text-destructive">Întârzierea minimă trebuie să fie cel mult egală cu cea maximă.</p>}
      {financial&&<p className="text-xs text-muted-foreground">Limitele de zile sunt inclusive. Când filtrezi după zile, creditele și liniile fără scadență sunt excluse.</p>}
      {query.isPending&&!invalid&&<p>Se citesc datele secțiunii…</p>}
      {query.isError&&<div role="alert" className="text-destructive"><p>{query.error.message}</p><Button variant="outline" onClick={()=>query.refetch()}>Reîncearcă secțiunea</Button></div>}
      {report&&!query.isError&&<><p className="text-sm text-muted-foreground">{report.note}</p><p className="text-xs text-muted-foreground">Ultima citire: {new Date(report.readAt).toLocaleString('ro-RO',{timeZone:'Europe/Bucharest'})}{query.isFetching?' · Se actualizează…':''}. {rows.length} din {report.rows.length} linii afișate.</p>
        <p className="text-sm font-medium">Totaluri generale · {section.id === 'stock' ? 'stoc actual' : 'intervalul ales'}</p><div className="flex flex-wrap gap-2">{report.totals.map(t=><span key={t.unit} className="border rounded-md px-3 py-2 text-sm"><strong>{n(t.quantity)}</strong> {t.unit}</span>)}</div>
        <div className="rounded-lg border p-3 space-y-2" aria-label="Subtotaluri selecție"><p className="text-sm font-semibold">Subtotaluri selecție · {rows.length} linii, toate paginile</p><div className="flex flex-wrap gap-2">{filteredTotals.map(t=><span key={t.unit} className="text-sm border rounded-md px-3 py-2"><strong>{n(t.quantity)}</strong> {t.unit}</span>)}</div><p className="text-xs text-muted-foreground">{financial?'Soldurile pozitive și creditele sunt separate, fără compensare automată.':section.id==='orders'?'Cantități planificate, separate pe tip / depozit și UM.':section.id==='stock'?'Valoare în lei la ultimul preț NIR, separată pe depozit; loturile fără preț nu sunt incluse.':'Cantități separate pe UM.'}</p></div>
        {financial&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-semibold">Subtotaluri pe {section.id==='payables'?'furnizor':'client'} · {subtotals.length} parteneri</summary><div className="max-h-72 overflow-y-auto mt-3 space-y-2">{subtotals.map(g=><div key={g.partner} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm"><button className="text-left underline decoration-dotted" onClick={()=>update({partener:g.partner,pagina:'0'})}>{g.partner}</button><span>{g.count} linii · <strong>{n(g.positive)} lei {section.id==='payables'?'de plătit':'de încasat'}</strong> · {n(g.credits)} lei credite</span></div>)}{!subtotals.length&&<p>Niciun partener pentru selecția curentă.</p>}</div></details>}
        <Table wrapperClassName="max-h-[600px]"><TableHeader><TableRow>{report.columns.map((c,j)=><TableHead className="whitespace-nowrap sticky top-0 bg-card" key={c} aria-sort={sortColumn===j?(descending?"descending":"ascending"):"none"}><button className="flex items-center gap-2 py-3 font-medium" onClick={()=>sortBy(c)} aria-label={`Sortează după ${c}`}>{c}{sortColumn===j?(descending?<ArrowDown className="w-3 h-3"/>:<ArrowUp className="w-3 h-3"/>):<ArrowUpDown className="w-3 h-3 text-muted-foreground"/>}</button></TableHead>)}</TableRow></TableHeader><TableBody>{rows.slice(safePage*50,safePage*50+50).map((row,i)=><TableRow key={safePage*50+i} onClick={()=>setDetail(row)} className="cursor-pointer">{row.map((v,j)=><TableCell key={j} className={typeof v==='number'?'text-right tabular-nums':'min-w-[100px]'}>{j===0?<button className="text-left underline decoration-dotted" aria-label={`Detalii ${display(v)} ${display(row[1])}`} onClick={()=>setDetail(row)}>{display(v)}</button>:display(v)}</TableCell>)}</TableRow>)}{rows.length===0&&<TableRow><TableCell colSpan={report.columns.length}>Nicio linie pentru această selecție.</TableCell></TableRow>}</TableBody></Table>
        <div className="flex items-center justify-end gap-3"><Button variant="outline" aria-label="Pagina anterioară" disabled={!safePage} onClick={()=>update({pagina:String(safePage-1)})}><ArrowLeft className="w-4 h-4"/></Button><span>Pagina {safePage+1} / {Math.max(1,Math.ceil(rows.length/50))}</span><Button variant="outline" aria-label="Pagina următoare" disabled={(safePage+1)*50>=rows.length} onClick={()=>update({pagina:String(safePage+1)})}><ArrowRight className="w-4 h-4"/></Button></div><p className="text-xs text-muted-foreground">Sortarea și subtotalurile selecției includ toate paginile filtrate. Excel păstrează filtrele și sortarea secțiunii active; celelalte foi includ toate liniile din intervalul ales (stocul rămâne actual). Totalurile generale sunt pentru interval, înainte de filtrele suplimentare.</p>
      </>}
    </Card>
    <Dialog open={!!detail} onOpenChange={open=>!open&&setDetail(null)}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Detalii — {section.name}</DialogTitle></DialogHeader>{detail&&report&&<><p className="text-sm text-muted-foreground">{report.note}</p><dl className="space-y-3">{report.columns.map((c,i)=><div key={c} className="flex justify-between gap-4 border-b pb-2"><dt className="text-muted-foreground">{c}</dt><dd className="font-medium text-right">{display(detail[i])}</dd></div>)}</dl></>}</DialogContent></Dialog>
  </div>;
}