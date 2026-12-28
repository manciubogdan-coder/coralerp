import { describe, expect, it } from "vitest";
import { averageReferenceDays, weekdayAverages } from "./forecastProjectionRules";

describe("projection consumption average follows the Istoric period", () => {
  const today = "2026-12-28";
  it("Live uses the 4 weeks before today", () => {
    const days = averageReferenceDays("live", today, "2026-12-21", "2026-12-27");
    expect(days).toHaveLength(28);
    expect(days[0]).toBe("2026-11-30");
    expect(days[27]).toBe("2026-12-27");
  });
  it("Istoric 1 săpt. uses only the last 7 days, 4 săpt. the last 28", () => {
    expect(averageReferenceDays("istoric", today, "2026-12-21", "2026-12-27")).toHaveLength(7);
    expect(averageReferenceDays("istoric", today, "2026-11-30", "2026-12-27")).toHaveLength(28);
  });
  it("1 week and 4 weeks give different averages when consumption changed", () => {
    const used = { "2026-12-21": 400, "2026-12-14": 0, "2026-12-07": 0, "2026-11-30": 0 }; // Mondays
    const one = weekdayAverages(used, averageReferenceDays("istoric", today, "2026-12-21", "2026-12-27"));
    const four = weekdayAverages(used, averageReferenceDays("istoric", today, "2026-11-30", "2026-12-27"));
    expect(one[0]).toBe(400);
    expect(four[0]).toBe(100);
  });
  it("never counts today or later days", () => {
    expect(averageReferenceDays("istoric", today, "2026-12-25", "2027-01-05").at(-1)).toBe("2026-12-27");
    expect(averageReferenceDays("istoric", today, "2026-12-30", "2027-01-05")).toEqual(["2026-12-27"]);
  });
});
