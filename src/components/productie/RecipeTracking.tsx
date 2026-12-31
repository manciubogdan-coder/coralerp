/** Rețetar follow-up: print ticks (Cloud, written through argus) and what the hall made (operator sessions). */
import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { supabaseCloud } from "@/integrations/supabase/cloudClient";
import { argusFetch } from "@/lib/argusApi";
import { Checkbox } from "@/components/ui/checkbox";
import type { BookProduct } from "@/lib/productie/recipeBook";
import {
  printItems, printKey, printState, productProgress,
  type LiveOrder, type PrintTick, type ProgressStatus,
} from "@/lib/productie/recipeProgress";

const nr = (n: number) => n.toLocaleString("ro-RO", { maximumFractionDigits: 2 });
const hour = (iso?: string | null) => iso ? new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "";
const stamp = (iso?: string | null) => iso ? new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "";

async function pages<T = any>(query: () => any): Promise<T[]> {
  const rows: T[] = [];
  while (true) {
    const { data, error } = await query().range(rows.length, rows.length + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

const ticksKey = (day: string) => ["retetar-printari", day];

/** Ticks of one production day, by product + store. */
export function usePrintTicks(day: string, enabled: boolean) {
  return useQuery({
    queryKey: ticksKey(day), enabled, refetchInterval: 60_000,
    queryFn: async () => {
      const rows = await pages<PrintTick>(() => supabaseCloud.from("productie_retetar_printari")
        .select("produs_id, magazin, bucati, printed_by, printed_at").eq("data_productie", day).order("id"));
      return new Map(rows.map(r => [printKey(r.produs_id, r.magazin), { ...r, bucati: Number(r.bucati) || 0 }]));
    },
  });
}

/** Tick (with the quantities now on the sheet) or untick the given rows. */
export function useSetPrinted(day: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ printed, products }: { printed: boolean; products: BookProduct[] }) =>
      argusFetch("retetar_print_set", {}, { day, printed, items: products.flatMap(printItems) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticksKey(day) }),
    onError: (e: Error) => toast.error(`Bifa nu a fost salvată: ${e.message}`),
  });
}

export type HallSession = { id: string; comanda_id: string; linie: string; nume_operator: string | null; ora_start: string | null; ora_sfarsit: string | null; cantitate_produsa: number | null; status: string };

/** Operator sessions of the given orders, with the line name. Key starts with 'work-sessions' so production realtime refreshes it. */
export function useHallSessions(day: string, orderIds: string[], enabled: boolean) {
  const ids = useMemo(() => [...new Set(orderIds)].sort(), [orderIds]);
  return useQuery({
    queryKey: ["work-sessions", "retetar", day, ids.join(",")], enabled: enabled && ids.length > 0, refetchInterval: 60_000,
    queryFn: async () => {
      const { data: lines, error } = await supabase.from("productie_linii").select("id, nume");
      if (error) throw error;
      const lineName = new Map((lines || []).map((l: any) => [l.id, l.nume]));
      const out = new Map<string, HallSession[]>();
      for (let i = 0; i < ids.length; i += 50) {
        const chunk = ids.slice(i, i + 50);
        const rows = await pages<any>(() => supabase.from("productie_sesiuni_lucru")
          .select("id, comanda_id, linie_id, nume_operator, ora_start, ora_sfarsit, cantitate_produsa, status").in("comanda_id", chunk).order("id"));
        rows.forEach(r => out.set(r.comanda_id, [...(out.get(r.comanda_id) || []), { ...r, linie: lineName.get(r.linie_id) || "fără linie" }]));
      }
      return out;
    },
  });
}

