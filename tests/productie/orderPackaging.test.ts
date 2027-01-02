import { expect, test } from 'bun:test';
import { findOrderPackaging, packagingQuantity, type PackagingMethod } from '../../src/lib/productie/orderPackaging';

const methods: PackagingMethod[] = [
  { client_name: 'MEGA IMAGE', product_name: 'BABY SPANAC', weight: '100g', units_per_case: '4', tertiary_packaging: 'Cutii 4' },
  { client_name: 'LIDL ROMÂNIA', product_name: 'Baby Spanac', weight: '100g', units_per_case: '8', tertiary_packaging: 'Cutii 8' },
];
test('same product uses packaging for its own store, including retailer/new suffixes', () => {
  expect(findOrderPackaging({ cantitate: 600, magazin: 'Mega Image', productie_produse: { nume: 'BABY SPANAC 100 MI NOU' } }, methods)?.units_per_case).toBe('4');
  expect(findOrderPackaging({ cantitate: 600, magazin: 'Lidl Roman', productie_produse: { nume: 'BABY SPANAC 100 GR LIDL' } }, methods)?.units_per_case).toBe('8');
});
test('never borrows packaging from another store or weight', () => {
  expect(findOrderPackaging({ cantitate: 600, magazin: 'Auchan', productie_produse: { nume: 'BABY SPANAC 100' } }, methods)).toBeUndefined();
  expect(findOrderPackaging({ cantitate: 600, magazin: 'Mega Image', productie_produse: { nume: 'BABY SPANAC 200' } }, methods)).toBeUndefined();
  expect(findOrderPackaging({ cantitate: 600, magazin: 'Lidl Roman', productie_clienti: { nume: 'Mega Image' }, productie_produse: { nume: 'BABY SPANAC 200' } }, [...methods, { ...methods[0], weight: '200g' }])).toBeUndefined();
});
test('conflicting definitions stay unresolved instead of guessing', () => {
  expect(findOrderPackaging({ cantitate: 600, magazin: 'Mega Image', productie_produse: { nume: 'BABY SPANAC 100' } }, [...methods, { ...methods[0], units_per_case: '6' }])).toBeUndefined();
});
test('regional carton names do not hide an agreed units-per-case value', () => {
  expect(findOrderPackaging({ cantitate: 600, magazin: 'Lidl Roman', productie_produse: { nume: 'BABY SPANAC 100 LIDL' } }, [...methods, { ...methods[1], tertiary_packaging: 'Alt carton regional' }])?.units_per_case).toBe('8');
});
test('cartons preserve loose pieces and do not calculate shared assortments', () => {
  expect(packagingQuantity(603, '4')).toEqual({ fullCases: 150, looseUnits: 3 });
  expect(packagingQuantity(600, '6+2')).toBeNull();
});

