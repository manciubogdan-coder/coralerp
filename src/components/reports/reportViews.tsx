import React, { lazy } from "react";
import type { InventoryType } from "@/context/inventory-type";

type View = React.ComponentType<{ depot: InventoryType }>;
const L = (f: () => Promise<{ default: React.ComponentType<any> }>, withDepot?: boolean): View => {
  const C = lazy(f);
  return ({ depot }) => (withDepot ? <C inventoryType={depot} /> : <C />);
};

// Componentele reale ale rapoartelor, aceleași ca în huburi.
export const REPORT_VIEWS: Record<string, View> = {
  'comanda-cumulata': L(() => import('@/components/forecast/TrialTruckComposer')),
  retetar: L(() => import('@/components/productie/RecipeBook')),
  'proiectie-zi': L(() => import('@/components/forecast/ClientOrdersForecast'), true),
  'verificare-comenzi': L(() => import('@/components/forecast/OrderCheck'), true),
  'aviz-nir': L(() => import('@/components/inventory/AvizNirInvoiceReport')),
  'calculator-pret': L(() => import('@/components/argus/PriceCalculator')),
  'situatie-live': L(() => import('@/pages/LiveSituationPage')),
  "productie-acum": L(() => import("@/components/productie/ProductionDashboardReal")),
  "rapoarte-productie": L(() => import("@/components/productie/Reports")),
  "plan-realizat": L(() => import("@/components/productie/ReportsMirror")),
  "viteza-norma": L(() => import("@/components/productie/LineSpeedReport")),
  "incarcare-comenzi": L(() => import("@/components/productie/ReportsOrders")),
  capacitate: L(() => import("@/components/productie/ProductionForecast")),
  consumuri: L(() => import("@/components/productie/ConsumptionAnalytics")),
  "audit-preturi": L(() => import("@/components/achizitii/SupplierPriceAudit")),
  "zile-stoc": L(() => import("@/components/forecast/StockSufficiency"), true),
  "consum-saptamana": L(() => import("@/components/forecast/WeekdayConsumption"), true),
  "evidenta-lot": L(() => import("@/components/inventory/EvidentaLoturi")),
  receptii: L(() => import("@/components/inventory/ReceptionReport")),
  "raport-furnizori": L(() => import("@/components/inventory/SupplierAnalyticsReport")),
  "receptii-totaluri": L(() => import("@/components/inventory/ReceptionAnalyticsReport")),
  "consum-loturi": L(() => import("@/components/inventory/DailyLotConsumption").then((m) => ({ default: m.DailyLotConsumption }))),
  "stoc-calitate": L(() => import("@/components/inventory/DailyStockQuality")),
  retururi: L(() => import("@/pages/ReturnsReportPage")),
  "forecast-vanzari": L(() => import("@/components/vanzari/SalesForecast")),
  ceo: L(() => import("@/pages/CeoDashboardPage")),
  "analytics-stoc": L(() => import("@/pages/dashboard/AnalyticsPage")),
};
