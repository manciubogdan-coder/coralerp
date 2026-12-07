import { useEffect, useMemo, useState } from 'react';
import { Download, Truck } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useTruckOrigins } from '@/hooks/useTruckOrigins';
import { groupManifest, type ManifestLine } from '@/lib/achizitii/truckOrigins';
import PdfLanguageMenu from './PdfLanguageMenu';
import TruckOriginSettings from './TruckOriginSettings';
import { prepareTruckManifestPdf } from '@/lib/achizitii/truckManifestPdf';
import { deliverFile } from '@/lib/fileDownload';
const n=(v:number)=>v.toLocaleString('ro-RO',{maximumFractionDigits:2});
export default function TruckManifestDialog({open,onOpenChange,day,lines}:{open:boolean;onOpenChange:(open:boolean)=>void;day:string;lines:ManifestLine[]}) {
 const {origins,loading,error,reload}=useTruckOrigins();const [country,setCountry]=useState('all');const [busy,setBusy]=useState(false);const [failure,setFailure]=useState('');const [prepared,setPrepared]=useState<{blob:Blob;filename:string}|null>(null);
 const groups=useMemo(()=>groupManifest(lines,origins),[lines,origins]);const shown=groups.filter(g=>country==='all'||g.country===country);
 useEffect(()=>{setPrepared(null);},[lines,origins,day]);
 useEffect(()=>{if(country !== 'all' && !groups.some(g=>g.country===country))setCountry('all');},[groups,country]);
 return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-4xl max-h-[90dvh] flex flex-col"><DialogHeader><DialogTitle className="flex items-center gap-2"><Truck className="h-5 w-5"/>Camioane · sosire {day.split('-').reverse().join('.')}</DialogTitle></DialogHeader>
 <div className="flex flex-wrap gap-2"><Select value={country} onValueChange={v=>{setCountry(v);setPrepared(null);}}><SelectTrigger className="w-44"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Toate țările</SelectItem>{groups.map(g=><SelectItem key={g.country} value={g.country}>{g.country}</SelectItem>)}</SelectContent></Select><TruckOriginSettings/>
 <PdfLanguageMenu label="Export PDF" busy={busy} disabled={loading||!!error||!shown.length} onSelect={async language=>{setBusy(true);setFailure('');setPrepared(null);try{setPrepared(await prepareTruckManifestPdf(shown,day,language));}catch(e){setFailure(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}}/>
 </div>
 {loading?<p>Se încarcă țările…</p>:error?<div className="text-destructive">{error.message}<Button variant="outline" onClick={()=>void reload()}>Reîncearcă</Button></div>:<div className="min-h-0 overflow-y-auto space-y-6">{shown.map(g=><section key={g.country}><div className="flex items-baseline justify-between border-b pb-2 gap-2"><h3 className="text-lg font-semibold">{g.country}</h3><strong className="tabular-nums">{n(g.pallets)} paleți</strong></div>
 {[...new Set(g.lines.map(l=>l.supplier))].map(s=><div key={s} className="mt-4"><div className="flex flex-wrap justify-between gap-2 text-sm font-medium mb-2"><span>{s}</span><span>{n(g.lines.filter(l=>l.supplier===s).reduce((t,l)=>t+(l.pallets??0),0))} paleți</span></div><Table><TableHeader><TableRow><TableHead>Marfă / cod</TableHead><TableHead className="text-right">Cantitate</TableHead><TableHead className="text-right">Paleți</TableHead></TableRow></TableHeader><TableBody>{g.lines.filter(l=>l.supplier===s).map((l,i)=><TableRow key={i}><TableCell className="min-w-[180px]">{l.name}{l.code&&<div className="text-xs text-muted-foreground">{l.code}</div>}{l.proposed&&<span className="text-xs text-muted-foreground"> · propus</span>}</TableCell><TableCell className="whitespace-nowrap text-right">{n(l.qty)} {l.unit}</TableCell><TableCell className="text-right">{l.pallets===null?'Fără normă':n(l.pallets)}</TableCell></TableRow>)}</TableBody></Table></div>)}
 {g.unknown>0&&<p className="text-sm text-destructive">{g.unknown} articole fără normă nu sunt incluse în totalul paleților.</p>}</section>)}{!shown.length&&<p className="text-muted-foreground">Nu există marfă pentru camion în ziua aleasă.</p>}</div>}
 {failure&&<p className="text-destructive text-sm">{failure}</p>}{prepared&&<Button onClick={()=>void deliverFile(prepared.blob,prepared.filename)}><Download className="h-4 w-4 mr-2"/>Descarcă PDF</Button>}
 </DialogContent></Dialog>;
}
