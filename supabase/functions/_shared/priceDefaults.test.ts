import { describe, expect, it } from "bun:test";
import { suggestedLabour, prefilledConfig } from "./priceDefaults.ts";
import { lineLabour } from "./priceConfig.ts";
import { DEFAULT_PRICE_RULES, setPriceRules } from "./priceRules.ts";
import type { SheetComponent } from "./priceSheet.ts";

describe("Valeriana labour", () => {
  it("includes direct labour and overhead for VALERIANA 500 MC", () => {
    setPriceRules(DEFAULT_PRICE_RULES);
    const labourLine = suggestedLabour("VALERIANA 500 MC", []);
    expect(labourLine).toBe("Multihead — Monoprodus");
    const cfg = prefilledConfig({ product: { unitsPerCase: 4 }, components: [], defaults: { labourLine: labourLine ?? undefined } });
    const labour = lineLabour(cfg);
    expect(labour?.direct).toBeCloseTo(0.212, 6);
    expect(labour?.overhead).toBeCloseTo(0.087, 6);
  });

  it("keeps explicit machine packaging ahead of the product fallback", () => {
    const film: SheetComponent = { id: 1, name: "FOLIE FLOWPACK", kind: "ambalaj", unit: "buc", qty: 1, price: 1, priceSource: "test", lossPct: 0 };
    expect(suggestedLabour("VALERIANA 500 MC", [film])).toBe("Flowpack");
    expect(suggestedLabour("VALERIANA 500 GASTRO", [])).toBe("Vracuri / Gastro");
  });
});