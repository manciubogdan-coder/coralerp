import { expect, test } from 'bun:test';
import { bookForLine, RECIPE_LINES, recipeLine, buildRecipeBook } from '../../src/lib/productie/recipeBook';
import { isLidlMediterranean, splitRecipePrintBook } from '../../src/lib/productie/recipePrints';

test('Mediteranean Lidl gets its own print page, with no loss or duplication of quantities and material totals', () => {
  const recipes = [
    { produsId: 'med', produs: 'SALATE MIX MEDITERANEAN 125 GR LIDL', ingredients: [{ nume: 'Rucola', kgPerBuc: .05 }, { nume: 'Spanac', kgPerBuc: .075 }] },
    { produsId: 'rust', produs: 'SALATA RUSTICA 200G', ingredients: [{ nume: 'Varza', kgPerBuc: .1 }, { nume: 'Morcovi', kgPerBuc: .1 }] },
  ];
  const book = buildRecipeBook([{ magazin: 'LIDL ARICESTI', produs_id: 'med', cantitate: 80 }, { magazin: 'LIDL FUNDENI', produs_id: 'med', cantitate: 40 }, { magazin: 'LIDL ARICESTI', produs_id: 'rust', cantitate: 30 }], recipes, [], () => 'CENTRALIZAT');
  const pages = splitRecipePrintBook(book);
  expect(pages.length).toBe(2);
  expect(pages[0].products.map(p => p.produsId)).toEqual(['rust']);
  expect(pages[1].products.map(p => p.produsId)).toEqual(['med']);
  expect(pages[1].bucati).toBe(120);
  expect(pages[1].materials.find(m => m.nume === 'Rucola')?.netKg).toBe(6);
  expect(pages.reduce((s, p) => s + p.bucati, 0)).toBe(150);
  expect(pages.reduce((s, p) => s + p.brutKg, 0)).toBe(21);
  expect(book[0].products.length).toBe(2);
});
test('Mediteranean for Linella is not separated under the Lidl rule', () => {
  expect(isLidlMediterranean('Mix Mediteranean 100 G LINELLA', 'LINELLA')).toBe(false);
  expect(isLidlMediterranean('SALATE MIX MEDITERANEAN 125 GR LIDL', 'LIDL DISCOUNT SRL')).toBe(true);
  expect(splitRecipePrintBook([])).toEqual([]);
});
import { packingRows } from '../../src/lib/productie/recipePrints';
import { packingHtml } from '../../src/components/productie/recipePrintDocs';
const fourRecipes = [
  { produsId: 'mix', produs: 'Salata Rustica 200g', ingredients: [{ nume: 'Varza', kgPerBuc: .1 }, { nume: 'Morcovi', kgPerBuc: .1 }] },
  { produsId: 'mono', produs: 'Rucola 125g', ingredients: [{ nume: 'Rucola', kgPerBuc: .125 }] },
  { produsId: 'herb', produs: 'Busuioc 30g', ingredients: [{ nume: 'Busuioc', kgPerBuc: .03 }] },
  { produsId: 'spinach', produs: 'Spanac 500g', ingredients: [{ nume: 'Spanac Mare', kgPerBuc: .5 }] },
];
const fourBook = () => buildRecipeBook(fourRecipes.map((r, i) => ({ id: 'o'+i, magazin: 'BAMIS - CENTRU', produs_id: r.produsId, cantitate: 10*(i+1), baxare: '5' })), fourRecipes, [], () => 'BAMIS');
test('Bamis gets all four categories with their own pieces, material totals and original order IDs', () => {
  const book = fourBook();
  const lines = RECIPE_LINES.map(line => bookForLine(book, line));
  expect(lines.map(b => b[0].bucati)).toEqual([10, 20, 30, 40]);
  expect(lines.map(b => b[0].netKg)).toEqual([2, 2.5, .9, 20]);
  expect(lines.map(b => b[0].products[0].orderIds)).toEqual([['o0'], ['o1'], ['o2'], ['o3']]);
  const pages = splitRecipePrintBook(book);
  expect(pages.length).toBe(4);
  expect(pages.reduce((s,p) => s+p.bucati,0)).toBe(100);
  expect(pages.map(p => p.materials.map(m => m.nume))).toEqual([['Varza','Morcovi'], ['Rucola'], ['Busuioc'], ['Spanac Mare']]);
});
test('baby spinach stays mono and a mixed recipe remains mixed after substitution', () => {
  expect(recipeLine({produs:'Bio Baby Spanac 100g',ingredients:[{nume:'Baby Spanac',kgPerBuc:.1}]})).toBe('Salate mono');
  expect(recipeLine(fourRecipes[0])).toBe('Rețete mixte');
  const book = fourBook(); book[0].products.find(p => p.produsId === 'mix')!.ingredients = [book[0].products.find(p => p.produsId === 'mix')!.ingredients[0]];
  expect(bookForLine(book,'Rețete mixte')[0].products[0].produsId).toBe('mix');
});
test('end of line gets four pages, picking one partner page containing all four lines', () => {
  const info = {partnerOf: () => 'BAMIS', boxOf: () => ({box:'Cutie Senior'})};
  const line = packingHtml(packingRows(fourBook(),info,false),'line','2027-01-02','comenzi Senior');
  const picking = packingHtml(packingRows(fourBook(),info,true),'picking','2027-01-02','comenzi Senior');
  expect(line.match(/<section>/g)?.length).toBe(4);
  expect(picking.match(/<section>/g)?.length).toBe(1);
  for (const r of fourRecipes) expect(picking).toContain(r.produs);
  expect(picking).toContain('BAMIS - CENTRU');
});
test('Lidl Mediterranean stays separate for production but joins the complete picking list', () => {
  const book = fourBook(); book[0].products[0].produs = 'SALATE MIX MEDITERANEAN 125 GR LIDL';
  const info = {partnerOf: () => 'LIDL',boxOf: () => ({box:'Cutie Senior'})};
  const picking = packingHtml(packingRows(book,info,true),'picking','2027-01-02','Senior');
  expect(picking.match(/<section>/g)?.length).toBe(1);
  expect(picking).toContain('SALATE MIX MEDITERANEAN 125 GR LIDL');
  expect(picking).not.toContain(' — MIX MEDITERANEAN LIDL</h1>');
});

