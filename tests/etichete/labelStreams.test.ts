import { expect, test } from 'bun:test';
import { recipeLabels, alignLabelKinds, splitLegacyVersions, labelStream } from '../../supabase/functions/etichete-print/labelStreams';
import { labelQuantityBalance, labelSnapshot, nextLabelFingerprint } from '../../supabase/functions/_shared/labelPrintRules';

const labels = [{ id: 'product', name: 'ETICHETE BABY SPANAC LIDL' }, { id: 'case', name: 'ETICHETE BAX LIDL MA' }];
test('product and carton labels are separate recipe components, even on the same product', () => {
  expect(recipeLabels([...labels, labels[0], { id: 'mp', name: 'SPANAC' }])).toEqual(labels);
});
test('an old combined full print is preserved in two independent histories without altering the original', () => {
  const old = { id: 'old', comanda_id: 'order', amprenta: 'oldhash', creat_la: '2026-12-30T08:00:00Z', continut: labelSnapshot({ cantitate: 200, eticheta: labels.map(l => l.name).join(' · ') }), tiparita_la: '2026-12-30T08:01:00Z', tiparita_de: 'operator', cantitate_tiparita: 200 };
  const copies = splitLegacyVersions([old], labels);
  expect(copies).toHaveLength(2);
  expect(copies.map(v => v.continut.eticheta)).toEqual(labels.map(l => l.name));
  expect(copies.map(v => v.cantitate_tiparita)).toEqual([200, 200]);
  expect(copies.map(v => v.amprenta)).toEqual(['separate:old:product', 'separate:old:case']);
  expect(splitLegacyVersions(copies, labels)).toEqual([]);
  const product = labelStream(copies, 'product');
  const carton = labelStream(copies, 'case');
  expect(product).toHaveLength(1);
  expect(carton).toHaveLength(1);
  carton[0].cantitate_tiparita = 0;
  carton[0].tiparita_la = null;
  expect(labelQuantityBalance(product.map(v => ({ ...v.continut, tiparita_la: v.tiparita_la, cantitate_tiparita: v.cantitate_tiparita })), { cantitate: 150, eticheta: labels[0].name }).surplus).toBe(50);
  expect(product[0].tiparita_la).toBe(old.tiparita_la);
  expect(old.continut.eticheta).toContain(' · ');
  expect(old.cantitate_tiparita).toBe(200);
});
test('a previously partial combined print remains partial on each separate label', () => {
  const copies = splitLegacyVersions([{ id: 'old', comanda_id: 'order', continut: labelSnapshot({ cantitate: 200, eticheta: labels.map(l => l.name).join(' · ') }), tiparita_la: null, cantitate_tiparita: 40 }], labels);
  expect(copies.map(v => labelQuantityBalance([{ ...v.continut, tiparita_la: v.tiparita_la, cantitate_tiparita: v.cantitate_tiparita }], v.continut).ramase)).toEqual([160, 160]);
});
test('a newly added label never inherits a print from another label', () => {
  const history = splitLegacyVersions([{ id: 'old', comanda_id: 'order', continut: labelSnapshot({ cantitate: 200, eticheta: labels[0].name }), tiparita_la: '2026-12-30T08:00:00Z' }], labels);
  expect(labelStream(history, 'case')).toEqual([]);
  const snapshot = labelSnapshot({ cantitate: 200, eticheta: labels[1].name, eticheta_id: 'case' });
  expect(nextLabelFingerprint(snapshot, 'new', labelStream(history, 'case').at(-1))).toBe('new');
});

test('legacy prints are split only once even when a later recipe removes or changes a label', () => {
  const old = { id: 'old', comanda_id: 'order', continut: labelSnapshot({ cantitate: 200, eticheta: labels.map(l => l.name).join(' · ') }), tiparita_la: '2026-12-30T08:00:00Z', cantitate_tiparita: 200 };
  const copies = splitLegacyVersions([old], labels);
  expect(splitLegacyVersions([old, ...copies], [])).toEqual([]);
  expect(splitLegacyVersions([old, ...copies], [{ id: 'replacement', name: labels[0].name }])).toEqual([]);
  expect(copies.map(v => v.cantitate_tiparita)).toEqual([200, 200]);
});
test('recipe quantities mark the thermal label as case label and keep it so for one-piece cases', () => {
  const menta30 = recipeLabels([{ id: 4541, name: 'Etichete menta TGQ', q: 4, vq: 4 }, { id: 2240, name: 'ETICHETE TERMICE ALBE 58X43', q: 1, vq: 4 }]);
  const menta250 = recipeLabels([{ id: 4541, name: 'Etichete menta TGQ', q: 1, vq: 1 }, { id: 2240, name: 'ETICHETE TERMICE ALBE 58X43', q: 1, vq: 1 }]);
  expect(menta30.map(l => [l.id, l.kind, l.perUnit])).toEqual([['4541', 'produs', 1], ['2240', 'bax', 0.25]]);
  expect(menta250.map(l => l.kind)).toEqual(['produs', 'produs']);
  alignLabelKinds([menta30, menta250]);
  expect(menta250.map(l => [l.id, l.kind, l.perUnit])).toEqual([['4541', 'produs', 1], ['2240', 'bax', 1]]);
});
