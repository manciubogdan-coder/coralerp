// Pure rules of the Argus dashboard extras (no reads): stock age buckets and the task summary.
const num = (v: unknown) => Number(v ?? 0) || 0;
const r2 = (n: number) => Math.round(n * 100) / 100;
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/Bucharest" });
export const STOCK_AGE_BUCKETS: Array<[string, number]> = [["0–3 zile", 3], ["4–7 zile", 7], ["8–14 zile", 14], ["peste 14 zile", Infinity]];

/** Kilograms in stock per age bucket; age counts Bucharest days since receipt. */
export function stockAge(lots: Array<{ name: string; quantity: unknown; unit?: string | null; receipt_date?: string | null }>, today: string) {
  const buckets = STOCK_AGE_BUCKETS.map(([interval]) => ({ interval, kg: 0, loturi: 0 }));
  const oldest = new Map<string, { produs: string; kg: number; zile: number }>();
  let other = 0, undated = 0;
  for (const l of lots) {
    const kg = num(l.quantity);
    if (kg <= 0) continue;
    if (!/^kg$/i.test((l.unit ?? "kg").trim() || "kg")) { other++; continue; }
    if (!l.receipt_date) { undated++; continue; }
    const age = Math.max(0, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${dayOf(l.receipt_date)}T12:00:00Z`)) / 864e5));
    const b = buckets[STOCK_AGE_BUCKETS.findIndex(([, max]) => age <= max)];
    b.kg += kg; b.loturi++;
    if (age > 7) {
      const o = oldest.get(l.name) ?? { produs: l.name, kg: 0, zile: 0 };
      o.kg += kg; o.zile = Math.max(o.zile, age); oldest.set(l.name, o);
    }
  }
  return {
    pe_vechime: buckets.map((b) => ({ ...b, kg: r2(b.kg) })),
    kg_peste_7: r2(buckets[2].kg + buckets[3].kg),
    produse_vechi: [...oldest.values()].map((o) => ({ ...o, kg: r2(o.kg) })).sort((a, b) => b.kg - a.kg).slice(0, 15),
    loturi_alte_unitati: other, loturi_fara_data: undated,
  };
}

export function taskSummary(tasks: any[], nowIso: string, s: string, e: string) {
  const dep = new Map<string, { departament: string; deschise: number; intarziate: number }>();
  let deschise = 0, intarziate = 0, finalizate = 0;
  for (const t of tasks) {
    if (t.status === "done") {
      const at = Date.parse(t.completed_at ?? "");
      if (at >= Date.parse(s) && at <= Date.parse(e)) finalizate++;
      continue;
    }
    const late = !!t.deadline && new Date(t.deadline).getTime() < new Date(nowIso).getTime();
    const k = t.department || "Fără departament";
    const D = dep.get(k) ?? { departament: k, deschise: 0, intarziate: 0 };
    D.deschise++; deschise++;
    if (late) { D.intarziate++; intarziate++; }
    dep.set(k, D);
  }
  return { deschise, intarziate, finalizate_in_perioada: finalizate, pe_departament: [...dep.values()].sort((a, b) => b.intarziate - a.intarziate || b.deschise - a.deschise) };
}
