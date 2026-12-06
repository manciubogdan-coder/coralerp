import { expect, test } from 'bun:test';
import { consumptionQuantities, type ConsumptionOrder } from '../../src/lib/productie/consumptionQuantities';

const order = (id: string, cantitate: number, advance = false, day = '2026-12-06'): ConsumptionOrder => ({
  id, cantitate, produs_id: id, magazin: advance ? 'PRODUCTIE_AVANS' : 'CLIENT',
  data_productie: day, created_at: advance ? '2026-12-05T08:00:00Z' : '2026-12-05T09:00:00Z',
  status: 'assigned', productie_produse: { nume: 'Rucola 100 g' },
});
const calculate = (rows: ConsumptionOrder[], made = new Map<string, number>(), auto = new Set<string>()) =>
  consumptionQuantities(rows, made, new Map(), auto, new Map());

test('402 advance pieces cover 432 firm pieces: 402 consumed and only 30 still needed, not 834', () => {
  const result = calculate([order('advance', 402, true), order('firm', 432)], new Map([['advance', 402]]));
  expect(result.get('advance')).toMatchObject({ consumed: 402, pending: 0 });
  expect(result.get('firm')).toMatchObject({ consumed: 0, pending: 30 });
  expect([...result.values()].reduce((s, r) => s + r.total, 0)).toBe(432);
});
test('unproduced automatic plan is replaced by same-day firm demand', () => {
  const result = calculate([order('advance', 600, true), order('firm', 432)], new Map(), new Set(['advance']));
  expect(result.get('advance')?.pending).toBe(168);
  expect([...result.values()].reduce((s, r) => s + r.pending, 0)).toBe(600);
});
test('today’s advance never reduces tomorrow’s requirement in a multi-day report', () => {
  const result = calculate([order('advance', 402, true), order('firm', 432, false, '2026-12-07')], new Map([['advance', 402]]));
  expect(result.get('firm')?.pending).toBe(432);
});
test('a deliberate unproduced manual advance remains additional to earlier firms', () => {
  const firm = { ...order('firm', 432), created_at: '2026-12-05T07:00:00Z' };
  expect(calculate([order('advance', 600, true), firm]).get('advance')?.pending).toBe(600);
});
test('partial production is consumed, not counted again as pending', () => {
  const row = { ...order('firm', 432), cantitate_din_restock: 100, status: 'partial' };
  expect(calculate([row], new Map([['firm', 200]])).get('firm')).toMatchObject({ consumed: 200, pending: 132, total: 332 });
});
test('completed restock-only order adds no recipe consumption', () => {
  expect(calculate([{ ...order('firm', 432), status: 'completed', cantitate_din_restock: 432 }]).get('firm')?.total).toBe(0);
});
test('packaging groups match retailer variants without mutating saved orders', () => {
  const rows = [order('advance', 402, true), { ...order('firm', 432), productie_produse: { nume: 'Rucola 100 MC' } }];
  const result = consumptionQuantities(rows, new Map([['advance', 402]]), new Map([['advance', 'Rucola100'], ['firm', 'Rucola100']]), new Set(), new Map());
  expect(result.get('firm')?.pending).toBe(30);
  expect(rows[0].cantitate).toBe(402);
});
test('manual cut is applied only once after compensation', () => {
  const result = consumptionQuantities([order('firm', 432)], new Map([['firm', 200]]), new Map(), new Set(), new Map([['firm', { cantitate_taiata: 32 }]]));
  expect(result.get('firm')).toMatchObject({ consumed: 200, pending: 200, total: 400, cut: 32 });
});
test('zero accepted demand preserves physical consumption but creates no pending work', () => {
  expect(calculate([order('firm', 0)], new Map([['firm', 200]])).get('firm')).toMatchObject({ consumed: 200, pending: 0 });
});