import { describe, expect, it } from 'bun:test';
import { cashflowWeekLabel } from '../../src/lib/cashflowWeek';

const day = (iso: string) => Date.parse(iso) / 86400000;

describe('Anii săptămânilor din lista de mutare', () => {
  it('arată S52, S53, S1 cu anul corect și ambele date complete', () => {
    expect(cashflowWeekLabel(day('2026-12-21'))).toBe('S52 · 2026 (21.12.2026 – 27.12.2026)');
    expect(cashflowWeekLabel(day('2026-12-28'))).toBe('S53 · 2026 (28.12.2026 – 03.01.2027)');
    expect(cashflowWeekLabel(day('2027-01-04'))).toBe('S1 · 2027 (04.01.2027 – 10.01.2027)');
  });
  it('o săptămână care începe în decembrie poate aparține anului următor', () => {
    expect(cashflowWeekLabel(day('2024-12-30'))).toBe('S1 · 2025 (30.12.2024 – 05.01.2025)');
  });
});