import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, FileSpreadsheet, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-custom-toast";
import { exportToExcel } from "@/lib/excelExport";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { useLotJourneys } from "@/hooks/evidenta/useLotJourneys";
import { buildLotJourneys, lotMaterialKey } from "@/lib/evidenta/lotJourney";
import { lotQualityRow, summarizeProduct, type LotQualityRow, type ProductQualitySummary } from "@/lib/evidenta/productQualityMonth";

const thisMonth = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Bucharest" }).slice(0, 7);
const monthRange = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { start: `${m}-01`, end: `${m}-${String(last).padStart(2, "0")}` };
};
const fmt = (n: number | null | undefined, d = 1) => (n == null || !Number.isFinite(n) ? "—" : n.toLocaleString("ro-RO", { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const fmtDay = (s: string) => `${s.slice(8, 10)}.${s.slice(5, 7)}`;
const gapClass = (g: number | null) => (g == null ? "text-muted-foreground" : g > 3 ? "text-red-400" : g < -3 ? "text-amber-400" : "text-emerald-400");
const gapText = (g: number | null) => (g == null ? "—" : `${g > 0 ? "+" : ""}${fmt(g)} pct`);

const pct = (n: number | null) => (n == null ? "—" : `${fmt(n)}%`);
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("ro-RO", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit" }) : "—");
const td = "px-2 py-1.5 text-right whitespace-nowrap";

interface Material { key: string; name: string; rows: LotQualityRow[]; s: ProductQualitySummary }

const LotDetail: React.FC<{ r: LotQualityRow }> = ({ r }) => (
  <div className="space-y-2 p-3 bg-muted/20">
    <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
      <span>Furnizor: <b>{r.supplier ?? "—"}</b></span>
      <span>Producător: <b>{r.producer ?? "—"}</b></span>
      <span>Kg NIR: <b>{fmt(r.nirKg)}</b></span>
      <span>Credit (CN): <b>{r.creditKg == null ? "—" : `${fmt(r.creditKg)} kg`}</b></span>
      <span>Zile de producție: <b>{r.productionDays}</b></span>
    </div>
    {!r.days.length ? <div className="text-xs text-muted-foreground">Lotul nu a fost încă lucrat.</div> : (
      <div className="overflow-x-auto rounded border bg-background">
        <table className="w-full text-xs">
          <thead className="bg-muted"><tr className="text-left">
            {["Zi producție", "Vechime", "Linii", "Kg MP", "Rebut kg", "% rebut", "Dif. cântar kg", "Finit kg", "Start–stop", "Ce s-a produs"].map((h) => <th key={h} className="px-2 py-1.5 whitespace-nowrap">{h}</th>)}
          </tr></thead>
          <tbody>
            {r.days.map((d) => (
              <tr key={d.day} className="border-t align-top">
                <td className="px-2 py-1.5 whitespace-nowrap">{fmtDay(d.day)}</td>
                <td className={td}>{d.ageDays} zile</td>
                <td className="px-2 py-1.5">{d.lines.join(", ") || "—"}</td>
                <td className={td}>{fmt(d.mpKg)}</td>
                <td className={td}>{fmt(d.rebut)}</td>
                <td className={td}>{pct(d.mpKg > 0 ? Math.round((d.rebut / d.mpKg) * 1000) / 10 : null)}</td>
                <td className={td}>{fmt(d.difCantar)}</td>
                <td className={td}>{fmt(d.kgFinal)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{time(d.autoStart)}–{time(d.autoStop)}</td>
                <td className="px-2 py-1.5 min-w-48">{d.products.map((p) => `${p.name}: ${fmt(p.pieces, 0)} buc`).join(" · ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
    {r.days.length > 0 && <CalcExplain r={r} />}
  </div>
);

/** Arată pas cu pas din ce s-au calculat rebutul, produsul finit și pierderea tehnologică. */
const CalcExplain: React.FC<{ r: LotQualityRow }> = ({ r }) => (
  <div className="rounded border bg-background p-3 text-xs space-y-3">
    <div className="font-semibold text-sm">Cum s-au calculat procentele</div>
    <ul className="list-disc pl-5 space-y-0.5 text-muted-foreground">
      <li><b>Kg MP</b> = kg din acest lot trecuți pe bonuri de transfer în producție în ziua respectivă.</li>
      <li>Dacă în aceeași zi s-au dat în producție mai multe loturi din aceeași materie primă, bucățile și rebutul zilei se împart după partea lotului din kg.</li>
      <li><b>Produs finit kg</b> = bucăți × grame. La produsele dintr-un singur ingredient se ia gramajul din denumire (ex. 100 g); la amestecuri doar gramele acestui ingredient din rețetă. Nu este cântărit, e calculat.</li>
      <li><b>Rebut kg</b> = rebutul trecut de operator la comandă × partea ingredientului în rețetă × partea lotului.</li>
      <li><b>Pierdere tehnologică</b> = Kg MP − rebut − produs finit, adică tot ce rămâne neexplicat (cântar, MP rămas nefolosit pe linie, bucăți sau rețete greșite, producție din altă zi).</li>
    </ul>
    {r.days.map((d) => {
      const tech = d.difCantar;
      return (
        <div key={d.day} className="rounded border p-2 space-y-1">
          <div className="font-medium">
            {fmtDay(d.day)}: lotul a dat {fmt(d.mpKg)} kg{d.dayTotalKg != null && d.dayTotalKg > d.mpKg + 0.01 ? ` din ${fmt(d.dayTotalKg)} kg ai zilei (toate loturile) → partea lotului ${fmt(d.share * 100)}%` : " (singurul lot în ziua aceea)"}
          </div>
          {d.products.length ? (
            <table className="w-full">
              <thead className="text-muted-foreground"><tr className="text-left">
                {["Produs", "Bucăți (partea lotului)", "Grame/buc. folosite", "Kg finit", "Rebut kg"].map((h) => <th key={h} className="px-2 py-1 whitespace-nowrap">{h}</th>)}
              </tr></thead>
              <tbody>
                {d.products.map((p) => (
                  <tr key={`${p.name}|${p.grams}`} className="border-t">
                    <td className="px-2 py-1">{p.name}</td>
                    <td className={td}>{fmt(p.pieces, 0)}</td>
                    <td className={td}>{fmt(p.gramsUsed ?? p.grams, 0)} g {p.mono ? "(gramaj pungă)" : "(din rețetă)"}</td>
                    <td className={td}>{fmt(p.kgFinal ?? 0)}</td>
                    <td className={td}>{fmt(p.rebutKg ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="text-amber-400">Nicio comandă în Operator cu acest ingredient în rețetă în ziua aceea → tot MP-ul apare ca pierdere tehnologică.</div>}
          <div>
            {fmt(d.mpKg)} kg MP − {fmt(d.rebut)} kg rebut{d.override?.rebut != null ? " (corectat manual)" : ""} − {fmt(d.kgFinal)} kg finit{d.override?.kgFinal != null ? " (corectat manual)" : ""} = <b>{fmt(tech)} kg pierdere tehnologică</b> ({pct(d.mpKg > 0 ? Math.round((tech / d.mpKg) * 1000) / 10 : null)})
            {tech < 0 && <span className="text-amber-400"> — negativ: s-a produs mai mult decât s-a dat din lot, deci producția a folosit și MP din alt lot/zi sau bucățile/rețeta sunt greșite.</span>}
          </div>
        </div>
      );
    })}
    <div className="font-medium">
      Total lot: {fmt(r.mpKg)} kg MP = {fmt(r.rebutKg)} rebut ({pct(r.sortPct)}) + {fmt(r.finalKg)} finit ({pct(r.finalPct)}) + {fmt(r.techKg)} tehnologic ({pct(r.techPct)})
    </div>
  </div>
);

export const QualitySortingReport: React.FC = () => {
  const [month, setMonth] = usePersistentState("calitate-sortare.month", thisMonth());
  const [search, setSearch] = useState("");
  const [openMat, setOpenMat] = useState<string | null>(null);
  const [openLot, setOpenLot] = useState<string | null>(null);
  const { start, end } = monthRange(/^\d{4}-\d{2}$/.test(month) ? month : thisMonth());
  const { data, isLoading, isFetching, error, refetch } = useLotJourneys(start, end, "intrare");

  const materials: Material[] = useMemo(() => {
    if (!data) return [];
    const groups = new Map<string, { name: string; rows: LotQualityRow[] }>();
    for (const j of buildLotJourneys(data)) {
      const k = lotMaterialKey(j.reception.product);
      const g = groups.get(k) || { name: j.reception.product, rows: [] };
      g.rows.push(lotQualityRow(j));
      groups.set(k, g);
    }
    return [...groups.entries()].map(([key, g]) => {
      const rows = g.rows.sort((a, b) => a.receiptDay.localeCompare(b.receiptDay) || a.lot.localeCompare(b.lot));
      return { key, name: g.name, rows, s: summarizeProduct(rows) };
    }).sort((a, b) => b.s.nirKg - a.s.nirKg || a.name.localeCompare(b.name));
  }, [data]);
  const shown = materials.filter((m) => m.name.toLowerCase().includes(search.trim().toLowerCase()));
  const all = useMemo(() => summarizeProduct(materials.flatMap((m) => m.rows)), [materials]);

  const handleExport = () => {
    if (!shown.length) { toast({ title: "Nu există date" }); return; }
    exportToExcel(shown.flatMap((m) => m.rows.map((r) => ({
      "Materie primă": m.name, "Data NIR": fmtDay(r.receiptDay), "Lot": r.lot, "Furnizor": r.supplier ?? "", "Producător": r.producer ?? "",
      "Kg NIR": r.nirKg, "% calitativ la recepție": r.receptionPct ?? "", "Kg CN": r.creditKg ?? "",
      "Kg MP în producție": r.mpKg, "Kg rebut sortare": r.rebutKg, "% sortare": r.sortPct ?? "",
      "Kg pierdere tehnologică / cântar": r.techKg, "% tehnologic": r.techPct ?? "",
      "Kg produs finit": r.finalKg, "% produs finit": r.finalPct ?? "",
      "Diferență sortare − recepție (pct)": r.gapPts ?? "", "Zile producție": r.productionDays,
      "Produse (bucăți)": r.products.map((p) => `${p.name}: ${p.pieces}`).join("; "),
    }))), `Calitate_vs_sortare_${month}.xlsx`);
  };

  const heads = ["Kg NIR", "% recepție", "Kg în prod.", "% sortare", "Dif. vs recepție", "% tehn.", "% finit"];
  const nums = (x: { nirKg: number; receptionPct: number | null; mpKg: number; sortPct: number | null; gapPts: number | null; techPct: number | null; finalPct: number | null }) => (
    <>
      <td className={td}>{fmt(x.nirKg, 0)}</td>
      <td className={td}>{pct(x.receptionPct)}</td>
      <td className={td}>{fmt(x.mpKg, 0)}</td>
      <td className={`${td} font-medium`}>{pct(x.sortPct)}</td>
      <td className={`${td} ${gapClass(x.gapPts)}`}>{gapText(x.gapPts)}</td>
      <td className={td}>{pct(x.techPct)}</td>
      <td className={td}>{pct(x.finalPct)}</td>
    </>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="block text-xs text-muted-foreground mb-1">Luna (intrare NIR)</span>
          <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="h-9 w-44" />
        </label>
        <label className="text-sm">
          <span className="block text-xs text-muted-foreground mb-1">Caută materie primă</span>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ex. mentă" className="h-9 w-56" />
        </label>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}><RefreshCw className={`h-4 w-4 mr-1 ${isFetching ? "animate-spin" : ""}`} />Reîncarcă</Button>
        <Button variant="outline" size="sm" onClick={handleExport}><FileSpreadsheet className="h-4 w-4 mr-1" />Excel</Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Apasă pe o materie primă ca să vezi loturile ei, apoi pe un lot ca să vezi fiecare zi în care s-a lucrat. Procentele de sortare, tehnologic și produs finit sunt din kg de MP dat în producție, deci se adună la 100%.
        Producția vine pe produs și zi; dacă în aceeași zi au intrat mai multe loturi, se împarte după kg.
      </p>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 p-8 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Se încarcă loturile…</div>
      ) : error ? (
        <div className="p-4 text-sm text-destructive">Nu am putut încărca datele: {(error as Error).message}</div>
      ) : !shown.length ? (
        <div className="p-8 text-center text-sm text-muted-foreground">Niciun lot în luna aleasă.</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted">
              <tr className="text-left text-xs">
                <th className="px-2 py-2">Materie primă</th><th className="px-2 py-2">Loturi</th>
                {heads.map((h) => <th key={h} className="px-2 py-2 whitespace-nowrap text-right">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => {
                const open = openMat === m.key;
                return (
                  <React.Fragment key={m.key}>
                    <tr className="border-t cursor-pointer hover:bg-muted/40" onClick={() => { setOpenMat(open ? null : m.key); setOpenLot(null); }}>
                      <td className="px-2 py-1.5 font-medium"><span className="inline-flex items-center gap-1">{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}{m.name}</span></td>
                      <td className="px-2 py-1.5">{m.s.lots}</td>
                      {nums(m.s)}
                    </tr>
                    {open && (
                      <tr><td colSpan={9} className="p-0">
                        <div className="border-l-4 border-primary/50 bg-muted/10">
                          <table className="w-full text-sm">
                            <thead><tr className="text-left text-xs text-muted-foreground">
                              <th className="px-2 py-1.5 pl-8">NIR · Lot · Furnizor</th>
                              {heads.map((h) => <th key={h} className="px-2 py-1.5 whitespace-nowrap text-right">{h}</th>)}
                            </tr></thead>
                            <tbody>
                              {m.rows.map((r) => {
                                const lo = openLot === r.receptionId;
                                return (
                                  <React.Fragment key={r.receptionId}>
                                    <tr className="border-t cursor-pointer hover:bg-muted/40" onClick={() => setOpenLot(lo ? null : r.receptionId)}>
                                      <td className="px-2 py-1.5 pl-8"><span className="inline-flex items-center gap-1">{lo ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}{fmtDay(r.receiptDay)} · {r.lot || "—"} · {r.supplier ?? "—"}</span></td>
                                      {nums(r)}
                                    </tr>
                                    {lo && <tr><td colSpan={8} className="p-0"><LotDetail r={r} /></td></tr>}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </td></tr>
                    )}
                  </React.Fragment>
                );
              })}
              <tr className="border-t bg-muted/50 font-semibold">
                <td className="px-2 py-1.5">Total</td><td className="px-2 py-1.5">{all.lots}</td>
                {nums(all)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default QualitySortingReport;
