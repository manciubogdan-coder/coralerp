import { expect, test } from 'bun:test';
import { groupLabelOrders, isLabelPrintOrder, labelPrintSummary } from '../../supabase/functions/_shared/labelPrintRules';

test('only positive customer order lines enter the label printing list', () => {
  expect(isLabelPrintOrder({ cantitate: 10, magazin: 'LIDL ROMAN', tip_comanda: null })).toBe(true);
  expect(isLabelPrintOrder({ cantitate: 0, magazin: 'LIDL ROMAN' })).toBe(false);
  expect(isLabelPrintOrder({ cantitate: 10, magazin: 'PRODUCTIE_AVANS' })).toBe(false);
  expect(isLabelPrintOrder({ cantitate: 10, magazin: 'LIDL ROMAN', tip_comanda: 'REAMBALARE' })).toBe(false);
});

test('orders stay on separate rows and are grouped by store and nonstandard delivery point', () => {
  const rows = [
    { id: '1', magazin: 'LIDL ROMAN', punct_livrare: 'Standard', numar_comanda: '111030', produs_nume: 'Spanac' },
    { id: '2', magazin: 'LIDL ROMAN', punct_livrare: 'Standard', numar_comanda: '111030', produs_nume: 'Spanac' },
    { id: '3', magazin: 'LIDL ROMAN', punct_livrare: 'Depozit', numar_comanda: '111031', produs_nume: 'Rucola' },
    { id: '4', magazin: 'ABA TURISM', punct_livrare: 'Standard', numar_comanda: '111171', produs_nume: 'Spanac' },
  ];
  const groups = groupLabelOrders(rows);
  expect(groups.map(group => [group.store, group.orders.length])).toEqual([
    ['ABA TURISM', 1], ['LIDL ROMAN', 2], ['LIDL ROMAN · Depozit', 1],
  ]);
  expect(groups[1].orders.map(order => order.id)).toEqual(['1', '2']);
});

test('printed progress counts every row and never loses unprinted rows', () => {
  expect(labelPrintSummary([{ tiparita: true }, { tiparita: false }, { tiparita: true }])).toEqual({ total: 3, printed: 2, remaining: 1 });
});
