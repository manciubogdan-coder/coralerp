import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-custom-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Loader2, Search, CalendarIcon, Download, FileSpreadsheet, FileText, Package, Truck, Check, X, ChevronDown, ChevronRight, Trash2, Pencil, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { format, startOfMonth, endOfMonth, subMonths } from "date-fns";
import { ro } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { exportToExcel } from "@/lib/excelExport";
import { exportPurchaseOrder } from "@/lib/purchaseOrderExport";
import SupplierSelectDialog from "./SupplierSelectDialog";
import { deliverFile } from "@/lib/fileDownload";
import type { PdfLanguage, PreparedPurchaseOrderDownload } from "@/lib/purchaseOrderPdf";
import TruckManifestDialog from "./TruckManifestDialog";
import TruckOriginSettings from "./TruckOriginSettings";
import { groupManifest } from "@/lib/achizitii/truckOrigins";
import { planKey, relocateOrderLoads, type LoadPlan, type SavedLoad } from "@/lib/achizitii/truckLoads";
import { argusFetch } from "@/lib/argusApi";
import { useTruckOrigins } from "@/hooks/useTruckOrigins";
import { readPages } from "@/lib/forecastReconciliation";
import { palletQuantityFor, summarizePallets } from "@/lib/forecastGroups";
import PdfLanguageMenu, { PDF_LANGUAGE_LABELS } from "./PdfLanguageMenu";
import CreateSupplierOrderDialog, { type OrderLineInput } from "./CreateSupplierOrderDialog";

const EMPTY_ORDER_LINES: OrderLineInput[] = [];

interface OrderHistoryProps {
  inventoryType: "materii-prime" | "ambalaje" | "etichete";
}

interface HistoryOrder {
  id: string;
  product_id: string;
  product_name: string;
  product_code: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  quantity_ordered: number;
  unit: string;
  order_date: Date;
  expected_delivery_date: Date | null;
  status: "pending" | "ordered" | "delivered" | "cancelled";
  notes: string | null;
}

interface SupplierOrderGroup {
  supplier_id: string | null;
  supplier_name: string;
  orders: HistoryOrder[];
  total_products: number;
  total_quantity: number;
}

/** A clickable summary card: pressing it filters the list below to that category and opens the details. */
const StatCard: React.FC<{
  value: number;
  label: string;
  hint: string;
  className: string;
  active?: boolean;
  onClick: () => void;
}> = ({ value, label, hint, className, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active ?? false}
    className={cn(
      "rounded-lg border p-3 text-center transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      className,
      active && "ring-2 ring-ring",
    )}
  >
    <div className="text-xl font-bold tabular-nums">{value}</div>
    <div className="text-xs">{label}</div>
    <div className="mt-0.5 text-[10px] opacity-70">{hint}</div>
  </button>
);

