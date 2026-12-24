import { describe, expect, it } from "bun:test";
import { briefBaseline, morningBrief } from "../../supabase/functions/_shared/morningBrief";
import { mergedHours } from "../../supabase/functions/_shared/sessionTime";
import { stockAge, taskSummary } from "../../supabase/functions/_shared/dashboardExtrasRules";

const day = (over: any = {}) => ({
  productie: { cantitate_produsa: 10000, productivitate_buc_ora_om: 50, rebut_kg: 100, pe_linie: [], ...over.productie },
  rebut: { pe_motiv: [{ motiv: "Frunze rupte", kg: 60 }] },
  calitate: { receptii_verificate: 0, ...over.calitate },
  depozite: { materii_prime: { receptii: 3 }, ambalaje: { receptii: 1 }, etichete: { receptii: 0 }, transferuri: { numar: 5, pe_destinatie: [], ...over.transferuri } },
  anomalii: { redeschideri_comenzi: 0, stergeri: 0, modificari_receptii_dupa_salvare: 0, corectii_stoc: 0, sesiuni_suspecte: [], pe_persoana: [], ...over.anomalii },
  oameni: { utilizatori_activi: 12, ore_totale: 40, inactivi: [] },
});
const base = { zile: 5, cantitate: 50000, rebut_kg: 500, productivitate: 50 };
const tone = (points: any[], zona: string) => points.filter((p) => p.zona === zona).map((p) => p.ton);

describe("morning brief rules", () => {
  it("compares yesterday with the average worked day, not with calendar days", () => {
    expect(briefBaseline({ productie: { cantitate_produsa: 50000, rebut_kg: 500, productivitate_buc_ora_om: 50, zilnic: [{ zi: "a", cantitate: 30000 }, { zi: "b", cantitate: 0 }, { zi: "c", cantitate: 20000 }] } }).zile).toBe(2);
    expect(tone(morningBrief(day(), base), "Producție")[0]).toBe("info");
    expect(tone(morningBrief(day({ productie: { cantitate_produsa: 7000 } }), base), "Producție")[0]).toBe("rau");
    expect(tone(morningBrief(day({ productie: { cantitate_produsa: 8800 } }), base), "Producție")[0]).toBe("atentie");
    expect(tone(morningBrief(day({ productie: { cantitate_produsa: 11500 } }), base), "Producție")[0]).toBe("bine");
  });

  it("names lines under 85% of their norm and ignores lines without a norm or under one hour", () => {
    const points = morningBrief(day({ productie: { pe_linie: [
      { linie: "Giostra", ore: 6, norma_ora: 1000, procent_norma: 62 },
      { linie: "Vracuri", ore: 6, norma_ora: 500, procent_norma: 95 },
      { linie: "Scurtă", ore: 0.5, norma_ora: 500, procent_norma: 20 },
      { linie: "Fără normă", ore: 6, norma_ora: null, procent_norma: null },
    ] } }), base);
    const line = points.find((p) => p.text.includes("sub 85%"))!;
    expect(line.ton).toBe("rau");
    expect(line.text).toContain("Giostra (62%)");
    expect(line.text).not.toContain("Scurtă");
    expect(line.text.startsWith("1 linie")).toBe(true);
  });

  it("marks reception loss from 5% as a problem and below it as something to watch", () => {
    const q = (pct: number) => ({ calitate: { receptii_verificate: 4, receptii_cu_probleme: 1, procent_pierdere: pct, kg_pierdere_calitativa: 20, probleme: [{ pierdere_procent: pct }], pe_furnizor: [{ furnizor: "Alfa", kg_pierdute: 20 }] } });
    expect(tone(morningBrief(day(q(5)), base), "Calitate recepție")).toEqual(["atentie", "rau"]);
    expect(tone(morningBrief(day(q(4.9)), base), "Calitate recepție")).toEqual(["atentie"]);
  });

  it("shows goods sent to destruction and unreadable parts instead of hiding them", () => {
    const points = morningBrief(day({ transferuri: { pe_destinatie: [{ destinatie: "Producție", cantitate: 900 }, { destinatie: "Distrugere", cantitate: 42.5 }] } }), base,
      { mentenanta: { error: "permission denied" }, taskuri: { deschise: 7, intarziate: 2, pe_departament: [{ departament: "Calitate", deschise: 3, intarziate: 2 }] } });
    expect(points.find((p) => p.text.includes("distrugere"))!.text).toContain("42,5");
    expect(points.find((p) => p.zona === "Mentenanță")!.text).toContain("permission denied");
    expect(points.find((p) => p.zona === "Acum · Taskuri")!.ton).toBe("atentie");
  });

  it("compares a period by worked-day averages and labels current-state figures separately", () => {
    const points = morningBrief(day({ productie: { cantitate_produsa: 30000, rebut_kg: 300, zilnic: [
      { cantitate: 10000 }, { cantitate: 0 }, { cantitate: 10000 }, { cantitate: 10000 },
    ] } }), base, { stoc_mp: { kg_peste_7: 40 }, taskuri: { deschise: 4, intarziate: 2, finalizate_in_perioada: 3, pe_departament: [] }, mentenanta: { defectiuni: 0, nerezolvate: 2 } },
    { from: "2026-12-21", to: "2026-12-23", today: "2026-12-24" });
    expect(tone(points, "Producție")[0]).toBe("info");
    expect(tone(points, "Rebut")[0]).toBe("info");
    expect(points[0].text).toContain("în 3 zile lucrate");
    expect(points.some(p => /ieri/i.test(p.text))).toBe(false);
    expect(points.find(p => p.zona === "Acum · Stoc")!.text).toContain("40 kg");
    expect(points.find(p => p.zona === "Taskuri")!.text).toContain("3 taskuri finalizate în perioada aleasă");
    expect(points.find(p => p.zona === "Acum · Mentenanță")!.text).toContain("2 defecțiuni");
  });
});

