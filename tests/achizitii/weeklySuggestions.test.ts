import { describe, expect, it } from 'vitest';
import { rowsWithSuggestedOrder } from '@/lib/achizitii/weeklySuggestions';

describe('weekly suggested-order filter', () => {
  const rows = [
    { key: 'folie', name: 'Folie' },
    { key: 'eticheta', name: 'Etichetă' },
    { key: 'ladita', name: 'Lădiță' },
  ];
  const plan = new Map<string, (number | null)[]>([
    ['folie', [120, 0]],
    ['eticheta', [0, 500]],
    ['ladita', [null, 0]],
  ]);

  it('keeps only products suggested in the selected week', () => {
    expect(rowsWithSuggestedOrder(rows, plan, 0).map((row) => row.key)).toEqual(['folie']);
    expect(rowsWithSuggestedOrder(rows, plan, 1).map((row) => row.key)).toEqual(['eticheta']);
  });

  it('does not treat zero or unknown suggestions as an order', () => {
    expect(rowsWithSuggestedOrder(rows, plan, 0)).not.toContain(rows[2]);
    expect(rowsWithSuggestedOrder(rows, plan, 1)).not.toContain(rows[2]);
  });
});