const OrderHistory: React.FC<OrderHistoryProps> = ({ inventoryType }) => {
  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const { origins, loading: originsLoading, error: originsError } = useTruckOrigins(inventoryType === "materii-prime");
  const [manifestOpen, setManifestOpen] = useState(false);
  const [orders, setOrders] = useState<HistoryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [deliveryDay, setDeliveryDay] = useState<Date>(new Date());
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [supplierFilter, setSupplierFilter] = useState<string>("all");
  const [expandedSuppliers, setExpandedSuppliers] = useState<Set<string>>(new Set());
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string }>>([]);
  const [supplierDialogOpen, setSupplierDialogOpen] = useState(false);
  const [pendingExportGroup, setPendingExportGroup] = useState<SupplierOrderGroup | null>(null);
  const [pendingOutput, setPendingOutput] = useState<"excel" | "pdf">("excel");
  const [pendingPdfLanguage, setPendingPdfLanguage] = useState<PdfLanguage>("ro");
  const [preparingPdf, setPreparingPdf] = useState<string | null>(null);
  const [preparedPdf, setPreparedPdf] = useState<PreparedPurchaseOrderDownload | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<HistoryOrder | null>(null);
  const [editForm, setEditForm] = useState({ supplier_id: "", quantity: "", delivery: "", status: "ordered", notes: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [bulkDelivery, setBulkDelivery] = useState("");
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const prepareTruckMoves = async (ids: string[], targetDay: string, sourceDay = format(deliveryDay, "yyyy-MM-dd")) => {
    if (inventoryType !== "materii-prime" || !targetDay || targetDay === sourceDay) return [];
    if (originsLoading) throw new Error("Așteaptă încărcarea țărilor camioanelor și încearcă din nou.");
    if (originsError) throw new Error("Țările camioanelor nu au putut fi citite. Reîncearcă după ce conexiunea revine.");
    const targetOrders = await readOrdersForDay(new Date(`${targetDay}T12:00:00`));
    const from = sourceDay < targetDay ? sourceDay : targetDay;
    const to = sourceDay < targetDay ? targetDay : sourceDay;
    const { plans } = await argusFetch<{ plans: SavedLoad[] }>("truck_loads", {}, { from, to });
    const planMap = new Map(plans.map((p) => [planKey(p.country, p.day), p.plan]));
    const toLine = (o: HistoryOrder) => ({
      orderId: o.id, supplierId: o.supplier_id, supplier: o.supplier_name || "Fără furnizor",
      name: o.product_name, code: o.product_code, unit: o.unit, qty: o.quantity_ordered,
    });
    const selectedIds = new Set(ids);
    const sourceGroups = groupManifest(orders.filter((o) => o.status !== "cancelled").map(toLine), origins);
    const targetGroups = groupManifest(targetOrders.filter((o) => o.status !== "cancelled").map(toLine), origins);
    const moves: Array<{ country: string; sourcePlan: LoadPlan | null; targetPlan: LoadPlan | null }> = [];
    for (const sourceGroup of sourceGroups) {
      if (!sourceGroup.lines.some((l) => l.orderId && selectedIds.has(l.orderId))) continue;
      const targetGroup = targetGroups.find((g) => g.country === sourceGroup.country);
      const result = relocateOrderLoads(
        sourceGroup.lines, targetGroup?.lines || [], selectedIds,
        planMap.get(planKey(sourceGroup.country, sourceDay)),
        planMap.get(planKey(sourceGroup.country, targetDay)),
      );
      moves.push({ country: sourceGroup.country, sourcePlan: result.sourcePlan, targetPlan: result.targetPlan });
    }
    return moves;
  };

  const saveTruckMoves = async (moves: Array<{ country: string; sourcePlan: LoadPlan | null; targetPlan: LoadPlan | null }>, sourceDay: string, targetDay: string) => {
    for (const move of moves) {
      await argusFetch("truck_loads_save", {}, { country: move.country, day: sourceDay, plan: move.sourcePlan });
      await argusFetch("truck_loads_save", {}, { country: move.country, day: targetDay, plan: move.targetPlan });
    }
  };

  const applyBulk = async () => {
    const patch: Record<string, unknown> = {};
    if (bulkDelivery) patch.expected_delivery_date = bulkDelivery;
    if (bulkStatus) patch.status = bulkStatus;
    if (!Object.keys(patch).length) { toast({ title: "Alege o dată de livrare sau un status", variant: "destructive" }); return; }
    const ids = Array.from(selected);
    const sourceDay = format(deliveryDay, "yyyy-MM-dd");
    let truckMoves: Array<{ country: string; sourcePlan: LoadPlan | null; targetPlan: LoadPlan | null }> = [];
    setBulkSaving(true);
    let ordersUpdated = false;
    try {
      truckMoves = await prepareTruckMoves(ids, bulkDelivery);
      for (let i = 0; i < ids.length; i += 50) {
        const { error } = await supabase.from(getTableNames().orders).update(patch as any).in("id", ids.slice(i, i + 50));
        if (error) throw error;
      }
      ordersUpdated = true;
      await saveTruckMoves(truckMoves, sourceDay, bulkDelivery);
      toast({
        title: `${ids.length} comenzi actualizate`,
        description: truckMoves.length ? "Camionul mutat rămâne separat de camioanele care erau deja în ziua aleasă." : undefined,
      });
      setBulkDelivery(""); setBulkStatus(""); setSelected(new Set());
      fetchOrders();
    } catch (e) {
      console.error("Bulk update failed:", e);
      toast({
        title: ordersUpdated ? "Comenzile au fost mutate, dar aranjarea camioanelor nu s-a salvat" : "Eroare la actualizarea în bulk",
        description: e instanceof Error ? e.message : undefined,
        variant: "destructive",
      });
      fetchOrders();
    } finally { setBulkSaving(false); }
  };

  const openEdit = (o: HistoryOrder) => {
    setEditing(o);
    setEditForm({
      supplier_id: o.supplier_id || "",
      quantity: String(o.quantity_ordered ?? ""),
      delivery: o.expected_delivery_date ? format(o.expected_delivery_date, "yyyy-MM-dd") : "",
      status: o.status,
      notes: o.notes || "",
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const qty = Number(editForm.quantity);
    if (!(qty > 0)) {
      toast({ title: "Cantitatea trebuie să fie mai mare ca 0", variant: "destructive" });
      return;
    }
    const sourceDay = editing.expected_delivery_date ? format(editing.expected_delivery_date, "yyyy-MM-dd") : format(deliveryDay, "yyyy-MM-dd");
    const targetDay = editForm.delivery;
    setSavingEdit(true);
    let ordersUpdated = false;
    try {
      const truckMoves = targetDay && targetDay !== sourceDay ? await prepareTruckMoves([editing.id], targetDay, sourceDay) : [];
      const { error } = await supabase
        .from(getTableNames().orders)
        .update({
          supplier_id: editForm.supplier_id || null,
          quantity_ordered: qty,
          expected_delivery_date: editForm.delivery || null,
          status: editForm.status,
          notes: editForm.notes || null,
        } as any)
        .eq("id", editing.id);
      if (error) throw error;
      ordersUpdated = true;
      await saveTruckMoves(truckMoves, sourceDay, targetDay);
      toast({
        title: "Comanda a fost actualizată",
        description: truckMoves.length ? "Camionul mutat rămâne separat de camioanele care erau deja în ziua aleasă." : undefined,
      });
      setEditing(null);
      fetchOrders();
    } catch (e) {
      console.error("Error updating order:", e);
      toast({
        title: ordersUpdated ? "Comanda a fost actualizată, dar aranjarea camionului nu s-a salvat" : "Eroare la salvarea comenzii",
        description: e instanceof Error ? e.message : undefined,
        variant: "destructive",
      });
      fetchOrders();
    } finally {
      setSavingEdit(false);
    }
  };


  const getTableNames = () => {
    switch (inventoryType) {
      case "ambalaje":
        return { 
          orders: "ambalaje_product_orders" as const,
          products: "ambalaje_products" as const,
          suppliers: "ambalaje_suppliers" as const
        };
      case "etichete":
        return { 
          orders: "etichete_product_orders" as const,
          products: "etichete_products" as const,
          suppliers: "etichete_suppliers" as const
        };
      default:
        return { 
          orders: "product_orders" as const,
          products: "products" as const,
          suppliers: "suppliers" as const
        };
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [inventoryType, deliveryDay]);

  const readOrdersForDay = async (day: Date): Promise<HistoryOrder[]> => {
    const tables = getTableNames();
    const ordersData = await readPages(() => supabase.from(tables.orders).select("*")
      .gte("expected_delivery_date", format(day, "yyyy-MM-dd"))
      .lte("expected_delivery_date", format(day, "yyyy-MM-dd") + "T23:59:59")
      .order("id"));
    const productIds = [...new Set(ordersData.map(o => o.product_id))];
    const productsData: any[] = [];
    for (let i = 0; i < productIds.length; i += 50) productsData.push(...await readPages(() => supabase.from(tables.products)
      .select("id, name, cod_produs, default_unit").in("id", productIds.slice(i,i+50)).order("id")));
    const productMap = new Map(productsData.map(p => [p.id,p]));
    const suppliersData = await readPages(() => supabase.from(tables.suppliers).select("id, name").order("id"));
    setSuppliers(suppliersData as Array<{id:string;name:string}>);
    const supplierMap = new Map(suppliersData.map((s:any) => [s.id,s.name]));
    return (ordersData || []).map((order: any) => {
      const product = productMap.get(order.product_id) as any;
      return {
        id: order.id,
        product_id: order.product_id,
        product_name: product?.name || "Produs șters",
        product_code: product?.cod_produs || null,
        supplier_id: order.supplier_id,
        supplier_name: order.supplier_id ? supplierMap.get(order.supplier_id) || null : null,
        quantity_ordered: order.quantity_ordered,
        unit: product?.default_unit || "buc",
        order_date: new Date(order.order_date),
        expected_delivery_date: order.expected_delivery_date ? new Date(order.expected_delivery_date) : null,
        status: order.status,
        notes: order.notes
      };
    }).sort((a,b) => b.order_date.getTime() - a.order_date.getTime());
  };

  const fetchOrders = async () => {
    setLoading(true);
    try {
      setOrders(await readOrdersForDay(deliveryDay));
    } catch (error) {
      console.error("Error fetching order history:", error);
      toast({ title: "Eroare la încărcarea istoricului", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const filteredOrders = useMemo(() => {
    let result = orders;

    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      result = result.filter(order => 
        order.product_name.toLowerCase().includes(lower) ||
        (order.product_code?.toLowerCase().includes(lower)) ||
        (order.supplier_name?.toLowerCase().includes(lower))
      );
    }

    if (statusFilter !== "all") {
      result = result.filter(order => order.status === statusFilter);
    }

    if (supplierFilter !== "all") {
      result = result.filter(order => order.supplier_id === supplierFilter);
    }

    return result;
  }, [orders, searchTerm, statusFilter, supplierFilter]);

  // Group orders by supplier
  const supplierGroups = useMemo(() => {
    const groups = new Map<string, SupplierOrderGroup>();

    filteredOrders.forEach(order => {
      const key = order.supplier_id || "no-supplier";
      if (!groups.has(key)) {
        groups.set(key, {
          supplier_id: order.supplier_id,
          supplier_name: order.supplier_name || "Fără furnizor",
          orders: [],
          total_products: 0,
          total_quantity: 0
        });
      }
      const group = groups.get(key)!;
      group.orders.push(order);
      group.total_products++;
      group.total_quantity += order.quantity_ordered;
    });

    return Array.from(groups.values()).sort((a, b) => a.supplier_name.localeCompare(b.supplier_name));
  }, [filteredOrders]);

  // Every supplier that has at least one order on the selected delivery day, so a card can open them all at once.
  const allGroupKeys = useMemo(() => {
    const keys = new Set<string>();
    orders.forEach((o) => keys.add(o.supplier_id || "no-supplier"));
    return [...keys];
  }, [orders]);

  /** Pressing a summary card filters the list to that category and opens every supplier's details. */
  const showDetails = (status: string) => {
    setStatusFilter(status);
    setExpandedSuppliers(new Set(allGroupKeys));
  };

  const toggleAllDetails = () =>
    setExpandedSuppliers((prev) => (prev.size >= allGroupKeys.length ? new Set() : new Set(allGroupKeys)));

  const toggleSupplier = (supplierId: string) => {
    setExpandedSuppliers(prev => {
      const next = new Set(prev);
      if (next.has(supplierId)) {
        next.delete(supplierId);
      } else {
        next.add(supplierId);
      }
      return next;
    });
  };

  const handleExportSupplier = (group: SupplierOrderGroup, output: "excel" | "pdf", pdfLanguage: PdfLanguage = "ro") => {
    if (!group.supplier_id) {
      setPendingExportGroup(group);
      setPendingOutput(output);
      setPendingPdfLanguage(pdfLanguage);
      setSupplierDialogOpen(true);
      return;
    }

    void executeExport(group.supplier_name, group.orders, output, pdfLanguage);
  };

  const handleSupplierSelected = (supplierId: string, supplierName: string) => {
    if (pendingExportGroup) {
      void executeExport(supplierName, pendingExportGroup.orders, pendingOutput, pendingPdfLanguage);
      setPendingExportGroup(null);
    }
  };

  const executeExport = async (supplierName: string, ordersList: HistoryOrder[], output: "excel" | "pdf", pdfLanguage: PdfLanguage = "ro") => {
    const items = ordersList.map(order => ({
      product_code: order.product_code,
      product_name: order.product_name,
      quantity: order.quantity_ordered,
      unit: order.unit,
      expected_delivery_date: order.expected_delivery_date
    }));
    const order = { supplier_name: supplierName, items, order_date: new Date() };

    if (output === "excel") {
      const orderNumber = exportPurchaseOrder(order, inventoryType, pdfLanguage);
      toast({ title: `Comandă ${orderNumber} exportată pentru ${supplierName}` });
      return;
    }

    setPreparingPdf(supplierName);
    try {
      const { preparePurchaseOrdersPdf } = await import("@/lib/purchaseOrderPdf");
      setPreparedPdf(await preparePurchaseOrdersPdf([order], pdfLanguage, inventoryType));
    } catch (error) {
      console.error("PDF export failed:", error);
      toast({ title: "PDF-ul nu a putut fi generat", variant: "destructive" });
    } finally {
      setPreparingPdf(null);
    }
  };

  const deleteIds = async (ids: string[]) => {
    if (ids.length === 0) return;
    try {
      const tables = getTableNames();
      const { error } = await supabase
        .from(tables.orders)
        .delete()
        .in("id", ids);

      if (error) throw error;

      setSelected(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
      toast({ title: ids.length === 1 ? "Comanda a fost ștearsă" : `${ids.length} comenzi șterse` });
      fetchOrders();
    } catch (error) {
      console.error("Error deleting orders:", error);
      toast({ title: "Eroare la ștergerea comenzilor", variant: "destructive" });
    }
  };

  const handleDeleteOrder = (orderId: string) => deleteIds([orderId]);

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectGroup = (group: SupplierOrderGroup, checked: boolean) => {
    setSelected(prev => {
      const next = new Set(prev);
      group.orders.forEach(o => (checked ? next.add(o.id) : next.delete(o.id)));
      return next;
    });
  };


  const handleExportAll = () => {
    if (filteredOrders.length === 0) {
      toast({ title: "Nu există date de exportat", variant: "destructive" });
      return;
    }

    const exportData = filteredOrders.map(order => ({
      "Furnizor": order.supplier_name || "-",
      "Data Comandă": format(order.order_date, "dd.MM.yyyy"),
      "Cod Produs": order.product_code || "-",
      "Produs": order.product_name,
      "Cantitate": order.quantity_ordered,
      "UM": order.unit,
      "Status": getStatusLabel(order.status),
      "Data Livrare Est.": order.expected_delivery_date ? format(order.expected_delivery_date, "dd.MM.yyyy") : "-",
      "Note": order.notes || "-"
    }));

    const inventoryLabel = inventoryType === "materii-prime" ? "Materii Prime" 
      : inventoryType === "ambalaje" ? "Ambalaje" : "Etichete";

    exportToExcel(exportData, `Istoric_Comenzi_${inventoryLabel}_${format(new Date(), "yyyyMMdd")}.xlsx`, {
      reportTitle: `Istoric Comenzi - ${inventoryLabel}`,
      date: `Livrare ${format(deliveryDay, "dd.MM.yyyy")}`,
      filters: statusFilter !== "all" ? `Status: ${getStatusLabel(statusFilter)}` : undefined
    });

    toast({ title: "Export realizat cu succes" });
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "pending": return "În așteptare";
      case "ordered": return "Comandată";
      case "delivered": return "Livrată";
      case "cancelled": return "Anulată";
      default: return status;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return <Badge variant="secondary"><Package className="h-3 w-3 mr-1" />În așteptare</Badge>;
      case "ordered":
        return <Badge className="bg-blue-500 hover:bg-blue-600"><Truck className="h-3 w-3 mr-1" />Comandată</Badge>;
      case "delivered":
        return <Badge className="bg-green-500 hover:bg-green-600"><Check className="h-3 w-3 mr-1" />Livrată</Badge>;
      case "cancelled":
        return <Badge variant="destructive"><X className="h-3 w-3 mr-1" />Anulată</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const stats = useMemo(() => ({
    total: filteredOrders.length,
    pending: filteredOrders.filter(o => o.status === "pending").length,
    ordered: filteredOrders.filter(o => o.status === "ordered").length,
    delivered: filteredOrders.filter(o => o.status === "delivered").length,
    cancelled: filteredOrders.filter(o => o.status === "cancelled").length,
    suppliers: supplierGroups.length
  }), [filteredOrders, supplierGroups]);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="flex flex-wrap gap-4 items-end">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Caută produs sau furnizor..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground whitespace-nowrap">Livrare pe</span>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-[150px]">
                <CalendarIcon className="mr-2 h-4 w-4" />
                {format(deliveryDay, "dd MMM yy", { locale: ro })}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={deliveryDay} onSelect={(date) => date && setDeliveryDay(date)} initialFocus className="p-3 pointer-events-auto" />
            </PopoverContent>
          </Popover>
        </div>

        <Select value={supplierFilter} onValueChange={setSupplierFilter}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Toți furnizorii" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toți furnizorii</SelectItem>
            {suppliers.map(s => (
              <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3 rounded-md border border-input bg-background text-sm"
        >
          <option value="all">Toate statusurile</option>
          <option value="pending">În așteptare</option>
          <option value="ordered">Comandate</option>
          <option value="delivered">Livrate</option>
          <option value="cancelled">Anulate</option>
        </select>

        <Button onClick={handleExportAll} variant="outline">
          <FileSpreadsheet className="h-4 w-4 mr-2" />
          Export Tot
        </Button>
        <Button onClick={() => setCreateOrderOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Adaugă produse
        </Button>
      </div>

      {/* Stats — each card filters the list below and opens the details of those orders */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <StatCard
          value={stats.suppliers}
          label="Furnizori"
          hint="deschide / închide detaliile"
          className="bg-muted/50 border"
          onClick={toggleAllDetails}
        />
        <StatCard
          value={stats.total}
          label="Total comenzi"
          hint="arată toate"
          className="bg-muted/50 border"
          active={statusFilter === "all"}
          onClick={() => showDetails("all")}
        />
        <StatCard
          value={stats.pending}
          label="În așteptare"
          hint={statusFilter === "pending" ? "arată toate" : "arată doar acestea"}
          className="bg-yellow-50 border-yellow-200 text-yellow-700"
          active={statusFilter === "pending"}
          onClick={() => showDetails(statusFilter === "pending" ? "all" : "pending")}
        />
        <StatCard
          value={stats.ordered}
          label="Comandate"
          hint={statusFilter === "ordered" ? "arată toate" : "arată doar acestea"}
          className="bg-blue-50 border-blue-200 text-blue-700"
          active={statusFilter === "ordered"}
          onClick={() => showDetails(statusFilter === "ordered" ? "all" : "ordered")}
        />
        <StatCard
          value={stats.delivered}
          label="Livrate"
          hint={statusFilter === "delivered" ? "arată toate" : "arată doar acestea"}
          className="bg-green-50 border-green-200 text-green-700"
          active={statusFilter === "delivered"}
          onClick={() => showDetails(statusFilter === "delivered" ? "all" : "delivered")}
        />
        <StatCard
          value={stats.cancelled}
          label="Anulate"
          hint={statusFilter === "cancelled" ? "arată toate" : "arată doar acestea"}
          className="bg-destructive/10 border-destructive/20 text-destructive"
          active={statusFilter === "cancelled"}
          onClick={() => showDetails(statusFilter === "cancelled" ? "all" : "cancelled")}
        />
      </div>

      {/* Bulk actions */}
      {selected.size > 0 && (
        <div className="flex items-center justify-between gap-3 border rounded-lg p-3 bg-muted/40">
          <span className="text-sm font-medium">{selected.size} rânduri selectate</span>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-muted-foreground">Mută livrarea pe</label>
            <input type="date" className="h-8 rounded-md border bg-background px-2 text-sm" value={bulkDelivery} onChange={(e) => setBulkDelivery(e.target.value)} />
            <select className="h-8 rounded-md border bg-background px-2 text-sm" value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)} aria-label="Status nou">
              <option value="">Status neschimbat</option>
              <option value="ordered">Comandată</option>
              <option value="delivered">Livrată</option>
              <option value="cancelled">Anulată</option>
            </select>
            <Button size="sm" disabled={bulkSaving || (!bulkDelivery && !bulkStatus)} onClick={applyBulk}>
              {bulkSaving ? "Se salvează…" : `Aplică la ${selected.size}`}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setSelected(new Set())}>
              Deselectează
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" variant="destructive">
                  <Trash2 className="h-4 w-4 mr-1" />
                  Șterge selectate
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Șterge {selected.size} comenzi?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Această acțiune nu poate fi anulată.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Anulează</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => deleteIds(Array.from(selected))}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Șterge
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      )}

      {/* Orders grouped by supplier */}
      <div className="space-y-3">
        {supplierGroups.length === 0 ? (
          <div className="border rounded-lg p-8 text-center text-muted-foreground">
            Nu există comenzi în perioada selectată.
          </div>
        ) : (
          supplierGroups.map(group => {
            const key = group.supplier_id || "no-supplier";
            const isExpanded = expandedSuppliers.has(key);
            const groupIds = group.orders.map(o => o.id);
            const allSelected = groupIds.every(id => selected.has(id));
            const palletRows = group.orders.map(o => ({ name: o.product_name, unit: o.unit, qty: o.quantity_ordered, supplier: o.supplier_name }));
            const palletTotal = summarizePallets(palletRows).pallets;
            const unknownPallets = palletRows.filter(r => r.qty > 0 && palletQuantityFor(r.name, r.unit, r.supplier) == null).length;

            return (
              <Collapsible key={key} open={isExpanded} onOpenChange={() => toggleSupplier(key)}>
                <div className="border rounded-lg overflow-hidden">
                  <CollapsibleTrigger asChild>
                    <div className="flex items-center justify-between p-4 bg-muted/30 hover:bg-muted/50 cursor-pointer">
                      <div className="flex items-center gap-3">
                        <div onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={allSelected}
                            onCheckedChange={(c) => toggleSelectGroup(group, !!c)}
                            aria-label="Selectează toată comanda"
                          />
                        </div>
                        {isExpanded ? (
                          <ChevronDown className="h-5 w-5 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-5 w-5 text-muted-foreground" />
                        )}
                        <div>
                          <div className="font-semibold">{group.supplier_name}</div>
                          <div className="text-sm text-muted-foreground">
                            {group.total_products} produse comandate
                            {inventoryType === "materii-prime" && (
                              <span className="ml-2 font-medium tabular-nums text-foreground" title={unknownPallets ? `${unknownPallets} produse fără normă de paletizare; totalul include doar produsele cu normă cunoscută.` : "Total paleți după aceleași norme ca în camioane."}>
                                · {unknownPallets === palletRows.filter(r => r.qty > 0).length && unknownPallets > 0 ? "—" : palletTotal.toLocaleString("ro-RO", { maximumFractionDigits: 2 })} paleți
                                {unknownPallets > 0 && <span className="ml-1 text-xs text-muted-foreground">({unknownPallets} fără normă)</span>}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <PdfLanguageMenu
                          size="sm"
                          label="Excel"
                          icon={FileSpreadsheet}
                          onSelect={(language) => handleExportSupplier(group, "excel", language)}
                        />
                        <PdfLanguageMenu
                          size="sm"
                          busy={preparingPdf === group.supplier_name}
                          onSelect={(language) => handleExportSupplier(group, "pdf", language)}
                        />
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Trash2 className="h-4 w-4 mr-1" />
                              Șterge comanda
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent onClick={(e) => e.stopPropagation()}>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Șterge toată comanda?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Se vor șterge toate cele {groupIds.length} rânduri pentru "{group.supplier_name}". Această acțiune nu poate fi anulată.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Anulează</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => deleteIds(groupIds)}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                Șterge
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  </CollapsibleTrigger>

                  <CollapsibleContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[40px]">
                            <Checkbox
                              checked={allSelected}
                              onCheckedChange={(c) => toggleSelectGroup(group, !!c)}
                              aria-label="Selectează tot"
                            />
                          </TableHead>
                          <TableHead>Data Comandă</TableHead>
                          <TableHead>Cod</TableHead>
                          <TableHead>Produs</TableHead>
                          <TableHead className="text-right">Cantitate</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Data Livrare Est.</TableHead>
                          <TableHead>Note</TableHead>
                          <TableHead className="w-[90px]"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {group.orders.map(order => (
                          <TableRow key={order.id} data-state={selected.has(order.id) ? "selected" : undefined}>
                            <TableCell>
                              <Checkbox
                                checked={selected.has(order.id)}
                                onCheckedChange={() => toggleSelect(order.id)}
                                aria-label="Selectează rând"
                              />
                            </TableCell>

                            <TableCell>{format(order.order_date, "dd.MM.yyyy")}</TableCell>
                            <TableCell className="font-mono text-sm">{order.product_code || "-"}</TableCell>
                            <TableCell className="font-medium">{order.product_name}</TableCell>
                            <TableCell className="text-right font-medium">
                              {order.quantity_ordered.toLocaleString("ro-RO", { maximumFractionDigits: 0 })} {order.unit}
                            </TableCell>
                            <TableCell>{getStatusBadge(order.status)}</TableCell>
                            <TableCell>
                              {order.expected_delivery_date 
                                ? format(order.expected_delivery_date, "dd.MM.yyyy")
                                : "-"
                              }
                            </TableCell>
                            <TableCell className="max-w-[150px] truncate" title={order.notes || ""}>
                              {order.notes || "-"}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(order)} aria-label="Editează comanda">
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10">
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Șterge comanda?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Ești sigur că vrei să ștergi comanda pentru "{order.product_name}"? 
                                      Această acțiune nu poate fi anulată.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Anulează</AlertDialogCancel>
                                    <AlertDialogAction 
                                      onClick={() => handleDeleteOrder(order.id)}
                                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                    >
                                      Șterge
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CollapsibleContent>
                </div>
              </Collapsible>
            );
          })
        )}
      </div>

      {inventoryType === "materii-prime" && <>
        <div className="flex flex-wrap justify-end gap-2 border-t pt-4"><TruckOriginSettings/><Button onClick={() => setManifestOpen(true)}><Truck className="h-4 w-4 mr-2"/>Vezi camion</Button></div>
        <TruckManifestDialog open={manifestOpen} onOpenChange={setManifestOpen} day={format(deliveryDay,"yyyy-MM-dd")}
          lines={orders.filter(o => o.status !== "cancelled").map(o => ({orderId:o.id,supplierId:o.supplier_id,supplier:o.supplier_name || "Fără furnizor",name:o.product_name,code:o.product_code,unit:o.unit,qty:o.quantity_ordered}))}/>
      </>}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Editează comanda — {editing?.product_name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Furnizor</Label>
              <Select value={editForm.supplier_id || "none"} onValueChange={(v) => setEditForm((f) => ({ ...f, supplier_id: v === "none" ? "" : v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-[300px] overflow-y-auto">
                  <SelectItem value="none">Fără furnizor</SelectItem>
                  {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Cantitate ({editing?.unit})</Label>
              <Input type="number" step="0.01" value={editForm.quantity} onChange={(e) => setEditForm((f) => ({ ...f, quantity: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Data livrare estimată</Label>
              <Input type="date" value={editForm.delivery} onChange={(e) => setEditForm((f) => ({ ...f, delivery: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Status</Label>
              <Select value={editForm.status} onValueChange={(v) => setEditForm((f) => ({ ...f, status: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">În așteptare</SelectItem>
                  <SelectItem value="ordered">Comandată</SelectItem>
                  <SelectItem value="delivered">Livrată</SelectItem>
                  <SelectItem value="cancelled">Anulată</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Note</Label>
              <Input value={editForm.notes} onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Anulează</Button>
            <Button onClick={saveEdit} disabled={savingEdit}>
              {savingEdit && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvează
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!preparedPdf} onOpenChange={(open) => !open && setPreparedPdf(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" /> PDF pregătit</DialogTitle>
          </DialogHeader>
          <div className="rounded-lg border bg-muted/30 p-4">
            <p className="text-sm font-medium">Documentul a fost creat din comanda deja salvată.</p>
            {preparedPdf && <p className="mt-1 text-xs font-medium">Limbă: {PDF_LANGUAGE_LABELS[preparedPdf.language]}</p>}
            <p className="mt-1 break-all text-xs text-muted-foreground">{preparedPdf?.filename}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreparedPdf(null)}>Închide</Button>
            <Button onClick={() => preparedPdf && void deliverFile(preparedPdf.blob, preparedPdf.filename)}>
              <Download className="h-4 w-4 mr-2" /> Descarcă PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CreateSupplierOrderDialog
        key={inventoryType}
        open={createOrderOpen}
        onOpenChange={setCreateOrderOpen}
        inventoryType={inventoryType}
        lines={EMPTY_ORDER_LINES}
        defaultDeliveryDate={deliveryDay}
        onCreated={() => { setSelected(new Set()); void fetchOrders(); }}
      />

      {/* Dialog for selecting supplier when exporting orders without supplier */}
      <SupplierSelectDialog
        open={supplierDialogOpen}
        onOpenChange={setSupplierDialogOpen}
        suppliers={suppliers}
        onConfirm={handleSupplierSelected}
        productCount={pendingExportGroup?.orders.length || 0}
      />
    </div>
  );
};

export default OrderHistory;
