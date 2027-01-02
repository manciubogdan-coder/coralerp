import { expect, test } from 'bun:test';
import { buildRecipeBook, mainClient, type MixedRecipe } from '../../src/lib/productie/recipeBook';

const lupino: MixedRecipe = { produsId: 'lupino', produs: 'Lupino 200 g LIDL', ingredients: [
  { nume: 'Morcovi', kgPerBuc: 0.04 }, { nume: 'Varza', kgPerBuc: 0.04 }, { nume: 'Pan Di Zuchero', kgPerBuc: 0.1 }, { nume: 'Radichio Rosso', kgPerBuc: 0.02 },
] };
const rucola: MixedRecipe = { produsId: 'rucola', produs: 'Rucola 125 g', ingredients: [{ nume: 'Rucola', kgPerBuc: 0.125 }] };
const losses = [{ name: 'Morcovi', pt_percent: 5 }, { name: 'Varza', pt_percent: 35 }, { name: 'Pan di zuchero', pt_percent: 30 }, { name: 'Radichio rosso', pt_percent: 30 }];
const nick: Record<string, string> = { 'OSCAR FOOD SRL': 'CATERIN', 'CAYA DELIVERY FOOD S.R.L.': 'CATERIN' };
const clientOf = (o: { magazin: string | null }) => mainClient(o.magazin, nick[o.magazin ?? '']);

test('all Lidl stores are one client: Aricești 252 + Fundeni 180 Lupino = 432 pieces', () => {
  const book = buildRecipeBook([
    { magazin: 'LIDL DISCOUNT SRL - ARICESTI', produs_id: 'lupino', cantitate: 252, baxare: '6' },
    { magazin: 'LIDL DISCOUNT SRL - FUNDENI', produs_id: 'lupino', cantitate: 180, baxare: '6' },
  ], [lupino], losses, clientOf);
  expect(book.map(c => c.client)).toEqual(['LIDL DISCOUNT SRL']);
  expect(book[0].products[0].bucati).toBe(432);
  expect(book[0].products[0].bucBax).toBe('6');
});

test('Lupino 432 pieces: net 17.28/17.28/43.2/8.64 kg = 86.4 kg, gross with losses 108.864 kg', () => {
  const [lidl] = buildRecipeBook([{ magazin: 'LIDL DISCOUNT SRL - ROMAN', produs_id: 'lupino', cantitate: 432 }], [lupino], losses, clientOf);
  const p = lidl.products[0];
  expect(p.ingredients.map(i => i.netKg)).toEqual([17.28, 17.28, 43.2, 8.64]);
  expect(p.ingredients.map(i => i.brutKg)).toEqual([18.144, 23.328, 56.16, 11.232]);
  expect(p.netKg).toBe(86.4);
  expect(p.brutKg).toBe(108.864);
});

test('HoReCa clients with the same nickname are totalled under that nickname', () => {
  const book = buildRecipeBook([
    { magazin: 'OSCAR FOOD SRL', produs_id: 'lupino', cantitate: 4 },
    { magazin: 'CAYA DELIVERY FOOD S.R.L.', produs_id: 'lupino', cantitate: 30 },
  ], [lupino], losses, clientOf);
  expect(book.map(c => [c.client, c.bucati])).toEqual([['CATERIN', 34]]);
});

test('single-ingredient products are included but advance production stays out of the recipe book', () => {
  const book = buildRecipeBook([
    { magazin: 'LIDL DISCOUNT SRL - ROMAN', produs_id: 'rucola', cantitate: 500 },
    { magazin: 'PRODUCTIE_AVANS', produs_id: 'lupino', cantitate: 100, tip_comanda: 'PRODUCTIE_AVANS' },
  ], [lupino, rucola], losses, clientOf);
  expect(book[0].products.map(p => p.produsId)).toEqual(['rucola']);
  expect(book[0].bucati).toBe(500);
});

import { manualOrders, matchMixedProduct } from '../../src/lib/productie/recipeBook';

const lupino150: MixedRecipe = { produsId: 'lupino150', produs: 'Lupino 150 g', ingredients: lupino.ingredients };
const amorino: MixedRecipe = { produsId: 'amorino', produs: 'Amorino 200 g LIDL', ingredients: lupino.ingredients };

test('uploaded line "LUPINO" 200 g for LIDL matches Lupino 200 g LIDL, not the 150 g recipe', () => {
  expect(matchMixedProduct('LUPINO', 200, [lupino150, lupino, amorino], 'LIDL')?.produsId).toBe('lupino');
  expect(matchMixedProduct('LUPINO', 150, [lupino150, lupino, amorino], 'LIDL')?.produsId).toBe('lupino150');
  expect(matchMixedProduct('SALATA PRIMAVERA', 120, [lupino, amorino], null)).toBeNull();
});

