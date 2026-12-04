import { describe, it, expect } from 'bun:test';
import { supplierHint } from '../../../src/lib/achizitii/supplierHints';

const list: any = { currency: 'EUR', items: [], suppliers: [{ name: 'Alphacom', aliases: [] }, { name: 'Magnani', aliases: [] }],
  periods: [
    { id: 'a', supplier: 'Alphacom', validFrom: '2026-10-01', validTo: '2026-12-31', items: [{ product: 'Rucola', category: '', price: 2 }] },
    { id: 'b', supplier: 'Magnani', validFrom: '2026-10-01', validTo: '2026-12-31', items: [{ product: 'Rucola', category: '', price: 1.6 }] },
  ] };
const line = (day: string, sup: string, peur: number, q = 10): any => ({ id: day, day, sup, art: 'RUCOLA', q, peur });

describe('supplierHint', () => {
  it('shows last invoiced price of the chosen supplier, its list price and the cheapest listed one', () => {
    const h = supplierHint(list, [line('2026-11-01', 'ALPHACOM SRL', 1.9), line('2026-11-20', 'ALPHACOM SRL', 2.1), line('2026-11-25', 'MAGNANI SPA', 1.5), line('2026-11-28', 'ALPHACOM SRL', 9, -5)], 'Rucola', 'Alphacom SRL', '2026-12-05');
    expect(h.lastPrice).toBe(2.1); expect(h.listPrice).toBe(2);
    expect(h.cheapest).toEqual({ supplier: 'Magnani', price: 1.6 }); expect(h.isCheapest).toBe(false);
  });
  it('marks the chosen supplier as cheapest when its list price is the lowest', () => {
    expect(supplierHint(list, [], 'Rucola', 'Magnani', '2026-12-05').isCheapest).toBe(true);
  });
  it('uses the latest expired list, marked as expired, when none is valid on the delivery day', () => {
    const h = supplierHint(list, [], 'Rucola', 'Magnani', '2027-01-05');
    expect(h.listExpired).toBe(true); expect(h.listPrice).toBe(1.6);
  });
  it('matches app names to list/invoice names with VRAC', () => {
    const l2: any = { ...list, periods: [{ ...list.periods[1], items: [{ product: 'SALVIE VRAC', category: '', price: 5 }] }] };
    const h = supplierHint(l2, [line('2026-11-20', 'MAGNANI SRL', 4.8)].map((x: any) => ({ ...x, art: 'SALVIE VRAC' })), 'Salvie', 'Magnani', '2026-11-25');
    expect(h.listPrice).toBe(5); expect(h.lastPrice).toBe(4.8);
  });
});

import { sameProduct as sp2 } from '../../../src/lib/achizitii/supplierHints.ts';
import { test as t2, expect as e2 } from 'bun:test';
t2('app names match list names with spelling variants', () => {
  e2(sp2('Radichio rosso', 'RADICCHIO ROSSO VRAC')).toBe(true);
  e2(sp2('Indivia riccia', 'INDIVIA RICIA VRAC')).toBe(true);
  e2(sp2('Bulls Blod', "BULL'S BLOOD VRAC")).toBe(true);
  e2(sp2('Spanac Mare', 'SPANAC VRAC')).toBe(true);
  e2(sp2('Rucola', 'SPANAC VRAC')).toBe(false);
});
