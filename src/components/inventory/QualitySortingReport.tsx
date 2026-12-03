import React, { useMemo } from "react";
import { FileSpreadsheet, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-custom-toast";
import { exportToExcel } from "@/lib/excelExport";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { useLotJourneys } from "@/hooks/evidenta/useLotJourneys";
import { buildLotJourneys, lotMaterialKey } from "@/lib/evidenta/lotJourney";
import { lotQualityRow, summarizeProduct, type LotQualityRow } from "@/lib/evidenta/productQualityMonth";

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

const Stat: React.FC<{ label: string; value: string; sub?: string; className?: string }> = ({ label, value, sub, className }) => (
  <div className="rounded-lg border bg-card p-3">
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className={`text-xl font-semibold ${className || ""}`}>{value}</div>
    {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
  </div>
);

export const QualitySortingReport: React.FC = () => {
  const [month, setMonth] = usePersistentState("calitate-sortare.month", thisMonth());
  const [product, setProduct] = usePersistentState("calitate-sortare.product", "");
  const { start, end } = monthRange(/^\d{4}-\d{2}$/.test(month) ? month : thisMonth());
  const { data, isLoading, isFetching, error, refetch } = useLotJourneys(start, end, "intrare");

  const journeys = useMemo(() => (data ? buildLotJourneys(data) : []), [data]);
  const productNames = useMemo(() => {
    const m = new Map<string, string>();
    for (const j of journeys) { const k = lotMaterialKey(j.reception.product); if (!m.has(k)) m.set(k, j.reception.product); }
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [journeys]);
  const selectedKey = product && productNames.some(([k]) => k === product) ? product : productNames[0]?.[0] || "";

  const rows: LotQualityRow[] = useMemo(
    () => journeys.filter((j) => lotMaterialKey(j.reception.product) === selectedKey).map(lotQualityRow)
      .sort((a, b) => a.receiptDay.localeCompare(b.receiptDay) || a.lot.localeCompare(b.lot)),
    [journeys, selectedKey],
  );
  const s = useMemo(() => summarizeProduct(rows), [rows]);
  const name = productNames.find(([k]) => k === selectedKey)?.[1] || "";

  const handleExport = () => {
    if (!rows.length) { toast({ title: "Nu există date" }); return; }
    exportToExcel(rows.map((r) => ({
      "Data NIR": fmtDay(r.receiptDay), "Lot": r.lot, "Furnizor": r.supplier ?? "", "Producător": r.producer ?? "",
      "Kg NIR": r.nirKg, "% calitativ la recepție": r.receptionPct ?? "", "Kg CN": r.creditKg ?? "",
      "Kg MP în producție": r.mpKg, "Kg rebut sortare": r.rebutKg, "% sortare": r.sortPct ?? "",
      "Kg pierdere tehnologică / cântar": r.techKg, "% tehnologic": r.techPct ?? "",
      "Kg produs finit": r.finalKg, "% produs finit": r.finalPct ?? "",
      "Diferență sortare − recepție (pct)": r.gapPts ?? "", "Zile producție": r.productionDays,
      "Produse (bucăți)": r.products.map((p) => `${p.name}: ${p.pieces}`).join("; "),
    })), `Calitate_vs_sortare_${name}_${month}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="block text-xs text-muted-foreground mb-1">Luna (intrare NIR)</span>
          <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="h-9 w-44" />
        </label>
        <label className="text-sm">
          <span className="block text-xs text-muted-foreground mb-1">Produs</span>
          <select value={selectedKey} onChange={(e) => setProduct(e.target.value)} className="h-9 min-w-52 rounded-md border bg-background px-2 text-sm">
            {productNames.length === 0 && <option value="">—</option>}
            {productNames.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </label>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}><RefreshCw className={`h-4 w-4 mr-1 ${isFetching ? "animate-spin" : ""}`} />Reîncarcă</Button>
        <Button variant="outline" size="sm" onClick={handleExport}><FileSpreadsheet className="h-4 w-4 mr-1" />Excel</Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Pentru fiecare lot intrat în lună: cât a estimat calitatea la recepție, cât s-a aruncat de fapt la sortare și cât s-a pierdut tehnologic (diferența la cântar).
        Procentele de sortare, tehnologic și produs finit sunt din kg de MP dat în producție, deci se adună la 100%. Producția vine pe produs și zi; dacă în aceeași zi au intrat mai multe loturi, se împarte după kg.
      </p>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 p-8 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Se încarcă loturile…</div>
      ) : error ? (
        <div className="p-4 text-sm text-destructive">Nu am putut încărca datele: {(error as Error).message}</div>
      ) : !rows.length ? (
        <div className="p-8 text-center text-sm text-muted-foreground">Niciun lot în luna aleasă.</div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
            <Stat label="Loturi / kg NIR" value={`${s.lots} · ${fmt(s.nirKg, 0)} kg`} sub={`${fmt(s.mpKg, 0)} kg date în producție`} />
            <Stat label="Estimat la recepție" value={`${fmt(s.receptionPct)}%`} sub="pierdere calitativă, medie pe kg" />
            <Stat label="Real la sortare" value={`${fmt(s.sortPct)}%`} sub={`${fmt(s.rebutKg, 0)} kg rebut`} />
            <Stat label="Sortare − recepție" value={gapText(s.gapPts)} className={gapClass(s.gapPts)} sub="peste 0 = mai rău decât s-a estimat" />
            <Stat label="Tehnologic / cântar" value={`${fmt(s.techPct)}%`} sub={`${fmt(s.techKg, 0)} kg`} />
            <Stat label="Produs finit" value={`${fmt(s.finalPct)}%`} sub={`${fmt(s.finalKg, 0)} kg`} />
          </div>

          <div className="rounded-lg border p-3">
            <div className="text-sm font-medium mb-2">Ce s-a produs din {name} în loturile lunii</div>
            <div className="flex flex-wrap gap-2">
              {s.products.map((p) => (
                <span key={p.name} className="rounded-md border bg-muted/40 px-2 py-1 text-xs">{p.name}: <b>{fmt(p.pieces, 0)}</b> buc</span>
              ))}
              {!s.products.length && <span className="text-xs text-muted-foreground">Nicio producție găsită pentru aceste loturi.</span>}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted">
                <tr className="text-left text-xs">
                  {["NIR", "Lot", "Furnizor", "Kg NIR", "% recepție", "Kg în prod.", "Sortare kg", "% sortare", "Dif. vs recepție", "Tehnologic kg", "% tehn.", "Finit kg", "% finit", "Produse"].map((h) => (
                    <th key={h} className="px-2 py-2 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.receptionId} className="border-t align-top">
                    <td className="px-2 py-1.5 whitespace-nowrap">{fmtDay(r.receiptDay)}</td>
                    <td className="px-2 py-1.5">{r.lot || "—"}</td>
                    <td className="px-2 py-1.5">{r.supplier ?? "—"}{r.producer ? <div className="text-xs text-muted-foreground">{r.producer}</div> : null}</td>
                    <td className="px-2 py-1.5 text-right">{fmt(r.nirKg)}</td>
                    <td className="px-2 py-1.5 text-right">{r.receptionPct == null ? "—" : `${fmt(r.receptionPct)}%`}</td>
                    <td className="px-2 py-1.5 text-right">{fmt(r.mpKg)}</td>
                    <td className="px-2 py-1.5 text-right">{fmt(r.rebutKg)}</td>
                    <td className="px-2 py-1.5 text-right font-medium">{r.sortPct == null ? "—" : `${fmt(r.sortPct)}%`}</td>
                    <td className={`px-2 py-1.5 text-right whitespace-nowrap ${gapClass(r.gapPts)}`}>{gapText(r.gapPts)}</td>
                    <td className="px-2 py-1.5 text-right">{fmt(r.techKg)}</td>
                    <td className="px-2 py-1.5 text-right">{r.techPct == null ? "—" : `${fmt(r.techPct)}%`}</td>
                    <td className="px-2 py-1.5 text-right">{fmt(r.finalKg)}</td>
                    <td className="px-2 py-1.5 text-right">{r.finalPct == null ? "—" : `${fmt(r.finalPct)}%`}</td>
                    <td className="px-2 py-1.5 text-xs min-w-48">{r.products.length ? r.products.map((p) => `${p.name}: ${fmt(p.pieces, 0)}`).join(" · ") : <span className="text-muted-foreground">nelucrat încă</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default QualitySortingReport;
