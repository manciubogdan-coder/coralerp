import { expect, test } from 'bun:test';
import { groupPrintOrdersByLabel, labelPartnerDisplayRows } from '../../src/lib/labelPrintGrouping';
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