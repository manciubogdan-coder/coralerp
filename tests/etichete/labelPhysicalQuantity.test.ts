import { expect, test } from 'bun:test';
import { physicalLabelCount, physicalLabelBalance, coveredQuantityForLabels, physicalLabelSubtotal, hasLabelsToPrint } from '../../supabase/functions/_shared/labelPhysicalQuantity';
const row = { id:'1', produs_id:'p', produs_nume:'Menta', magazin:'SELGROS', numar_comanda:'1', status:'pending', data_productie:'2026-12-31', tiparita:false, cantitate:248, unitate_masura:'buc', baxare:'4', eticheta:'ETICHETE BAX LIDL' };
test('248 units require 248 product labels and 62 case labels', () => {
 expect(physicalLabelCount({...row, eticheta:'ETICHETE MENTA'})).toBe(248);
 expect(physicalLabelCount(row)).toBe(62);
 expect(physicalLabelCount({...row,baxare:'62 BAX'})).toBe(62);
});
test('each store uses its own case size and rounds its incomplete case separately', () => {
 expect(physicalLabelSubtotal([{...row,cantitate:5}, {...row,id:'2',cantitate:5,baxare:'6'}]).actual).toBe(3);
 expect(physicalLabelCount({...row,baxare:'6+2',cantitate:16})).toBe(2);
});
test('missing case size or product kg never pretends to be a label count', () => {
 expect(physicalLabelCount({...row,baxare:null})).toBeNull();
 expect(physicalLabelCount({...row,eticheta:'ETICHETE MENTA',unitate_masura:'kg'})).toBeNull();
 expect(physicalLabelSubtotal([{...row,baxare:null}]).missing).toBe(1);
});
test('partial case input stores covered quantity and shows actual physical labels after reload', () => {
 expect(coveredQuantityForLabels(row,20)).toBe(80);
 expect(physicalLabelBalance({...row,istoric:[{cantitate:248,baxare:'4',eticheta:row.eticheta,tiparita_la:null,tiparita_de:null,cantitate_tiparita:80}]})).toMatchObject({actual:62,tiparite:20,ramase:42});
 expect(coveredQuantityForLabels({...row,cantitate:5},2)).toBe(5);
 expect(()=>coveredQuantityForLabels(row,63)).toThrow();
});
test('cuts preserve physical printed case counts using each historical case size', () => {
 const history = [{cantitate:248,baxare:'4',eticheta:row.eticheta,tiparita_la:'2026-12-30',tiparita_de:null}];
 expect(physicalLabelBalance({...row,cantitate:200,istoric:history})).toMatchObject({actual:50,tiparite:62,surplus:12,ramase:0});
 expect(physicalLabelBalance({...row,cantitate:248,baxare:'8',istoric:history})).toMatchObject({actual:31,tiparite:62,surplus:31});
 expect(physicalLabelBalance({...row,cantitate:0,istoric:history})).toMatchObject({actual:0,tiparite:62,surplus:62});
});
test('old total-case partials convert without altering stored history', () => {
 const history = [{cantitate:248,baxare:'62 BAX',eticheta:row.eticheta,tiparita_la:null,tiparita_de:null,cantitate_tiparita:80}];
 expect(physicalLabelBalance({...row,istoric:history})?.tiparite).toBe(20);
 expect(history[0].cantitate_tiparita).toBe(80);
});

test("a smaller case size permits extra printing even when covered quantity is unchanged", () => {
 const changed = {...row, baxare:"4", bilant:{actual:248,tiparite:248,ramase:0,scoase:0,surplus:0,utilizabile:248}, istoric:[{cantitate:248,baxare:"6",eticheta:row.eticheta,tiparita_la:"2026-12-30",tiparita_de:null}]};
 expect(hasLabelsToPrint(changed)).toBe(true);
 expect(physicalLabelBalance(changed)?.ramase).toBe(20);
 expect(hasLabelsToPrint({...changed,cantitate:100})).toBe(false);
});
