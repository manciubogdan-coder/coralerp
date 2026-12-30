import { describe, it, expect } from "vitest";
import { mondayOf, weekDays, historyStartFor, reviewWeek, decisionsByDay, hasActivity } from "../../src/lib/achizitii/weekReview";
import { explainCell } from "../../src/lib/achizitii/weekExplain";
import { isDestructionDestination, type CheckRow, type OrderDecision } from "../../src/lib/achizitii/orderCheck";

const monday = "2026-12-14";
const row = (o: Partial<CheckRow> = {}): CheckRow => ({
  key: "r", name: "Spanac", unit: "kg", productId: "p1", snapshots: {}, received: {}, returned: {}, outbound: {},
  commitments: {}, orderedPerDate: {}, transferAvg: [], actualConsumption: {}, ...o,
});
// The four Mondays before the week consumed 100 kg each, the four Tuesdays 40 kg.
const history = { "2026-11-16": 100, "2026-11-23": 100, "2026-11-30": 100, "2026-12-07": 100, "2026-11-17": 40, "2026-11-24": 40, "2026-12-01": 40, "2026-12-08": 40 };

describe("week review", () => {
  it("finds the Monday of any day and reads four weeks before it", () => {
    expect(mondayOf("2026-12-20")).toBe(monday); // Sunday
    expect(mondayOf(monday)).toBe(monday);
    expect(weekDays(monday)[6]).toBe("2026-12-20");
    expect(historyStartFor(monday)).toBe("2026-11-16");
  });

  it("shows each day's real stock, receipt and consumption next to the estimate of that Monday", () => {
    const r = reviewWeek(row({
      snapshots: { [monday]: 200, "2026-12-15": 250 }, commitments: { [monday]: 150 }, received: { [monday]: 120 },
      outbound: { [monday]: 70 }, actualConsumption: { ...history, [monday]: 70, "2026-12-15": 40 },
    }), monday, "2026-12-21", 25);
    const [mon, tue] = r.days;
    expect(mon).toMatchObject({ opening: 200, closing: 250, ordered: 150, received: 120, estimated: 100, actual: 70, unexplained: 0 });
    expect(tue).toMatchObject({ opening: 250, closing: null, estimated: 40, actual: 40, unexplained: null });
    expect(r.totals).toMatchObject({ closedDays: 7, ordered: 150, received: 120, estimated: 140, actual: 110, receiptDiff: -30, consumptionDiff: -30 });
  });

  it("flags receipts and consumption only from the chosen threshold", () => {
    const r = (pct: number) => reviewWeek(row({ commitments: { [monday]: 150 }, received: { [monday]: 120 },
      actualConsumption: { ...history, [monday]: 70, "2026-12-15": 40 } }), monday, "2026-12-21", pct).totals.flags;
    expect(r(20)).toEqual(["receptie-minus", "consum-minus"]); // 30 of 150 = 20%, 30 of 140 = 21%
    expect(r(25)).toEqual([]);
    const over = reviewWeek(row({ actualConsumption: { ...history, [monday]: 180 } }), monday, "2026-12-21", 25).totals;
    expect(over.flags).toEqual(["consum-plus"]); // 180 against 140 estimated
    expect(Math.round(over.consumptionPct as number)).toBe(29);
  });

  it("never judges a running week on days that are not over", () => {
    const r = reviewWeek(row({ commitments: { [monday]: 100, "2026-12-16": 500 }, received: { [monday]: 100 },
      actualConsumption: { ...history, [monday]: 100 } }), monday, "2026-12-15", 25);
    expect(r.days.map((d) => d.state)).toEqual(["trecut", "azi", "viitor", "viitor", "viitor", "viitor", "viitor"]);
    expect(r.days[2]).toMatchObject({ ordered: 500, received: null, actual: null });
    expect(r.totals).toMatchObject({ closedDays: 1, ordered: 100, received: 100, estimated: 100, actual: 100, flags: [] });
  });

  it("shows the gross need from customer orders by day and on the closed-period total", () => {
    const r = reviewWeek(row({
      perDate: { [monday]: 500, "2026-12-15": 300, "2026-12-16": 900 },
      actualConsumption: { ...history, [monday]: 200, "2026-12-15": 300 },
    }), monday, "2026-12-16", 25);
    expect(r.days.slice(0, 3).map((d) => d.orderDemand)).toEqual([500, 300, 900]);
    expect(r.totals.orderDemand).toBe(800);
    expect(hasActivity(reviewWeek(row({ perDate: { [monday]: 500 } }), monday, "2026-12-21", 25))).toBe(true);
  });

  it("explains order demand separately from the quantity actually consumed", () => {
    const r = row({
      perDate: { [monday]: 500 }, actualConsumption: { ...history, [monday]: 200 },
      plannedSources: [{ day: monday, source: "Spanac 500 g", detail: "Lidl · 1.000 × 0,5 kg", quantity: 500 }],
    });
    const review = reviewWeek(r, monday, "2026-12-21", 25);
    const daily = explainCell(r, review, "order-demand", monday);
    expect(daily.lines[0]).toMatchObject({ label: expect.stringContaining("Lidl"), value: "500 kg" });
    expect(daily.lines.at(-1)).toMatchObject({ value: "500 kg", strong: true });
    const total = explainCell(r, review, "t-order-demand");
    expect(total.lines.find((l) => l.label === "Consum real − necesar din comenzi")?.value).toBe("−300 kg");
  });

  it("puts the launch snapshot on its delivery day and keeps a missing suggestion apart from zero", () => {
    const d = (o: Partial<OrderDecision>): OrderDecision => ({ id: "1", product_id: "p1", product_name: "Spanac", unit: "kg", supplier_name: null,
      delivery_date: monday, order_day: "2026-12-10", suggested_qty: 80, ordered_qty: 100, stock_now: 0, expected: [], source: "forecast", created_by: null, created_at: "", ...o });
    const map = decisionsByDay([d({}), d({ id: "2", suggested_qty: 20, ordered_qty: 50 }), d({ id: "3", delivery_date: "2026-12-15", suggested_qty: null, ordered_qty: 30 })]);
    const r = reviewWeek(row({ commitments: { [monday]: 150 } }), monday, "2026-12-21", 25, map);
    expect(r.days[0]).toMatchObject({ suggested: 100, launched: 150 });
    expect(r.days[1]).toMatchObject({ suggested: null, launched: 30 });
    expect(r.days[2]).toMatchObject({ suggested: null, launched: null });
    expect(r.totals.suggested).toBe(100);
  });

  it("leaves out products with nothing in the week", () => {
    expect(hasActivity(reviewWeek(row(), monday, "2026-12-21", 25))).toBe(false);
    expect(hasActivity(reviewWeek(row({ snapshots: { "2026-12-18": 5 } }), monday, "2026-12-21", 25))).toBe(true);
  });

  it("rebuilds what had to arrive from Monday morning only: estimate + 7-day reserve − Monday stock", () => {
    // 7 days before Monday: 100 (Mon 7 Dec) + 40 (Tue 8 Dec) = 140 → reserve 20 kg/day
    const base = { actualConsumption: { ...history, [monday]: 500 }, commitments: { [monday]: 90 } };
    const t = reviewWeek(row({ ...base, snapshots: { [monday]: 60 } }), monday, "2026-12-21", 25).totals;
    expect(t.need).toEqual({ value: 100, estimated: 140, buffer: 20, opening: 60 }); // real 500 that week is ignored
    expect(reviewWeek(row({ ...base, snapshots: { [monday]: 900 } }), monday, "2026-12-21", 25).totals.need?.value).toBe(0);
    expect(reviewWeek(row(base), monday, "2026-12-21", 25).totals).toMatchObject({ need: null, needWhy: expect.stringContaining("prima dimineață") });
    expect(reviewWeek(row({ ...base, snapshots: { [monday]: 60 } }), monday, "2026-12-21", 25, new Map(), true).totals.need).toBeNull();
  });

  it("accepts Thursday–Wednesday and matches estimates to the actual weekday", () => {
    const start = "2026-12-17";
    const r = row({ actualConsumption: { "2026-11-19": 80, "2026-11-26": 80, "2026-12-03": 80, "2026-12-10": 80,
      "2026-11-20": 20, "2026-11-27": 20, "2026-12-04": 20, "2026-12-11": 20 } });
    const review = reviewWeek(r, start, "2026-12-22", 25);
    expect(review.days.map(d => d.day)).toEqual(["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"]);
    expect(review.days.slice(0, 2).map(d => d.estimated)).toEqual([80, 20]);
    expect(review.totals.closedDays).toBe(5);
    expect(explainCell(r, review, "estimated", start).lines[4].value).toBe("80 kg");
  });

  it("does not report Rucola returns as 271 kg missing", () => {
    const day = "2026-12-15";
    const r = reviewWeek(row({ snapshots: { [day]: 3832.5, "2026-12-16": 4001.5 }, received: { [day]: 1468 },
      outbound: { [day]: 1299 }, stockOutbound: { [day]: 1570 }, returned: { [day]: 271 } }), monday, "2026-12-22", 25);
    expect(r.days[1]).toMatchObject({ unexplained: 0, stockOutbound: 1570, outbound: 1299, returned: 271 });
  });

  it("keeps an original issue on its day and a later return on its own day", () => {
    const r = reviewWeek(row({ snapshots: { [monday]: 200, "2026-12-15": 100, "2026-12-16": 130 },
      outbound: { [monday]: 70 }, stockOutbound: { [monday]: 100 }, returned: { "2026-12-15": 30 } }), monday, "2026-12-22", 25);
    expect(r.days.slice(0, 2).map(d => d.unexplained)).toEqual([0, 0]);
  });

  it("explains a figure with the parts that add up to it", () => {
    const r = row({ snapshots: { [monday]: 200, "2026-12-15": 230 }, received: { [monday]: 120 }, outbound: { [monday]: 80 }, actualConsumption: { ...history, [monday]: 70 } });
    const review = reviewWeek(r, monday, "2026-12-21", 25);
    const closing = explainCell(r, review, "closing", monday);
    expect(closing.lines.map((l) => l.value)).toEqual(["200 kg", "120 kg", "0 kg", "80 kg", "240 kg", "230 kg", "−10 kg"]);
    const est = explainCell(r, review, "estimated", monday);
    expect(est.lines).toHaveLength(5);
    expect(est.lines[4]).toMatchObject({ value: "100 kg", strong: true });
    expect(explainCell(r, review, "actual", monday).lines.find(l => l.label.includes("Alte ieșiri"))).toMatchObject({ value: "10 kg" });
    expect(explainCell(r, review, "t-suggested").lines[3]).toMatchObject({ value: "0 kg", strong: true });
  });
  it("shows destruction separately by day and closed-period total without inflating production consumption", () => {
    expect(isDestructionDestination(' Distrugere ')).toBe(true);
    expect(isDestructionDestination('Producție')).toBe(false);
    expect(isDestructionDestination(null)).toBe(false);
    const r = row({ outbound: { [monday]: 110, '2026-12-15': 90 }, destruction: { [monday]: 30, '2026-12-15': 90 },
      returned: { [monday]: 5 }, actualConsumption: { [monday]: 70 } });
    const review = reviewWeek(r, monday, '2026-12-15', 25);
    expect(review.totals).toMatchObject({ actual: 70, destruction: 30, otherOutbound: 10, returned: 5 });
    const daily = explainCell(r, review, 'actual', monday);
    expect(daily.lines.find(l => l.label.startsWith('Plecat spre Distrugere'))?.value).toBe('30 kg');
    expect(daily.lines.find(l => l.label.startsWith('Alte ieșiri'))?.value).toBe('10 kg');
    expect(explainCell(r, review, 't-actual').lines.find(l => l.label.startsWith('Total plecat spre Distrugere'))?.value).toBe('30 kg');
    expect(hasActivity(reviewWeek(row({ destruction: { [monday]: 10 }, outbound: { [monday]: 10 } }), monday, '2026-12-22', 25))).toBe(true);
  });
});
