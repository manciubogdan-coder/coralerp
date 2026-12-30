import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { argusFetch } from "@/lib/argusApi";
import { toast } from "@/hooks/use-custom-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, Loader2, FileDown, Truck, Activity, History, ChevronDown, ChevronRight, ArrowUpDown } from "lucide-react";
import { format, startOfDay, endOfDay, eachDayOfInterval, subDays, addDays } from "date-fns";
import { ro } from "date-fns/locale";
import { cn } from "@/lib/utils";
import * as XLSX from "xlsx";
import EditPurchaseOrderDialog, { type PurchaseOrderSelection } from "./EditPurchaseOrderDialog";
import PurchaseOrdersPopover from "./PurchaseOrdersPopover";
import CreateSupplierOrderDialog, { OrderLineInput } from "./CreateSupplierOrderDialog";
import { supplierDeliverySchedules } from "@/lib/supplierDeliveries";
import { agedLeafLots, leafStockKey, type AgedLeafLot } from "@/lib/leafStockAge";
import LeafStockWarning from "@/components/inventory/LeafStockWarning";
import { forecastGroupOf, FORECAST_GROUP_ORDER, orderByDay, orderWithMinimum, sequentialOrderPlan, suggestedOrderFor } from "@/lib/forecastGroups";

import { aggregateSnapshots, businessDay, dayBounds, effectiveOrderQuantities, explainStockGap, stockGapIssues, type StockGapIssue, historicalCommitments, isConsumptionDestination, materialQuantity, netPendingDeliveries, readPages, reconcileProjection, sevenDayBuffer, transferStockQuantity, weekdayAverages } from '@/lib/forecastReconciliation';
import { PACK_TYPES, packGroupOf, palletsFor, summarizePallets, palletSupplierFor } from '@/lib/forecastGroups';
import ConsumptionSourcesDialog, { type ConsumptionSource } from './ConsumptionSourcesDialog';
import StockGapDialog from './StockGapDialog';
import TruckComposer from './TruckComposer';
import SurplusBadge from './SurplusBadge';
import { decisionContext, isDestructionDestination, surplusAlerts, type SurplusAlert } from '@/lib/achizitii/orderCheck';
import { useSurplusPct } from '@/hooks/achizitii/useSurplusPct';
import { rememberProjectionOrder, sortBySavedOrder } from '@/lib/purchaseDocumentOrder';
import { useProductOrder } from '@/hooks/useProductOrder';
import ProductOrderDialog from './ProductOrderDialog';
import { arrivalFor, arrivalDayForOrders, dailyPlan, type DailyPlanStep } from '@/lib/achizitii/truckBuilder';
import { loadProductionUsage } from '@/lib/productionUsage';
import type { ProductionUsage } from '@/lib/forecastReconciliation';
import ProductionUsageBreakdown from '@/components/production/ProductionUsageBreakdown';
import { averageReferenceDays, projectionDemand } from '../../../supabase/functions/_shared/forecastProjectionRules';
import { rowsWithSuggestedOrder } from '@/lib/achizitii/weeklySuggestions';
import { commandedOrderQuantities, commandedQuantityMap, grossCommandedDemand } from '@/lib/achizitii/orderDemandBasis';

interface Props {
  inventoryType: "materii-prime" | "ambalaje" | "etichete";
  searchTerm?: string;
  /** Radar Achiziții: receives the computed rows (same rules as this forecast). */
  onRows?: (rows: any[]) => void;
  onLoadState?: (state: { loading: boolean; error: string | null }) => void;
  /** Verificare comenzi: first day (yyyy-MM-dd) of stock, receipts and consumption to read, when older than the usual 4 weeks. */
  historyFrom?: string;
}

interface Row {
  code?: string | null;
  key: string;
  productId: string | null;
  name: string;
  unit: string;
  group: string;
  net: number;
  pt: number;
  brut: number;
  stock: number;
  agedLots?: AgedLeafLot[];
  ordered: number;
  orderedPerDate: Record<string, number>;
  commitments: Record<string, number>;
  defaultSupplierId?: string | null;
  defaultSupplierName?: string | null;
  orderLines?: { supplierId?: string | null; id: string; day: string; supplier: string; qty: number; orderDate: string | null; status: string }[];
  snapshots: Record<string, number>;
  received: Record<string, number>;
  returned: Record<string, number>;
  outbound: Record<string, number>;
  stockOutbound?: Record<string, number>;
  destruction: Record<string, number>;
  actualConsumption: Record<string, number>;
  transferAvg: number[];
  consumptionSources: ConsumptionSource[];
  plannedSources: ConsumptionSource[];
  otherDays: Record<string, number>;
  advances: Record<string, number>;
  shifted?: ProductionUsage[];
  qualityLoss: Record<string, number>;
  diff: number;
  matched: boolean;
  perDayBrut: number[];
  perDayAvg: number[];
  refAvg: number[];
  buffer?: number;
  bufferDetail: ReturnType<typeof sevenDayBuffer>;
  perDate: Record<string, number>;
  commandedDemand: Record<string, number>;
  avgDaily: number;
  coverDays: number | null;
  coverDate: Date | null;
  leadTime: number;
  minOrder: number;
  suggestedQty: number;
  suggested4WeekQty: number;
  coverAfterOrder: number | null;
  coverDateAfterOrder: Date | null;
}

// 0 = Luni ... 6 = Duminică
const WEEKDAYS = ["Luni", "Marți", "Miercuri", "Joi", "Vineri", "Sâmbătă", "Duminică"];
const isoDay = (d: Date) => (d.getDay() + 6) % 7;

