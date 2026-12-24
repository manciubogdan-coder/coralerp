import React, { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BookOpen, Database, HelpCircle, Loader2, Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import BackToHubButton from "@/components/BackToHubButton";
import { useAuth } from "@/contexts/AuthContext";
import { useEvidentaAndradaAccess } from "@/hooks/use-evidenta-andrada-access";
import { ForceInventoryType, type InventoryType } from "@/context/inventory-type";
import { REPORTS, REPORT_THEMES, canOpen, matchesSearch } from "@/lib/reportsCatalog";
import { REPORT_VIEWS } from "@/components/reports/reportViews";
import { cn } from "@/lib/utils";
import { reportPeriodNote } from "@/lib/argusDashboardPeriod";

const DEPOTS: { id: InventoryType; label: string }[] = [
  { id: "materii-prime", label: "Materii prime" },
  { id: "ambalaje", label: "Ambalaje" },
  { id: "etichete", label: "Etichete" },
];

const ReportsCenterPage: React.FC = () => {
  const { isAdmin, hasDepartment } = useAuth();
  const { allowed: evidentaAndrada } = useEvidentaAndradaAccess();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const depot = (params.get("depozit") as InventoryType) || "materii-prime";

  const allowed = useMemo(
    () => REPORTS.filter((r) => canOpen(r.access, { isAdmin, hasDepartment, evidentaAndrada })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAdmin, evidentaAndrada, hasDepartment],
  );
  const list = allowed.filter((r) => matchesSearch(r, q));
  const current = allowed.find((r) => r.id === params.get("raport")) ?? allowed[0];
  const View = current ? REPORT_VIEWS[current.id] : undefined;

  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); n.set(k, v); return n; });

  return (
    <div className="container mx-auto p-2 md:p-4 space-y-4 max-w-[1800px]">
      <div className="flex items-center gap-3 flex-wrap">
        <BackToHubButton />
        <h1 className="text-2xl font-bold">Rapoarte</h1>
        <span className="text-sm text-muted-foreground">{allowed.length} rapoarte la care ai acces</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <aside className="space-y-3 lg:sticky lg:top-2 lg:self-start lg:max-h-[calc(100vh-1rem)] lg:overflow-y-auto">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Caută: rebut, normă, retur…" className="pl-9" aria-label="Caută raport" />
          </div>
          {REPORT_THEMES.filter((t) => list.some((r) => r.theme === t.id)).map((t) => (
            <div key={t.id}>
              <p className="text-xs font-semibold uppercase text-muted-foreground px-2 mb-1">{t.label}</p>
              {list.filter((r) => r.theme === t.id).map((r) => (
                <button
                  key={r.id}
                  onClick={() => set("raport", r.id)}
                  className={cn("w-full text-left text-sm rounded-md px-2 py-1.5 hover:bg-muted", current?.id === r.id && "bg-primary text-primary-foreground hover:bg-primary")}
                >
                  {r.name}
                </button>
              ))}
            </div>
          ))}
          {list.length === 0 && <p className="text-sm text-muted-foreground px-2">Niciun raport găsit.</p>}
        </aside>

        <main className="min-w-0 space-y-4">
          {!current ? (
            <p className="text-muted-foreground">Nu ai acces la niciun raport.</p>
          ) : (
            <>
              <Card>
                <CardContent className="p-4 grid gap-4 md:grid-cols-[1.2fr_1fr]">
                  <div className="space-y-2">
                    <h2 className="text-xl font-semibold">{current.name}</h2>
                    <p className="font-medium text-primary flex gap-1.5"><HelpCircle className="h-4 w-4 mt-1 shrink-0" />{current.question}</p>
                    <p className="text-sm">{current.shows}</p>
                    <p className="text-sm rounded-md border p-2"><strong>Perioada acestui raport:</strong> {reportPeriodNote(current.id)}</p>
                    <p className="text-xs text-muted-foreground flex gap-1.5"><Database className="h-3.5 w-3.5 mt-0.5 shrink-0" />De unde vin datele: {current.source}</p>
                  </div>
                  <div className="text-sm rounded-md bg-muted/60 p-3">
                    <p className="font-medium flex items-center gap-1.5 mb-1"><BookOpen className="h-4 w-4" />Cum îl citești</p>
                    <ul className="list-disc pl-5 space-y-1">{current.howToRead.map((h) => <li key={h}>{h}</li>)}</ul>
                  </div>
                </CardContent>
              </Card>

              {current.depot && (
                <div className="flex gap-2">
                  {DEPOTS.map((d) => (
                    <Button key={d.id} size="sm" variant={depot === d.id ? "default" : "outline"} onClick={() => set("depozit", d.id)}>{d.label}</Button>
                  ))}
                </div>
              )}

              <Suspense fallback={<div className="py-16 flex justify-center gap-2 text-muted-foreground"><Loader2 className="animate-spin" />Se încarcă raportul…</div>}>
                {View && (
                  <ForceInventoryType type={depot} key={`${current.id}-${depot}`}>
                    <View depot={depot} />
                  </ForceInventoryType>
                )}
              </Suspense>
            </>
          )}
        </main>
      </div>
    </div>
  );
};

export default ReportsCenterPage;
