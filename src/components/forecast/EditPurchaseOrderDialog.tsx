import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { readPages } from '@/lib/forecastReconciliation';
import { purchaseOrderTables, purchaseOrderEditPatch, type PurchaseInventoryType, type PurchaseOrderEditForm } from '@/lib/achizitii/purchaseOrderEdit';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/hooks/use-custom-toast';
export interface PurchaseOrderSelection { id: string; name: string; unit: string }
const empty: PurchaseOrderEditForm = {supplierId:'',quantity:'',delivery:'',status:'ordered',notes:''};
export default function EditPurchaseOrderDialog({selection,inventoryType,onClose,onSaved}:{selection:PurchaseOrderSelection|null;inventoryType:PurchaseInventoryType;onClose:()=>void;onSaved:()=>void}) {
 const [form,setForm]=useState(empty);const [original,setOriginal]=useState<Record<string,any>|null>(null);const [suppliers,setSuppliers]=useState<{id:string;name:string}[]>([]);const [loading,setLoading]=useState(false);const [saving,setSaving]=useState(false);const [error,setError]=useState('');const [retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!selection)return;
  let current=true;setLoading(true);setError('');setOriginal(null);setForm(empty);
  const tables=purchaseOrderTables(inventoryType);
  void (async()=>{
   try {
    const [orderResult,supplierRows]=await Promise.all([supabase.from(tables.orders).select('*').eq('id',selection.id).maybeSingle(),readPages(()=>supabase.from(tables.suppliers).select('id, name').order('id'))]);
    if(orderResult.error)throw orderResult.error;
    if(!orderResult.data)throw new Error('Comanda nu mai este disponibilă.');
    if(!current)return;const o=orderResult.data;
    setSuppliers(supplierRows);setOriginal(o);setForm({supplierId:o.supplier_id||'',quantity:String(o.quantity_ordered),delivery:o.expected_delivery_date?.slice(0,10)||'',status:o.status,notes:o.notes||''});
   }catch(e){if(current)setError(e instanceof Error?e.message:String((e as any)?.message||e));}finally{if(current)setLoading(false);}
  })();return()=>{current=false;};
 },[selection,inventoryType,retry]);
 const save=async()=>{
  if(!selection||!original||loading||saving)return;setSaving(true);setError('');
  try {
   const patch=purchaseOrderEditPatch(form);let query=supabase.from(purchaseOrderTables(inventoryType).orders).update(patch).eq('id',selection.id).eq('quantity_ordered',original.quantity_ordered).eq('status',original.status);
   for(const field of ['supplier_id','expected_delivery_date','notes'])query=original[field]==null?query.is(field,null):query.eq(field,original[field]);
   const {data,error:writeError}=await query.select('id').maybeSingle();
   if(writeError)throw writeError;if(!data)throw new Error('Comanda a fost modificată între timp. Reîncarcă înainte de a salva.');
   toast({title:'Comanda a fost actualizată'});onSaved();onClose();
  }catch(e){setError(e instanceof Error?e.message:String((e as any)?.message||e));}finally{setSaving(false);}
 };
 return <Dialog open={!!selection} onOpenChange={open=>{if(!open&&!saving)onClose();}}><DialogContent className="max-w-md max-h-[90dvh] flex flex-col"><DialogHeader className="shrink-0 pr-6"><DialogTitle>Editează comanda — {selection?.name}</DialogTitle></DialogHeader>
 <div className="min-h-0 flex-1 overflow-y-auto space-y-4">
 {loading?<div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin"/></div>:original&&<>
 <div className="space-y-1"><Label htmlFor="purchase-edit-supplier">Furnizor</Label><Select value={form.supplierId||'none'} onValueChange={v=>setForm(f=>({...f,supplierId:v==='none'?'':v}))} disabled={saving}><SelectTrigger id="purchase-edit-supplier"><SelectValue/></SelectTrigger><SelectContent className="max-h-[300px] overflow-y-auto"><SelectItem value="none">Fără furnizor</SelectItem>{suppliers.map(s=><SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
 <div className="space-y-1"><Label htmlFor="purchase-edit-quantity">Cantitate ({selection?.unit})</Label><Input id="purchase-edit-quantity" type="number" min="0.01" step="any" value={form.quantity} disabled={saving} onChange={e=>setForm(f=>({...f,quantity:e.target.value}))}/></div>
 <div className="space-y-1"><Label htmlFor="purchase-edit-delivery">Data livrării</Label><Input id="purchase-edit-delivery" type="date" value={form.delivery} disabled={saving} onChange={e=>setForm(f=>({...f,delivery:e.target.value}))}/></div>
 <div className="space-y-1"><Label htmlFor="purchase-edit-status">Status</Label><Select value={form.status} onValueChange={v=>setForm(f=>({...f,status:v}))} disabled={saving}><SelectTrigger id="purchase-edit-status"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="pending">În așteptare</SelectItem><SelectItem value="ordered">Comandată</SelectItem><SelectItem value="delivered">Livrată</SelectItem><SelectItem value="cancelled">Anulată</SelectItem></SelectContent></Select></div>
 <div className="space-y-1"><Label htmlFor="purchase-edit-notes">Note</Label><Textarea id="purchase-edit-notes" value={form.notes} disabled={saving} onChange={e=>setForm(f=>({...f,notes:e.target.value}))}/></div>
 </>}
 {error&&<div role="alert" className="text-sm text-destructive space-y-2"><p>{error}</p><Button variant="outline" size="sm" disabled={loading||saving} onClick={()=>setRetry(n=>n+1)}>Reîncarcă comanda</Button></div>}
 </div><DialogFooter className="shrink-0"><Button variant="outline" disabled={saving} onClick={onClose}>Anulează</Button><Button disabled={loading||saving||!original} onClick={()=>void save()}>{saving?<Loader2 className="h-4 w-4 mr-2 animate-spin"/>:<Save className="h-4 w-4 mr-2"/>}Salvează modificările</Button></DialogFooter>
 </DialogContent></Dialog>;
}
