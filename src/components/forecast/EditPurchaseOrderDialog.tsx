import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Loader2, Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { readPages } from '@/lib/forecastReconciliation';
import { purchaseOrderTables, purchaseOrderEditPatch, type PurchaseInventoryType, type PurchaseOrderEditForm } from '@/lib/achizitii/purchaseOrderEdit';
import { exportPurchaseOrder } from '@/lib/purchaseOrderExport';
import type { PdfLanguage, PreparedPurchaseOrderDownload } from '@/lib/purchaseOrderPdf';
import { deliverFile } from '@/lib/fileDownload';
import PdfLanguageMenu from './PdfLanguageMenu';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/hooks/use-custom-toast';
export interface PurchaseOrderSelection { id: string; name: string; unit: string }
interface Line { id: string; name: string; code: string | null; unit: string; original: Record<string, any>; form: PurchaseOrderEditForm }
const productsTable = (t: PurchaseInventoryType) => t === 'materii-prime' ? 'products' : `${t}_products`;
const bucharestDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
const formOf = (o: any, supplierId: string): PurchaseOrderEditForm => ({ supplierId, quantity: String(o.quantity_ordered), delivery: o.expected_delivery_date?.slice(0, 10) || '', status: o.status, notes: o.notes || '' });
const statusLabels: Record<string, string> = { pending: 'În așteptare', ordered: 'Comandată', delivered: 'Livrată', cancelled: 'Anulată' };

