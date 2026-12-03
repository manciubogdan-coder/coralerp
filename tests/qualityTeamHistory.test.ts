import { describe, expect, it } from "bun:test";
import { summarizeTeamHistory } from "../supabase/functions/_shared/qualityVisionRules";

describe("istoricul defectelor echipei", () => {
  it("numără fiecare defect o dată pe lot și ordonează după frecvență", () => {
    const h = summarizeTeamHistory([
      { defects: ["Frunze rupte", "Marfă udă", "Frunze rupte"], observations: "prea udă", pct: "6" },
      { defects: ["Frunze rupte"], observations: "", pct: "10" },
      { defects: [], observations: null, pct: "" },
    ]);
    expect(h.lots).toBe(3);
    expect(h.lotsWithDefects).toBe(2);
    expect(h.defects).toEqual([{ name: "Frunze rupte", lots: 2 }, { name: "Marfă udă", lots: 1 }]);
    expect(h.averageLossPct).toBe(8);
  });
});
