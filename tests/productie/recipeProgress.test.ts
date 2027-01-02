import { expect, test } from 'bun:test';
import { buildRecipeBook, scaleBook, type MixedRecipe } from '../../src/lib/productie/recipeBook';
import { advanceSupplements, printKey, printState, productProgress, type LiveOrder, type PrintTick } from '../../src/lib/productie/recipeProgress';
import { validPrintChange, validPrintDay } from '../../supabase/functions/_shared/retetarPrintRules';

const lupino: MixedRecipe = { produsId: 'lupino', produs: 'Lupino 200 g LIDL', ingredients: [{ nume: 'Morcovi', kgPerBuc: 0.04 }, { nume: 'Varza', kgPerBuc: 0.16 }] };
const day = '2026-12-31';
const adv = (id: string, qty: number, created: string, auto = false): LiveOrder => ({ id, produs_id: 'lupino', magazin: 'PRODUCTIE_AVANS', tip_comanda: 'PRODUCTIE_AVANS', cantitate: qty, created_at: created, data_productie: day, avans_automat: auto, cheie_avans: 'grp:lupino' });
const firm = (id: string, qty: number, created: string, extra: Partial<LiveOrder> = {}): LiveOrder => ({ id, produs_id: 'lupino', magazin: 'LIDL DISCOUNT SRL - ROMAN', cantitate: qty, created_at: created, data_productie: day, cheie_avans: 'grp:lupino', ...extra });

test('advance 1000, then a firm order of 1300: only 300 pieces are the supplement', () => {
  const r = advanceSupplements([adv('a', 1000, `${day}T05:00:00Z`), firm('f', 1300, `${day}T09:00:00Z`)]);
  expect([...r.byOrder]).toEqual([['f', 300]]);
  expect(r.rows).toEqual([{ key: 'grp:lupino', avans: 1000, ferm: 1300, supliment: 300 }]);
});

test('firm orders are covered in arrival order; the later one carries the supplement', () => {
  const r = advanceSupplements([adv('a', 1000, `${day}T05:00:00Z`), firm('f1', 800, `${day}T08:00:00Z`), firm('f2', 500, `${day}T10:00:00Z`)]);
  expect([...r.byOrder]).toEqual([['f2', 300]]);
});

test('firm orders within the advance, or with no advance, give no supplement', () => {
  expect(advanceSupplements([adv('a', 1000, `${day}T05:00:00Z`), firm('f', 900, `${day}T09:00:00Z`)]).byOrder.size).toBe(0);
  expect(advanceSupplements([firm('f', 900, `${day}T09:00:00Z`)]).byOrder.size).toBe(0);
});

test('a manual advance added after the firm order is extra production, not a base for a supplement; an automatic one is', () => {
  const orders = (auto: boolean) => [firm('f', 1300, `${day}T04:00:00Z`), adv('a', 1000, `${day}T05:00:00Z`, auto)];
  expect(advanceSupplements(orders(false)).byOrder.size).toBe(0);
  expect([...advanceSupplements(orders(true)).byOrder]).toEqual([['f', 300]]);
});

test('the reduced advance shown by the projection still counts with its original quantity', () => {
  const a = { ...adv('a', 0, `${day}T05:00:00Z`), cantitate_initiala_avans: 1000 };
  expect([...advanceSupplements([a, firm('f', 1300, `${day}T09:00:00Z`)]).byOrder]).toEqual([['f', 300]]);
});

test('supplement sheet keeps the recipe and multiplies only the supplement pieces', () => {
  const book = buildRecipeBook([{ id: 'f', magazin: 'LIDL DISCOUNT SRL - ROMAN', produs_id: 'lupino', cantitate: 1300 }], [lupino], [{ name: 'Varza', pt_percent: 25 }], () => 'LIDL');
  expect(book[0].products[0].orderIds).toEqual(['f']);
  const sup = scaleBook(book, () => [{ store: 'LIDL DISCOUNT SRL - ROMAN', bucati: 300 }]);
  expect(sup[0].bucati).toBe(300);
  expect(sup[0].products[0].ingredients.map(i => [i.netKg, i.brutKg])).toEqual([[12, 12], [48, 60]]);
  expect(sup[0].brutKg).toBe(72);
  expect(scaleBook(book, () => [])).toEqual([]);
});

test('hall progress: produced, from advance, from restock and what is left', () => {
  const byId = new Map<string, LiveOrder>([
    ['f1', firm('f1', 800, '', { status: 'completed', cantitate_reala_produsa: 800, cantitate_din_avans: 500 })],
    ['f2', firm('f2', 500, '', { status: 'in_progress', cantitate_reala_produsa: 100, cantitate_din_restock: 50 })],
  ]);
  expect(productProgress(['f1', 'f2'], byId)).toEqual({ comandat: 1300, facut: 900, dinAvans: 500, dinRestoc: 50, ramas: 350, status: 'in_lucru', necunoscute: 0 });
  expect(productProgress(['f1'], byId).status).toBe('gata');
  expect(productProgress(['x'], byId).necunoscute).toBe(1);
  const closed = new Map([['c', firm('c', 100, '', { status: 'completed', cantitate_reala_produsa: 60 })]]);
  expect(productProgress(['c'], closed)).toMatchObject({ ramas: 40, status: 'inchis_lipsa' });
});

test('print tick holds per store and shows when the order changed after printing', () => {
  const book = (qty: number) => buildRecipeBook([{ magazin: 'LIDL DISCOUNT SRL - ROMAN', produs_id: 'lupino', cantitate: qty }], [lupino], [], () => 'LIDL')[0].products[0];
  const ticks = new Map<string, PrintTick>();
  expect(printState(book(1000), ticks).state).toBe('none');
  ticks.set(printKey('lupino', 'LIDL DISCOUNT SRL - ROMAN'), { produs_id: 'lupino', magazin: 'LIDL DISCOUNT SRL - ROMAN', bucati: 1000 });
  expect(printState(book(1000), ticks).state).toBe('printed');
  expect(printState(book(1300), ticks)).toMatchObject({ state: 'changed', printedBuc: 1000, diff: 300 });
});

test('print tick request is validated', () => {
  const id = '11111111-2222-3333-4444-555555555555';
  expect(validPrintChange({ day, printed: true, items: [{ produs_id: id, magazin: ' Lidl  Roman ', bucati: 5 }] }).items).toEqual([{ produs_id: id, magazin: 'Lidl Roman', bucati: 5 }]);
  expect(() => validPrintChange({ day: '31.12.2026', printed: true, items: [{ produs_id: id, magazin: 'x', bucati: 1 }] })).toThrow();
  expect(() => validPrintChange({ day, printed: true, items: [{ produs_id: 'abc', magazin: 'x', bucati: 1 }] })).toThrow();
  expect(() => validPrintChange({ day, printed: true, items: [{ produs_id: id, magazin: 'x', bucati: -1 }] })).toThrow();
  expect(() => validPrintChange({ day, printed: true, items: [] })).toThrow();
});

test('citirea bifelor acceptă doar o zi de producție reală', () => {
  expect(validPrintDay('2027-01-03')).toBe('2027-01-03');
  for (const bad of [null, '', '2027-1-3', '2027-13-40', "2027-01-03' or 1=1"]) expect(() => validPrintDay(bad)).toThrow();
});
