import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Download, FileSpreadsheet, FileText, ShoppingCart, Truck } from 'lucide-react';
import { toast } from '@/hooks/use-custom-toast';
import { palletQuantityFor } from '@/lib/forecastGroups';
import { exportPurchaseOrders } from '@/lib/purchaseOrderExport';
import { argusFetch } from '@/lib/argusApi';
import { supplierHint } from '@/lib/achizitii/supplierHints';
import type { InvoiceLine, PriceList } from '@/lib/achizitii/supplierPriceAudit';
import { deliverFile } from '@/lib/fileDownload';
import type { PdfLanguage, PreparedPurchaseOrderDownload } from '@/lib/purchaseOrderPdf';
import PdfLanguageMenu, { PDF_LANGUAGE_LABELS } from './PdfLanguageMenu';

import type { DecisionContext } from '@/lib/achizitii/orderCheck';
import { recordOrderDecisions } from '@/lib/achizitii/orderDecisions';
import { purchaseOrderSourceNote, routePurchaseOrders } from '@/lib/purchaseOrderIdentity';
export interface TruckOrderLine { key: string; productId: string; name: string; kg: number; unit?: string; /** What the truck plan proposed for this product (null when the plan had none for this truck). */ suggested?: number | null; supplierId?: string | null }

const fmt = (n: number, d = 1) => n.toLocaleString('ro-RO', { maximumFractionDigits: d });
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** Supplier orders for one truck: exporting a document and launching the order are separate actions. */
const TruckOrderDialog: React.FC<{
  open: boolean; onOpenChange: (v: boolean) => void; day: string; dayLabel: string; lines: TruckOrderLine[]; onCreated: () => void;
  autoPreparePdf?: PdfLanguage | null;
  beforeLaunch?: () => Promise<void>;
  supplierAllowed?: (id: string, name: string) => boolean;
  contextFor?: (productId: string, deliveryDay: string) => DecisionContext | null;
}> = ({ open, onOpenChange, day, dayLabel, lines, onCreated, autoPreparePdf = null, contextFor, beforeLaunch, supplierAllowed }) => {
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [supplierOf, setSupplierOf] = useState<Record<string, string>>({});
  const [qty, setQty] = useState<Record<string, string>>({});
  const [codes, setCodes] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const actionInFlight = useRef(false);
  const [priceList, setPriceList] = useState<PriceList | null>(null);
  const [invoices, setInvoices] = useState<InvoiceLine[]>([]);
  const [preparedPdf, setPreparedPdf] = useState<PreparedPurchaseOrderDownload | null>(null);
  const [autoPdfStarted, setAutoPdfStarted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPreparedPdf(null);
    setAutoPdfStarted(false);
    setQty(Object.fromEntries(lines.map((l) => [l.key, String(Math.round(l.kg))])));
    setLoading(true);
    if (!priceList) (async () => {
      try {
        const end = new Date().toISOString().slice(0, 10), start = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
        const r: any = await argusFetch('supplier_price_audit', {}, { start, end });
        if (r.list) setPriceList(r.list); setInvoices(r.lines ?? []);
      } catch (e) { console.warn('[TruckOrderDialog] prețuri', e); }
    })();
    (async () => {
      try {
        const { data: sup } = await supabase.from('suppliers').select('id, name').order('name');
        setSuppliers((sup as any) || []);
        const ids = [...new Set(lines.map((l) => l.productId))];
        const products: any[] = []; const lastOrders: any[] = [];
        for (const part of chunks(ids, 50)) {
          let res: any = await supabase.from('products').select('id, cod_produs, default_supplier_id').in('id', part);
          if (res.error) res = await supabase.from('products').select('id, cod_produs').in('id', part);
          products.push(...(res.data || []));
          for (let from = 0; from < 5000; from += 1000) {
            const { data: page } = await supabase.from('product_orders').select('product_id, supplier_id, order_date')
              .in('product_id', part).not('supplier_id', 'is', null).order('order_date', { ascending: false }).range(from, from + 999);
            lastOrders.push(...(page || []));
            if (!page || page.length < 1000) break;
          }
        }
        const last = new Map<string, string>();
        lastOrders.forEach((o) => { if (o.product_id && o.supplier_id && !last.has(o.product_id)) last.set(o.product_id, o.supplier_id); });
        const byId = new Map(products.map((p) => [p.id, p]));
        setCodes(Object.fromEntries(lines.map((l) => [l.key, byId.get(l.productId)?.cod_produs || null])));
        setSupplierOf(Object.fromEntries(lines.map((l) => [l.key, l.supplierId || last.get(l.productId) || byId.get(l.productId)?.default_supplier_id || ''])));
      } finally { setLoading(false); }
    })();
  }, [open, lines]);

  const name = (id: string) => suppliers.find((s) => s.id === id)?.name || '';
  const groups = useMemo(() => {
    const m = new Map<string, { kg: number; pieces: number; pallets: number; count: number }>();
    lines.forEach((l) => {
      const q = Number(qty[l.key]) || 0; if (q <= 0) return;
      const s = supplierOf[l.key] || '';
      const g = m.get(s) ?? { kg: 0, pieces: 0, pallets: 0, count: 0 };
      if ((l.unit || 'kg').toLowerCase() === 'kg') g.kg += q; else g.pieces += q; g.pallets += q / (palletQuantityFor(l.name, l.unit, name(s)) || Infinity); g.count += 1; m.set(s, g);
    });
    return [...m.entries()];
  }, [lines, qty, supplierOf, suppliers]);
  const missing = lines.some((l) => (Number(qty[l.key]) || 0) > 0 && (!supplierOf[l.key] || (supplierAllowed && !supplierAllowed(supplierOf[l.key], name(supplierOf[l.key])))));
  const total = groups.reduce((s, [, g]) => s + g.pallets, 0);

  const generate = async (action: 'order' | 'excel' | 'pdf', pdfLanguage: PdfLanguage = 'ro') => {
    if (actionInFlight.current) return;
    const active = lines.filter((l) => (Number(qty[l.key]) || 0) > 0);
    if (!active.length) { toast({ title: 'Nu există cantități de comandat', variant: 'destructive' }); return; }
    if (missing) { toast({ title: 'Alege un furnizor potrivit la fiecare produs', variant: 'destructive' }); return; }
    const delivery = new Date(`${day}T12:00:00`);
    const bySupplier = new Map<string, typeof active>();
    active.forEach((l) => bySupplier.set(supplierOf[l.key], [...(bySupplier.get(supplierOf[l.key]) || []), l]));
    const orders = routePurchaseOrders([...bySupplier.entries()].map(([sid, ls]) => ({
      supplier_name: name(sid), order_date: new Date(),
      items: ls.map((l) => ({ product_code: codes[l.key] || null, product_name: l.name, quantity: Number(qty[l.key]), unit: l.unit || 'kg', expected_delivery_date: delivery })),
    })), 'materii-prime');
    actionInFlight.current = true;
    setSaving(true);
    try {
      if (action === 'pdf') {
        const { preparePurchaseOrdersPdf } = await import('@/lib/purchaseOrderPdf');
        setPreparedPdf(await preparePurchaseOrdersPdf(orders, pdfLanguage, 'materii-prime'));
        toast({ title: 'PDF pregătit', description: 'Apasă «Descarcă PDF». Comanda nu a fost lansată.' });
        return;
      }
      if (action === 'excel') {
        exportPurchaseOrders(orders, `Comenzi_camion_${day.replace(/-/g, '')}.xlsx`, 'materii-prime');
        toast({ title: 'Excel exportat', description: 'Documentul a fost descărcat. Comanda nu a fost lansată.' });
        return;
      }

      await beforeLaunch?.();
      const rows = active.map((l) => ({
        product_id: l.productId, supplier_id: supplierOf[l.key], quantity_ordered: Number(qty[l.key]),
        order_date: new Date().toISOString(), expected_delivery_date: day, status: 'ordered',
        notes: [`Generat din camionul de ${dayLabel}`, purchaseOrderSourceNote(name(supplierOf[l.key]), 'materii-prime')].filter(Boolean).join(' · '),
      }));
      const { error } = await supabase.from('product_orders').insert(rows as any);
      if (error) throw error;
      const snapshotSaved = await recordOrderDecisions('materii-prime', 'camion', active.map((l) => ({
        productId: l.productId, name: l.name, unit: l.unit || 'kg', supplier: name(supplierOf[l.key]), deliveryDay: day,
        suggested: l.suggested ?? null, ordered: Number(qty[l.key]), context: contextFor?.(l.productId, day) ?? null,
      })));
      toast({ title: 'Comanda a fost lansată', description: `${rows.length} produse către ${orders.map(o => o.supplier_name).join(', ')}, livrare ${dayLabel}${snapshotSaved ? '' : '. Sugestia din acest moment nu a putut fi reținută pentru verificarea ulterioară.'}` });
      onCreated();
      onOpenChange(false);
    } catch (e) {
      console.error('[TruckOrderDialog]', e);
      toast({ title: action === 'order' ? 'Eroare la lansarea comenzii' : 'Documentul nu a putut fi generat', description: (e as any)?.message, variant: 'destructive' });
    } finally { actionInFlight.current = false; setSaving(false); }
  };

  useEffect(() => {
    if (!open || !autoPreparePdf || loading || saving || preparedPdf || autoPdfStarted || missing) return;
    setAutoPdfStarted(true);
    void generate('pdf', autoPreparePdf);
    // The explicit Export PDF click is the single trigger; changes afterwards use the PDF button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, autoPreparePdf, loading, saving, preparedPdf, autoPdfStarted, missing]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-0">
        <DialogHeader className="p-6 pb-3 border-b">
          <DialogTitle className="flex items-center gap-2"><Truck className="h-5 w-5 text-primary" /> Comandă pentru camionul de {dayLabel}</DialogTitle>
          <DialogDescription>Livrare pe {dayLabel}. Excel și PDF sunt doar exporturi; comanda se salvează separat cu „Lansează comanda”.</DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {preparedPdf ? (
            <div className="rounded-xl border bg-muted/30 px-6 py-10 text-center space-y-4">
              <FileText className="h-12 w-12 mx-auto text-primary" />
              <div>
                <h3 className="text-lg font-semibold">PDF-ul este pregătit</h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  {preparedPdf.filename.endsWith('.zip')
                    ? 'Arhiva conține câte un PDF separat pentru fiecare furnizor.'
                    : 'Descarcă PDF-ul și trimite-l direct furnizorului.'} Comanda nu a fost lansată.
                </p>
              </div>
              <div className="text-xs font-medium text-muted-foreground">Limbă: {PDF_LANGUAGE_LABELS[preparedPdf.language]}</div>
              <div className="text-xs font-medium text-muted-foreground break-all">{preparedPdf.orderNumbers.join(' · ')}</div>
            </div>
          ) : (
            <>
          {loading && <p className="text-sm text-muted-foreground">Caut furnizorii obișnuiți…</p>}
          <div className="border rounded-md divide-y">
            {lines.map((l) => {
              const q = Number(qty[l.key]) || 0; const per = palletQuantityFor(l.name, l.unit, name(supplierOf[l.key] || ''));
              return (
                <div key={l.key} className="flex flex-wrap items-center gap-2 p-2 text-sm">
                  <span className="flex-1 min-w-[140px] font-medium">{l.name}</span>
                  <select className="h-9 rounded-md border bg-background px-2 text-sm max-w-[220px]" value={supplierOf[l.key] || ''}
                    onChange={(e) => setSupplierOf((p) => ({ ...p, [l.key]: e.target.value }))} aria-label={`Furnizor ${l.name}`}>
                    <option value="">Alege furnizorul…</option>
                    {suppliers.filter(s => !supplierAllowed || supplierAllowed(s.id,s.name)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  {purchaseOrderSourceNote(name(supplierOf[l.key]), 'materii-prime') && <div className="basis-full text-xs font-medium text-primary">{purchaseOrderSourceNote(name(supplierOf[l.key]), 'materii-prime')}</div>}
                  <Input type="number" min={0} className="w-24 text-right" value={qty[l.key] ?? ''} aria-label={`Cantitate ${l.name} (${l.unit || 'kg'})`}
                    onChange={(e) => setQty((p) => ({ ...p, [l.key]: e.target.value }))} />
                  <span className="text-muted-foreground">{l.unit || 'kg'}</span><span className="w-20 text-right tabular-nums text-muted-foreground">{per ? `${fmt(q / per)} pal` : 'fără normă'}</span>
                  {priceList && (() => {
                    const h = supplierHint(priceList, invoices, l.name, name(supplierOf[l.key] || ''), day);
                    const e = (n: number) => `€${n.toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`;
                    const cheapId = h.cheapest && suppliers.find((s) => s.name.toUpperCase().includes(h.cheapest!.supplier.toUpperCase()))?.id;
                    return <div className="basis-full text-[11px] text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 pl-0.5">
                      <span>Ultima factură: {h.lastPrice != null ? <b className="text-foreground">{e(h.lastPrice)}/{l.unit || 'kg'}</b> : '—'}{h.lastDay ? ` (${h.lastDay.slice(8, 10)}.${h.lastDay.slice(5, 7)})` : ''}</span>
                      <span>Listă: {h.listPrice != null ? <b className="text-foreground">{e(h.listPrice)}</b> : 'fără preț în listă'}{h.listExpired ? ' (listă expirată, ultima valabilă)' : ''}</span>
                      {h.isCheapest === true && <span className="text-emerald-500">cel mai ieftin din listă</span>}
                      {h.cheapest && h.isCheapest !== true && <span className="text-amber-500">Mai ieftin: {h.cheapest.supplier} {e(h.cheapest.price)}
                        {cheapId && cheapId !== supplierOf[l.key] && <button type="button" className="ml-1 underline" onClick={() => setSupplierOf((p) => ({ ...p, [l.key]: cheapId }))}>alege</button>}</span>}
                    </div>;
                  })()}
                </div>);
            })}
          </div>
          {groups.length > 0 && (
            <div className="rounded-md border p-3 text-sm space-y-1">
              <div className="font-medium">Pe furnizori</div>
              {groups.map(([sid, g]) => (
                <div key={sid || 'none'} className="flex gap-2"><span className="flex-1">{sid ? name(sid) : <span className="text-destructive">fără furnizor</span>}</span>
                  <span className="tabular-nums">{g.count} produse · {fmt(g.kg, 0)} kg{g.pieces > 0 ? ` · ${fmt(g.pieces, 0)} buc` : ''} · {fmt(g.pallets)} pal</span></div>))}
            </div>)}
            </>
          )}
        </div>
        <DialogFooter className="p-6 pt-3 border-t">
          {preparedPdf ? (
            <>
              <div className="text-sm font-medium mr-auto">Document pregătit · comandă nelansată</div>
              <Button variant="outline" onClick={() => setPreparedPdf(null)}>Înapoi la comandă</Button>
              <Button onClick={() => void deliverFile(preparedPdf.blob, preparedPdf.filename)}>
                <Download className="h-4 w-4 mr-2" />
                {preparedPdf.filename.endsWith('.zip') ? 'Descarcă arhiva PDF' : 'Descarcă PDF'}
              </Button>
            </>
          ) : (
            <>
              <div className="text-sm font-medium mr-auto">Total camion de comandat: {fmt(total)} paleți</div>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Anulează</Button>
              <Button variant="outline" onClick={() => generate('excel')} disabled={saving || loading || missing}>
                <FileSpreadsheet className="h-4 w-4 mr-2" /> Excel
              </Button>
              <PdfLanguageMenu disabled={saving || loading || missing} busy={saving} onSelect={(language) => generate('pdf', language)} />
              <Button onClick={() => generate('order')} disabled={saving || loading || missing}>
                <ShoppingCart className="h-4 w-4 mr-2" /> {saving ? 'Se lucrează…' : 'Lansează comanda'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
export default TruckOrderDialog;