const cartons = [{ produs_id: 'lupamo', denumire: 'Mix salate Lupino/Amorino', components: [{ produs_id: 'lupino', nume: 'Lupino', units: 6 }, { produs_id: 'amorino', nume: 'Amorino', units: 2 }] }];

test('manual 10 bax Lupino/Amorino 6+2 → 60 Lupino + 20 Amorino pieces', () => {
  const { orders, problems } = manualOrders([{ id: '1', magazin: 'LIDL DISCOUNT SRL - ROMAN', produsId: 'lupamo', cantitate: 10, unit: 'bax' }], cartons);
  expect(problems).toEqual([]);
  expect(orders.map(o => [o.produs_id, o.cantitate])).toEqual([['lupino', 60], ['amorino', 20]]);
});

test('manual 12 bax of a 6 buc/bax product → 72 pieces; bax without pieces per case is refused', () => {
  const { orders, problems } = manualOrders([
    { id: '1', magazin: 'MEGA IMAGE', produsId: 'lupino', cantitate: 12, unit: 'bax', bucBax: '6' },
    { id: '2', magazin: 'MEGA IMAGE', produsId: 'lupino', cantitate: 5, unit: 'bax', bucBax: '' },
    { id: '3', magazin: 'LIDL', produsId: 'lupamo', cantitate: 12, unit: 'buc' },
  ], cartons);
  expect(orders.map(o => o.cantitate)).toEqual([72]);
  expect(problems.map(p => p.id)).toEqual(['2', '3']);
});

import { ALL_STORES, OTHER_STORES, PICKED_STORES, pickedStoresOf, sortPicked, storeLabel } from '../../src/lib/productie/recipeBook';

const atlantic: MixedRecipe = { produsId: 'atlantic', produs: 'Salata Atlantic 150 g', ingredients: [{ nume: 'Morcovi', kgPerBuc: 0.05 }, { nume: 'Varza', kgPerBuc: 0.1 }] };
const tenStores = Array.from({ length: 10 }, (_, i) => ({ magazin: `MEGA IMAGE SRL - M${i + 1}`, punct_livrare: 'Standard', produs_id: 'atlantic', cantitate: 10 }));

test('centralized: Atlantic on 10 stores × 10 pieces = one sheet with 100 pieces', () => {
  const book = buildRecipeBook(tenStores, [atlantic], losses, () => ALL_STORES);
  expect(book.map(c => [c.client, c.bucati])).toEqual([[ALL_STORES, 100]]);
  expect(book[0].products[0].storeQty).toHaveLength(10);
});

test('ticking 8 of 10 stores sums those 80 pieces together; the 2 unticked stores make a second sheet of 20', () => {
  const unticked = tenStores.slice(8).map(storeLabel);
  const book = sortPicked(buildRecipeBook(tenStores, [atlantic], losses, pickedStoresOf(unticked)));
  expect(book.map(c => [c.client, c.bucati])).toEqual([[PICKED_STORES, 80], [OTHER_STORES, 20]]);
  expect(book[0].products[0].ingredients.map(i => i.netKg)).toEqual([4, 8]);
  expect(book[1].stores).toEqual(['MEGA IMAGE SRL - M10', 'MEGA IMAGE SRL - M9']);
});

test('nothing unticked keeps a single centralized sheet', () => {
  expect(pickedStoresOf([])({ magazin: 'MEGA IMAGE SRL - M1' })).toBe(ALL_STORES);
});

test('raw-material totals keep each store and its gross kg for the warehouse printout', () => {
  const book = buildRecipeBook([
    { magazin: 'MEGA IMAGE SRL - M1', produs_id: 'atlantic', cantitate: 10 },
    { magazin: 'MEGA IMAGE SRL - M2', produs_id: 'atlantic', cantitate: 20 },
  ], [atlantic], losses, () => ALL_STORES);
  expect(book[0].materials.find(m => m.nume === 'Morcovi')?.stores).toEqual([
    { store: 'MEGA IMAGE SRL - M2', netKg: 1, brutKg: 1.05 },
    { store: 'MEGA IMAGE SRL - M1', netKg: 0.5, brutKg: 0.525 },
  ]);
});

