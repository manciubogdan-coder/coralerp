import { expect, test } from 'bun:test';
import { bindCartonBoxes, findRecipeBox, readCartonBoxDefinitions, recipeBoxes } from '../../supabase/functions/_shared/recipeBoxesRules';
import type { RecipeRow } from '../../supabase/functions/_shared/recipeCaseRules';

const row = (override: Partial<RecipeRow> = {}): RecipeRow => ({ pa: 4830, pcode: '2910', pname: 'SALATA RUSTICA 200G', vid: 5086, vq: 4, impl: 1, ds: '2026-11-13', id: 4427, name: 'CUTII 4 MIXTE', q: 1, um: 'BUC', ...override });
test('Rustica uses its own positive Senior recipe box, not the packaging catalogue', () => {
  const boxes = recipeBoxes([row(), row({ vid: 1, impl: 0, name: 'Cutie veche' }), row({ id: 2, name: 'Ambalaj nefolosit', q: 0 })]);
  expect(findRecipeBox('SALATA RUSTICA 200 G', boxes, '2910')).toBe('CUTII 4 MIXTE');
  expect(findRecipeBox('SALATA RUSTICA 200 GR', boxes)).toBe('CUTII 4 MIXTE');
  expect(findRecipeBox('SALATA RUSTICA 150 G', boxes)).toBeNull();
});
test('Mediteranean uses the exact own Senior box and keeps client-specific names distinct', () => {
  const boxes = recipeBoxes([row({ pa: 4178, pcode: '2262', pname: 'SALATE MIX MEDITERANEAN 125 GR LIDL', name: 'CUTII SALATE LIDL (585*387*100)' })]);
  expect(findRecipeBox('SALATE MIX MEDITERANEAN 125 G LIDL', boxes)).toBe('CUTII SALATE LIDL (585*387*100)');
  expect(findRecipeBox('Mix Mediteranean 100 G LINELLA', boxes)).toBeNull();
});
test('configured mixed-carton components share the real parent box and lid only via their explicit IDs', () => {
  const boxes = recipeBoxes([row({ pa: 4647, pname: 'Mixuri salate Lupino/Amorino', name: 'Cutie BAX LIDL M' }), row({ pa: 4647, pname: 'Mixuri salate Lupino/Amorino', name: 'CAPAC CUTIE BAX LIDL M', id: 4595 })]);
  const bound = bindCartonBoxes(boxes, [{ denumire: 'Mixuri salate Lupino/Amorino', enabled: true, components: [{ nume: 'Lupino 200 g LIDL', produs_id: 'lupino' }, { nume: 'Amorino 200 g LIDL', produs_id: 'amorino' }] }]);
  expect(findRecipeBox('Lupino 200 g LIDL', bound, null, 'lupino')).toBe('CAPAC CUTIE BAX LIDL M + Cutie BAX LIDL M');
  expect(findRecipeBox('Amorino 200 g LIDL', bound, null, 'amorino')).toBe('CAPAC CUTIE BAX LIDL M + Cutie BAX LIDL M');
  expect(findRecipeBox('Alt produs 200 g LIDL', bound)).toBeNull();
});
test('a selected recipe without a box stays unknown instead of borrowing an older version', () => {
  const boxes = recipeBoxes([row({ vid: 1, impl: 0 }), row({ name: null as any, id: null as any, q: null as any })]);
  expect(findRecipeBox('SALATA RUSTICA 200G', boxes)).toBeNull();
});
test('the mixed-carton registry uses its actual primary key and continues after a short page', async () => {
  const offsets: number[] = [], keys: string[] = [];
  const data = [{ denumire: 'Bax 1', enabled: true, components: [] }, { denumire: 'Bax 2', enabled: true, components: [] }];
  const sb = { from: (table: string) => { expect(table).toBe('productie_baxuri_mixte'); return { select: () => ({ order: (key: string) => {
    keys.push(key); return { range: async (from: number) => { offsets.push(from); return { data: data.slice(from, from + 1), error: null }; } };
  } }) }; } };
  expect(await readCartonBoxDefinitions(sb)).toEqual(data);
  expect(keys).toEqual(['produs_id', 'produs_id', 'produs_id']);
  expect(offsets).toEqual([0, 1, 2]);
});