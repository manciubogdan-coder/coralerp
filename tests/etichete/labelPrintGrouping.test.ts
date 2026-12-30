import { expect, test } from 'bun:test';
import { groupPrintOrdersByLabel, labelPartnerDisplayRows, labelPackagingDisplay, visibleLabelOrders } from '../../src/lib/labelPrintGrouping';
import { labelDisplayRows } from '../../supabase/functions/_shared/labelPrintRules';

test('groups the same label across partners without changing original marks or mixing units', () => {
  const base = { produs_id: 'p', produs_nume: 'Rucola', numar_comanda: '1', status: 'pending', data_productie: '2026-12-30', tiparita: false, eticheta: 'RUCOLA 100 G', unitate_masura: 'buc' };
  const rows = [
    { ...base, id: '1', magazin: 'LIDL ROMAN', cantitate: 100, tiparita: true },
    { ...base, id: '2', magazin: 'METRO', cantitate: 50 },
    { ...base, id: '3', magazin: 'METRO', cantitate: 2, unitate_masura: 'kg' },
    { ...base, id: '4', magazin: 'LIDL', cantitate: 20, eticheta: 'RUCOLA 200 G' },
    { ...base, id: '5', magazin: 'LIDL', cantitate: 10, eticheta: '' },
  ];
  const groups = groupPrintOrdersByLabel(rows);
  expect(groups.map(g => g.partner)).toEqual(['Etichetă neidentificată', 'RUCOLA 100 G', 'RUCOLA 200 G']);
  expect(groups[1].orders).toEqual(rows.slice(0, 3));
  expect(groups[1].orders[0]).toBe(rows[0]);
  expect(labelDisplayRows(groups[1].orders, true).map(r => r.quantity)).toEqual([150, 2]);
  expect(rows[0].tiparita).toBe(true);
  expect(rows[1].tiparita).toBe(false);
});

test('label view exposes the central partner and keeps its quantities and marks separate', () => {
  const base = { produs_id: 'p', produs_nume: 'Spanac', numar_comanda: '1', status: 'pending', data_productie: '2026-12-30', tiparita: false, eticheta: 'ETICHETE BAX', unitate_masura: 'buc' };
  const rows = [
    { ...base, id: '1:bax', comanda_id: '1', magazin: 'LIDL ROMAN', cantitate: 100 },
    { ...base, id: '2:bax', comanda_id: '2', magazin: 'METRO', cantitate: 50 },
    { ...base, id: '3:bax', comanda_id: '3', magazin: 'LIDL IERNUT', cantitate: 200 },
  ];
  const partners = labelPartnerDisplayRows(groupPrintOrdersByLabel(rows)[0].orders);
  expect(partners.map(([partner, orders]) => [partner, labelDisplayRows(orders, true)[0].quantity])).toEqual([['LIDL', 300], ['METRO RO', 50]]);
  expect(partners[0][1].map(row => row.comanda_id)).toEqual(['1', '3']);
});

test('case size and case count stay separate for modern and legacy packaging', () => {
  const base = { id: '1', magazin: 'SELGROS', produs_nume: 'Menta', numar_comanda: '1', status: 'pending', data_productie: '2026-12-31', tiparita: false, unitate_masura: 'buc', cantitate: 200 };
  expect(labelPackagingDisplay([{ ...base, baxare: '4' }])).toEqual({ sizes: [4], missingSize: false, cases: 50 });
  expect(labelPackagingDisplay([{ ...base, baxare: '50 BAX' }])).toEqual({ sizes: [], missingSize: true, cases: 50 });
  expect(labelPackagingDisplay([{ ...base, baxare: '50 BAX', tip_eticheta: 'bax', etichete_per_bucata: 0.25 }])).toEqual({ sizes: [4], missingSize: false, cases: 50 });
  expect(labelPackagingDisplay([{ ...base, cantitate: 201, baxare: '4' }, { ...base, id: '2', cantitate: 20, baxare: '6' }])).toEqual({ sizes: [4, 6], missingSize: false, cases: 55 });
  expect(labelPackagingDisplay([{ ...base, baxare: null }]).cases).toBeNull();
});

test('hide HoReCa excludes assigned groups without changing orders or print marks', () => {
  const base = { magazin: 'CLIENT', produs_nume: 'Menta', numar_comanda: '1', status: 'pending', data_productie: '2026-12-31', tiparita: true, cantitate: 20 };
  const rows = [{ ...base, id: '1', horeca_group: 'Mircea' }, { ...base, id: '2', horeca_group: 'Caterin' }, { ...base, id: '3', partener: 'HoReCa · Alt grup' }, { ...base, id: '4', partener: 'SELGROS', horeca_group: ' ' }];
  expect(visibleLabelOrders(rows, true)).toEqual([rows[3]]);
  expect(visibleLabelOrders(rows, false)).toBe(rows);
  expect(rows.every(row => row.tiparita)).toBe(true);
});