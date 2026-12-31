import { palletsFor, palletQuantityFor, summarizePallets } from "@/lib/forecastGroups";
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CalendarIcon, Download, FileSpreadsheet, FileText, ShoppingCart, Truck, Plus, Trash2 } from "lucide-react";
import { format, addDays } from "date-fns";
import { ro } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-custom-toast";
import { exportPurchaseOrder, exportPurchaseOrders } from "@/lib/purchaseOrderExport";
import { argusFetch } from "@/lib/argusApi";
import { supplierHint } from "@/lib/achizitii/supplierHints";
import type { InvoiceLine, PriceList } from "@/lib/achizitii/supplierPriceAudit";
import { deliverFile } from "@/lib/fileDownload";
import type { PdfLanguage, PreparedPurchaseOrderDownload } from "@/lib/purchaseOrderPdf";
import PdfLanguageMenu, { PDF_LANGUAGE_LABELS } from "./PdfLanguageMenu";
import type { DecisionContext } from "@/lib/achizitii/orderCheck";
import { recordOrderDecisions } from "@/lib/achizitii/orderDecisions";
import { purchaseOrderSourceNote, routePurchaseOrders } from "@/lib/purchaseOrderIdentity";

export interface OrderLineInput {
  key: string;
  name: string;
  code?: string | null;
  unit: string;
  qty: number;
  productId?: string | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inventoryType: "materii-prime" | "ambalaje" | "etichete";
  lines: OrderLineInput[];
  onCreated?: () => void;
  defaultDeliveryDate?: Date;
  /** Forecast state at launch (stock, expected consumption) kept with the order for „Verificare comenzi”. */
  contextFor?: (productId: string, deliveryDay: string) => DecisionContext | null;
}

const fmt = (n: number, max = 2) => n.toLocaleString("ro-RO", { maximumFractionDigits: max });

