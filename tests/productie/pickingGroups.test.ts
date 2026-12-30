import { expect, test } from 'bun:test';
import { fullPickingUpdates, groupPickingRows, pickingProductTotals } from '../../src/lib/productie/pickingGroups';
import { DEFAULT_HORECA_GROUPS } from '../../supabase/functions/_shared/horecaRules';

test('Picking separates Mircea and Caterin by configured customer, retaining the original rows', () => {
  const clients = [
    { nume_magazin: 'Client M', nickname: 'Mircea HoReCa' },
    { nume_magazin: 'Client C', nickname: 'Caterin' },
  ];
  const rows = [{ magazin: 'Client M', data: '2026-12-30' }, { magazin: 'Lidl' }, { magazin: 'Client C' }, { magazin: 'Client M', data: '2026-12-29' }];
  const groups = groupPickingRows(rows, clients, DEFAULT_HORECA_GROUPS);
  expect(groups.map(g => g.name)).toEqual(['Caterin', 'Mircea', 'Alți clienți']);
  expect(groups[1].rows).toEqual([rows[0], rows[3]]);
  expect(groups[1].rows[0]).toBe(rows[0]);
  expect(groups[2].rows).toEqual([rows[1]]);
});

test('HoReCa product totals sum customers, preserve original rows and separate products and units', () => {
  const rows = [
    { id: '1', produs_id: 'p', nume_produs: 'Spanac (111)', unitate_masura: 'kg', cantitate_comandata: 12, cantitate_numarata: 10, gata_productie: true },
    { id: '2', produs_id: 'p', nume_produs: 'Spanac (112)', unitate_masura: 'kg', cantitate_comandata: 8, cantitate_numarata: 0, gata_productie: false },
    { id: '3', produs_id: 'p', nume_produs: 'Spanac', unitate_masura: 'buc', cantitate_comandata: 3 },
    { id: '4', produs_id: 'p2', nume_produs: 'Spanac 500 g', unitate_masura: 'buc', cantitate_comandata: 7 },
  ];
  const totals = pickingProductTotals(rows);
  expect(totals).toHaveLength(3);
  const kg = totals.find(t => t.unit === 'kg')!;
  expect([kg.name, kg.requested, kg.counted, kg.ready]).toEqual(['Spanac', 20, 10, false]);
  expect(kg.rows).toEqual(rows.slice(0, 2));
  expect(kg.rows[0]).toBe(rows[0]);
});

test('full group count retains each customer quantity and never overwrites a recorded shortage', () => {
  const rows = [
    { id: 'a', sesiune_lucru_id: 'order-a', produs_id: 'p', cantitate_comandata: 12, status: 'asteptare', gata_productie: true },
    { id: 'b', sesiune_lucru_id: 'order-b', produs_id: 'p', cantitate_comandata: 8, status: 'asteptare', gata_productie: true },
    { id: 'c', sesiune_lucru_id: 'order-c', produs_id: 'p', cantitate_comandata: 5, status: 'lipsa_partiala', cantitate_numarata: 3, cantitate_lipsa: 2 },
  ];
  expect(fullPickingUpdates(rows).map(r => [r.id, r.comanda_id, r.cantitate_numarata, r.cantitate_lipsa])).toEqual([
    ['a', 'order-a', 12, 0], ['b', 'order-b', 8, 0],
  ]);
  expect(() => fullPickingUpdates([{ ...rows[0], gata_productie: false }])).toThrow();
});

test('Picking respects delivery points, ambiguous clients, and renamed configurable groups', () => {
  const definitions = [{ id: 'm', name: 'Echipa Mircea', aliases: ['Mircea'] }];
  const clients = [
    { nume_magazin: 'Client', punct_livrare: 'A', nickname: 'Mircea' },
    { nume_magazin: 'Client', punct_livrare: 'B', nickname: '' },
  ];
  const rows = [{ magazin: 'Client', punct_livrare: 'A' }, { magazin: 'Client', punct_livrare: 'B' }, { magazin: 'Client', punct_livrare: 'C' }];
  expect(groupPickingRows(rows, clients, definitions).map(g => [g.name, g.rows])).toEqual([
    ['Echipa Mircea', [rows[0]]], ['Alți clienți', [rows[1], rows[2]]],
  ]);
});