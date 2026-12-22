import { describe, it, expect } from "vitest";
import { surplusAlerts, decisionContext, type CheckRow } from "../../src/lib/achizitii/orderCheck";

const today = "2026-12-14"; // Monday
const row = (o: Partial<CheckRow> = {}): CheckRow => ({
  key: "r", name: "Spanac", unit: "kg", productId: "p1", snapshots: { [today]: 100 }, received: {}, returned: {}, outbound: {},
  commitments: {}, orderedPerDate: {}, transferAvg: [100, 100, 100, 100, 100, 100, 100], actualConsumption: {}, buffer: 0, ...o,
});
// Stock 100 covers Monday; Tuesday's truck must feed Tuesday..Thursday (3 × 100) and leave Friday's 100: 400 needed.
const orders = (first: number) => ({ "2026-12-15": first, "2026-12-18": 300 });

describe("order check", () => {
  it("flags the part of an order that today's consumption no longer needs", () => {
    const [a] = surplusAlerts(row({ orderedPerDate: orders(900), commitments: orders(900) }), today, { thresholdPct: 25, weekly: false });
    expect(a.day).toBe("2026-12-15");
    expect(a.coverTo).toBe("2026-12-17");
    expect(a.ordered).toBe(900);
    expect(a.needed).toBe(400);
    expect(a.surplus).toBe(500);
    expect(Math.round(a.pct)).toBe(56);
  });

  it("stays silent below the threshold and follows the chosen 20–30%", () => {
    const r = row({ orderedPerDate: orders(520), commitments: orders(520) }); // 120 of 520 = 23%
    expect(surplusAlerts(r, today, { thresholdPct: 25, weekly: false })).toHaveLength(0);
    expect(surplusAlerts(r, today, { thresholdPct: 20, weekly: false })).toHaveLength(1);
    expect(surplusAlerts(row({ orderedPerDate: orders(400), commitments: orders(400) }), today, { thresholdPct: 20, weekly: false })).toHaveLength(0);
  });

  it("does not blame the next order for surplus that came with the earlier one", () => {
    const list = surplusAlerts(row({ orderedPerDate: orders(900), commitments: orders(900) }), today, { thresholdPct: 25, weekly: false });
    expect(list.map((a) => a.day)).toEqual(["2026-12-15"]);
  });

  it("never flags a packaging order placed at the supplier minimum", () => {
    const o = { "2026-12-15": 50000 };
    const r = row({ orderedPerDate: o, commitments: o, minOrder: 50000 });
    expect(surplusAlerts(r, today, { thresholdPct: 25, weekly: true })).toHaveLength(0);
    expect(surplusAlerts({ ...r, minOrder: 1000 }, today, { thresholdPct: 25, weekly: true })).toHaveLength(1);
  });

  it("remembers stock and expected consumption at launch", () => {
    const c = decisionContext(row(), "2026-12-16", today, false);
    expect(c.stockNow).toBe(100);
    expect(c.expected[0]).toEqual({ day: today, qty: 100 });
    expect(c.expected[c.expected.length - 1].day).toBe("2026-12-23");
  });

});
