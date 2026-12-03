import React, { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ShieldCheck, Package, Boxes, Tag, RotateCcw, Loader2 } from "lucide-react";
import { ForceInventoryType, type InventoryType } from "@/context/inventory-type";
import { DailyStockGroupView } from "@/components/inventory/DailyStockGroupView";
import DailyStockQuality from "@/components/inventory/DailyStockQuality";
import { DailyLotConsumption } from "@/components/inventory/DailyLotConsumption";

import PrereceptieView from "@/components/inventory/PrereceptieView";
import ReceptionReport from "@/components/inventory/ReceptionReport";
import SupplierAnalyticsReport from "@/components/inventory/SupplierAnalyticsReport";
import MarfaRestocataView from "@/components/productie/MarfaRestocataView";
import QualitySortingReport from "@/components/inventory/QualitySortingReport";
import BackToHubButton from "@/components/BackToHubButton";

const ReturnsReportPage = React.lazy(() => import("@/pages/ReturnsReportPage"));

type DepotKey = "materii-prime" | "ambalaje" | "etichete";
type HubTab = DepotKey | "retururi";

const DEPOTS: { key: DepotKey; label: string; type: InventoryType; icon: typeof Package }[] = [
  { key: "materii-prime", label: "Materii Prime", type: "materii-prime", icon: Package },
  { key: "ambalaje", label: "Ambalaje", type: "ambalaje", icon: Boxes },
  { key: "etichete", label: "Etichete", type: "etichete", icon: Tag },
];

const RETURNS_TAB = { key: "retururi" as const, label: "Retururi clienți", icon: RotateCcw };

const HUB_TABS: { key: HubTab; label: string; icon: typeof Package }[] = [
  ...DEPOTS.map((d) => ({ key: d.key as HubTab, label: d.label, icon: d.icon })),
  RETURNS_TAB,
];

const SUB_TABS = [
  { key: "stoc-inceput", label: "Stoc Început Zi" },
  { key: "stoc-calitate", label: "Stoc Zilnic Calitate" },
  { key: "consum-loturi", label: "Consum pe Loturi" },
  { key: "prereceptie", label: "Prerecepție" },
  { key: "receptie", label: "Recepție" },
  { key: "raport-furnizori", label: "Raport Furnizori" },
  { key: "restocari", label: "Restocări" },
  { key: "calitate-sortare", label: "Calitate vs sortare" },
] as const;

type SubTabKey = (typeof SUB_TABS)[number]["key"];

const DepotPanel: React.FC<{ type: InventoryType }> = ({ type }) => {
  const storageKey = `calitate.subtab.${type}`;
  const [sub, setSub] = useState<SubTabKey>(() => {
    if (typeof window === "undefined") return "stoc-inceput";
    const v = localStorage.getItem(storageKey) as SubTabKey | null;
    return v && SUB_TABS.some((t) => t.key === v) && (v !== "calitate-sortare" || type === "materii-prime") ? v : "stoc-inceput";
  });
  React.useEffect(() => { localStorage.setItem(storageKey, sub); }, [sub, storageKey]);
  // ForceInventoryType garantează că toate componentele copil citesc tipul corect
  return (
    <ForceInventoryType type={type}>
      <Tabs value={sub} onValueChange={(v) => setSub(v as SubTabKey)} className="w-full">
        <TabsList className={`flex w-full md:grid ${type === "materii-prime" ? "md:grid-cols-8" : "md:grid-cols-7"} mb-4 h-auto gap-1 p-1 overflow-x-auto`}>
          {SUB_TABS.filter((t) => t.key !== "calitate-sortare" || type === "materii-prime").map((t) => (
            <TabsTrigger key={t.key} value={t.key} className="flex-shrink-0 text-xs sm:text-sm whitespace-nowrap md:whitespace-normal h-auto py-2 px-3">
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="stoc-inceput">
          <Card>
            <CardContent className="p-4 print:p-0">
              <DailyStockGroupView />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="stoc-calitate">
          <Card>
            <CardContent className="p-4">
              <DailyStockQuality />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="consum-loturi">
          <Card>
            <CardContent className="p-4">
              <DailyLotConsumption />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="prereceptie">
          <Card>
            <CardContent className="p-4">
              <PrereceptieView />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="receptie">
          <Card>
            <CardContent className="p-4">
              <ReceptionReport />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="raport-furnizori">
          <Card>
            <CardContent className="p-4">
              <SupplierAnalyticsReport />
            </CardContent>
          </Card>
        </TabsContent>

        {type === "materii-prime" && (
          <TabsContent value="calitate-sortare">
            <Card><CardContent className="p-4"><QualitySortingReport /></CardContent></Card>
          </TabsContent>
        )}

        <TabsContent value="restocari">
          <Card>
            <CardContent className="p-4">
              <MarfaRestocataView />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </ForceInventoryType>
  );
};

const CalitateHub: React.FC = () => {
  const [tab, setTab] = useState<HubTab>(() => {
    if (typeof window === "undefined") return "materii-prime";
    const v = localStorage.getItem("calitate.depot") as HubTab | null;
    return v && HUB_TABS.some((d) => d.key === v) ? v : "materii-prime";
  });
  React.useEffect(() => { localStorage.setItem("calitate.depot", tab); }, [tab]);

  return (
    <div className="container mx-auto px-2 md:px-6 py-3 md:py-6 space-y-3 md:space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10 text-primary">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Calitate</h1>
            <p className="text-sm text-muted-foreground">
              Stocuri, calitate, consum pe loturi, recepții și retururi clienți — pe fiecare depozit.
            </p>
          </div>
        </div>
        <BackToHubButton />
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as HubTab)} className="w-full">
        <TabsList className="grid w-full grid-cols-2 md:grid-cols-4 mb-4">
          {HUB_TABS.map((d) => {
            const Icon = d.icon;
            return (
              <TabsTrigger key={d.key} value={d.key} className="gap-2">
                <Icon className="h-4 w-4" />
                <span className="hidden sm:inline">{d.label}</span>
                <span className="sm:hidden">{d.label.split(" ")[0]}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>

        {DEPOTS.map((d) => (
          <TabsContent key={d.key} value={d.key}>
            {/* Render-uim doar dacă e activ pentru a evita request-uri inutile */}
            {tab === d.key && <DepotPanel type={d.type} />}
          </TabsContent>
        ))}

        <TabsContent value="retururi">
          {tab === "retururi" && (
            <React.Suspense
              fallback={
                <div className="flex items-center justify-center py-12 text-muted-foreground">
                  <Loader2 className="h-6 w-6 animate-spin mr-2" />
                  Se încarcă raportul de retururi…
                </div>
              }
            >
              <ReturnsReportPage embedded />
            </React.Suspense>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default CalitateHub;
