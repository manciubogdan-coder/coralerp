// Department figures of the Argus dashboard that the overview does not hold: maintenance, tasks, raw-material stock age.
// Read-only, computed by fixed rules; each part reports its own error instead of a silent zero.
import { bucharestDay, endIso, fetchAll, startIso } from "./appData.ts";
import { stockAge, taskSummary } from "./dashboardExtrasRules.ts";

const num = (v: unknown) => Number(v ?? 0) || 0;
const r2 = (n: number) => Math.round(n * 100) / 100;
export async function dashboardExtras(c: { legacy: any; cloud: any }, from: string, to: string) {
  const s = startIso(from), e = endIso(to);
  const fail = (err: unknown) => ({ error: (err as Error).message });
  const [mentenanta, taskuri, stoc_mp] = await Promise.all([
    (async () => {
      const [rows, open, linii] = await Promise.all([
        fetchAll(c.legacy, "mentenanta_defectiuni", "id,linie_id,data_start,severitate,status,ore_oprire_efectiva", (q) => q.gte("data_start", s).lte("data_start", e).order("id")),
        fetchAll(c.legacy, "mentenanta_defectiuni", "id", (q) => q.neq("status", "rezolvata").order("id")),
        fetchAll(c.legacy, "productie_linii", "id,nume"),
      ]);
      const name = new Map(linii.map((l: any) => [l.id, l.nume]));
      const per = new Map<string, { linie: string; defectiuni: number; ore: number }>(), sev = new Map<string, number>();
      for (const r of rows) {
        const ln = name.get(r.linie_id) ?? "Necunoscută";
        const L = per.get(ln) ?? { linie: ln, defectiuni: 0, ore: 0 };
        L.defectiuni++; L.ore += num(r.ore_oprire_efectiva); per.set(ln, L);
        sev.set(r.severitate || "—", (sev.get(r.severitate || "—") ?? 0) + 1);
      }
      return {
        defectiuni: rows.length, nerezolvate: open.length,
        ore_oprire: r2(rows.reduce((a: number, r: any) => a + num(r.ore_oprire_efectiva), 0)),
        pe_linie: [...per.values()].map((l) => ({ ...l, ore: r2(l.ore) })).sort((a, b) => b.ore - a.ore || b.defectiuni - a.defectiuni),
        pe_severitate: [...sev.entries()].map(([severitate, n]) => ({ severitate, n })),
      };
    })().catch(fail),
    // tasks live in the operational database (column `deadline`), like the tasks page writes them
    fetchAll(c.legacy, "app_tasks", "id,status,deadline,department,completed_at", (q) => q.order("id"))
      .then((rows) => taskSummary(rows, new Date().toISOString(), s, e)).catch(fail),
    fetchAll(c.legacy, "inventory", "id,name,quantity,unit,receipt_date", (q) => q.gt("quantity", 0).order("id"))
      .then((rows) => stockAge(rows, bucharestDay())).catch(fail),
  ]);
  return { perioada: { de_la: from, pana_la: to }, mentenanta, taskuri, stoc_mp };
}