/** Row tick: printed and handed to the hall. A changed order after the tick stays visible until ticked again. */
export function PrintTickBox({ p, ticks, onSet, busy }: {
  p: BookProduct; ticks: Map<string, PrintTick> | undefined; onSet: (printed: boolean, products: BookProduct[]) => void; busy: boolean;
}) {
  if (!ticks) return <span className="text-[11px] text-muted-foreground">…</span>;
  const s = printState(p, ticks);
  return (
    <div className="flex flex-col items-center gap-1">
      <Checkbox aria-label={`Printat și dat în hală: ${p.produs}`} disabled={busy}
        checked={s.state === "printed" ? true : s.state === "changed" ? "indeterminate" : false}
        onCheckedChange={() => onSet(s.state !== "printed", [p])} />
      {s.state === "printed" && <span className="text-[10px] leading-tight text-muted-foreground text-center" title={s.last?.printed_by || undefined}>{stamp(s.last?.printed_at)}</span>}
      {s.state === "changed" && (
        <span className="text-[10px] leading-tight font-semibold text-destructive text-center" title="Comanda s-a schimbat după ce ai bifat. Bifează din nou după ce dai foaia nouă în hală.">
          printat {nr(s.printedBuc)}<br />{s.diff >= 0 ? `+${nr(s.diff)}` : `−${nr(-s.diff)}`} buc după
        </span>
      )}
    </div>
  );
}

const STATUS: Record<ProgressStatus, { label: string; cls: string }> = {
  gata: { label: "Făcut", cls: "bg-bio-primary/20 text-foreground" },
  in_lucru: { label: "În lucru", cls: "bg-primary/20 text-foreground" },
  partial: { label: "Parțial", cls: "bg-crm-warning/20 text-foreground" },
  neinceput: { label: "Neînceput", cls: "bg-muted text-muted-foreground" },
  inchis_lipsa: { label: "Închis cu lipsă", cls: "bg-destructive/15 text-destructive" },
};

/** What the hall made for one row, as recorded in the operator interface. */
export function ProgressCell({ p, byId, sessions }: {
  p: BookProduct; byId: Map<string, LiveOrder> | undefined; sessions: Map<string, HallSession[]> | undefined;
}) {
  if (!byId) return <span className="text-[11px] text-muted-foreground">Se citește…</span>;
  const ids = p.orderIds ?? [];
  const g = productProgress(ids, byId);
  if (g.necunoscute === ids.length) return <span className="text-[11px] text-muted-foreground">Fără date din hală</span>;
  const list = ids.flatMap(id => sessions?.get(id) || []).sort((a, b) => String(a.ora_start).localeCompare(String(b.ora_start)));
  const st = STATUS[g.status];
  return (
    <div className="min-w-[150px] space-y-0.5 text-xs">
      <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
      <div className="font-semibold tabular-nums">{nr(g.facut)} din {nr(g.comandat)} buc făcute</div>
      {g.dinAvans > 0 && <div className="text-muted-foreground tabular-nums">din care {nr(g.dinAvans)} din avans</div>}
      {g.dinRestoc > 0 && <div className="text-muted-foreground tabular-nums">+ {nr(g.dinRestoc)} din restoc</div>}
      {g.ramas > 0 && <div className={`tabular-nums ${g.status === "inchis_lipsa" ? "text-destructive font-semibold" : ""}`}>{g.status === "inchis_lipsa" ? "nefăcute" : "rămas"} {nr(g.ramas)} buc</div>}
      {g.necunoscute > 0 && <div className="text-muted-foreground">{g.necunoscute} comenzi fără date</div>}
      {list.length > 0 && (
        <details className="text-[11px] text-muted-foreground">
          <summary className="cursor-pointer">Cum s-a făcut ({list.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {list.map(s => (
              <li key={s.id}>{s.linie}{s.nume_operator ? ` · ${s.nume_operator}` : ""} · {hour(s.ora_start)}{s.ora_sfarsit ? `–${hour(s.ora_sfarsit)}` : " – în lucru"}{s.cantitate_produsa != null && s.status !== "activa" ? ` · ${nr(Number(s.cantitate_produsa))} buc` : ""}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
