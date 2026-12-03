import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ChevronRight, HelpCircle, Lock, Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useEvidentaAndradaAccess } from "@/hooks/use-evidenta-andrada-access";
import { useTractionTrackerAccess } from "@/hooks/use-traction-tracker-access";
import { REPORTS, REPORT_THEMES, canOpen, matchesSearch, type ReportTheme } from "@/lib/reportsCatalog";
import { cn } from "@/lib/utils";

const ReportsCenterPage: React.FC = () => {
  const navigate = useNavigate();
  const { isAdmin, hasDepartment } = useAuth();
  const { allowed: evidentaAndrada } = useEvidentaAndradaAccess();
  const { allowed: traction } = useTractionTrackerAccess();
  const [q, setQ] = useState("");
  const [theme, setTheme] = useState<ReportTheme | "all">("all");
  const ctx = { isAdmin, hasDepartment, evidentaAndrada, traction };

  const visible = useMemo(
    () =>
      REPORTS.map((r) => ({ r, locs: r.locations.filter((l) => canOpen(l.access, ctx)) }))
        .filter(({ r, locs }) => locs.length > 0 && matchesSearch(r, q) && (theme === "all" || r.theme === theme)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q, theme, isAdmin, evidentaAndrada, traction, hasDepartment],
  );

  return (
    <div className="container mx-auto py-6 space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold">Rapoarte</h1>
        <p className="text-muted-foreground max-w-3xl">
          Toate rapoartele aplicației într-un singur loc, grupate după întrebarea la care răspund. Fiecare spune ce arată,
          când să-l folosești și unde se află. Vezi doar rapoartele la care ai acces.
        </p>
      </div>

      <div className="relative max-w-xl">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Caută: rebut, furnizor, retur, normă, camion…"
          className="pl-9"
          aria-label="Caută raport"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {[{ id: "all" as const, label: "Toate" }, ...REPORT_THEMES].map((t) => (
          <Button key={t.id} size="sm" variant={theme === t.id ? "default" : "outline"} onClick={() => setTheme(t.id)}>
            {t.label}
          </Button>
        ))}
      </div>

      {visible.length === 0 && <p className="text-muted-foreground">Niciun raport nu se potrivește căutării.</p>}

      {REPORT_THEMES.filter((t) => visible.some((v) => v.r.theme === t.id)).map((t) => (
        <section key={t.id} className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">{t.label}</h2>
            <p className="text-sm text-muted-foreground">{t.intro}</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {visible
              .filter((v) => v.r.theme === t.id)
              .map(({ r, locs }) => (
                <Card key={r.id} className="flex flex-col">
                  <CardContent className="p-4 space-y-3 flex-1 flex flex-col">
                    <div>
                      <h3 className="font-semibold">{r.name}</h3>
                      <p className="text-sm font-medium text-primary flex gap-1.5 mt-1">
                        <HelpCircle className="h-4 w-4 mt-0.5 shrink-0" />
                        {r.question}
                      </p>
                    </div>
                    <p className="text-sm">{r.shows}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium">Când îl folosești: </span>
                      {r.whenToUse}
                    </p>
                    <div className="mt-auto space-y-1.5 pt-1">
                      {locs.map((l) => (
                        <button
                          key={l.hubLabel + l.path}
                          onClick={() => navigate(l.path)}
                          className={cn(
                            "w-full text-left rounded-md border px-3 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2",
                          )}
                        >
                          <Badge variant="secondary" className="shrink-0">{l.hubLabel}</Badge>
                          <span className="text-muted-foreground flex items-center flex-wrap gap-x-1 min-w-0">
                            {l.steps.map((s, i) => (
                              <span key={i} className="flex items-center gap-1">
                                <ChevronRight className="h-3 w-3" />
                                {s}
                              </span>
                            ))}
                          </span>
                          <ArrowRight className="h-4 w-4 ml-auto shrink-0" />
                        </button>
                      ))}
                      {locs.length < r.locations.length && (
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <Lock className="h-3 w-3" /> Există și în alte zone la care nu ai acces.
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
};

export default ReportsCenterPage;