/** Opens the whole supplier order (same supplier, same order day) that contains the chosen line, so it can be edited and re-sent. */
export default function EditPurchaseOrderDialog({ selection, inventoryType, onClose, onSaved }: { selection: PurchaseOrderSelection | null; inventoryType: PurchaseInventoryType; onClose: () => void; onSaved: () => void }) {
  const [lines, setLines] = useState<Line[]>([]); const [supplierId, setSupplierId] = useState(''); const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false); const [saving, setSaving] = useState(false); const [error, setError] = useState(''); const [retry, setRetry] = useState(0);
  const [pdfBusy, setPdfBusy] = useState(false); const [prepared, setPrepared] = useState<PreparedPurchaseOrderDownload | null>(null); const [orderDay, setOrderDay] = useState('');
  useEffect(() => {
    if (!selection) return;
    let current = true; setLoading(true); setError(''); setLines([]); setPrepared(null);
    const tables = purchaseOrderTables(inventoryType);
    void (async () => {
      try {
        const [seedResult, supplierRows] = await Promise.all([supabase.from(tables.orders).select('*').eq('id', selection.id).maybeSingle(), readPages(() => supabase.from(tables.suppliers).select('id, name').order('id'))]);
        if (seedResult.error) throw seedResult.error; const seed: any = seedResult.data;
        if (!seed) throw new Error('Comanda nu mai este disponibilă.');
        const day = bucharestDay(seed.order_date);
        let rows: any[] = [seed];
        if (seed.supplier_id) {
          const from = new Date(`${day}T00:00:00Z`); from.setUTCHours(from.getUTCHours() - 26); const to = new Date(`${day}T23:59:59Z`); to.setUTCHours(to.getUTCHours() + 26);
          const found = await readPages(() => supabase.from(tables.orders).select('*').eq('supplier_id', seed.supplier_id).gte('order_date', from.toISOString()).lte('order_date', to.toISOString()).neq('status', 'cancelled').order('id'));
          rows = (found as any[]).filter(r => bucharestDay(r.order_date) === day);
          if (!rows.some(r => r.id === seed.id)) rows.push(seed);
        }
        const ids = [...new Set(rows.map(r => r.product_id))]; const products: any[] = [];
        for (let i = 0; i < ids.length; i += 50) products.push(...await readPages(() => supabase.from(productsTable(inventoryType) as any).select('id, name, cod_produs, default_unit').in('id', ids.slice(i, i + 50)).order('id')));
        const byId = new Map(products.map(p => [p.id, p]));
        if (!current) return;
        setSuppliers(supplierRows); setSupplierId(seed.supplier_id || ''); setOrderDay(day);
        setLines(rows.map(r => { const p = byId.get(r.product_id); return { id: r.id, name: p?.name || (r.id === seed.id ? selection.name : 'Produs'), code: p?.cod_produs || null, unit: p?.default_unit || selection.unit, original: r, form: formOf(r, seed.supplier_id || '') }; }).sort((a, b) => a.name.localeCompare(b.name)));
      } catch (e) { if (current) setError(e instanceof Error ? e.message : String((e as any)?.message || e)); } finally { if (current) setLoading(false); }
    })(); return () => { current = false; };
  }, [selection, inventoryType, retry]);
  const setLine = (id: string, patch: Partial<PurchaseOrderEditForm>) => setLines(ls => ls.map(l => l.id === id ? { ...l, form: { ...l.form, ...patch } } : l));
  const changed = (l: Line) => { const o = formOf(l.original, l.original.supplier_id || ''); return supplierId !== (l.original.supplier_id || '') || o.quantity !== l.form.quantity || o.delivery !== l.form.delivery || o.status !== l.form.status; };
  const dirty = lines.some(changed);
  const save = async () => {
    if (!lines.length || loading || saving) return; setSaving(true); setError('');
    try {
      const todo = lines.filter(changed); const patches = todo.map(l => [l, purchaseOrderEditPatch({ ...l.form, supplierId })] as const);
      const table = purchaseOrderTables(inventoryType).orders; const failed: string[] = [];
      for (const [l, patch] of patches) {
        let query = supabase.from(table).update(patch).eq('id', l.id).eq('quantity_ordered', l.original.quantity_ordered).eq('status', l.original.status);
        for (const field of ['supplier_id', 'expected_delivery_date', 'notes']) query = l.original[field] == null ? query.is(field, null) : query.eq(field, l.original[field]);
        const { data, error: writeError } = await query.select('*').maybeSingle();
        if (writeError || !data) { failed.push(l.name); continue; }
        setLines(ls => ls.map(x => x.id === l.id ? { ...x, original: data, form: formOf(data, supplierId) } : x));
      }
      if (todo.length) onSaved();
      if (failed.length) throw new Error(`Nu s-au salvat (modificate între timp de altcineva): ${failed.join(', ')}. Reîncarcă comanda.`);
      toast({ title: 'Comanda a fost actualizată', description: 'Poți exporta acum comanda completă pentru furnizor.' });
    } catch (e) { setError(e instanceof Error ? e.message : String((e as any)?.message || e)); } finally { setSaving(false); }
  };
  const supplierName = suppliers.find(s => s.id === supplierId)?.name || 'Fără furnizor';
  const exportOrder = () => ({ supplier_name: supplierName, order_date: new Date(), items: lines.filter(l => l.form.status !== 'cancelled').map(l => ({ product_code: l.code, product_name: l.name, quantity: Number(l.form.quantity) || 0, unit: l.unit, expected_delivery_date: l.form.delivery ? new Date(`${l.form.delivery}T12:00:00`) : null })) });
  const exportExcel = () => { const n = exportPurchaseOrder(exportOrder() as any, inventoryType); toast({ title: `Comandă ${n} exportată pentru ${supplierName}` }); };
  const exportPdf = async (language: PdfLanguage) => { setPdfBusy(true); try { const { preparePurchaseOrdersPdf } = await import('@/lib/purchaseOrderPdf'); setPrepared(await preparePurchaseOrdersPdf([exportOrder() as any], language, inventoryType)); } catch { toast({ title: 'PDF-ul nu a putut fi generat', variant: 'destructive' }); } finally { setPdfBusy(false); } };
  const canExport = !!lines.length && !dirty && !!supplierId;
  return <Dialog open={!!selection} onOpenChange={open => { if (!open && !saving) onClose(); }}><DialogContent className="max-w-4xl max-h-[90dvh] flex flex-col"><DialogHeader className="shrink-0 pr-6"><DialogTitle>Comanda către {supplierName}{orderDay ? ` · lansată ${orderDay.split('-').reverse().join('.')}` : ''}</DialogTitle></DialogHeader>
    <div className="min-h-0 flex-1 overflow-y-auto space-y-4">
      {loading ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div> : lines.length > 0 && <>
        <div className="space-y-1 max-w-sm"><Label htmlFor="purchase-edit-supplier">Furnizor (pentru toată comanda)</Label><Select value={supplierId || 'none'} onValueChange={v => setSupplierId(v === 'none' ? '' : v)} disabled={saving}><SelectTrigger id="purchase-edit-supplier"><SelectValue /></SelectTrigger><SelectContent className="max-h-[300px] overflow-y-auto"><SelectItem value="none">Fără furnizor</SelectItem>{suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
        <div className="overflow-x-auto rounded-md border"><Table><TableHeader><TableRow><TableHead>Produs</TableHead><TableHead className="w-32">Cantitate</TableHead><TableHead className="w-40">Livrare</TableHead><TableHead className="w-40">Status</TableHead></TableRow></TableHeader><TableBody>
          {lines.map(l => <TableRow key={l.id} className={l.id === selection?.id ? 'bg-primary/5' : ''}><TableCell className="min-w-[180px]"><div className="font-medium">{l.name}</div>{l.code && <div className="text-xs text-muted-foreground">{l.code}</div>}</TableCell>
            <TableCell><div className="flex items-center gap-1"><Input aria-label={`Cantitate ${l.name}`} type="number" min="0.01" step="any" value={l.form.quantity} disabled={saving} onChange={e => setLine(l.id, { quantity: e.target.value })} className="h-8" /><span className="text-xs text-muted-foreground">{l.unit}</span></div></TableCell>
            <TableCell><Input aria-label={`Livrare ${l.name}`} type="date" value={l.form.delivery} disabled={saving} onChange={e => setLine(l.id, { delivery: e.target.value })} className="h-8" /></TableCell>
            <TableCell><Select value={l.form.status} onValueChange={v => setLine(l.id, { status: v })} disabled={saving}><SelectTrigger className="h-8" aria-label={`Status ${l.name}`}><SelectValue /></SelectTrigger><SelectContent>{Object.entries(statusLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></TableCell></TableRow>)}
        </TableBody></Table></div>
        <p className="text-xs text-muted-foreground">Ca să scoți un produs din comandă, pune-i statusul „Anulată”. După salvare, exportă comanda completă și trimite-o din nou furnizorului.</p>
      </>}
      {prepared && <div className="rounded-md border p-3 flex flex-wrap items-center gap-2 text-sm"><span className="flex-1 break-all">{prepared.filename}</span><Button size="sm" onClick={() => void deliverFile(prepared.blob, prepared.filename)}><Download className="h-4 w-4 mr-1" />Descarcă PDF</Button></div>}
      {error && <div role="alert" className="text-sm text-destructive space-y-2"><p>{error}</p><Button variant="outline" size="sm" disabled={loading || saving} onClick={() => setRetry(n => n + 1)}>Reîncarcă comanda</Button></div>}
    </div>
    <DialogFooter className="shrink-0 flex-wrap gap-2"><Button variant="outline" disabled={saving} onClick={onClose}>Închide</Button>
      <Button variant="outline" disabled={!canExport} title={dirty ? 'Salvează întâi modificările' : undefined} onClick={exportExcel}><FileSpreadsheet className="h-4 w-4 mr-2" />Excel</Button>
      <PdfLanguageMenu disabled={!canExport} busy={pdfBusy} onSelect={l => void exportPdf(l)} />
      <Button disabled={loading || saving || !dirty} onClick={() => void save()}>{saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}Salvează modificările</Button></DialogFooter>
  </DialogContent></Dialog>;
}
