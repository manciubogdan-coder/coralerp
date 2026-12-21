import { describe, it, expect } from "vitest";
import { surplusAlerts, decisionContext, reviewDecisions, inputDigest, digestChanges, type CheckRow, type OrderDecision } from "../../src/lib/achizitii/orderCheck";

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

  it("reviews a past order: suggested 800, ordered 1300, consumption fell", () => {
    const decision: OrderDecision = {
      id: "d", product_id: "p1", product_name: "Spanac", unit: "kg", supplier_name: "X", delivery_date: "2026-12-10", order_day: "2026-12-07",
      suggested_qty: 800, ordered_qty: 1300, stock_now: 200, source: "forecast", created_by: null, created_at: "",
      expected: ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"].map((day) => ({ day, qty: 200 })),
    };
    const real = { "2026-12-10": 195, "2026-12-11": 195, "2026-12-12": 195, "2026-12-13": 195 };
    const [v] = reviewDecisions([decision], [row({ actualConsumption: real, commitments: { "2026-12-10": 1300 } })], today, 25);
    expect(v.expected).toBe(800);
    expect(v.actual).toBe(780);
    expect(v.neededNow).toBe(780);
    expect(v.balance).toBe(520);
    expect(v.verdict).toBe("prea-mult");
    expect(v.closed).toBe(true);
    expect(v.orderedNow).toBe(1300);
    // Consumption really grew to 1280: ordering above the suggestion was right.
    const grown = { "2026-12-10": 320, "2026-12-11": 320, "2026-12-12": 320, "2026-12-13": 320 };
    expect(reviewDecisions([decision], [row({ actualConsumption: grown })], today, 25)[0].verdict).toBe("bine");
    // Too old or product gone: no verdict instead of a guess.
    expect(reviewDecisions([decision], [], today, 25)[0].verdict).toBe("necunoscut");
    expect(reviewDecisions([{ ...decision, suggested_qty: null }], [row({ actualConsumption: real })], today, 25)[0].verdict).toBe("fara-sugestie");
  });

  it("names the inputs that changed between two reads of the same day", () => {
    const before = inputDigest([row({ orderedPerDate: { "2026-12-15": 300 } }), row({ key: "m", name: "Menta" })], today);
    expect(digestChanges(before, before)).toEqual([]);
    // A lot was received meanwhile and the order moved one day: only that product is listed, with both reasons.
    const after = inputDigest([row({ orderedPerDate: { "2026-12-16": 300 }, received: { [today]: 120 } }), row({ key: "m", name: "Menta" })], today);
    const changes = digestChanges(before, after);
    expect(changes).toHaveLength(1);
    expect(changes[0].changes).toEqual([
      { label: "recepționat azi", from: 0, to: 120 },
      { label: "zilele de livrare ale comenzilor", from: null, to: null },
    ]);
    // A missing opening stock is shown as missing, not as zero.
    expect(digestChanges(inputDigest([row({ snapshots: {} })], today), inputDigest([row()], today))[0].changes[0]).toEqual({ label: "stoc de început al zilei", from: null, to: 100 });
  });
});