test('delivery point is part of the store only when it is not Standard', () => {
  expect(storeLabel({ magazin: 'VALENCIA TRADING OFFICE', punct_livrare: 'Standard' })).toBe('VALENCIA TRADING OFFICE');
  expect(storeLabel({ magazin: 'VALENCIA TRADING OFFICE', punct_livrare: 'Depozit 2' })).toBe('VALENCIA TRADING OFFICE · Depozit 2');
});

import { grossNeeds, stockCheck } from '../../src/lib/productie/recipeBook';

test('stock check: Atlantic 100 pieces needs 5.25 kg Morcovi + 13.5 kg Varza gross; 10 kg Varza runs out on the last stores', () => {
  const book = buildRecipeBook(tenStores, [atlantic], losses, () => ALL_STORES);
  const { rows, shortages } = stockCheck(book, [{ name: 'Morcovi', kg: 50 }, { name: 'Varza', kg: 6 }, { name: 'Varza', kg: 4 }]);
  const varza = rows.find(r => r.nume === 'Varza')!;
  expect([varza.needKg, varza.stockKg, varza.leftKg, varza.status]).toEqual([13.5, 10, -3.5, 'short']);
  expect(rows.find(r => r.nume === 'Morcovi')!.status).toBe('ok');
  // Each store needs 1.35 kg Varza; stores in alphabetical order (M1, M10, M2…): 7 stores covered, the 8th partly, 2 left with nothing.
  expect(shortages.map(s => s.store)).toEqual(['MEGA IMAGE SRL - M7', 'MEGA IMAGE SRL - M8', 'MEGA IMAGE SRL - M9']);
  expect(shortages[0].missing).toEqual([{ nume: 'Varza', needKg: 1.35, coveredKg: 0.55, shortKg: 0.8 }]);
});

test('enough for the sheet but not for the other orders of the day is a warning, not a shortage', () => {
  const book = buildRecipeBook(tenStores.slice(0, 1), [atlantic], losses, () => ALL_STORES);
  const other = grossNeeds([{ magazin: 'X', produs_id: 'rucola', cantitate: 1 }, { magazin: 'X', produs_id: 'atlantic', cantitate: 10 }], [atlantic, rucola], losses);
  const { rows, shortages } = stockCheck(book, [{ name: 'Morcovi', kg: 1 }, { name: 'Varza', kg: 2 }], other);
  const varza = rows.find(r => r.nume === 'Varza')!;
  expect([varza.needKg, varza.leftKg, varza.otherKg, varza.leftAfterOtherKg, varza.status]).toEqual([1.35, 0.65, 1.35, -0.7, 'tight']);
  expect(shortages).toEqual([]);
});

test('end of line sums a partner’s stores; picking keeps each delivery point, with cases and box type', async () => {
  const { packingRows, casesText } = await import('../../src/lib/productie/recipePrints');
  const book = buildRecipeBook([
    { magazin: 'LIDL DISCOUNT SRL - ARICESTI', produs_id: 'lupino', cantitate: 252, baxare: '6' },
    { magazin: 'LIDL DISCOUNT SRL - FUNDENI', produs_id: 'lupino', cantitate: 184, baxare: '6' },
    { magazin: 'LIDL DISCOUNT SRL - ROMAN', produs_id: 'lupino', cantitate: 40, baxare: '4' },
    { magazin: 'OSCAR FOOD SRL', produs_id: 'lupino', cantitate: 5 },
  ], [lupino], losses, () => 'CENTRALIZAT');
  const info = {
    partnerOf: (s: string) => clientOf({ magazin: s }),
    boxOf: (_p: string, s: string) => s.startsWith('LIDL') ? { units: '8', box: 'Cutie Lidl' } : undefined,
  };
  const line = packingRows(book, info, false);
  // Order/store case size wins over the packaging list; a store with another case size stays on its own row.
  expect(line.map(r => [r.partner, r.bucati, r.bucBax, casesText(r), r.cutie])).toEqual([
    ['CATERIN', 5, null, '—', null],
    ['LIDL DISCOUNT SRL', 40, '4', '10', 'Cutie Lidl'],
    ['LIDL DISCOUNT SRL', 436, '6', '72 + 4 buc', 'Cutie Lidl'],
  ]);
  const pick = packingRows(book, info, true);
  expect(pick.map(r => [r.store, r.bucati, casesText(r)])).toEqual([
    ['OSCAR FOOD SRL', 5, '—'],
    ['LIDL DISCOUNT SRL - ARICESTI', 252, '42'],
    ['LIDL DISCOUNT SRL - FUNDENI', 184, '30 + 4 buc'],
    ['LIDL DISCOUNT SRL - ROMAN', 40, '10'],
  ]);
});
