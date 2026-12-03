import { describe, expect, it } from 'vitest';
import { palletQuantityFor, palletsFor, summarizePallets } from '@/lib/forecastGroups';
import { composeWeek, truckLines } from '@/lib/achizitii/truckBuilder';
import { buildPurchaseOrderSheet } from '@/lib/purchaseOrderExport';
import { truckSheet } from '@/lib/achizitii/truckExport';
import type { RadarRow } from '@/lib/achizitii/truckRadar';

describe('Bio Baby Spanac purchasing pallets', () => {
  it('counts 1000 pieces as one pallet for purchasing and Senior product names', () => {
    for (const name of ['Bio Baby Spanac', 'BABY SPANAC BIO 100 GR', 'Spanac bio']) {
      for (const unit of ['Buc', 'BUC', 'bucăți', 'pcs']) {
        expect(palletQuantityFor(name, unit)).toBe(1000);
        expect(palletsFor(name, 1000, unit)).toBe(1);
        expect(palletsFor(name, 2500, unit)).toBe(2.5);
      }
    }
    expect(palletsFor('Baby Spanac', 1000, 'Buc')).toBeNull();
    expect(palletsFor('Etichete', 1000, 'Buc')).toBeNull();
    expect(palletsFor('Rucola', 220, 'kg')).toBe(1);
  });

  it('adds piece pallets to kg pallets without counting pieces as kg', () => {
    const total = summarizePallets([
      { name: 'Spanac bio', unit: 'Buc', qty: 2500 },
      { name: 'Iceberg', unit: 'kg', qty: 400 },
    ]);
    expect(total.pallets).toBe(3.5);
    expect(total.wholePallets).toBe(4);
    expect(total.kg).toBe(400);
    expect(total.pieces).toBe(2500);
    expect(total.byPieces).toEqual([{ perPalletPieces: 1000, pieces: 2500, pallets: 2.5 }]);
  });

  it('includes both ordered and suggested Bio spinach in truck totals with piece units', () => {
    const today = '2026-12-03';
    const row: RadarRow = {
      key: 'bio', productId: 'bio', name: 'Spanac bio', unit: 'Buc',
      snapshots: { [today]: 0 }, received: {}, returned: {}, outbound: {}, commitments: {},
      orderedPerDate: { [today]: 1000 }, actualConsumption: {}, buffer: 0, transferAvg: Array(7).fill(1000),
    };
    const days = composeWeek([row], today);
    const items = days.flatMap((d) => d.items);
    expect(items.filter((i) => i.ordered).reduce((s, i) => s + i.kg / i.per, 0)).toBe(1);
    expect(items.filter((i) => !i.ordered).length).toBeGreaterThan(0);
    expect(items.every((i) => i.per === 1000 && i.unit === 'Buc')).toBe(true);
    const lines = truckLines(items);
    expect(lines[0]?.unit).toBe('Buc');
    expect(lines[0]?.ordered).toBe(1000);
    expect(days.reduce((s, d) => s + d.pallets, 0)).toBeCloseTo(items.reduce((s, i) => s + i.kg / 1000, 0));
  });

  it('exports 1000 pieces as one numeric pallet in supplier orders and trucks', () => {
    const { ws } = buildPurchaseOrderSheet({ supplier_name: 'Test', items: [
      { product_code: 'BIO', product_name: 'Spanac bio', quantity: 1000, unit: 'Buc', expected_delivery_date: null },
    ] });
    const productCell = Object.keys(ws).find((k) => !k.startsWith('!') && ws[k].v === 'Spanac bio');
    expect(productCell).toBeDefined();
    if (!productCell) throw new Error('Missing product row');
    const row = productCell.slice(1);
    expect(ws[`D${row}`].v).toBe(1000);
    expect(ws[`E${row}`].v).toBe('Buc');
    expect(ws[`F${row}`].v).toBe(1);
    expect(ws[`F${row}`].t).toBe('n');
    const truck = truckSheet({ day: '2026-12-03', deadline: '2026-12-01', covers: 'Vi', noNorm: [], edited: false,
      lines: [{ key: 'bio', name: 'Spanac bio', unit: 'Buc', sturdy: false, per: 1000, ordered: 1000, toOrder: 500, dues: [], from: [] }] });
    expect(truck.H5.v).toBe(1.5);
    expect(truck.I5.v).toBe('Buc');
    expect(truck.G5.v).toBe(1000);
  });
});