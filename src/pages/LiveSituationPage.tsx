import React, { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Download, ArrowLeft, ArrowRight, Info } from 'lucide-react';
import * as XLSX from 'xlsx-js-style';
import { argusFetch } from '@/lib/argusApi';
import { periodLabel, shiftDay } from '@/lib/argusDashboardPeriod';
import BackToHubButton from '@/components/BackToHubButton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Report = { columns: string[]; rows: (string | number | null)[][]; totals: {unit:string; quantity:number}[]; note:string; readAt:string };
const sections = [{id:'orders',name:'Comenzi deschise',scope:'Acum'}, {id:'invoices',name:'Facturi neîncasate',scope:'Solduri acum'}, {id:'payables',name:'Facturi de plătit',scope:'Solduri furnizori acum'}, {id:'stock',name:'Stoc în depozite',scope:'Stoc scriptic acum'}, {id:'deliveries',name:'Livrări rămase',scope:'Până la sfârșitul ales'}];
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
  const index=sections.indexOf(section), query=queries[index], report=query.data;
  const rows=report?.rows.filter(row => (!status || row[7] === status) && row.some(v=>String(v??'').toLocaleLowerCase('ro').includes(search.toLocaleLowerCase('ro')))) || [];
  const safePage=Math.min(page,Math.max(0,Math.ceil(rows.length/50)-1));
  const choose=(start:string,end:string)=>update({de_la:start,pana_la:end,pagina:'0'});
  const exportExcel=()=>{
    const book=XLSX.utils.book_new();
    queries.forEach((q,i)=>{if(!q.data)return;const r=q.data;const sheet=XLSX.utils.aoa_to_sheet([[sections[i].name],['Orizont livrări',from,to],['Citit la',r.readAt],[r.note],[],r.columns,...r.rows,[],['Totaluri separate'],...r.totals.map(t=>[t.unit,t.quantity])]);sheet['!cols']=r.columns.map(()=>({wch:24}));XLSX.utils.book_append_sheet(book,sheet,sections[i].name.slice(0,31));});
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
    </div><p className="text-sm text-muted-foreground flex gap-2"><Info className="w-4 h-4 shrink-0"/>Orizont livrări: {periodLabel(from,to)}. Pentru restanțe mai vechi, mută data de început în trecut. Comenzile, soldurile și stocul arată situația actuală, nu istoricul acestui interval. Recitire automată la 5 minute cât pagina este deschisă.</p>{invalid&&<p role="alert" className="text-destructive">Alege date în ordine, pentru cel mult un an.</p>}</Card>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">{sections.map((s,i)=><button key={s.id} onClick={()=>update({sectiune:s.id,pagina:'0',cautare:'',stare:''})} className={`rounded-lg border p-4 text-left bg-card ${s.id===section.id?'border-primary ring-1 ring-primary':''}`}><div className="font-semibold">{s.name}</div><div className="text-xs text-muted-foreground mt-1">{s.scope}</div><div className="text-2xl font-semibold mt-3">{queries[i].isPending?'…':queries[i].isError?'Indisponibil':(s.id==='invoices'||s.id==='payables')?`${n(queries[i].data?.totals[0]?.quantity||0)} lei`:queries[i].data?.rows.length??'—'}</div><div className="text-xs text-muted-foreground">{s.id==='invoices'?'Sold pozitiv de încasat':s.id==='payables'?'Sold pozitiv de plătit':'linii / loturi · clic pentru detalii'}</div></button>)}</div>
    <Card className="p-4 space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">{section.name}</h2><Input aria-label="Caută în secțiune" className="max-w-sm" placeholder="Client, furnizor, produs, document…" value={search} onChange={e=>update({cautare:e.target.value,pagina:'0'})}/></div>
      {financial&&<div className="flex flex-wrap gap-2" aria-label="Filtre scadențe"><Button variant={!status?'default':'outline'} onClick={()=>update({stare:'',pagina:'0'})}>Toate scadențele</Button>{statuses.map(value=><Button key={value} variant={status===value?'default':'outline'} onClick={()=>update({stare:value,pagina:'0'})}>{value}</Button>)}</div>}
      {query.isPending&&!invalid&&<p>Se citesc datele secțiunii…</p>}
      {query.isError&&<div role="alert" className="text-destructive"><p>{query.error.message}</p><Button variant="outline" onClick={()=>query.refetch()}>Reîncearcă secțiunea</Button></div>}
      {report&&!query.isError&&<><p className="text-sm text-muted-foreground">{report.note}</p><p className="text-xs text-muted-foreground">Ultima citire: {new Date(report.readAt).toLocaleString('ro-RO',{timeZone:'Europe/Bucharest'})}{query.isFetching?' · Se actualizează…':''}. {rows.length} din {report.rows.length} linii afișate.</p>
        <div className="flex flex-wrap gap-2">{report.totals.map(t=><span key={t.unit} className="border rounded-md px-3 py-2 text-sm"><strong>{n(t.quantity)}</strong> {t.unit}</span>)}</div>
        <Table wrapperClassName="max-h-[600px]"><TableHeader><TableRow>{report.columns.map(c=><TableHead className="whitespace-nowrap sticky top-0 bg-card" key={c}>{c}</TableHead>)}</TableRow></TableHeader><TableBody>{rows.slice(safePage*50,safePage*50+50).map((row,i)=><TableRow key={safePage*50+i} onClick={()=>setDetail(row)} className="cursor-pointer">{row.map((v,j)=><TableCell key={j} className={typeof v==='number'?'text-right tabular-nums':'min-w-[100px]'}>{j===0?<button className="text-left underline decoration-dotted" aria-label={`Detalii ${display(v)} ${display(row[1])}`} onClick={()=>setDetail(row)}>{display(v)}</button>:display(v)}</TableCell>)}</TableRow>)}{rows.length===0&&<TableRow><TableCell colSpan={report.columns.length}>Nicio linie pentru această selecție.</TableCell></TableRow>}</TableBody></Table>
        <div className="flex items-center justify-end gap-3"><Button variant="outline" aria-label="Pagina anterioară" disabled={!safePage} onClick={()=>update({pagina:String(safePage-1)})}><ArrowLeft className="w-4 h-4"/></Button><span>Pagina {safePage+1} / {Math.max(1,Math.ceil(rows.length/50))}</span><Button variant="outline" aria-label="Pagina următoare" disabled={(safePage+1)*50>=rows.length} onClick={()=>update({pagina:String(safePage+1)})}><ArrowRight className="w-4 h-4"/></Button></div><p className="text-xs text-muted-foreground">Totalurile și Excel includ toate liniile secțiunii, nu doar căutarea sau pagina curentă.</p>
      </>}
    </Card>
    <Dialog open={!!detail} onOpenChange={open=>!open&&setDetail(null)}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Detalii — {section.name}</DialogTitle></DialogHeader>{detail&&report&&<><p className="text-sm text-muted-foreground">{report.note}</p><dl className="space-y-3">{report.columns.map((c,i)=><div key={c} className="flex justify-between gap-4 border-b pb-2"><dt className="text-muted-foreground">{c}</dt><dd className="font-medium text-right">{display(detail[i])}</dd></div>)}</dl></>}</DialogContent></Dialog>
  </div>;
}