const CreateSupplierOrderDialog: React.FC<Props> = ({ open, onOpenChange, inventoryType, lines, onCreated, defaultDeliveryDate, contextFor }) => {
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [deliveryDate, setDeliveryDate] = useState<Date>(addDays(new Date(), 3));
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<OrderLineInput[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string; default_unit?: string; cod_produs?: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [supplierOf, setSupplierOf] = useState<Record<string, string>>({});
  const [lastSupplier, setLastSupplier] = useState<Record<string, string>>({});
  const [priceList, setPriceList] = useState<PriceList | null>(null);
  const [invoices, setInvoices] = useState<InvoiceLine[]>([]);
  const [preparedPdf, setPreparedPdf] = useState<PreparedPurchaseOrderDownload | null>(null);

  const suppliersTable =
    inventoryType === "ambalaje" ? "ambalaje_suppliers" : inventoryType === "etichete" ? "etichete_suppliers" : "suppliers";
  const ordersTable =
    inventoryType === "ambalaje"
      ? "ambalaje_product_orders"
      : inventoryType === "etichete"
      ? "etichete_product_orders"
      : "product_orders";

  const productsTable =
    inventoryType === "ambalaje" ? "ambalaje_products" : inventoryType === "etichete" ? "etichete_products" : "products";

  const addRow = () =>
    setRows((p) => [...p, { key: `new-${Date.now()}-${p.length}`, name: "", unit: "kg", qty: 0, productId: null }]);
  const setRowName = (key: string, name: string) => {
    const match = products.find((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (match && lastSupplier[match.id]) setSupplierOf((p) => (p[key] ? p : { ...p, [key]: lastSupplier[match.id] }));
    setRows((p) => p.map((r) => (r.key === key
      ? { ...r, name, productId: match?.id || null, code: match?.cod_produs || null, unit: match?.default_unit || r.unit }
      : r)));
  };

  useEffect(() => {
    if (!open) return;
    setPreparedPdf(null);
    if (defaultDeliveryDate) setDeliveryDate(defaultDeliveryDate);
    setQtys(Object.fromEntries(lines.map((l) => [l.key, String(Math.round(Math.max(l.qty, 0) * 100) / 100)])));
    setRows(lines.length ? lines : [{ key: `new-${Date.now()}`, name: "", unit: "kg", qty: 0, productId: null }]);
    (async () => {
      const { data } = await supabase.from(suppliersTable).select("id, name").order("name");
      setSuppliers((data as any) || []);
      const all: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data: page } = await supabase.from(productsTable).select("*").order("name").range(from, from + 999);
        all.push(...(page || []));
        if (!page || page.length < 1000) break;
      }
      setProducts(all);
      // Last supplier per product (most recent order), as the default on each line.
      const last: Record<string, string> = {};
      for (let from = 0; from < 20000; from += 1000) {
        const { data: page } = await supabase.from(ordersTable).select("product_id, supplier_id, order_date")
          .not("supplier_id", "is", null).order("order_date", { ascending: false }).range(from, from + 999);
        (page || []).forEach((o: any) => { if (o.product_id && !last[o.product_id]) last[o.product_id] = o.supplier_id; });
        if (!page || page.length < 1000) break;
      }
      setLastSupplier(last);
      setSupplierOf(Object.fromEntries(lines.map((l) => [l.key, (l.productId && last[l.productId]) || ""])));
    })();
    if (inventoryType === "materii-prime" && !priceList) (async () => {
      try {
        const end = new Date().toISOString().slice(0, 10), start = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
        const r: any = await argusFetch("supplier_price_audit", {}, { start, end });
        if (r.list) setPriceList(r.list); setInvoices(r.lines ?? []);
      } catch (e) { console.warn("[CreateSupplierOrderDialog] prețuri", e); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lines]);

  const nameOf = (id: string) => suppliers.find((s) => s.id === id)?.name || "";
  const lineSupplier = (key: string) => supplierOf[key] || supplierId;
  const applyAll = (id: string) => { setSupplierId(id); setSupplierOf((p) => Object.fromEntries(rows.map((r) => [r.key, id]).concat(Object.entries(p).filter(([k]) => !rows.some((r) => r.key === k))))); };
  const missingSupplier = rows.some((l) => l.name.trim() && (Number(qtys[l.key]) || 0) > 0 && !lineSupplier(l.key));

  const palletTotals = useMemo(
    () => summarizePallets(rows.map((l) => ({ name: l.name, unit: l.unit, qty: Number(qtys[l.key]) || 0, supplier: nameOf(lineSupplier(l.key)) }))),
    [rows, qtys, suppliers, supplierOf, supplierId]
  );

  const handleGenerate = async (action: "order" | "excel" | "pdf", pdfLanguage: PdfLanguage = "ro") => {
    if (missingSupplier) { toast({ title: "Alege furnizorul la fiecare produs", variant: "destructive" }); return; }
    const items = rows
      .filter((l) => l.name.trim())
      .map((l) => ({
        key: l.key,
        product_id: l.productId || null,
        product_code: l.code || null,
        product_name: l.name,
        quantity: Number(qtys[l.key]) || 0,
        supplier_id: lineSupplier(l.key),
        unit: l.unit || "kg",
        expected_delivery_date: deliveryDate,
      }))
      .filter((i) => i.quantity > 0);

    if (items.length === 0) {
      toast({ title: "Nu există cantități de comandat", variant: "destructive" });
      return;
    }

    const bySupplier = new Map<string, typeof items>();
    items.forEach((i) => bySupplier.set(i.supplier_id, [...(bySupplier.get(i.supplier_id) || []), i]));
    const orders = routePurchaseOrders([...bySupplier.entries()].map(([sid, its]) => ({ supplier_name: nameOf(sid), items: its, order_date: new Date() })), inventoryType);

    setSaving(true);
    try {
      if (action === "pdf") {
        const { preparePurchaseOrdersPdf } = await import("@/lib/purchaseOrderPdf");
        setPreparedPdf(await preparePurchaseOrdersPdf(orders, pdfLanguage, inventoryType));
        toast({ title: "PDF pregătit", description: "Apasă «Descarcă PDF». Comanda nu a fost lansată." });
        return;
      }

      if (action === "excel") {
        if (orders.length === 1) exportPurchaseOrder(orders[0], inventoryType);
        else exportPurchaseOrders(orders, `Comenzi_furnizori_${format(deliveryDate, "yyyyMMdd")}.xlsx`, inventoryType);
        toast({ title: "Excel exportat", description: "Documentul a fost descărcat. Comanda nu a fost lansată." });
        return;
      }

      const toInsert = items
        .filter((i) => i.product_id)
        .map((i) => ({
          product_id: i.product_id,
          supplier_id: i.supplier_id,
          quantity_ordered: i.quantity,
          order_date: new Date().toISOString(),
          expected_delivery_date: format(deliveryDate, "yyyy-MM-dd"),
          status: "ordered",
          notes: ["Generat din Forecast", purchaseOrderSourceNote(nameOf(i.supplier_id), inventoryType)].filter(Boolean).join(" · "),
        }));

      if (toInsert.length > 0) {
        const { error } = await supabase.from(ordersTable).insert(toInsert as any);
        if (error) throw error;
      }
      // Fotografia deciziei: ce a sugerat aplicația (cantitatea cu care s-a deschis rândul) și ce s-a comandat.
      const deliveryDay = format(deliveryDate, "yyyy-MM-dd");
      const snapshotSaved = await recordOrderDecisions(inventoryType, "forecast", items.filter((i) => i.product_id).map((i) => {
        const proposed = lines.find((l) => l.key === i.key);
        return {
          productId: i.product_id as string, name: i.product_name, unit: i.unit, supplier: nameOf(i.supplier_id), deliveryDay,
          suggested: proposed ? Number(proposed.qty) || 0 : null, ordered: i.quantity,
          context: contextFor?.(i.product_id as string, deliveryDay) ?? null,
        };
      }));

      const skipped = items.length - toInsert.length;
      toast({
        title: "Comandă lansată și salvată",
        description: `${toInsert.length} produse înregistrate la ${orders.map((o) => o.supplier_name).join(", ")}${
          skipped > 0 ? ` (${skipped} fără corespondent în nomenclator nu au fost înregistrate)` : ""
        }${snapshotSaved ? "" : ". Sugestia din acest moment nu a putut fi reținută pentru verificarea ulterioară."}`,
      });
      onCreated?.();
      onOpenChange(false);
    } catch (e) {
      console.error("[CreateSupplierOrderDialog]", e);
      toast({ title: action === "order" ? "Eroare la lansarea comenzii" : "Documentul nu a putut fi generat", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-0">
        <DialogHeader className="p-6 pb-3 border-b">
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-primary" />
            Comandă către furnizor
          </DialogTitle>
          <DialogDescription>
            Alegi furnizorul pe fiecare linie. Excel și PDF sunt doar exporturi; comanda se salvează separat cu „Lansează comanda”.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {preparedPdf ? (
            <div className="rounded-xl border bg-muted/30 px-6 py-10 text-center space-y-4">
              <FileText className="h-12 w-12 mx-auto text-primary" />
              <div>
                <h3 className="text-lg font-semibold">PDF-ul este pregătit</h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  {preparedPdf.filename.endsWith(".zip")
                    ? "Arhiva conține câte un PDF separat pentru fiecare furnizor."
                    : "Descarcă PDF-ul și trimite-l direct furnizorului."} Comanda nu a fost lansată.
                </p>
              </div>
              <div className="text-xs font-medium text-muted-foreground">Limbă: {PDF_LANGUAGE_LABELS[preparedPdf.language]}</div>
              <div className="text-xs font-medium text-muted-foreground break-all">{preparedPdf.orderNumbers.join(" · ")}</div>
            </div>
          ) : (
            <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Furnizor pentru toate produsele</Label>
              <Select value={supplierId} onValueChange={applyAll}>
                <SelectTrigger>
                  <SelectValue placeholder="Opțional — pune același furnizor peste tot" />
                </SelectTrigger>
                <SelectContent className="max-h-[300px] overflow-y-auto">
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Data livrării</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start text-left font-normal")}>
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {format(deliveryDate, "dd MMM yyyy", { locale: ro })}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={deliveryDate}
                    onSelect={(d) => d && setDeliveryDate(d)}
                    initialFocus
                    className="p-3 pointer-events-auto"
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="border rounded-lg overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produs</TableHead>
                  <TableHead>UM</TableHead>
                  <TableHead className="text-right w-[160px]">Cantitate</TableHead>
                  <TableHead className="text-right">Paleți</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((l) => (
                  <TableRow key={l.key}>
                    <TableCell className="font-medium">
                      <Input
                        list="supplier-order-products"
                        value={l.name}
                        placeholder="Alege sau scrie produsul..."
                        onChange={(e) => setRowName(l.key, e.target.value)}
                      />
                      {l.name && !l.productId && (
                        <span className="text-[10px] text-muted-foreground">produs nou — apare doar în documentul exportat</span>
                      )}
                      <select className="mt-1 h-8 w-full rounded-md border bg-background px-2 text-xs" value={lineSupplier(l.key)}
                        onChange={(e) => setSupplierOf((p) => ({ ...p, [l.key]: e.target.value }))} aria-label={`Furnizor ${l.name}`}>
                        <option value="">Alege furnizorul…</option>
                        {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                      {purchaseOrderSourceNote(nameOf(lineSupplier(l.key)), inventoryType) && <div className="mt-1 text-xs font-medium text-primary">{purchaseOrderSourceNote(nameOf(lineSupplier(l.key)), inventoryType)}</div>}
                      {priceList && l.name.trim() && (() => {
                        const h = supplierHint(priceList, invoices, l.name, nameOf(lineSupplier(l.key)), format(deliveryDate, "yyyy-MM-dd"));
                        const e = (n: number) => `€${n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`;
                        const cheapId = h.cheapest && suppliers.find((s) => s.name.toUpperCase().includes(h.cheapest!.supplier.toUpperCase()))?.id;
                        return <div className="mt-1 text-[11px] font-normal text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>Ultima factură: {h.lastPrice != null ? <b className="text-foreground">{e(h.lastPrice)}/{l.unit || "kg"}</b> : "—"}{h.lastDay ? ` (${h.lastDay.slice(8, 10)}.${h.lastDay.slice(5, 7)})` : ""}</span>
                          <span>Listă: {h.listPrice != null ? <b className="text-foreground">{e(h.listPrice)}</b> : "fără preț în listă"}{h.listExpired ? " (listă expirată, ultima valabilă)" : ""}</span>
                          {h.isCheapest === true && <span className="text-emerald-500">cel mai ieftin din listă</span>}
                          {h.cheapest && h.isCheapest !== true && <span className="text-amber-500">Mai ieftin: {h.cheapest.supplier} {e(h.cheapest.price)}
                            {cheapId && cheapId !== lineSupplier(l.key) && <button type="button" className="ml-1 underline" onClick={() => setSupplierOf((p) => ({ ...p, [l.key]: cheapId }))}>alege</button>}</span>}
                        </div>;
                      })()}
                    </TableCell>
                    <TableCell>{l.unit}</TableCell>
                    <TableCell className="text-right">
                      <Input
                        type="number"
                        step="0.01"
                        className="text-right"
                        value={qtys[l.key] ?? ""}
                        onChange={(e) => setQtys((p) => ({ ...p, [l.key]: e.target.value }))}
                      />
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap text-sm">
                      {(() => {
                        const supplier = nameOf(lineSupplier(l.key));
                        const pal = palletsFor(l.name, Number(qtys[l.key]) || 0, l.unit, supplier);
                        return pal === null ? "—" : `${fmt(pal)} (${palletQuantityFor(l.name, l.unit, supplier)} ${l.unit || "kg"}/palet)`;
                      })()}
                    </TableCell>
                    <TableCell className="w-[40px]">
                      <Button variant="ghost" size="icon" onClick={() => setRows((p) => p.filter((r) => r.key !== l.key))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow className="bg-muted/60 hover:bg-muted/60">
                  <TableCell colSpan={2} className="font-semibold">
                    Total
                  </TableCell>
                  <TableCell className="text-right font-semibold whitespace-nowrap">{fmt(palletTotals.kg)} kg{palletTotals.pieces > 0 && <span className="block">{fmt(palletTotals.pieces)} buc</span>}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <span className="font-semibold">{fmt(palletTotals.pallets)} paleți</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {palletTotals.wholePallets} paleți întregi de încărcat
                    </span>
                  </TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
            <datalist id="supplier-order-products">
              {products.map((p) => <option key={p.id} value={p.name} />)}
            </datalist>
          </div>
          <Button variant="outline" size="sm" onClick={addRow}>
            <Plus className="h-4 w-4 mr-1" /> Adaugă produs
          </Button>

          {(palletTotals.byClass.length > 0 || palletTotals.byPieces.length > 0) && (
            <div className="text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
              {palletTotals.byPieces.map((c) => <span key={`buc-${c.perPalletPieces}`}>{fmt(c.pallets)} paleți de {c.perPalletPieces} buc = {fmt(c.pieces)} buc</span>)}
              {palletTotals.byClass.map((c) => (
                <span key={c.perPalletKg}>
                  {fmt(c.pallets)} paleți de {c.perPalletKg} kg = {fmt(c.kg)} kg
                </span>
              ))}
            </div>
          )}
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
                {preparedPdf.filename.endsWith(".zip") ? "Descarcă arhiva PDF" : "Descarcă PDF"}
              </Button>
            </>
          ) : (
            <>
              <div className="text-sm font-medium mr-auto">
                Total: {fmt(palletTotals.pallets)} paleți ({palletTotals.wholePallets} de încărcat)
              </div>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Anulează</Button>
              <Button variant="outline" onClick={() => handleGenerate("excel")} disabled={missingSupplier || saving}>
                <FileSpreadsheet className="h-4 w-4 mr-2" /> Excel
              </Button>
              <PdfLanguageMenu disabled={missingSupplier || saving} busy={saving} onSelect={(language) => handleGenerate("pdf", language)} />
              <Button onClick={() => handleGenerate("order")} disabled={missingSupplier || saving}>
                <ShoppingCart className="h-4 w-4 mr-2" /> {saving ? "Se lucrează…" : "Lansează comanda"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CreateSupplierOrderDialog;
