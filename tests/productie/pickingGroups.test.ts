import { expect, test } from 'bun:test';
import { groupPickingRows } from '../../src/lib/productie/pickingGroups';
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