const shared: PackagingMethod[] = [
  { client_name: 'LIDL ROMÂNIA', product_name: 'Lupino / Amorino (mixt)', weight: '200g', units_per_case: '6+2', tertiary_packaging: 'Cutii Lidl M + capac' },
  { client_name: 'LIDL ROMÂNIA', product_name: 'Silhouette / Primavera (mixt)', weight: '140/120g', units_per_case: '6+2', tertiary_packaging: 'Cutii Lidl M + capac' },
  { client_name: 'METRO CASH & CARRY BULGARIA', product_name: 'SALATA MISTICANZA / Atlantic', weight: '500g', units_per_case: '4', tertiary_packaging: 'Cutii salate Metro natur' },
];
const order = (nume: string, magazin = 'LIDL DISCOUNT SRL - ARICESTI') => ({ cantitate: 20, magazin, productie_produse: { nume } });
test('Amorino and Lupino resolve the real shared Lidl carton without changing its assortment', () => {
  for (const name of ['Amorino 200 g LIDL', 'LUPINO 200 GR LIDL']) {
    expect(findOrderPackaging(order(name), shared)?.tertiary_packaging).toBe('Cutii Lidl M + capac');
    expect(findOrderPackaging(order(name), shared)?.units_per_case).toBe('6+2');
  }
  expect(findOrderPackaging(order('Amorino 200 g LIDL', 'LIDL DISCOUNT SRL - FUNDENI'), shared)?.tertiary_packaging).toBe('Cutii Lidl M + capac');
  expect(findOrderPackaging(order('Amorino 200 g LIDL', 'KAUFLAND ROMANIA'), shared)).toBeUndefined();
  expect(findOrderPackaging(order('Lupino 150 g LIDL'), shared)).toBeUndefined();
  expect(findOrderPackaging(order('Alt produs 200 g LIDL'), shared)).toBeUndefined();
});
test('slash-separated weights match only the corresponding named product', () => {
  expect(findOrderPackaging(order('Silhouette 140 g LIDL'), shared)?.tertiary_packaging).toBe('Cutii Lidl M + capac');
  expect(findOrderPackaging(order('Primavera 120 g LIDL'), shared)?.tertiary_packaging).toBe('Cutii Lidl M + capac');
  expect(findOrderPackaging(order('Silhouette 120 g LIDL'), shared)).toBeUndefined();
  expect(findOrderPackaging(order('Primavera 140 g LIDL'), shared)).toBeUndefined();
});
test('explicit shared Metro names keep their own client and weight', () => {
  for (const name of ['SALATA MISTICANZA 500 MC', 'SALATA ATLANTIC 500 MC']) {
    expect(findOrderPackaging(order(name, 'METRO BULGARIA'), shared)?.tertiary_packaging).toBe('Cutii salate Metro natur');
    expect(findOrderPackaging(order(name, 'METRO ROMANIA'), shared)).toBeUndefined();
  }
});
test('new sales lines retain primary and tertiary packaging from the same matched catalogue row', () => {
  const catalogue = shared.map(method => ({ ...method, primary_packaging: 'folie personalizată' }));
  const line = { produs: 'AMORINO', gramaj: 200, client: 'LIDL ROMÂNIA', bucati: 84 };
  const found = findOrderPackaging({ cantitate: line.bucati, magazin: line.client,
    productie_produse: { nume: `${line.produs} ${line.gramaj} g` } }, catalogue);
  expect(found?.primary_packaging).toBe('folie personalizată');
  expect(found?.tertiary_packaging).toBe('Cutii Lidl M + capac');
});
import { recipeOrderUnits } from '../../src/lib/productie/orderPackaging';
import { buildRecipeBook } from '../../src/lib/productie/recipeBook';
test('herb recipe sheets resolve catalogue packaging only for their own retailer and weight', () => {
  const herbs = [
    {client_name:'KAUFLAND ROMÂNIA',product_name:'BUSUIOC',weight:'30g',units_per_case:'4',tertiary_packaging:'Cutie'},
    {client_name:'AUCHAN RETAIL ROMÂNIA',product_name:'BUSUIOC',weight:'30g',units_per_case:'6',tertiary_packaging:'Cutie'},
  ];
  expect(recipeOrderUnits('KAUFLAND - PLOIESTI','Busuioc 30g',null,herbs)).toBe('4');
  expect(recipeOrderUnits('AUCHAN - BUCURESTI','Busuioc 30g',null,herbs)).toBe('6');
  expect(recipeOrderUnits('BAMIS','Busuioc 30g',null,herbs)).toBeNull();
  expect(recipeOrderUnits('KAUFLAND','Busuioc 70g',null,herbs)).toBeNull();
  expect(recipeOrderUnits('KAUFLAND','Busuioc 30g','8',herbs)).toBe('8');
  const orders = [{magazin:'KAUFLAND - PLOIESTI',produs_id:'bus',cantitate:30}];
  const book = buildRecipeBook(orders,[{produsId:'bus',produs:'Busuioc 30g',ingredients:[{nume:'Busuioc',kgPerBuc:.03}]}],[],() => 'KAUFLAND',o => recipeOrderUnits(o.magazin,'Busuioc 30g',null,herbs));
  expect(book[0].products[0].bucBax).toBe('4');
  expect(book[0].products[0].storeQty[0].bucBax).toBe('4');
});

test('Chivas 30 MC matches CHIVES 30g Metro Romania, not another retailer or weight', () => {
  const catalogue = [
    {client_name:'METRO CASH & CARRY ROMÂNIA',product_name:'CHIVES',weight:'30g',units_per_case:'4',tertiary_packaging:'Cutie'},
    {client_name:'AUCHAN RETAIL ROMÂNIA',product_name:'CHIVES',weight:'30g',units_per_case:'6',tertiary_packaging:'Cutie'},
  ];
  expect(recipeOrderUnits('METRO - BUCURESTI','CHIVAS 30 MC',null,catalogue)).toBe('4');
  expect(recipeOrderUnits('AUCHAN - BUCURESTI','CHIVAS 30',null,catalogue)).toBe('6');
  expect(recipeOrderUnits('METRO - BUCURESTI','CHIVAS 100 MC',null,catalogue)).toBeNull();
  expect(recipeOrderUnits('BAMIS','CHIVAS 30 MC',null,catalogue)).toBeNull();
  expect(recipeOrderUnits('METRO - BUCURESTI','CHIVAS 30 MC','8',catalogue)).toBe('8');
});