import { completePrintHtml, recipeHtml } from '../../src/components/productie/recipePrintDocs';
import { printItems, printKey, printState } from '../../src/lib/productie/recipeProgress';
test('complete Bamis job: preparation mixes only, four warehouse pages, four line pages and one picking', () => {
  const book = fourBook();
  const html = completePrintHtml(book, {partnerOf: () => 'BAMIS', boxOf: () => ({box:'Cutie Senior'})}, '2027-01-02', 'Senior');
  const sections = html.match(/<section>[\s\S]*?<\/section>/g) ?? [];
  expect(sections.length).toBe(10);
  expect(sections.filter(s => s.includes('<h1>Preparare'))).toHaveLength(1);
  expect(sections[0]).toContain('Salata Rustica 200g');
  for (const r of fourRecipes.slice(1)) expect(sections[0]).not.toContain(r.produs);
  expect(sections.filter(s => s.includes('<h1>Necesar materie primă'))).toHaveLength(4);
  expect(sections.filter(s => s.includes('<h1>Capăt de linie'))).toHaveLength(4);
  const picking = sections.filter(s => s.includes('<h1>Picking'));
  expect(picking).toHaveLength(1);
  for (const r of fourRecipes) expect(picking[0]).toContain(r.produs);
});
test('mono-only job has no preparation page and ticks cover all four lines at their printed quantities', () => {
  const book = fourBook();
  expect(recipeHtml(bookForLine(book, 'Aromate'), '2027-01-02', 'Senior', 'Preparare', true)).not.toContain('<section>');
  const products = book.flatMap(c => c.products);
  const items = products.flatMap(printItems);
  expect(items.map(i => [i.produs_id, i.magazin, i.bucati]).sort((a,b) => String(a[0]).localeCompare(String(b[0])))).toEqual([
    ['herb','BAMIS - CENTRU',30], ['mix','BAMIS - CENTRU',10], ['mono','BAMIS - CENTRU',20], ['spinach','BAMIS - CENTRU',40],
  ]);
  const ticks = new Map(items.map(i => [printKey(i.produs_id, i.magazin), i]));
  for (const p of products) expect(printState(p, ticks).state).toBe('printed');
  const herb = products.find(p => p.produsId === 'herb')!;
  const changed = {...herb, bucati: 35, storeQty: herb.storeQty.map(s => ({...s,bucati:35}))};
  expect(printState(changed, ticks).state).toBe('changed');
  const monoJob = completePrintHtml(bookForLine(book, 'Aromate'), {partnerOf:()=> 'BAMIS',boxOf:()=>({})},'2027-01-02','Senior');
  expect(monoJob.match(/<section>/g)).toHaveLength(3);
  expect(monoJob).not.toContain('<h1>Preparare');
});
