import { expect, test } from 'bun:test';
import { buildRecipeBook } from '../../src/lib/productie/recipeBook';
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