const norm = (s: string) =>
  (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

const groupOf = forecastGroupOf;

const GROUP_ORDER = FORECAST_GROUP_ORDER;


const toKg = (q: number, u?: string) => {
  switch ((u || "").toLowerCase()) {
    case "g":
    case "gr":
    case "grame":
      return q / 1000;
    case "t":
    case "tone":
      return q * 1000;
    default:
      return q;
  }
};

const ClientOrdersForecast: React.FC<Props> = ({ inventoryType, searchTerm = "", onRows, onLoadState, historyFrom: reviewHistoryFrom }) => {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingPurchaseOrder, setEditingPurchaseOrder] = useState<PurchaseOrderSelection | null>(null);
  const [mode, setMode] = useState<"live" | "istoric">("live");
  const [preset, setPreset] = useState<string>("7");
  const [fromDate, setFromDate] = useState<Date>(subDays(new Date(), 30));
  const [toDate, setToDate] = useState<Date>(new Date());
  const [rows, setRows] = useState<Row[]>([]);
  const productOrder = useProductOrder(inventoryType);
  const savedOrderRef = useRef<string[]>([]);
  const [arrangeOpen, setArrangeOpen] = useState(false);
  // The saved order may arrive after the rows (or change after a save): re-sort what is on screen, no reload.
  useEffect(() => {
    savedOrderRef.current = productOrder.order || [];
    setRows((prev) => (prev.length ? sortBySavedOrder(prev, savedOrderRef.current) : prev));
  }, [productOrder.order]);
  const [orderDates, setOrderDates] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [stockSource, setStockSource] = useState('');
  const [ordersCount, setOrdersCount] = useState(0);
  const [missingRecipes, setMissingRecipes] = useState<string[]>([]);
  const [missingCommanded, setMissingCommanded] = useState<{ current: number; past: number }>({ current: 0, past: 0 });
  const [dayCounts, setDayCounts] = useState<number[]>([0, 0, 0, 0, 0, 0, 0]);
  // Ambalaje și etichete: proiecția se arată pe săptămâni, nu zi cu zi.
  const weekly = inventoryType !== "materii-prime";
  const [view, setView] = useState<"total" | "weekday" | "proiectie">(weekly ? "proiectie" : "weekday");
  // Perioada de proiecție (viitor) — independentă de perioada de referință
  const [projFrom, setProjFrom] = useState<Date>(() => startOfDay(reviewHistoryFrom ? new Date(`${reviewHistoryFrom}T12:00:00`) : new Date()));
  const [projTo, setProjTo] = useState<Date>(startOfDay(addDays(new Date(), weekly ? 27 : 6)));
  // Grupe minimizate în tabel
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [suggestedWeekKey, setSuggestedWeekKey] = useState<string | null>(null);
  const [consumptionSelection, setConsumptionSelection] = useState<{ key: string; day: string; index: number; week?: { day: string; index: number }[] } | null>(null);
  const [refRange, setRefRange] = useState<{ from: Date; to: Date }>({ from: subDays(new Date(), 7), to: subDays(new Date(), 1) });
  // Perioada din care vine media de consum a proiecției (ultimele 4 săptămâni, sau perioada aleasă la Istoric).
  const [avgPeriod, setAvgPeriod] = useState('ultimele 4 săptămâni');


  const getTableNames = () => {
    switch (inventoryType) {
      case "ambalaje":
        return { products: "ambalaje_products" as const, inventory: "ambalaje_inventory" as const, settings: "ambalaje_product_order_settings" as const };
      case "etichete":
        return { products: "etichete_products" as const, inventory: "etichete_inventory" as const, settings: "etichete_product_order_settings" as const };
      default:
        return { products: "products" as const, inventory: "inventory" as const, settings: "product_order_settings" as const };
    }
  };

  const fetchData = async (
    rangeFrom: Date = fromDate,
    rangeTo: Date = toDate,
    m: "live" | "istoric" = mode
  ) => {
    setLoading(true);
    try {
      const tables = getTableNames();
      // Live = doar comenzile existente de azi înainte.
      // Istoric = doar comenzile din perioada de referință selectată (trecut).
      const today = startOfDay(new Date());
      // În Istoric perioada de referință este strict în trecut (nu depășim ziua curentă).
      const effFrom = m === "live" ? today : startOfDay(rangeFrom) > today ? today : startOfDay(rangeFrom);
      const effTo =
        m === "live"
          ? startOfDay(addDays(new Date(), 60))
          : startOfDay(rangeTo) > today
            ? today
            : startOfDay(rangeTo);

      const fromStr = format(effFrom, "yyyy-MM-dd");
      const toStr = format(effTo, "yyyy-MM-dd");
      const fromTs = effFrom.toISOString();
      const toTs = endOfDay(effTo).toISOString();

      // 1. Comenzi de client din perioada selectată (data producție sau, dacă lipsește, data creării)
      const fetchAll = async (build: () => any) => {
        const all: any[] = [];
        const step = 1000;
        for (let from = 0; ; from += step) {
          const { data, error } = await build().range(from, from + step - 1);
          if (error) throw error;
          all.push(...(data || []));
          if (!data || data.length < step) break;
        }
        return all;
      };

      const byProdDate = await fetchAll(() =>
        supabase
          .from("productie_comenzi")
          .select("id, produs_id, cantitate, data_productie, created_at, status, tip_comanda")
          .gte("data_productie", fromStr)
          .lte("data_productie", toStr)
          .order("id")
      );

      const byCreated = await fetchAll(() =>
        supabase
          .from("productie_comenzi")
          .select("id, produs_id, cantitate, data_productie, created_at, status, tip_comanda")
          .is("data_productie", null)
          .gte("created_at", fromTs)
          .lte("created_at", toTs)
          .order("id")
      );

      const orders = [...(byProdDate || []), ...(byCreated || [])].filter(
        (o: any) =>
          o.status !== "canceled_by_erp" &&
          // În Istoric luăm doar comenzile ferme ale clienților: producția în avans
          // acoperă comenzi ferme ulterioare și le-ar număra de două ori.
          !(m === "istoric" && o.tip_comanda === "PRODUCTIE_AVANS")
      );
      setOrdersCount(orders.length);

      // Numărul de zile din perioada analizată (pentru medii zilnice).
      // Live: de azi până la ultima dată de producție existentă în comenzi.
      const counts = [0, 0, 0, 0, 0, 0, 0];
      let spanEnd = effTo;
      if (m === "live") {
        const dates = orders
          .map((o: any) => new Date(o.data_productie || o.created_at))
          .filter((d) => !isNaN(d.getTime()));
        spanEnd = dates.length
          ? startOfDay(new Date(Math.max(...dates.map((d) => d.getTime()))))
          : effFrom;
        if (spanEnd < effFrom) spanEnd = effFrom;
      }
      eachDayOfInterval({ start: effFrom, end: spanEnd }).forEach((d) => {
        counts[isoDay(d)] += 1;
      });
      setDayCounts(counts);

      // 2. Rețete active
      const recipes = await readPages(() => supabase
        .from("productie_retete")
        .select(
          `produs_id, activa,
           productie_retete_ingrediente(ingredient_id, cantitate_necesara, unitate_masura,
             productie_ingrediente(id, nume, unitate_masura))`
        )
        .eq("activa", true).order("id"));

      const recipeByProduct = new Map<string, any>();
      (recipes || []).forEach((r: any) => {
        if (r.produs_id && !recipeByProduct.has(r.produs_id)) recipeByProduct.set(r.produs_id, r);
      });

      // 3. Produse finite (pentru nume la produsele fără rețetă)
      const finite = await readPages(() => supabase.from("productie_produse").select("id, nume").order("id"));
      const finiteMap = new Map<string, string>();
      (finite || []).forEach((p: any) => finiteMap.set(p.id, p.nume));

      // 4. Agregare necesar net pe ingredient
      const need = new Map<string, { name: string; qty: number; perDay: number[] }>();
      const missing = new Set<string>();

      orders.forEach((o: any) => {
        if (!o.produs_id) return;
        const refDate = new Date(o.data_productie || o.created_at);
        const dayIdx = isNaN(refDate.getTime()) ? null : isoDay(refDate);
        const recipe = recipeByProduct.get(o.produs_id);
        if (!recipe?.productie_retete_ingrediente?.length) {
          missing.add(finiteMap.get(o.produs_id) || o.produs_id);
          return;
        }
        recipe.productie_retete_ingrediente.forEach((ing: any) => {
          const name = ing.productie_ingrediente?.nume || "Necunoscut";
          const qty = toKg((Number(ing.cantitate_necesara) || 0) * (Number(o.cantitate) || 0), ing.unitate_masura);
          const key = norm(name);
          let entry = need.get(key);
          if (!entry) {
            entry = { name, qty: 0, perDay: [0, 0, 0, 0, 0, 0, 0] };
            need.set(key, entry);
          }
          entry.qty += qty;
          if (dayIdx !== null) entry.perDay[dayIdx] += qty;
        });
      });

      setMissingRecipes(inventoryType === "materii-prime" ? [...missing].slice(0, 30) : []);

      // 4b. Consumul zilnic = comenzile clienților × rețete (avansul doar peste comenzile ferme din aceeași zi).
      // Media pe zi a săptămânii vine din perioada de referință (trecut) și se folosește doar în zilele viitoare fără comenzi.
      const yesterday = subDays(today, 1);
      const refStart = startOfDay(rangeFrom) > yesterday ? yesterday : startOfDay(rangeFrom);
      const refEnd = startOfDay(rangeTo) > yesterday ? yesterday : startOfDay(rangeTo) < refStart ? refStart : startOfDay(rangeTo);
      const refDays = eachDayOfInterval({ start: refStart, end: refEnd }).map(d => format(d, "yyyy-MM-dd"));
      setRefRange({ from: refStart, to: refEnd });
      const simStart = projFrom < today ? startOfDay(projFrom) : today;
      const futFrom = format(refStart < simStart ? refStart : simStart, "yyyy-MM-dd");
      const futTo = format(addDays(new Date(), 90), "yyyy-MM-dd");
      const futOrders = await fetchAll(() =>
        supabase
          .from("productie_comenzi")
          .select("id, produs_id, cantitate, data_productie, status, magazin, tip_comanda, sursa")
          .gte("data_productie", futFrom)
          .lte("data_productie", futTo)
          .order("id")
      );
      // Commanded demand is a separate column; operational projections retain their existing basis.
      let commanded = new Map<string, number>();
      if (reviewHistoryFrom || inventoryType === 'materii-prime') {
        const response = await argusFetch<{ rows: any[] }>('order_commanded', {}, { from: futFrom, to: futTo });
        commanded = commandedQuantityMap(response.rows);
        const missing = futOrders.filter(o => o.sursa === 'senior-erp' && Number(o.cantitate) > 0 && !commanded.has(String(o.id)));
        const todayIso = format(today, "yyyy-MM-dd");
        const missingCurrent = missing.filter(o => String(o.data_productie).slice(0, 10) >= todayIso).length;
        setMissingCommanded({ current: missingCurrent, past: missing.length - missingCurrent });
        if (!onRows && missingCurrent > 0) {
          toast({ title: 'Necesar comenzi incomplet', description: `${missingCurrent} linii de azi sau din zilele următoare nu au încă o cantitate comandată verificată în Senior. Nu sunt înlocuite cu acceptatul.`, variant: 'destructive' });
        }
      } else {
        setMissingCommanded({ current: 0, past: 0 });
      }
      const commandedNeed = new Map<string, Record<string, number>>();
      effectiveOrderQuantities(commandedOrderQuantities(futOrders as any[], commanded)).forEach(({ order: o, quantity }: any) => {
        const day = String(o.data_productie).slice(0, 10);
        const recipe = recipeByProduct.get(o.produs_id);
        (recipe?.productie_retete_ingrediente || []).forEach((ing: any) => {
          const name = ing.productie_ingrediente?.nume || 'Necunoscut';
          const key = norm(name);
          const qty = toKg((Number(ing.cantitate_necesara) || 0) * quantity, ing.unitate_masura);
          const daily = commandedNeed.get(key) || {};
          daily[day] = (daily[day] || 0) + qty;
          commandedNeed.set(key, daily);
          if (!need.has(key)) need.set(key, { name, qty: 0, perDay: [0, 0, 0, 0, 0, 0, 0] });
        });
      });
      const futNeed = new Map<string, Record<string, number>>();
      const plannedByName: Record<string, ConsumptionSource[]> = {};
      const datesWithOrders = new Set<string>();
      effectiveOrderQuantities(reviewHistoryFrom ? commandedOrderQuantities(futOrders as any[], commanded) : futOrders).forEach(({ order: o, quantity, advance }: any) => {
        const dk = String(o.data_productie).slice(0, 10);
        datesWithOrders.add(dk);
        const recipe = recipeByProduct.get(o.produs_id);
        (recipe?.productie_retete_ingrediente || []).forEach((ing: any) => {
          const key = norm(ing.productie_ingrediente?.nume || "Necunoscut");
          const qty = toKg((Number(ing.cantitate_necesara) || 0) * quantity, ing.unitate_masura);
          (plannedByName[key] ||= []).push({ id: `${o.id}:${ing.ingredient_id}`, day: dk,
            source: finiteMap.get(o.produs_id) || o.produs_id,
            detail: `${advance ? 'Avans (peste comenzile ferme)' : o.magazin || 'Client nespecificat'} · ${Number(quantity.toFixed(2))} × ${ing.cantitate_necesara} ${ing.unitate_masura}`, quantity: qty });
          const rec = futNeed.get(key) || {};
          rec[dk] = (rec[dk] || 0) + qty;
          futNeed.set(key, rec);
          if (!need.has(key)) need.set(key, { name: ing.productie_ingrediente?.nume || "Necunoscut", qty: 0, perDay: [0, 0, 0, 0, 0, 0, 0] });
        });
      });
      setOrderDates(datesWithOrders);

      // 5. Produse din depozit (PT + stoc)
      const products = await readPages(() => supabase.from(tables.products).select("*").order("id"));
      const productByName = new Map<string, any>();
      (products || []).forEach((p: any) => productByName.set(norm(p.name), p));

      // Stoc de început de zi (snapshot de azi); fallback la stocul curent dacă snapshotul lipsește
      const snapTable = inventoryType === "ambalaje"
        ? "ambalaje_daily_stock_snapshots"
        : inventoryType === "etichete" ? "etichete_daily_stock_snapshots" : "daily_stock_snapshots";
      const todayStr = businessDay(new Date().toISOString());
      // Include 4 weeks before today so future days can use the weekday average of production transfers.
      // In Istoric the average follows the chosen reference period, which may start earlier than that.
      const avgStart = addDays(today, -28);
      const transferRefDays = averageReferenceDays(m, format(today, 'yyyy-MM-dd'), format(refStart, 'yyyy-MM-dd'), format(refEnd, 'yyyy-MM-dd'));
      const dRo = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
      const nextAvgPeriod = m === 'istoric' ? `perioada aleasă ${dRo(transferRefDays[0])} – ${dRo(transferRefDays[transferRefDays.length - 1])}` : 'ultimele 4 săptămâni';
      const firstRead = [projFrom, avgStart, new Date(`${transferRefDays[0]}T00:00:00`)].reduce((a, b) => (b < a ? b : a));
      const historyFrom = format(firstRead, 'yyyy-MM-dd');
      const historyTo = format(addDays(projTo > today ? projTo : today, 1), 'yyyy-MM-dd');
      const allSnapshots = await readPages(() => supabase.from(snapTable)
        .select('product_id, name, quantity, unit, snapshot_date').gte('snapshot_date', historyFrom)
        .lte('snapshot_date', historyTo).order('id'));
      const snapRows = allSnapshots.filter(i => i.snapshot_date === todayStr);
      setStockSource(snapRows.length ? `Stoc de început: ${todayStr}` : 'Snapshotul de azi lipsește; stocul curent nu reprezintă începutul zilei.');
      const resolveProduct = (item: any) => productByName.get(norm(item.name))?.id || item.product_id;
      const snapshotsByProduct = aggregateSnapshots(allSnapshots, resolveProduct);
      const prefix = inventoryType === 'materii-prime' ? '' : `${inventoryType}_`;
      const receipts = await readPages(() => supabase.from(`${prefix}reception_records`)
        .select('id, product_id, name, original_quantity, net_quantity, unit, receipt_date')
        .gte('receipt_date', dayBounds(historyFrom).start).lte('receipt_date', dayBounds(historyTo).end).order('id'));
      const receivedByProduct: Record<string, Record<string, number>> = {};
      receipts.forEach(r => {
        const id = resolveProduct(r);
        if (!id) return;
        const m = receivedByProduct[id] ||= {}; const d = businessDay(r.receipt_date);
        m[d] = (m[d] || 0) + materialQuantity(r.original_quantity ?? r.net_quantity, r.unit);
      });
      const qualityByProduct: Record<string, Record<string, number>> = {};
      const qualityRows: any[] = [];
      for (let i = 0; i < receipts.length; i += 50) {
        qualityRows.push(...await readPages(() => supabase.from('reception_report_data')
          .select('inventory_id, pierdere_calitativa_procent').in('inventory_id', receipts.slice(i, i + 50).map(r => r.id)).order('inventory_id')));
      }
      const qualityMap = new Map(qualityRows.map(r => [r.inventory_id, r]));
      receipts.forEach(r => { const id = resolveProduct(r);
        if (!id) return;
        const m = qualityByProduct[id] ||= {}; const d = businessDay(r.receipt_date);
        m[d] = (m[d] || 0) + materialQuantity(r.original_quantity ?? r.net_quantity, r.unit) * (Number(qualityMap.get(r.id)?.pierdere_calitativa_procent) || 0) / 100;
      });
      const transferTable = `${prefix}stock_transfers`;
      const transferItemsTable = `${prefix}stock_transfer_items`;
      const transfers = await readPages(() => supabase.from(transferTable).select('id, transfer_date, destination')
        .gte('transfer_date', inventoryType === 'etichete' ? dayBounds(historyFrom).start : historyFrom)
        .lte('transfer_date', inventoryType === 'etichete' ? dayBounds(historyTo).end : historyTo).order('id'));
      const transferDates = new Map(transfers.map(t => [t.id, businessDay(t.transfer_date)]));
      const transferHeaders = new Map(transfers.map(t => [t.id, t]));
      const outboundByProduct: Record<string, Record<string, number>> = {};
      const actualByProduct: Record<string, Record<string, number>> = {};
      const destructionByProduct: Record<string, Record<string, number>> = {};
      const sourcesByProduct: Record<string, ConsumptionSource[]> = {};
      // Read transfer lines and their lots in parallel batches (sequential reads made the page very slow).
      const chunks = <T,>(list: T[], size = 50) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
      const parallel = async <T, R>(list: T[], fn: (x: T) => Promise<R[]>, limit = 6) => {
        const out: R[] = []; let next = 0;
        await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
          while (next < list.length) { const x = list[next++]; out.push(...await fn(x)); }
        }));
        return out;
      };
      {
        const items = await parallel(chunks(transfers.map(t => t.id)), (batch) => readPages(() => supabase.from(transferItemsTable)
          .select('id, transfer_id, inventory_item_id, quantity, net_quantity, unit').in('transfer_id', batch).order('id')));
        const ids = [...new Set(items.map(t => t.inventory_item_id).filter(Boolean))];
        const invMap = new Map<string, any>();
        const invRows = await parallel(chunks(ids), (batch) => readPages(() => supabase.from(tables.inventory)
          .select('id, product_id, name, unit, lot_number, document_number').in('id', batch).order('id')));
        invRows.forEach((r: any) => invMap.set(r.id, r));
        items.forEach(t => { const inv = invMap.get(t.inventory_item_id); const d = transferDates.get(t.transfer_id);
          const id = inv ? resolveProduct(inv) : undefined;
          if (!id || !d) return;
          const m = outboundByProduct[id] ||= {};
          const quantity = transferStockQuantity(t, inv.unit);
          m[d] = (m[d] || 0) + quantity;
          const header = transferHeaders.get(t.transfer_id);
          if (isDestructionDestination(header?.destination)) {
            const destroyed = destructionByProduct[id] ||= {};
            destroyed[d] = (destroyed[d] || 0) + quantity;
          }
          if (isConsumptionDestination(header?.destination)) {
            const actual = actualByProduct[id] ||= {};
            actual[d] = (actual[d] || 0) + quantity;
            (sourcesByProduct[id] ||= []).push({ id: t.id, day: d, quantity,
              source: `Bon transfer · ${header?.destination}`,
              detail: `Lot: ${inv.lot_number || '—'} · Document recepție: ${inv.document_number || '—'}\nTransfer: ${t.transfer_id}` });
          }
        });
      }
      const returnedByProduct: Record<string, Record<string, number>> = {};
      const historyTable = `${prefix}inventory_history`;
      // These entries belong to the warehouse ledger, not production consumption.
      const returns = await readPages(() => supabase.from(historyTable)
        .select('id, product_id, name, quantity, unit, operation_date, action')
        .in('action', ['transfer_out', 'transfer_in', 'return', 'return_from_production'])
        .gte('operation_date', inventoryType === 'etichete' ? dayBounds(historyFrom).start : historyFrom)
        .lte('operation_date', inventoryType === 'etichete' ? dayBounds(historyTo).end : `${historyTo}T23:59:59.999`).order('id'));
      // The journal retains the original issue, whereas transfer items are reduced on return.
      // Use original issues + dated returns for stock; retain net transfer items for consumption.
      const stockOutboundByProduct: Record<string, Record<string, number>> = {};
      returns.forEach(r => {
        const id = resolveProduct(r); if (!id || !r.operation_date) return;
        const d = businessDay(r.operation_date), target = r.action === 'transfer_out' ? stockOutboundByProduct : returnedByProduct, m = target[id] ||= {};
        m[d] = (m[d] || 0) + materialQuantity(r.quantity, r.unit);
      });
      const usage = inventoryType === 'materii-prime' ? await loadProductionUsage(historyFrom, historyTo) : [];
      const otherByName: Record<string, Record<string, number>> = {}, advanceByName: Record<string, Record<string, number>> = {};
      usage.forEach(u => { for (const [include, target] of [[u.otherDay, otherByName], [u.advance, advanceByName]] as const) {
        if (include) { const m = target[u.key] ||= {}; m[u.day] = (m[u.day] || 0) + u.quantity; }
      }});
      const shiftedByName: Record<string, ProductionUsage[]> = {};
      usage.forEach(u => { if (u.otherDay || u.advance) (shiftedByName[u.key] ||= []).push(u); });
      const currentLots = await fetchAll(() => supabase.from(tables.inventory)
        .select("id, name, product_id, quantity, unit, receipt_date, lot_number, supplier, document_number")
        .gt("quantity", 0).order("id"));
      const agedByName = new Map<string, AgedLeafLot[]>();
      if (inventoryType === "materii-prime") {
        agedLeafLots(currentLots).forEach((lot) => {
          const key = leafStockKey(lot.item.name);
          const group = agedByName.get(key) || [];
          group.push(lot);
          agedByName.set(key, group);
        });
      }
      const inv: any[] = snapRows.length ? snapRows : currentLots;
      const stockByProduct = new Map<string, number>();
      inv.forEach((i: any) => {
        const id = resolveProduct(i); if (!id) return;
        const q = materialQuantity(i.quantity, i.unit);
        if (q <= 0) return;
        stockByProduct.set(id, (stockByProduct.get(id) || 0) + q);
      });

      // 5b. Comenzi către furnizor în curs (nelivrate)
      const ordersTable =
        inventoryType === "ambalaje"
          ? "ambalaje_product_orders"
          : inventoryType === "etichete"
          ? "etichete_product_orders"
          : "product_orders";
      const pendingOrders = await fetchAll(() => supabase
        .from(ordersTable)
        .select("id, product_id, supplier_id, quantity_ordered, expected_delivery_date, order_date, status")
        .order("id"));
      const supTable = inventoryType === "ambalaje" ? "ambalaje_suppliers" : inventoryType === "etichete" ? "etichete_suppliers" : "suppliers";
      const supRows = await readPages(() => supabase.from(supTable).select("id, name").order("id"));
      const supName = new Map(((supRows as any[]) || []).map((x) => [x.id, x.name]));
      const orderLinesByProduct: Record<string, Row["orderLines"]> = {};
      pendingOrders.forEach((o: any) => {
        const day = o.expected_delivery_date?.slice(0, 10);
        if (!o.product_id || !day || ['cancelled', 'canceled'].includes(o.status)) return;
        (orderLinesByProduct[o.product_id] ||= [])!.push({ id: o.id, day, supplierId: o.supplier_id, supplier: supName.get(o.supplier_id) || 'Furnizor necunoscut',
          qty: Number(o.quantity_ordered) || 0, orderDate: o.order_date?.slice(0, 10) || null, status: o.status || '' });
      });
      const orderedByProduct = supplierDeliverySchedules(pendingOrders, todayStr);
      const commitments = historicalCommitments(pendingOrders);

      // 5c. Termen de livrare și comandă minimă per produs
      const { data: settingsRows } = await supabase.from(tables.settings).select("product_id, lead_time_days, min_order_quantity");
      const leadByProduct = new Map<string, number>();
      const minimumByProduct = new Map<string, number>();
      (settingsRows || []).forEach((s2: any) => {
        if (!s2.product_id) return;
        leadByProduct.set(s2.product_id, Number(s2.lead_time_days) || 7);
        minimumByProduct.set(s2.product_id, Math.max(Number(s2.min_order_quantity) || 0, 0));
      });

      const totalDays = counts.reduce((a, b) => a + b, 0) || 1;

      // Produse din depozit fără consum în perioadă, dar cu stoc sau comenzi în curs, apar și ele în listă.
      (products || []).forEach((p: any) => {
        const k = norm(p.name);
        if (need.has(k)) return;
        if (inventoryType !== "materii-prime" || (stockByProduct.get(p.id) || 0) > 0 || commitments[p.id] || receivedByProduct[p.id] || snapshotsByProduct[p.id])
          need.set(k, { name: p.name, qty: 0, perDay: [0, 0, 0, 0, 0, 0, 0] });
      });

      setAvgPeriod(nextAvgPeriod);
      const result: Row[] = [...need.entries()].map(([key, v]) => {
        const p = productByName.get(key);
        const pt = Number(p?.pt_percent) || 0;
        const brut = v.qty * (1 + pt / 100);
        const stock = p ? stockByProduct.get(p.id) || 0 : 0;
        const ord = p ? orderedByProduct.get(p.id) : undefined;
        const factor = 1 + pt / 100;
        const perDayBrut = v.perDay.map((q) => q * factor);
        const avgDaily = brut / totalDays;
        const coverDays = avgDaily > 0 ? stock / avgDaily : null;
        const leadTime = p ? leadByProduct.get(p.id) ?? 7 : 7;
        const minOrder = weekly && p ? minimumByProduct.get(p.id) ?? 0 : 0;
        const orderedQty = ord?.qty || 0;
        const suggestedQty = weekly
          ? orderWithMinimum(avgDaily * leadTime - stock - orderedQty, minOrder)
          : Math.max(avgDaily * leadTime - stock - orderedQty, 0);
        const suggested4WeekQty = weekly
          ? orderWithMinimum(avgDaily * 28 - stock - orderedQty, minOrder)
          : 0;
        const totalAfterOrder = stock + orderedQty + suggestedQty;
        const coverAfterOrder = avgDaily > 0 ? totalAfterOrder / avgDaily : null;
        const name = p?.name || v.name;
        const bufferDetail = sevenDayBuffer(actualByProduct[p?.id] || {}, todayStr);
        return {
          defaultSupplierId: p?.default_supplier_id || null,
          defaultSupplierName: supName.get(p?.default_supplier_id) || null,
          code: p?.cod_produs || p?.product_code || null,
          qualityLoss: qualityByProduct[p?.id] || {},
          commitments: commitments[p?.id] || {}, orderLines: orderLinesByProduct[p?.id] || [], snapshots: snapshotsByProduct[p?.id] || {},
          received: receivedByProduct[p?.id] || {}, outbound: outboundByProduct[p?.id] || {},
          destruction: destructionByProduct[p?.id] || {},
          stockOutbound: { ...(outboundByProduct[p?.id] || {}), ...(stockOutboundByProduct[p?.id] || {}) },
          actualConsumption: actualByProduct[p?.id] || {}, consumptionSources: sourcesByProduct[p?.id] || [],
          transferAvg: weekdayAverages(actualByProduct[p?.id] || {}, transferRefDays),
          plannedSources: (plannedByName[key] || []).map(s => ({ ...s, quantity: s.quantity * factor,
            detail: `${s.detail} · PT ${pt}%` })),
          returned: returnedByProduct[p?.id] || {},
          otherDays: otherByName[key] || {}, advances: advanceByName[key] || {}, shifted: shiftedByName[key] || [],
          perDayBrut,
          perDate: Object.fromEntries(Object.entries(futNeed.get(key) || {}).map(([d, q]) => [d, q * factor])),
          commandedDemand: grossCommandedDemand(commandedNeed.get(key) || {}, pt),
          refAvg: weekdayAverages(Object.fromEntries(Object.entries(futNeed.get(key) || {}).map(([d, q]) => [d, q * factor])), refDays),
          buffer: bufferDetail.average,
          bufferDetail,
          perDayAvg: perDayBrut.map((q, i) => (counts[i] > 0 ? q / counts[i] : 0)),
          key,
          productId: p?.id || null,
          name,
          group: inventoryType === "materii-prime" ? groupOf(name) : packGroupOf(name),
          unit: p?.default_unit || "kg",
          net: v.qty,
          pt,
          brut,
          stock,
          agedLots: agedByName.get(leafStockKey(name)) || [],
          ordered: ord?.qty || 0,
          orderedPerDate: ord?.perDate || {},
          diff: stock - brut,
          matched: !!p,
          avgDaily,
          coverDays,
          coverDate: coverDays !== null ? addDays(new Date(), Math.floor(coverDays)) : null,
          leadTime,
          minOrder,
          suggestedQty,
          suggested4WeekQty,
          coverAfterOrder,
          coverDateAfterOrder: coverAfterOrder !== null ? addDays(new Date(), Math.floor(coverAfterOrder)) : null,
        };
      });

      // Ordine fixă: cea aranjată de utilizator (apoi alfabetic), niciodată după stoc; Lolo Biondo/Test/Test2 la final.
      const sorted = sortBySavedOrder(result, savedOrderRef.current);
      // Ambalaje/etichete: doar produsele din depozitul respectiv, nu ingredientele din rețete.
      const nextRows = inventoryType === "materii-prime" ? sorted : sorted.filter((r) => r.matched);
      // Saved here, not only on render: the user may switch to Istoric comenzi before this load finishes.
      rememberProjectionOrder(nextRows, inventoryType);
      setRows(nextRows);
      setLoadError(null);
    } catch (e) {
      setLoadError('Proiecția nu a putut fi citită complet. Reîncearcă actualizarea.');
      console.error("[ClientOrdersForecast]", e);
      toast({ title: "Eroare la calculul necesarului", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { onRows?.(rows); }, [rows, onRows]);
  useEffect(() => { onLoadState?.({ loading, error: loadError }); }, [loading, loadError, onLoadState]);
  useEffect(() => {
    rememberProjectionOrder(rows, inventoryType);
  }, [rows, inventoryType, mode]);
  useEffect(() => { setSuggestedWeekKey(null); }, [inventoryType]);

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inventoryType, projFrom, projTo]);

  const applyPreset = (days: string) => {
    setPreset(days);
    if (days === "custom") return;
    const n = Number(days);
    const to = subDays(new Date(), 1);
    const from = subDays(to, n - 1);
    setFromDate(from);
    setToDate(to);
    fetchData(from, to, "istoric");
  };

  const switchMode = (m: "live" | "istoric") => {
    setMode(m);
    if (m === "istoric") {
      applyPreset(preset === "custom" ? "7" : preset);
    } else {
      fetchData(fromDate, toDate, "live");
    }
  };

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderHorizon, setOrderHorizon] = useState<'lead' | 'fourWeek'>('lead');

  const filtered = useMemo(() => {
    if (!searchTerm) return rows;
    const s = searchTerm.toLowerCase();
    return rows.filter((r) => r.name.toLowerCase().includes(s) || (r.code || "").toLowerCase().includes(s));
  }, [rows, searchTerm]);

  // ==== Proiecție viitoare: descărcarea stocului zi de zi ====
  const projDays = useMemo(() => {
    const start = startOfDay(projFrom);
    const end = startOfDay(projTo);
    if (end < start) return [start];
    const list = eachDayOfInterval({ start, end });
    return list.slice(0, weekly ? 182 : 60);
  }, [projFrom, projTo, weekly]);

  // Coloanele proiecției: o zi, sau o săptămână Luni–Duminică (zilele din perioada aleasă).
  const projCols = useMemo(() => {
    if (!weekly) return projDays.map((d, i) => ({ key: format(d, 'yyyy-MM-dd'), first: d, last: d, idx: [i] }));
    const cols: { key: string; first: Date; last: Date; idx: number[] }[] = [];
    projDays.forEach((d, i) => {
      const cur = cols[cols.length - 1];
      if (cur && isoDay(d) !== 0) { cur.idx.push(i); cur.last = d; }
      else cols.push({ key: format(d, 'yyyy-MM-dd'), first: d, last: d, idx: [i] });
    });
    return cols;
  }, [projDays, weekly]);

  const todayKey = businessDay(new Date().toISOString());
  const arrivalDay = useMemo(() => arrivalDayForOrders(rows), [rows]);
  // Consumul unei zile: zilele trecute = transferurile reale din depozit în producție;
  // azi (zi în curs) = media istorică a zilei, sau transferurile de azi dacă le-au depășit deja;
  // zilele viitoare = media transferurilor din aceeași zi a săptămânii (ultimele 4 săptămâni; la Istoric, perioada de referință aleasă).
  const dayDemand = useCallback((row: any, day: string) => {
    return projectionDemand(row.actualConsumption, row.transferAvg, day, todayKey);
  }, [todayKey]);

  // Comenzi în drum devenite prea mari față de consumul de acum (aceeași regulă ca în fila „Verificare comenzi”).
  const [surplusPct] = useSurplusPct();
  const surplusByKey = useMemo(() => {
    const m = new Map<string, SurplusAlert[]>();
    if (onRows) return m;
    rows.forEach((r) => { const list = surplusAlerts(r as any, todayKey, { thresholdPct: surplusPct, weekly }); if (list.length) m.set(r.key, list); });
    return m;
  }, [rows, todayKey, surplusPct, weekly, onRows]);
  const surplusList = useMemo(() => [...surplusByKey.values()].flat().sort((a, b) => b.surplus / b.ordered - a.surplus / a.ordered), [surplusByKey]);
  const contextFor = useCallback((productId: string, deliveryDay: string) => {
    const r = rows.find((x) => x.productId === productId);
    return r ? decisionContext(r as any, deliveryDay, todayKey, weekly) : null;
  }, [rows, todayKey, weekly]);

  const projection = useMemo(() => {
    const map = new Map<string, ReturnType<typeof reconcileProjection>>();
    filtered.forEach(r => {
      const first = projDays[0]; if (!first) return;
      const simulationStart = first < startOfDay(new Date()) ? first : startOfDay(new Date());
      const simulationDays = eachDayOfInterval({ start: simulationStart, end: addDays(projDays[projDays.length - 1], 2) });
      const dates = simulationDays.map(d => format(d, 'yyyy-MM-dd'));
      const demand = dates.map(d => dayDemand(r, d));
      const ordered = netPendingDeliveries({ ordered: r.orderedPerDate, received: r.received, commitments: r.commitments, today: todayKey });
      const result = reconcileProjection({ dates, today: todayKey, anchor: r.snapshots[todayKey] ?? null,
        snapshots: r.snapshots, ordered, received: r.received, returned: r.returned, outbound: r.stockOutbound || r.outbound, demand, allowNegative: weekly });
      const offset = dates.indexOf(format(first, 'yyyy-MM-dd'));
      map.set(r.key, result.slice(offset, offset + projDays.length));
    });
    return map;
  }, [filtered, projDays, dayDemand, todayKey, weekly]);

  // Ținta unei coloane: consumul perioadei următoare + tampon.
  const targetFor = useCallback((r: Row, c: { last: Date }) => {
    const next = weekly
      ? Array.from({ length: 7 }, (_, k) => dayDemand(r, format(addDays(c.last, k + 1), 'yyyy-MM-dd'))).reduce((a, b) => a + b, 0)
      : dayDemand(r, format(addDays(c.last, 1), 'yyyy-MM-dd'));
    return { next, target: next + (r.buffer || 0) * (weekly ? 7 : 1) };
  }, [weekly, dayDemand]);
  // Ambalaje/etichete: stocul merge pe minus, deci comenzile sugerate se calculează succesiv
  // (fiecare săptămână comandă doar ce n-au acoperit comenzile sugerate dinainte).
  const weeklyPlan = useMemo(() => {
    const m = new Map<string, (number | null)[]>();
    if (!weekly) return m;
    filtered.forEach((r) => {
      const pr = projection.get(r.key);
      const closings = projCols.map((c) => pr?.[c.idx[c.idx.length - 1]]?.closing ?? null);
      m.set(r.key, sequentialOrderPlan(
        closings,
        projCols.map((c) => targetFor(r, c).target),
        projCols.map(() => r.minOrder),
      ));
    });
    return m;
  }, [weekly, filtered, projection, projCols, targetFor]);

  // Varianta alternativă, doar pentru ambalaje/etichete: acoperă consumul următoarelor 28 de zile.
  // Se calculează separat ca utilizatorul să poată alege fără ca varianta de 4 săptămâni să umfle planul obișnuit.
  const fourWeekTargetFor = useCallback((r: Row, c: { last: Date }) =>
    Array.from({ length: 28 }, (_, k) => dayDemand(r, format(addDays(c.last, k + 1), 'yyyy-MM-dd')))
      .reduce((a, b) => a + b, 0) + (r.buffer || 0) * 28,
  [dayDemand]);
  const fourWeekPlan = useMemo(() => {
    const m = new Map<string, (number | null)[]>();
    if (!weekly) return m;
    filtered.forEach((r) => {
      const pr = projection.get(r.key);
      const closings = projCols.map((c) => pr?.[c.idx[c.idx.length - 1]]?.closing ?? null);
      m.set(r.key, sequentialOrderPlan(
        closings,
        projCols.map((c) => fourWeekTargetFor(r, c)),
        projCols.map(() => r.minOrder),
      ));
    });
    return m;
  }, [weekly, filtered, projection, projCols, fourWeekTargetFor]);

  const [gapKey, setGapKey] = useState<string | null>(null);
  const gapFor = useCallback((row: any) => {
    if (!row || !projDays[0]) return null;
    const first = format(projDays[0], 'yyyy-MM-dd');
    if (first >= todayKey) return null;
    const dates = eachDayOfInterval({ start: projDays[0], end: startOfDay(new Date()) }).map((d) => format(d, 'yyyy-MM-dd'));
    const planned: Record<string, number> = {};
    dates.forEach((day) => { planned[day] = dayDemand(row, day); });
    return explainStockGap({ dates, today: todayKey, snapshots: row.snapshots, ordered: row.commitments,
      received: row.received, returned: row.returned, outbound: row.stockOutbound || row.outbound, planned,
      advances: row.advances, otherDays: row.otherDays, qualityLoss: row.qualityLoss });
  }, [projDays, todayKey, dayDemand]);
  const issuesByKey = useMemo(() => {
    const m = new Map<string, StockGapIssue[]>();
    filtered.forEach((r) => { const i = stockGapIssues(gapFor(r), r.unit?.toLowerCase()); if (i.length) m.set(r.key, i); });
    return m;
  }, [filtered, gapFor]);
  // Pe zile: comanda sugerată a coloanei D = ce trebuie să sosească pe D+1, din același plan ca „Camioane — următoarele 2 săptămâni”
  // (stoc proiectat cu comenzile deja plasate, sugestiile zilelor dinainte scăzute, ca să nu se comande de două ori).
  const dailyPlans = useMemo(() => {
    const m = new Map<string, Map<string, DailyPlanStep>>();
    const last = projDays[projDays.length - 1];
    if (weekly || !last) return m;
    const end = format(addDays(last, 1), 'yyyy-MM-dd');
    if (end < todayKey) return m;
    const days = eachDayOfInterval({ start: new Date(`${todayKey}T12:00:00`), end: new Date(`${end}T12:00:00`) }).map((d) => format(d, 'yyyy-MM-dd'));
    filtered.forEach((r) => m.set(r.key, new Map(dailyPlan(r as any, days, todayKey).map((st) => [st.day, st]))));
    return m;
  }, [weekly, filtered, projDays, todayKey]);
  const planStep = useCallback((r: Row, c: { last: Date }) => dailyPlans.get(r.key)?.get(format(addDays(c.last, 1), 'yyyy-MM-dd')), [dailyPlans]);
  // Comanda sugerată a unei coloane (aceeași formulă ca în celulă), refolosită la total și la comanda pe zi.
  const suggestionFor = useCallback((r: Row, c: { key: string; last: Date; idx: number[] }, horizon: 'lead' | 'fourWeek' = 'lead') => {
    if (weekly) return (horizon === 'fourWeek' ? fourWeekPlan : weeklyPlan).get(r.key)?.[projCols.findIndex((x) => x.key === c.key)] ?? null;
    const st = planStep(r, c);
    if (st) return st.qty;
    const pr = projection.get(r.key);
    const closing = pr?.[c.idx[c.idx.length - 1]]?.closing ?? null;
    if (closing == null) return null;
    const nextConsumption = weekly
      ? Array.from({ length: 7 }, (_, k) => dayDemand(r, format(addDays(c.last, k + 1), 'yyyy-MM-dd'))).reduce((a, b) => a + b, 0)
      : dayDemand(r, format(addDays(c.last, 1), 'yyyy-MM-dd'));
    return suggestedOrderFor(closing, [0, nextConsumption], 0, (r.buffer || 0) * (weekly ? 7 : 1));
  }, [projection, weekly, dayDemand, weeklyPlan, fourWeekPlan, projCols, planStep]);

  const activeWeekIndex = weekly && view === 'proiectie' && suggestedWeekKey
    ? projCols.findIndex((c) => c.key === suggestedWeekKey)
    : -1;
  const activeWeek = activeWeekIndex >= 0 ? projCols[activeWeekIndex] : undefined;
  const displayRows = useMemo(() => activeWeek
    ? rowsWithSuggestedOrder(filtered, weeklyPlan, activeWeekIndex)
    : filtered, [activeWeek, activeWeekIndex, filtered, weeklyPlan]);
  const grouped = useMemo(() => {
    const order = inventoryType === "materii-prime" ? GROUP_ORDER
      : [...PACK_TYPES.map(([g]) => g), ...[...new Set(displayRows.map((r) => r.group))].filter((g) => !PACK_TYPES.some(([t]) => t === g)).sort()];
    return order.map((g) => ({ group: g, items: displayRows.filter((r) => r.group === g) })).filter(
      (g) => g.items.length > 0
    );
  }, [displayRows, inventoryType]);

  const [dayOrderLines, setDayOrderLines] = useState<OrderLineInput[] | null>(null);
  const [dayOrderDate, setDayOrderDate] = useState<Date | undefined>(undefined);
  // Butonul „Comandă” din antetul unei game ia doar produsele acelei game (ex. doar foliile).
  const openDayOrder = (c: { key: string; first: Date; last: Date; idx: number[] }, items: Row[] = filtered, group?: string, horizon: 'lead' | 'fourWeek' = 'lead') => {
    const lines = items
      .map((r) => ({ r, q: suggestionFor(r, c, horizon) || 0 }))
      .filter(({ q }) => q > 0)
      .map(({ r, q }) => ({ key: r.key, productId: r.productId, name: r.name, unit: r.unit, qty: q }));
    // Fără sugestii se deschide totuși comanda goală: utilizatorul poate comanda manual (ex. promoție știută doar de el).
    if (!lines.length) toast({ title: 'Fără cantități sugerate', description: 'Poți adăuga manual produsele și cantitățile dorite.' });
    // Materii prime: marfa pentru producția de mâine vine cu camionul de dinainte (Ma–Sâ; sâmbăta acoperă și luni–marți).
    const need = format(addDays(c.last, 1), 'yyyy-MM-dd');
    setDayOrderDate(!weekly && inventoryType === 'materii-prime' ? new Date(`${arrivalFor(need, arrivalDay)}T12:00:00`) : addDays(c.last, 1));
    setDayOrderLines(lines);
  };
  const gapRow = gapKey ? filtered.find((r) => r.key === gapKey) : undefined;
  const gap = useMemo(() => gapFor(gapRow), [gapRow, gapFor]);
  const consumptionDetail = useMemo(() => {
    if (!consumptionSelection) return null;
    const row = filtered.find(r => r.key === consumptionSelection.key);
    if (!row) return null;
    const fmtQ = (n: number) => n.toLocaleString('ro-RO', { maximumFractionDigits: 2 });
    if (consumptionSelection.week) {
      const pr = projection.get(row.key);
      const sources: ConsumptionSource[] = []; let total = 0; let estimated = false;
      consumptionSelection.week.forEach(({ day: d, index: i }) => {
        const q = pr?.[i]?.consumption || 0; total += q;
        const label = format(new Date(`${d}T12:00:00`), 'EEEE dd.MM', { locale: ro });
        const avg = row.transferAvg[isoDay(new Date(`${d}T12:00:00`))] || 0;
        const actual = d < todayKey || (d === todayKey && (row.actualConsumption[d] || 0) > avg);
        if (actual) row.consumptionSources.filter(s => s.day === d).forEach(s => sources.push({ ...s, source: `${label} · ${s.source}` }));
        else if (q > 0) { estimated = true; sources.push({ id: `avg-${d}`, day: d, source: `${label} · estimat`,
          detail: `Media transferurilor în producție din ${avgPeriod}, în aceeași zi a săptămânii`, quantity: q }); }
      });
      const wk = consumptionSelection.week; return { name: row.name, unit: row.unit, day: `Săptămâna ${format(new Date(`${wk[0].day}T12:00:00`), 'dd.MM')} – ${format(new Date(`${wk[wk.length - 1].day}T12:00:00`), 'dd.MM.yyyy')}`, sources, total, estimated, avgPeriod };
    }
    const { day, index } = consumptionSelection;
    const total = projection.get(row.key)?.[index]?.consumption || 0;
    const weekday = format(new Date(`${day}T12:00:00`), 'EEEE', { locale: ro });
    const transfers = row.consumptionSources.filter(s => s.day === day);
    const transferredSoFar = row.actualConsumption[day] || 0;
    const avg = row.transferAvg[isoDay(new Date(`${day}T12:00:00`))] || 0;
    const actual = day < todayKey || (day === todayKey && transferredSoFar > avg);
    const sources = actual ? transfers
      : total > 0
        ? [{ id: 'average', day, source: `Medie transferuri în producție de ${weekday}`,
            detail: `Media bonurilor de transfer către producție din ${avgPeriod} (${weekday})`
              + (day === todayKey ? `\nTransferat azi până acum: ${fmtQ(transferredSoFar)} ${row.unit} (ziua nu s-a terminat)` : ''),
            quantity: total }]
        : [];
    return { name: row.name, unit: row.unit, day, sources, total, estimated: !actual, avgPeriod };
  }, [consumptionSelection, filtered, projection, todayKey, avgPeriod]);

  const orderLines: OrderLineInput[] = useMemo(
    () =>
      filtered
        .filter((r) => selected.has(r.key))
        .map((r) => ({
          key: r.key,
          productId: r.productId,
          name: r.name,
          unit: r.unit,
          qty: weekly && orderHorizon === 'fourWeek' ? r.suggested4WeekQty : r.suggestedQty,
        })),
    [filtered, selected, weekly, orderHorizon]
  );

  const exportExcel = () => {
    if (view === "proiectie") {
      const data = displayRows.map((r) => {
        const line: Record<string, string | number> = { Material: r.name, ...(r.code ? { Cod: r.code } : {}), "U.M.": r.unit };
        const values = projection.get(r.key);
        projCols.forEach((c) => {
          const date = weekly ? `Săpt. ${format(c.first, "dd.MM")}–${format(c.last, "dd.MM.yyyy")}` : format(c.first, "dd.MM.yyyy");
          const dks = c.idx.map((j) => format(projDays[j], 'yyyy-MM-dd'));
          const first = values?.[c.idx[0]]; const closing = values?.[c.idx[c.idx.length - 1]]?.closing ?? null;
          const next = weekly
            ? Array.from({ length: 7 }, (_, k) => dayDemand(r, format(addDays(c.last, k + 1), 'yyyy-MM-dd'))).reduce((x, y) => x + y, 0)
            : dayDemand(r, format(addDays(c.first, 1), 'yyyy-MM-dd'));
          line[`${date} - Stoc început`] = first?.opening ?? 'Lipsă snapshot';
          line[`${date} - Comandat`] = dks.reduce((x, dk) => x + (r.commitments[dk] || 0), 0);
          line[`${date} - Recepționat`] = dks.reduce((x, dk) => x + (r.received[dk] || 0), 0);
          line[`${date} - Consum`] = c.idx.reduce((x, j) => x + (values?.[j]?.consumption || 0), 0);
          if (!weekly) line[`${date} - Necesar comenzi`] = dks.reduce((x, dk) => x + (r.commandedDemand[dk] || 0), 0);
          line[`${date} - Stoc final`] = closing ?? 'Necunoscut';
          line[`${date} - Comandă sugerată`] = closing == null && !planStep(r, c) ? 'Necunoscut' : (suggestionFor(r, c) ?? 'Necunoscut');
          if (weekly) {
            line[`${date} - Comandă sugerată 4 săpt.`] = closing == null ? 'Necunoscut' : (suggestionFor(r, c, 'fourWeek') ?? 'Necunoscut');
            line[`${date} - Comandă minimă`] = r.minOrder;
            line[`${date} - Comandă până la`] = format(new Date(`${orderByDay(format(addDays(c.last, 1), 'yyyy-MM-dd'), r.leadTime)}T12:00:00`), 'dd.MM.yyyy');
          }
        });
        return line;
      });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), weekly ? "Proiecție săptămânală" : "Proiecție zi cu zi");
      XLSX.writeFile(wb, `ForecastLivrari_${format(projFrom, "yyyyMMdd")}_${format(projTo, "yyyyMMdd")}.xlsx`);
      return;
    }
    const data = filtered.map((r) => {
      const base: Record<string, any> = {
        Grupă: r.group,
        Materie: r.name,
        UM: r.unit,
        "Necesar net": Math.round(r.net * 100) / 100,
        "% PT": r.pt,
        "Necesar cu PT": Math.round(r.brut * 100) / 100,
        "Stoc curent": Math.round(r.stock * 100) / 100,
        Comandat: Math.round(r.ordered * 100) / 100,
        "Termen livrare": r.leadTime,
        ...(weekly ? { "Comandă minimă": r.minOrder } : {}),
        "Cant. recomandată": Math.round(r.suggestedQty * 100) / 100,
        ...(weekly ? { "Cant. recomandată 4 săpt.": Math.round(r.suggested4WeekQty * 100) / 100 } : {}),
        "Zile acoperire": r.coverDays === null ? "-" : Math.round(r.coverDays * 10) / 10,
        "Ajunge până la": r.coverDate ? format(r.coverDate, "yyyy-MM-dd") : "-",
        "Zile după comandă": r.coverAfterOrder === null ? "-" : Math.round(r.coverAfterOrder * 10) / 10,
        "Ajunge după comandă": r.coverDateAfterOrder ? format(r.coverDateAfterOrder, "yyyy-MM-dd") : "-",
      };
      WEEKDAYS.forEach((w, i) => {
        base[`${w} - necesar`] = Math.round(r.perDayBrut[i] * 100) / 100;
        base[`${w} - medie`] = Math.round(r.perDayAvg[i] * 100) / 100;
      });
      return base;
    });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Necesar comenzi");
    XLSX.writeFile(wb, `ForecastComenziClient_${format(fromDate, "yyyyMMdd")}_${format(toDate, "yyyyMMdd")}.xlsx`);
  };

  const stickyHead = "sticky top-0 z-20 bg-background h-8 px-2 border-b text-muted-foreground font-medium";
  const cornerHead = "sticky top-0 left-0 z-30 bg-background h-8 px-2 border-b";
  const nameHead = "sticky top-0 left-[40px] z-30 bg-background h-8 px-2 border-b text-left min-w-[180px]";
  const cellCheck = "sticky left-0 z-10 bg-background p-2";
  const cellName = "sticky left-[40px] z-10 bg-background p-2 font-medium min-w-[180px]";

  return (
    <div className="space-y-4">
      {inventoryType === "materii-prime" && !onRows && <TruckComposer rows={rows} today={businessDay(new Date().toISOString())} onOrdered={() => fetchData()} />}
      <div className="flex flex-wrap gap-3 items-end">
        <div className="flex gap-1">
          <Button size="sm" variant={mode === "live" ? "default" : "outline"} onClick={() => switchMode("live")}>
            <Activity className="h-4 w-4 mr-1" /> Live
          </Button>
          <Button size="sm" variant={mode === "istoric" ? "default" : "outline"} onClick={() => switchMode("istoric")}>
            <History className="h-4 w-4 mr-1" /> Istoric
          </Button>
        </div>

        {mode === "istoric" && (
          <div className="flex gap-1">
            {[
              { v: "7", l: "1 săpt." },
              { v: "14", l: "2 săpt." },
              { v: "21", l: "3 săpt." },
              { v: "28", l: "4 săpt." },
              { v: "custom", l: "Personalizat" },
            ].map((p) => (
              <Button
                key={p.v}
                size="sm"
                variant={preset === p.v ? "secondary" : "outline"}
                onClick={() => applyPreset(p.v)}
              >
                {p.l}
              </Button>
            ))}
          </div>
        )}

        {mode === "istoric" && (
        <>
        <div className="space-y-1">
          <label className="text-sm font-medium">Referință de la</label>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className={cn("w-[160px] justify-start text-left font-normal")}>
                <CalendarIcon className="mr-2 h-4 w-4" />
                {format(fromDate, "dd MMM yyyy", { locale: ro })}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={fromDate}
                disabled={(d) => d > new Date()}
                onSelect={(d) => {
                  if (!d) return;
                  setFromDate(d);
                  setPreset("custom");
                }}
                initialFocus
                className="pointer-events-auto"
              />
            </PopoverContent>
          </Popover>
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Referință până la</label>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className={cn("w-[160px] justify-start text-left font-normal")}>
                <CalendarIcon className="mr-2 h-4 w-4" />
                {format(toDate, "dd MMM yyyy", { locale: ro })}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={toDate}
                disabled={(d) => d > new Date()}
                onSelect={(d) => {
                  if (!d) return;
                  setToDate(d);
                  setPreset("custom");
                }}
                initialFocus
                className="pointer-events-auto"
              />
            </PopoverContent>
          </Popover>
        </div>
        </>
        )}

        <Button onClick={() => fetchData()} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
          Calculează
        </Button>
        <Button variant="outline" onClick={exportExcel} disabled={rows.length === 0}>
          <FileDown className="h-4 w-4 mr-2" />
          Export Excel
        </Button>
        <Button onClick={() => { setOrderHorizon('lead'); setOrderOpen(true); }}>
          <Truck className="h-4 w-4 mr-2" />
          Creare comandă furnizor{selected.size > 0 ? ` (${selected.size})` : ""}
        </Button>
        {weekly && <Button variant="outline" onClick={() => { setOrderHorizon('fourWeek'); setOrderOpen(true); }} title="Folosește pentru produsele selectate cantitățile recomandate pe 4 săptămâni">
          <Truck className="h-4 w-4 mr-2" />
          Comandă 4 săpt.{selected.size > 0 ? ` (${selected.size})` : ""}
        </Button>}

        <div className="flex gap-1">
          <Button size="sm" variant={view === "weekday" ? "default" : "outline"} onClick={() => setView("weekday")}>
            Pe zilele săptămânii
          </Button>
          <Button size="sm" variant={view === "total" ? "default" : "outline"} onClick={() => setView("total")}>
            Total perioadă
          </Button>
          <Button size="sm" variant={view === "proiectie" ? "default" : "outline"} onClick={() => setView("proiectie")}>
            {weekly ? "Proiecție pe săptămâni" : "Proiecție zi cu zi"}
          </Button>
        </div>
      </div>

      {view === "proiectie" && (
        <div className="flex flex-wrap gap-3 items-end border rounded-md p-3 bg-muted/30">
          <div className="text-sm font-medium w-full">
            Perioada stocului — istoric și proiecție
            <span className="ml-2 font-normal text-xs text-muted-foreground">
              Referință medie:{" "}
              {mode === "live"
                ? "comenzile client existente (Live)"
                : `${format(fromDate, "dd MMM", { locale: ro })} – ${format(toDate, "dd MMM yyyy", { locale: ro })} (Istoric)`}
            </span>
          </div>

          <div className="flex gap-1">
            {(weekly ? [
              { v: 28, l: "4 săpt." },
              { v: 56, l: "8 săpt." },
              { v: 84, l: "12 săpt." },
            ] : [
              { v: 7, l: "Următoarea săpt." },
              { v: 14, l: "2 săpt." },
              { v: 30, l: "30 zile" },
            ]).map((p) => (
              <Button
                key={p.v}
                size="sm"
                variant="outline"
                onClick={() => {
                  setProjFrom(startOfDay(new Date()));
                  setProjTo(startOfDay(addDays(new Date(), p.v - 1)));
                }}
              >
                {p.l}
              </Button>
            ))}
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium block">Proiecție de la</label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="w-[150px] justify-start text-left font-normal">
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {format(projFrom, "dd MMM yyyy", { locale: ro })}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={projFrom} onSelect={(d) => d && setProjFrom(startOfDay(d))} initialFocus className="pointer-events-auto" />
              </PopoverContent>
            </Popover>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium block">Proiecție până la</label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="w-[150px] justify-start text-left font-normal">
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {format(projTo, "dd MMM yyyy", { locale: ro })}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={projTo} onSelect={(d) => d && setProjTo(startOfDay(d))} initialFocus className="pointer-events-auto" />
              </PopoverContent>
            </Popover>
          </div>
        </div>
      )}

      {activeWeek && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
          <span>
            Vezi doar produsele cu comandă sugerată în săptămâna <strong>{format(activeWeek.first, 'dd.MM')} – {format(activeWeek.last, 'dd.MM.yyyy')}</strong>: {displayRows.length} produse.
          </span>
          <Button size="sm" variant="outline" onClick={() => setSuggestedWeekKey(null)}>Arată toate produsele</Button>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {mode === "live"
          ? `Live: necesar din comenzile de client deja existente, de azi înainte (${ordersCount} comenzi) × rețete active + pierdere tehnologică (%PT).`
          : `Istoric: media zilnică se calculează din comenzile din ${format(fromDate, "dd MMM", { locale: ro })} – ${format(
              toDate,
              "dd MMM yyyy",
              { locale: ro }
            )} (${ordersCount} comenzi) și este proiectată în viitor pentru a estima necesarul și pe câte zile ajunge stocul.`}
        {view === "proiectie" &&
          ` Proiecție: recepțiile înlocuiesc comenzile în stocul final; până azi consumul este cel din transferurile către producție, iar pentru viitor este media transferurilor către producție din ${avgPeriod}, pe aceeași zi a săptămânii. Perioada ${format(
            projFrom,
            "dd MMM",
            { locale: ro }
          )} – ${format(projTo, "dd MMM yyyy", { locale: ro })}.`}
      </p>


      {view === 'proiectie' && <p className="text-xs text-muted-foreground">{stockSource}</p>}
      {view === 'proiectie' && !weekly && <p className="text-xs text-muted-foreground">Necesar comenzi = cantitatea comandată în Senior × rețeta activă + pierderea tehnologică (%PT), fără limitare la stoc. Este separat de consum și nu schimbă stocul final sau comenzile sugerate.</p>}
      {surplusList.length > 0 && (
        <div role="alert" className="text-xs rounded-md border border-amber-500/40 bg-amber-500/10 p-2">
          <strong>⚠ {surplusList.length} {surplusList.length === 1 ? 'comandă în drum pare prea mare' : 'comenzi în drum par prea mari'}</strong> față de consumul de acum (peste {surplusPct}% din comandă în plus):{' '}
          {surplusList.slice(0, 4).map((a) => `${a.name} ${format(new Date(`${a.day}T12:00:00`), 'dd.MM')} (+${a.surplus.toLocaleString('ro-RO', { maximumFractionDigits: 0 })} ${a.unit})`).join(', ')}{surplusList.length > 4 ? ` și încă ${surplusList.length - 4}` : ''}.
          {' '}În proiecție sunt marcate sub cantitatea comandată; lista completă este în fila „Verificare comenzi”.
        </div>
      )}
      {missingRecipes.length > 0 && (
        <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-2">
          Produse din comenzi fără rețetă activă (neincluse în calcul): {missingRecipes.join(", ")}
        </div>
      )}
      {(missingCommanded.current > 0 || missingCommanded.past > 0) && (
        <div className="text-xs text-muted-foreground border rounded-md p-2">
          Necesar comenzi: {missingCommanded.current > 0 ? `${missingCommanded.current} linii curente/viitoare` : `${missingCommanded.past} linii istorice`} nu au cantitate comandată verificată în Senior și nu sunt înlocuite cu acceptatul.
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center p-8">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : displayRows.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          {activeWeek ? 'Niciun produs nu are comandă sugerată în săptămâna selectată.' : 'Nu există comenzi de client în perioada selectată.'}
        </div>
      ) : view === "proiectie" ? (
        <div className="space-y-4">
          <StockGapDialog open={!!gapRow} onOpenChange={(v) => !v && setGapKey(null)} name={gapRow?.name || ''}
            unit={gapRow?.unit || ''} today={todayKey} gap={gap} shifted={(gapRow?.shifted || []).filter(u => !projDays[0] || u.day >= format(projDays[0], 'yyyy-MM-dd'))} />
          <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground items-center">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-sky-400" /> Stoc început zi</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> Comandă (intrare)</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-400" /> Consum</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Stoc final zi</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary" /> {weekly ? 'Comandă sugerată (consum săptămâna următoare + stoc tampon − stoc final; tampon = media zilnică din ultimele 7 zile)' : 'Comandă sugerată = marfa care trebuie să sosească a doua zi ca să rămână stocul tampon (aceeași cifră ca la „Camioane — următoarele 2 săptămâni”)'}</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-destructive" /> Sub zero ⚠</span>
            <Button size="sm" variant="outline" className="ml-auto h-7 text-xs" onClick={() => setArrangeOpen(true)} disabled={productOrder.loading}>
              <ArrowUpDown className="mr-1 h-3.5 w-3.5" /> Ordinea produselor
            </Button>
          </div>
          {productOrder.error && <p className="text-xs text-destructive">Ordinea aranjată de tine nu a putut fi citită ({productOrder.error.message}); produsele apar alfabetic.</p>}
          <ProductOrderDialog open={arrangeOpen} onOpenChange={setArrangeOpen} groups={grouped} saved={productOrder.order || []}
            saving={productOrder.save.isPending} error={productOrder.save.error ? (productOrder.save.error as Error).message : null}
            onSave={(order) => productOrder.save.mutate(order, { onSuccess: () => setArrangeOpen(false) })} />

          {grouped.map((g) => {
            const isCollapsed = collapsed.has(g.group);
            return (
            <div key={g.group} className="border rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() =>
                  setCollapsed((prev) => {
                    const next = new Set(prev);
                    if (next.has(g.group)) next.delete(g.group);
                    else next.add(g.group);
                    return next;
                  })
                }
                className="flex items-center gap-2 px-3 py-2 bg-muted/50 border-b w-full text-left hover:bg-muted/70 transition-colors"
              >
                {isCollapsed ? <ChevronRight className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                <span className="font-semibold text-sm">{g.group}</span>
                <Badge variant="secondary" className="text-[10px]">{g.items.length} materiale</Badge>
              </button>
              {!isCollapsed && <div className="overflow-auto max-h-[65vh] text-xs relative">
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th
                        rowSpan={2}
                        className="sticky top-0 left-0 z-30 bg-background border-b border-r px-2 h-8 text-left min-w-[190px]"
                      >
                        Material
                      </th>
                      <th
                        rowSpan={2}
                        className="sticky top-0 left-[190px] z-30 bg-background border-b border-r px-2 h-8 text-left w-[56px]"
                      >
                        U.M.
                      </th>
                      {projCols.map((c) => (
                        <th
                          key={c.key}
                          colSpan={weekly ? 6 : 7}
                          className="sticky top-0 z-20 bg-background border-b border-r px-2 h-8 text-center whitespace-nowrap font-semibold"
                        >
                          {weekly
                            ? `Săpt. ${format(c.first, "d MMM", { locale: ro })} – ${format(c.last, "d MMM", { locale: ro })}`
                            : `${WEEKDAYS[isoDay(c.first)].slice(0, 3).toLowerCase()} ${format(c.first, "d MMM", { locale: ro })}`}
                          <Button variant="ghost" size="sm" className="h-6 ml-1 px-1.5 text-[10px] text-primary" title={`Creează comanda furnizor doar pentru ${g.group}, din cantitățile sugerate obișnuite (livrare ${format(addDays(c.last, 1), 'dd.MM')})`} onClick={() => openDayOrder(c, g.items, g.group)}>
                            <Truck className="h-3.5 w-3.5 mr-0.5" />Comandă
                          </Button>
                          {weekly && <Button variant="ghost" size="sm" className="h-6 ml-1 px-1.5 text-[10px] text-primary" title={`Creează comanda pentru ${g.group} din necesarul pe 4 săptămâni, cu comanda minimă aplicată`} onClick={() => openDayOrder(c, g.items, g.group, 'fourWeek')}>
                            <Truck className="h-3.5 w-3.5 mr-0.5" />Comandă 4 săpt.
                          </Button>}
                          {weekly && (
                            <Button
                              variant={suggestedWeekKey === c.key ? 'secondary' : 'ghost'}
                              size="sm"
                              className="h-6 ml-1 px-1.5 text-[10px]"
                              aria-pressed={suggestedWeekKey === c.key}
                              title={suggestedWeekKey === c.key ? 'Arată din nou toate produsele' : 'Ascunde produsele fără comandă sugerată în această săptămână'}
                              onClick={() => setSuggestedWeekKey((current) => current === c.key ? null : c.key)}
                            >
                              {suggestedWeekKey === c.key ? 'Toate produsele' : 'Doar sugerate'} ({filtered.filter((r) => (weeklyPlan.get(r.key)?.[projCols.indexOf(c)] ?? 0) > 0).length})
                            </Button>
                          )}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      {projCols.map((c) => (
                        <React.Fragment key={c.key}>
                          <th className="sticky top-8 z-20 bg-background border-b px-2 h-7 text-right text-[10px] font-medium text-sky-600 whitespace-nowrap">
                            Stoc înc.
                          </th>
                          <th className="sticky top-8 z-20 bg-background border-b px-2 h-7 text-right text-[10px] font-medium text-amber-600 whitespace-nowrap">
                            Comandat
                          </th>
                          <th className="sticky top-8 z-20 bg-background border-b px-2 h-7 text-right text-[10px] font-medium text-amber-700 whitespace-nowrap">
                            Recepționat
                          </th>
                          <th className="sticky top-8 z-20 bg-background border-b px-2 h-7 text-right text-[10px] font-medium text-rose-600 whitespace-nowrap">
                            Consum
                          </th>
                          {!weekly && <th title="Cantitatea comandată în Senior × rețetă + pierdere tehnologică; nu cantitatea acceptată" className="sticky top-8 z-20 bg-background border-b px-2 h-7 text-right text-[10px] font-medium text-primary whitespace-nowrap">Necesar comenzi</th>}
                          <th className="sticky top-8 z-20 bg-background border-b px-2 h-7 text-right text-[10px] font-medium text-emerald-600 whitespace-nowrap">
                            Stoc final
                          </th>
                          <th
                            title={weekly ? "Consum săptămâna următoare + tampon − stoc final − comenzi sugerate în săptămânile anterioare; dedesubt: data până la care trebuie plasată, după termenul de livrare" : "Marfa care trebuie să sosească a doua zi (aceeași cifră ca în camionul acelei zile)"}
                            className="sticky top-8 z-20 bg-background border-b border-r px-2 h-7 text-right text-[10px] font-medium text-primary whitespace-nowrap"
                          >
                            Comandă sugerată
                          </th>
                        </React.Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {g.items.map((r) => {
                      const pr = projection.get(r.key);
                      const issues = issuesByKey.get(r.key);
                      return (
                        <tr key={r.key} className={cn("border-b hover:bg-muted/40", issues && "bg-destructive/5")}>
                          <td className={cn("sticky left-0 z-10 bg-background border-r p-2 font-medium min-w-[190px]", issues && "border-l-4 border-l-destructive")}>
                            <button type="button" onClick={() => setGapKey(r.key)} className={cn("text-left hover:underline", issues && "text-destructive")} title="Vezi de unde vine diferența de stoc">
                              {issues && "⚠ "}{r.name}
                            </button>
                            {r.code ? <span className="block text-[10px] font-normal font-mono text-muted-foreground">Cod: {r.code}</span> : null}
                            {issues ? (
                              <button type="button" onClick={() => setGapKey(r.key)} className="block text-left text-[10px] font-normal text-destructive hover:underline max-w-[180px]">
                                {issues[0].text}
                              </button>
                            ) : (
                              <button type="button" onClick={() => setGapKey(r.key)} className="block text-[10px] font-normal text-primary hover:underline">
                                De ce am atât?
                              </button>
                            )}
                          </td>
                          <td className="sticky left-[190px] z-10 bg-background border-r p-2 text-muted-foreground uppercase">
                            {r.unit}
                          </td>
                          {projCols.map((c) => {
                            const i = c.idx[0]; const d = c.first; const day = c.key;
                            const sum = (f: (j: number, dk: string) => number) => c.idx.reduce((a, j) => a + f(j, format(projDays[j], 'yyyy-MM-dd')), 0);
                            const lastV = pr?.[c.idx[c.idx.length - 1]];
                            const v0 = pr?.[i];
                            const v = v0 && { ...v0, consumption: sum((j) => pr?.[j]?.consumption || 0), closing: lastV?.closing ?? null };
                            const fmt = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString('ro-RO', { maximumFractionDigits: 1 });
                            const nextConsumption = weekly
                              ? Array.from({ length: 7 }, (_, k) => dayDemand(r, format(addDays(c.last, k + 1), 'yyyy-MM-dd'))).reduce((a, b) => a + b, 0)
                              : dayDemand(r, format(addDays(d, 1), 'yyyy-MM-dd'));
                            const step = weekly ? undefined : planStep(r, c);
                            const suggestion = step ? step.qty : v?.closing == null ? null : suggestionFor(r, c);
                            const fourWeekSuggestion = weekly && v?.closing != null ? suggestionFor(r, c, 'fourWeek') : null;
                            const plan = weekly ? weeklyPlan.get(r.key) || [] : [];
                            const fourPlan = weekly ? fourWeekPlan.get(r.key) || [] : [];
                            const colIndex = projCols.indexOf(c);
                            const earlier = plan.slice(0, colIndex).reduce<number>((a, q) => a + (q || 0), 0);
                            const earlierFour = fourPlan.slice(0, colIndex).reduce<number>((a, q) => a + (q || 0), 0);
                            const fourWeekConsumption = weekly ? fourWeekTargetFor(r, c) - (r.buffer || 0) * 28 : 0;
                            const deliveryDay = format(addDays(c.last, 1), 'yyyy-MM-dd');
                            const orderBy = weekly ? orderByDay(deliveryDay, r.leadTime) : null;
                            const late = !!orderBy && orderBy < todayKey;
                            const ordered = sum((_, dk) => r.commitments[dk] || 0); const received = sum((_, dk) => r.received[dk] || 0);
                            return <React.Fragment key={day}>
                              <td className={cn("p-2 text-right tabular-nums", !weekly && day === todayKey && r.agedLots?.length && "bg-destructive/10 text-destructive")} title={v?.opening == null ? 'Snapshot lipsă pentru această zi' : 'Stoc la începutul zilei'}>{fmt(v?.opening)}{day === todayKey && <LeafStockWarning name={r.name} lots={r.agedLots || []} />}</td>
                              <td className="p-2 text-right tabular-nums">{ordered > 0 ? (
                                <PurchaseOrdersPopover name={r.name} unit={r.unit} quantity={ordered}
                                  label={`Comenzi ${r.name} ${format(d, 'dd.MM')}`}
                                  orders={(r.orderLines || []).filter(o => c.idx.some(j => format(projDays[j], 'yyyy-MM-dd') === o.day))}
                                  onEdit={setEditingPurchaseOrder}/>) : fmt(ordered)}
                                {ordered > 0 && <SurplusBadge alerts={(surplusByKey.get(r.key) || []).filter((a) => c.idx.some((j) => format(projDays[j], 'yyyy-MM-dd') === a.day))} />}</td>
                              <td className={cn('p-2 text-right tabular-nums', received < ordered && day <= todayKey && 'text-destructive')}>{fmt(received)}</td>
                              <td className="p-2 text-right tabular-nums">{weekly ? <Button variant="link" size="sm" className="h-auto p-0 text-xs tabular-nums" title="Vezi cum s-a calculat consumul pe săptămână" onClick={() => setConsumptionSelection({ key: r.key, day, index: i, week: c.idx.map((j) => ({ day: format(projDays[j], 'yyyy-MM-dd'), index: j })) })}>{fmt(v?.consumption)}</Button> : <Button variant="link" size="sm" className="h-auto p-0 text-xs tabular-nums" title={day <= todayKey ? 'Vezi transferurile către producție' : 'Vezi sursele necesarului estimat'} onClick={() => setConsumptionSelection({ key: r.key, day, index: i })}>{fmt(v?.consumption)}</Button>}</td>
                              {!weekly && <td className="p-2 text-right tabular-nums text-primary" title={`Cantitate comandată × rețetă + PT ${r.pt}%`}>{fmt(sum((_, dk) => r.commandedDemand[dk] || 0))}</td>}
                              <td className={cn('p-2 text-right tabular-nums', v?.closing != null && v.closing < 0 && 'text-destructive')}>{fmt(v?.closing)}</td>
                              <td className="p-2 text-right border-r tabular-nums text-primary">
                                {suggestion == null ? '—' : (
                                  <Popover>
                                    <PopoverTrigger asChild>
                                      <Button variant="link" size="sm" className="h-auto p-0 text-xs tabular-nums flex-col items-end" aria-label={`Comandă sugerată ${r.name} ${format(d, 'dd.MM')}`}>
                                        <span>{fmt(suggestion)}</span>
                                        {step && suggestion > 0 && <span className="text-[10px] font-normal text-muted-foreground">{inventoryType === 'materii-prime' ? `camion ${format(new Date(`${arrivalFor(step.day, arrivalDay)}T12:00:00`), 'dd.MM')}` : `sosire ${format(new Date(`${step.day}T12:00:00`), 'dd.MM')}`}</span>}
                                        {weekly && fourWeekSuggestion != null && <span className="text-[10px] font-semibold text-foreground">4 săpt.: {fmt(fourWeekSuggestion)}</span>}
                                        {weekly && r.minOrder > 0 && <span className="text-[10px] font-normal text-muted-foreground">minim: {fmt(r.minOrder)} {r.unit}</span>}
                                        {orderBy && suggestion > 0 && <span className={cn("text-[10px] font-normal", late ? "text-destructive" : "text-muted-foreground")}>{late ? 'termen depășit' : `până la ${format(new Date(`${orderBy}T12:00:00`), 'dd.MM')}`}</span>}
                                        {(() => { const pal = palletsFor(r.name, suggestion, r.unit, palletSupplierFor(r)); return pal ? <span className="text-[10px] text-muted-foreground font-normal">{pal.toFixed(1)} pal</span> : null; })()}
                                      </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto text-xs space-y-2">
                                      <div className="font-semibold mb-1">Comandă sugerată — {r.name}</div>
                                      {step ? <>
                                        <div className="text-muted-foreground">{inventoryType === 'materii-prime' ? <>Marfa pentru producția din <b>{format(new Date(`${step.day}T12:00:00`), 'EEE dd.MM', { locale: ro })}</b>. Vine cu camionul de <b>{format(new Date(`${arrivalFor(step.day, arrivalDay)}T12:00:00`), 'EEE dd.MM', { locale: ro })}</b> și apare acolo la „Camioane — următoarele 2 săptămâni”.</> : <>Marfa care trebuie să sosească pe <b>{format(new Date(`${step.day}T12:00:00`), 'EEE dd.MM', { locale: ro })}</b>.</>}</div>
                                        <div className="flex justify-between gap-3"><span>Stoc tampon de păstrat la final de zi (media 7 zile)</span><span className="tabular-nums whitespace-nowrap">+{fmt(step.target)} {r.unit}</span></div>
                                        <div className="flex justify-between gap-3"><span>Stoc final {format(new Date(`${step.day}T12:00:00`), 'dd.MM')} (cu comenzile deja plasate și consumul)</span><span className="tabular-nums whitespace-nowrap">{step.closing < 0 ? '+' : '−'}{fmt(Math.abs(step.closing))} {r.unit}</span></div>
                                        {step.earlier > 0 && <div className="flex justify-between gap-3"><span>Acoperit de sugestiile din zilele dinainte</span><span className="tabular-nums whitespace-nowrap">−{fmt(step.earlier)} {r.unit}</span></div>}
                                        <div className="flex justify-between border-t pt-1 font-semibold"><span>Total sugerat</span><span className="tabular-nums">{fmt(suggestion)} {r.unit}</span></div>
                                      </> : <>
                                      <div className="flex justify-between gap-3"><span>{weekly ? 'Consum săptămâna următoare' : `Consum ${format(addDays(d, 1), 'dd.MM')}`}</span><span className="tabular-nums whitespace-nowrap">+{fmt(nextConsumption)} {r.unit}</span></div>
                                      <div className="border-y py-2 space-y-1">
                                        <div className="font-medium">Tampon · transferuri în producție</div>
                                        {r.bufferDetail.days.map(b => <div key={b.day} className="flex justify-between gap-3 text-muted-foreground"><span>{format(new Date(`${b.day}T12:00:00`), 'EEE dd.MM', { locale: ro })}</span><span className="tabular-nums whitespace-nowrap">{fmt(b.quantity)} {r.unit}</span></div>)}
                                        <div className="flex justify-between gap-3 border-t pt-1"><span>Total 7 zile</span><span className="tabular-nums whitespace-nowrap">{fmt(r.bufferDetail.total)} {r.unit}</span></div>
                                        <div className="flex justify-between gap-3 font-medium"><span>{weekly ? 'Tampon pe săptămână = total 7 zile' : 'Media = total ÷ 7'}</span><span className="tabular-nums whitespace-nowrap">+{fmt((r.buffer || 0) * (weekly ? 7 : 1))} {r.unit}</span></div>
                                      </div>
                                      <div className="flex justify-between gap-3"><span>Stoc final {format(c.last, 'dd.MM')}</span><span className="tabular-nums whitespace-nowrap">{(v?.closing ?? 0) < 0 ? '+' : '−'}{fmt(Math.abs(v?.closing ?? 0))} {r.unit}</span></div>
                                      {weekly && earlier > 0 && <div className="flex justify-between gap-3"><span>Acoperit de comenzile sugerate în săptămânile anterioare</span><span className="tabular-nums whitespace-nowrap">−{fmt(earlier)} {r.unit}</span></div>}
                                      <div className="flex justify-between border-t pt-1 font-semibold"><span>Total sugerat</span><span className="tabular-nums">{fmt(suggestion)} {r.unit}</span></div>
                                      </>}
                                      {weekly && <div className="rounded-md border bg-muted/30 p-2 space-y-1">
                                        <div className="font-semibold">Alternativă: acoperire pentru 4 săptămâni</div>
                                        <div className="flex justify-between gap-3"><span>Consum următoarele 28 zile</span><span className="tabular-nums whitespace-nowrap">+{fmt(fourWeekConsumption)} {r.unit}</span></div>
                                        <div className="flex justify-between gap-3"><span>Tampon pentru 28 zile</span><span className="tabular-nums whitespace-nowrap">+{fmt((r.buffer || 0) * 28)} {r.unit}</span></div>
                                        {earlierFour > 0 && <div className="flex justify-between gap-3"><span>Acoperit de sugestiile anterioare pe 4 săpt.</span><span className="tabular-nums whitespace-nowrap">−{fmt(earlierFour)} {r.unit}</span></div>}
                                        <div className="flex justify-between gap-3 border-t pt-1 font-semibold"><span>Sugerat pentru 4 săpt.</span><span className="tabular-nums">{fmt(fourWeekSuggestion)} {r.unit}</span></div>
                                        <div className="text-muted-foreground">Folosește butonul „Comandă 4 săpt.” din antetul săptămânii pentru această variantă.</div>
                                      </div>}
                                      {weekly && <div className="text-muted-foreground">Comandă minimă din Setări Produse: <b className="text-foreground">{fmt(r.minOrder)} {r.unit}</b>. La ambele variante, dacă necesarul e pozitiv și sub minim, sugestia crește la minim; la necesar zero rămâne zero.</div>}
                                      {orderBy && <div className={cn("border-t pt-1", late && "text-destructive font-medium")}>
                                        Livrare {format(new Date(`${deliveryDay}T12:00:00`), 'dd.MM.yyyy')} · termen livrare {r.leadTime} zile → comandă până la <b>{format(new Date(`${orderBy}T12:00:00`), 'dd.MM.yyyy')}</b>
                                        {late && <> · termen depășit, dacă comanzi azi ajunge cel mai devreme pe {format(addDays(new Date(`${todayKey}T12:00:00`), r.leadTime), 'dd.MM.yyyy')}</>}
                                        <div className="text-muted-foreground font-normal">Termenul se schimbă din Setări Produse → Timp Livrare (zile).</div>
                                      </div>}
                                    </PopoverContent>
                                  </Popover>
                                )}
                              </td>
                            </React.Fragment>;
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            }
            </div>
          )})}
          <div className="border rounded-lg overflow-auto">
            <div className="px-3 py-2 bg-muted/50 border-b text-sm font-semibold">
              Total comandă sugerată {weekly ? 'pe săptămână' : 'pe zi'} (toate materialele afișate)
            </div>
            <table className="text-xs border-collapse">
              <tbody>
                {(() => {
                  const totals = projCols.map((c) => {
                    const rowsQ = displayRows.map((r) => ({ name: r.name, unit: r.unit, qty: suggestionFor(r, c) || 0, supplier: palletSupplierFor(r) }));
                    const other = rowsQ.filter((x) => x.qty > 0 && x.unit?.toLowerCase() !== 'kg').length;
                    const kgAll = rowsQ.filter((x) => x.unit?.toLowerCase() === 'kg').reduce((a, x) => a + x.qty, 0);
                    return { c, kgAll, other, pal: summarizePallets(rowsQ) };
                  });
                  const f = (n: number) => n.toLocaleString('ro-RO', { maximumFractionDigits: 0 });
                  return <>
                    <tr className="border-b">
                      <th className="sticky left-0 bg-background border-r px-2 py-1.5 text-left min-w-[140px]">Zi</th>
                      {totals.map(({ c }) => <th key={c.key} className="px-3 py-1.5 text-right whitespace-nowrap border-r">{weekly ? `Săpt. ${format(c.first, 'd MMM', { locale: ro })}` : `${WEEKDAYS[isoDay(c.first)].slice(0, 3).toLowerCase()} ${format(c.first, 'd MMM', { locale: ro })}`}</th>)}
                    </tr>
                    <tr className="border-b">
                      <td className="sticky left-0 bg-background border-r px-2 py-1.5 font-medium">Total kg</td>
                      {totals.map(({ c, kgAll, other }) => <td key={c.key} className="px-3 py-1.5 text-right tabular-nums border-r" title={other ? `${other} materiale în alte unități nu sunt incluse` : undefined}>{kgAll > 0 ? f(kgAll) : '—'}</td>)}
                    </tr>
                    <tr>
                      <td className="sticky left-0 bg-background border-r px-2 py-1.5 font-medium" title="Căpățâni 400 kg, radicchio 500 kg, frunze 220 kg, aromate 200 kg; Bio Baby Spanac 1.000 buc/palet">Paleți</td>
                      {totals.map(({ c, pal }) => <td key={c.key} className="px-3 py-1.5 text-right tabular-nums border-r text-primary font-semibold">{pal.pallets > 0 ? pal.pallets.toFixed(1) : '—'}</td>)}
                    </tr>
                  </>;
                })()}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="border rounded-lg overflow-auto max-h-[70vh] text-xs relative">
          <table className="w-full caption-bottom border-collapse">
            <thead>
              <tr>
                <th className={cornerHead}>
                  <Checkbox
                    checked={filtered.length > 0 && filtered.every((r) => selected.has(r.key))}
                    onCheckedChange={(v) => setSelected(v ? new Set(filtered.map((r) => r.key)) : new Set())}
                  />
                </th>
                <th className={nameHead}>Materie primă</th>
                <th className={stickyHead}>UM</th>
                <th className={cn(stickyHead, "text-right")}>Necesar net</th>
                <th className={cn(stickyHead, "text-right")}>% PT</th>
                <th className={cn(stickyHead, "text-right")}>Necesar cu PT</th>
                <th className={cn(stickyHead, "text-right")}>Stoc curent</th>
                <th className={cn(stickyHead, "text-right whitespace-nowrap")}>Comandat</th>
                <th className={cn(stickyHead, "text-right whitespace-nowrap")}>Termen livrare</th>
                {weekly && <th className={cn(stickyHead, "text-right whitespace-nowrap")}>Comandă minimă</th>}
                <th className={cn(stickyHead, "text-right whitespace-nowrap")}>Cant. recomandată</th>
                {weekly && <th className={cn(stickyHead, "text-right whitespace-nowrap")}>Recomandată 4 săpt.</th>}
                <th className={cn(stickyHead, "text-right whitespace-nowrap")}>Zile acoperire</th>
                <th className={cn(stickyHead, "text-right whitespace-nowrap")}>Ajunge până la</th>
                <th className={cn(stickyHead, "text-right whitespace-nowrap")}>Zile după comandă</th>
                {view === "weekday" ? (
                  WEEKDAYS.map((w, i) => (
                    <th key={w} className={cn(stickyHead, "text-right whitespace-nowrap")}>
                      {w}
                      <span className="block text-[10px] font-normal text-muted-foreground">{dayCounts[i]} zile</span>
                    </th>
                  ))
                ) : (
                  <th className={cn(stickyHead, "text-right")}>Diferență</th>
                )}

              </tr>
            </thead>
            <tbody>
              {grouped.map((g) => {
                const isCollapsed = collapsed.has(g.group);
                return (
                <React.Fragment key={g.group}>
                  <tr
                    className="bg-muted/60 cursor-pointer hover:bg-muted/80 transition-colors"
                    onClick={() =>
                      setCollapsed((prev) => {
                        const next = new Set(prev);
                        if (next.has(g.group)) next.delete(g.group);
                        else next.add(g.group);
                        return next;
                      })
                    }
                  >
                    <td className="sticky left-0 z-10 bg-muted/60 p-2">
                      {isCollapsed ? <ChevronRight className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                    </td>
                    <td
                      className="sticky left-[40px] z-10 bg-muted/60 p-2 font-semibold uppercase tracking-wide text-[11px]"
                      colSpan={1}
                    >
                      {g.group} ({g.items.length})
                    </td>
                    <td
                      colSpan={(view === "weekday" ? 18 : 12) + (weekly ? 2 : 0)}
                      className="p-2"
                    />

                  </tr>
                  {!isCollapsed && g.items.map((r) => (
                    <tr key={r.key} className="border-b hover:bg-muted/40">
                      <td className={cellCheck}>
                        <Checkbox
                          checked={selected.has(r.key)}
                          onCheckedChange={(v) =>
                            setSelected((prev) => {
                              const next = new Set(prev);
                              if (v) next.add(r.key);
                              else next.delete(r.key);
                              return next;
                            })
                          }
                        />
                      </td>
                      <td className={cellName}>
                        {r.name}
                        {!r.matched && (
                          <Badge variant="outline" className="ml-2 text-[10px]">
                            fără corespondent în stoc
                          </Badge>
                        )}
                      </td>
                      <td className="p-2">{r.unit}</td>
                      <td className="p-2 text-right">{r.net.toLocaleString("ro-RO", { maximumFractionDigits: 2 })}</td>
                      <td className="p-2 text-right">{r.pt.toLocaleString("ro-RO", { maximumFractionDigits: 2 })}%</td>
                      <td className="p-2 text-right font-semibold text-primary">
                        {r.brut.toLocaleString("ro-RO", { maximumFractionDigits: 2 })}
                      </td>
                      <td className={cn("p-2 text-right", r.agedLots?.length && "bg-destructive/10 text-destructive")}>
                        {r.stock.toLocaleString("ro-RO", { maximumFractionDigits: 2 })}
                        <LeafStockWarning name={r.name} lots={r.agedLots || []} />
                      </td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {r.ordered > 0 ? (
                          <>
                            <Badge className="bg-blue-500 hover:bg-blue-600">
                              <Truck className="h-3 w-3 mr-1" />
                              {r.ordered.toLocaleString("ro-RO", { maximumFractionDigits: 2 })}
                            </Badge>
                            {Object.entries(r.orderedPerDate || {}).sort(([a], [b]) => a.localeCompare(b)).map(([date, qty]) => (
                              <span key={date} className="block text-[10px] text-muted-foreground mt-0.5">
                                {format(new Date(`${date}T00:00:00`), "dd MMM", { locale: ro })}: {qty.toLocaleString("ro-RO", { maximumFractionDigits: 2 })} {r.unit}
                              </span>
                            ))}
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="p-2 text-right whitespace-nowrap text-muted-foreground">{r.leadTime} zile</td>
                      {weekly && <td className="p-2 text-right whitespace-nowrap text-muted-foreground">{r.minOrder.toLocaleString("ro-RO", { maximumFractionDigits: 2 })}</td>}
                      <td className="p-2 text-right font-semibold">
                        {r.suggestedQty > 0 ? r.suggestedQty.toLocaleString("ro-RO", { maximumFractionDigits: 2 }) : "—"}
                      </td>
                      {weekly && <td className="p-2 text-right font-semibold text-primary">
                        {r.suggested4WeekQty > 0 ? r.suggested4WeekQty.toLocaleString("ro-RO", { maximumFractionDigits: 2 }) : "—"}
                      </td>}
                      <td
                        className={cn(
                          "p-2 text-right font-semibold",
                          r.coverDays === null
                            ? "text-muted-foreground"
                            : r.coverDays < 3
                            ? "text-destructive"
                            : r.coverDays < 7
                            ? "text-amber-600"
                            : "text-emerald-600"
                        )}
                      >
                        {r.coverDays === null ? "—" : `${r.coverDays.toLocaleString("ro-RO", { maximumFractionDigits: 1 })} zile`}
                      </td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {r.coverDate ? format(r.coverDate, "dd MMM yyyy", { locale: ro }) : "—"}
                      </td>
                      <td
                        className={cn(
                          "p-2 text-right font-semibold whitespace-nowrap",
                          r.coverAfterOrder === null
                            ? "text-muted-foreground"
                            : r.coverAfterOrder < 3
                            ? "text-destructive"
                            : r.coverAfterOrder < 7
                            ? "text-amber-600"
                            : "text-emerald-600"
                        )}
                      >
                        {r.coverAfterOrder === null
                          ? "—"
                          : `${r.coverAfterOrder.toLocaleString("ro-RO", { maximumFractionDigits: 1 })} zile`}
                      </td>
                      {view === "weekday" ? (
                        WEEKDAYS.map((w, i) => (
                          <td key={w} className="p-2 text-right">
                            <span className="font-medium">
                              {r.perDayBrut[i].toLocaleString("ro-RO", { maximumFractionDigits: 2 })}
                            </span>
                            <span className="block text-[11px] text-primary">
                              ø {r.perDayAvg[i].toLocaleString("ro-RO", { maximumFractionDigits: 2 })}
                            </span>
                          </td>
                        ))
                      ) : (
                        <td className={cn("p-2 text-right font-semibold", r.diff < 0 ? "text-destructive" : "text-emerald-600")}>
                          {r.diff.toLocaleString("ro-RO", { maximumFractionDigits: 2 })}
                        </td>
                      )}

                    </tr>
                  ))}
                </React.Fragment>
              )})}
            </tbody>
          </table>
        </div>
      )}

      {inventoryType === 'materii-prime' && <ProductionUsageBreakdown from={format(projFrom, 'yyyy-MM-dd')} to={format(projTo, 'yyyy-MM-dd')} />}
      <EditPurchaseOrderDialog selection={editingPurchaseOrder} inventoryType={inventoryType}
        onClose={() => setEditingPurchaseOrder(null)} onSaved={() => { void fetchData(); }}/>
      <ConsumptionSourcesDialog selection={consumptionDetail} onClose={() => setConsumptionSelection(null)} />
      <CreateSupplierOrderDialog
        open={orderOpen}
        onOpenChange={setOrderOpen}
        inventoryType={inventoryType}
        lines={orderLines}
        contextFor={contextFor}
        onCreated={() => {
          setSelected(new Set());
          fetchData();
        }}
      />
      <CreateSupplierOrderDialog
        open={!!dayOrderLines}
        onOpenChange={(v) => !v && setDayOrderLines(null)}
        inventoryType={inventoryType}
        lines={dayOrderLines || []}
        defaultDeliveryDate={dayOrderDate}
        contextFor={contextFor}
        onCreated={() => { setDayOrderLines(null); fetchData(); }}
      />
    </div>
  );
};

export default ClientOrdersForecast;
