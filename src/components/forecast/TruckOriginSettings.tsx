import { useState } from 'react';
import { Globe, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useTruckOrigins } from '@/hooks/useTruckOrigins';
import { supplierCountry } from '@/lib/achizitii/truckOrigins';
export default function TruckOriginSettings() {
  const [open,setOpen] = useState(false); const [search,setSearch] = useState(''); const [drafts,setDrafts] = useState<Record<string,string>>({});
  const {origins,suppliers,save,supplierError,error,loading} = useTruckOrigins();
  return <><Button variant="outline" size="sm" onClick={() => setOpen(true)}><Globe className="mr-2 h-4 w-4"/>Țări / excepții</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-2xl max-h-[85dvh] flex flex-col"><DialogHeader><DialogTitle>Țara încărcării pe furnizor</DialogTitle></DialogHeader>
      <Input placeholder="Caută furnizor…" value={search} onChange={e => setSearch(e.target.value)}/>
      {(error || supplierError) && <p className="text-sm text-destructive">{String((error || supplierError)?.message)}</p>}
      {loading && <p>Se încarcă…</p>}
      <div className="min-h-0 overflow-y-auto divide-y">{suppliers.filter(s => s.name.toLowerCase().includes(search.toLowerCase())).map(s => <div key={s.id} className="flex flex-wrap items-center gap-2 py-3">
        <div className="flex-1 min-w-[140px]"><div className="text-sm font-medium">{s.name}</div><div className="text-xs text-muted-foreground">{origins.some(o => o.supplier_id === s.id) ? 'Țară salvată' : /\bflc\b/i.test(s.name) ? 'Israel · excepție FLC' : 'Italia · implicit'}</div></div>
        <Input className="w-36" list="truck-countries" aria-label={`Țara ${s.name}`} value={drafts[s.id] ?? supplierCountry(s.id,s.name,origins)} onChange={e => setDrafts(d => ({...d,[s.id]:e.target.value}))}/>
        <Button size="icon" variant="outline" aria-label={`Salvează țara ${s.name}`} disabled={loading || !!error || save.isPending || !drafts[s.id]?.trim()} onClick={() => save.mutate({supplier_id:s.id,country:drafts[s.id]}, {onSuccess: () => setDrafts(d => {const n={...d};delete n[s.id];return n;})})}><Save className="h-4 w-4"/></Button>
      </div>)}</div><datalist id="truck-countries"><option value="Italia"/><option value="Israel"/><option value="România"/><option value="Spania"/></datalist>
      {save.error && <p className="text-sm text-destructive">{save.error.message}</p>}{save.isSuccess && <p className="text-sm text-primary">Țara a fost salvată pentru istoric și proiecție.</p>}
    </DialogContent></Dialog></>;
}