describe("dashboard extras", () => {
  it("counts overlapping sessions of a line once", () => {
    const h = 3.6e6;
    expect(mergedHours([[0, 2 * h], [1 * h, 3 * h], [5 * h, 6 * h], [5 * h, 5 * h]])).toBe(4);
  });

  it("puts stock kilograms in age buckets by days since receipt", () => {
    const r = stockAge([
      { name: "Rucola", quantity: 100, unit: "kg", receipt_date: "2026-12-23" },
      { name: "Rucola", quantity: 40, unit: "kg", receipt_date: "2026-12-14" },
      { name: "Iceberg", quantity: 10, unit: "kg", receipt_date: "2026-12-01" },
      { name: "Caserole", quantity: 500, unit: "buc", receipt_date: "2026-12-01" },
      { name: "Gol", quantity: 0, unit: "kg", receipt_date: "2026-12-01" },
    ], "2026-12-24");
    expect(r.pe_vechime.map((b) => b.kg)).toEqual([100, 0, 40, 10]);
    expect(r.kg_peste_7).toBe(50);
    expect(r.loturi_alte_unitati).toBe(1);
    expect(r.produse_vechi[0]).toEqual({ produs: "Rucola", kg: 40, zile: 10 });
  });

  it("counts open and overdue tasks, and finished ones only inside the period", () => {
    const r = taskSummary([
      { status: "todo", deadline: "2026-12-20T10:00:00Z", department: "Calitate" },
      { status: "in_progress", deadline: "2026-12-30T10:00:00Z", department: "Calitate" },
      { status: "todo", deadline: null, department: null },
      { status: "done", completed_at: "2026-12-23T08:00:00+00:00" },
      { status: "done", completed_at: "2026-12-01T08:00:00+00:00" },
    ], "2026-12-24T06:00:00Z", "2026-12-23T00:00:00+02:00", "2026-12-23T23:59:59.999+02:00");
    expect(r).toMatchObject({ deschise: 3, intarziate: 1, finalizate_in_perioada: 1 });
    expect(r.pe_departament[0]).toEqual({ departament: "Calitate", deschise: 2, intarziate: 1 });
  });
});
