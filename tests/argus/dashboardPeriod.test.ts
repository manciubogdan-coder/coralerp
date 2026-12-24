import { describe, expect, it } from "bun:test";
import { dashboardPeriod, reportPeriodNote } from "../../src/lib/argusDashboardPeriod";

describe("Argus shared dashboard period", () => {
  it("defaults to the previous completed Bucharest day", () => {
    expect(dashboardPeriod("2026-12-24", "yesterday")).toEqual({ from: "2026-12-23", to: "2026-12-23" });
  });
  it("separates week to yesterday from live week including today", () => {
    expect(dashboardPeriod("2026-12-24", "week")).toEqual({ from: "2026-12-21", to: "2026-12-23" });
    expect(dashboardPeriod("2026-12-24", "week-live")).toEqual({ from: "2026-12-21", to: "2026-12-24" });
  });
  it("does not pretend Sunday is a completed day of the new week on Monday", () => {
    const p = dashboardPeriod("2026-12-21", "week");
    expect(p.from > p.to).toBe(true);
    expect(dashboardPeriod("2026-12-21", "week-live")).toEqual({ from: "2026-12-21", to: "2026-12-21" });
  });
  it("handles year boundaries and states the monthly accounting limitation", () => {
    expect(dashboardPeriod("2027-01-01", "week")).toEqual({ from: "2026-12-28", to: "2026-12-31" });
    expect(reportPeriodNote("ceo")).toContain("luni contabile întregi");
    expect(reportPeriodNote("productie-acum")).toContain("Situația actuală");
    expect(reportPeriodNote("capacitate")).toContain("viitoare");
  });
});