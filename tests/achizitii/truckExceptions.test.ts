import { describe, expect, it } from 'vitest';
import { arrivalDayForOrders, arrivalFor, composeWeek, truckLines, truckProposalEdits } from '@/lib/achizitii/truckBuilder';
import type { RadarRow } from '@/lib/achizitii/truckRadar';

const today = '2026-12-03';
const row = (orderedPerDate: Record<string, number>): RadarRow => ({
  key: 'rucola', name: 'Rucola', productId: 'rucola', unit: 'kg',
  snapshots: { [today]: 0 }, received: {}, returned: {}, outbound: {}, commitments: {},
  orderedPerDate, transferAvg: Array(7).fill(0), actualConsumption: {}, buffer: 0,
});

describe('exceptional truck arrivals', () => {
  it('keeps a Sunday loading / Monday 07.12 delivery separate from Sunday', () => {
    const trucks = composeWeek([row({ '2026-12-06': 2200, '2026-12-07': 4400 })], today);
    expect(trucks.find((d) => d.day === '2026-12-06')?.ordered).toBe(10);
    expect(trucks.find((d) => d.day === '2026-12-07')?.ordered).toBe(20);
  });
  it('does not merge even one ordered pallet into the preceding day', () => {
    const monday = composeWeek([row({ '2026-12-07': 220 })], today).find((d) => d.day === '2026-12-07');
    expect(monday?.ordered).toBe(1);
    expect(monday?.mergedInto).toBeUndefined();
  });
  it('uses Monday for Tuesday needs only when that dated exception exists', () => {
    expect(arrivalFor('2026-12-08', arrivalDayForOrders([row({ '2026-12-07': 220 })]))).toBe('2026-12-07');
    expect(arrivalFor('2026-12-08', arrivalDayForOrders([row({})]))).toBe('2026-12-06');
    expect(composeWeek([row({})], today).some((d) => d.day === '2026-12-07')).toBe(false);
  });
  it('allows choosing Monday before a supplier order has been created', () => {
    expect(composeWeek([row({})], today, { extraArrivals: ['2026-12-07'] }).some((d) => d.day === '2026-12-07')).toBe(true);
  });

  it('initializes a chosen Monday with the Tuesday goods moved off Sunday', () => {
    const rucola: RadarRow = { ...row({}), transferAvg: [0, 2200, 0, 0, 0, 0, 0] };
    const sundayBefore = composeWeek([rucola], today).find((d) => d.day === '2026-12-06')!;
    expect(truckLines(sundayBefore.items).find((l) => l.key === 'rucola')?.toOrder).toBe(2200);

    const monday = composeWeek([rucola], today, { extraArrivals: ['2026-12-07'] }).find((d) => d.day === '2026-12-07')!;
    expect(truckProposalEdits(monday.items)).toEqual([
      { id: 'rucola-0', name: 'Rucola', kg: 2200, due: '2026-12-08' },
    ]);
    expect(truckProposalEdits(monday.items).reduce((sum, line) => sum + line.kg, 0)).toBe(2200);
  });
});