import { expect, test } from 'bun:test';
import { groupLabelOrders, groupLabelPartners, isLabelPrintOrder, labelPrintSummary, labelQuantityBalance, labelDailyReport, labelPartner } from '../../supabase/functions/_shared/labelPrintRules';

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

test('partners collapse all Lidl stores and sum the same product and label once', async () => {
  const { labelDisplayRows } = await import('../../supabase/functions/_shared/labelPrintRules');
  const base = {produs_id:'rucola',produs_nume:'Rucola',unitate_masura:'buc',eticheta:'ETICHETE RUCOLA',numar_comanda:'1',status:'pending',data_productie:'2026-12-30',tiparita:false};
  const rows = [
    {...base,id:'1',magazin:'LIDL ROMAN',cantitate:100},
    {...base,id:'2',magazin:'LIDL IERNUT',numar_comanda:'2',cantitate:200},
    {...base,id:'3',magazin:'LIDL DISCOUNT SRL - ROMAN',numar_comanda:'3',cantitate:50},
    {...base,id:'4',magazin:'BAMIS PLOIESTI',numar_comanda:'4',cantitate:25},
  ];
  const groups = groupLabelPartners(rows);
  expect(groups.map(group => [group.partner, group.orders.length])).toEqual([['BAMIS',1],['LIDL',3]]);
  expect(labelPartner({magazin:'LIDL IERNUT'})).toBe('LIDL');
  const display = labelDisplayRows(groups.find(group => group.partner === 'LIDL')!.orders,true);
  expect(display).toHaveLength(1);
  expect(display[0].quantity).toBe(350);
  expect(display[0].orders.map(order => order.id).sort()).toEqual(['1','2','3']);
});

test('printed progress counts every row and never loses unprinted rows', () => {
  expect(labelPrintSummary([{ tiparita: true }, { tiparita: false }, { tiparita: true }])).toEqual({ total: 3, printed: 2, remaining: 1 });
});

test('only an administrator may unmark a printed label', async () => {
  const { canUnmarkLabel } = await import('../../supabase/functions/_shared/labelPrintRules');
  expect(canUnmarkLabel(false)).toBe(false);
  expect(canUnmarkLabel(true)).toBe(true);
});

test('a supplement preserves the initial quantity and detects a changed Senior label', async () => {
  const { labelSnapshot, labelChange } = await import('../../supabase/functions/_shared/labelPrintRules');
  const printed = labelSnapshot({ cantitate: 200, eticheta: 'ETICHETE SPANAC LIDL' });
  const changed = labelSnapshot({ cantitate: 250, eticheta: 'ETICHETE SPANAC NOU' });
  expect(labelChange(printed,changed)).toEqual({ diferenta:50, eticheta_schimbata:true });
  expect(printed.cantitate).toBe(200);
  expect(labelChange(changed,labelSnapshot({cantitate:220,eticheta:'ETICHETE SPANAC NOU'}))).toEqual({diferenta:-30,eticheta_schimbata:false});
});

test('HoReCa is summed per configured group, product, unit and Senior label only', async () => {
  const { labelDisplayRows } = await import('../../supabase/functions/_shared/labelPrintRules');
  const base = {produs_id:'p1',produs_nume:'Spanac',unitate_masura:'kg',eticheta:'ETICHETE CORAL',numar_comanda:'1',status:'pending',data_productie:'2026-12-30',tiparita:false};
  const rows = [
    {...base,id:'1',magazin:'ABA',horeca_group:'Mircea',cantitate:12},
    {...base,id:'2',magazin:'BAMIS',horeca_group:'Mircea',cantitate:8},
    {...base,id:'3',magazin:'COANDI',horeca_group:'Caterin',cantitate:5},
    {...base,id:'4',magazin:'LIDL',horeca_group:null,cantitate:10},
  ];
  const groups = groupLabelOrders(rows);
  const mircea = groups.find(g=>g.store==='HoReCa · Mircea')!;
  expect(labelDisplayRows(mircea.orders,true).map(r=>r.quantity)).toEqual([20]);
  expect(labelDisplayRows(mircea.orders,true)[0].orders.map(o=>o.id)).toEqual(['1','2']);
  expect(groups.find(g=>g.store==='HoReCa · Caterin')!.orders.length).toBe(1);
  expect(labelDisplayRows([{...rows[0]}, {...rows[1],eticheta:'ALTĂ ETICHETĂ'}],true).length).toBe(2);
});

test('repeated reads reuse a version but returning to an old quantity creates a new unprinted revision', async () => {
  const { labelSnapshot,nextLabelFingerprint } = await import('../../supabase/functions/_shared/labelPrintRules');
  const a = labelSnapshot({cantitate:100,eticheta:'E'}), b = labelSnapshot({cantitate:150,eticheta:'E'});
  expect(nextLabelFingerprint(a,'hashA',{id:'first',amprenta:'hashA',continut:a})).toBe('hashA');
  expect(nextLabelFingerprint(a,'hashA',{id:'second',amprenta:'hashB:first',continut:b})).toBe('hashA:second');
});

test('an edit before any printing is the full initial order, not a supplement', async () => {
  const {labelVersionState} = await import('../../supabase/functions/_shared/labelPrintRules');
  const a={id:'a',continut:{cantitate:200},tiparita_la:null},b={id:'b',continut:{cantitate:250},tiparita_la:null};
  expect(labelVersionState([a,b],b)).toEqual({base:b,reference:b,changed:false});
  const printed={...a,tiparita_la:'2026-12-30T08:00:00Z'};
  expect(labelVersionState([printed,b],b)).toEqual({base:printed,reference:printed,changed:true});
});

test('a partial print remains visible and is not confused with a full print', async () => {
  const {labelVersionState} = await import('../../supabase/functions/_shared/labelPrintRules');
  const partial = {id:'a',continut:{cantitate:200},tiparita_la:null,cantitate_tiparita:50};
  expect(labelVersionState([partial],partial)).toEqual({base:partial,reference:partial,changed:false});
  expect(labelQuantityBalance([{cantitate:200,eticheta:'E',tiparita_la:null,cantitate_tiparita:50}], {cantitate:200,eticheta:'E'})).toEqual({tiparite:50,actual:200,scoase:0,surplus:0,ramase:150,utilizabile:50});
});

const printedVersion = (cantitate: number, eticheta = 'E') => ({ cantitate, eticheta, tiparita_la: '2026-12-30T08:00:00Z' });
test('a cut after printing preserves printed quantity and shows current quantity and surplus', () => {
  expect(labelQuantityBalance([printedVersion(200)], { cantitate: 150, eticheta: 'E' })).toEqual({tiparite:200, actual:150, scoase:50, surplus:50, ramase:0, utilizabile:150});
});
test('a fully removed printed line stays in the daily balance with all labels surplus', () => {
  expect(labelQuantityBalance([printedVersion(200)], { cantitate: 0, eticheta: 'E' })).toEqual({tiparite:200, actual:0, scoase:200, surplus:200, ramase:0, utilizabile:0});
});
test('supplements count only additional labels and cuts never erase them', () => {
  const history = [printedVersion(200), printedVersion(250), printedVersion(220)];
  expect(labelQuantityBalance(history, {cantitate:230,eticheta:'E'})).toEqual({tiparite:250,actual:230,scoase:20,surplus:20,ramase:0,utilizabile:230});
  expect(labelQuantityBalance(history, {cantitate:270,eticheta:'E'}).ramase).toBe(20);
});
test('changed label stock remains surplus and unprinted snapshots never count as printed', () => {
  expect(labelQuantityBalance([printedVersion(200), {cantitate:150,eticheta:'NEW',tiparita_la:null}], {cantitate:150,eticheta:'NEW'})).toEqual({tiparite:200,actual:150,scoase:0,surplus:200,ramase:150,utilizabile:0});
  expect(labelQuantityBalance([printedVersion(200),printedVersion(150,'NEW')], {cantitate:150,eticheta:'NEW'}).tiparite).toBe(350);
});

test('a partial supplement adds to the previous printed total without double counting', () => {
  const history = [printedVersion(200), {cantitate:250,eticheta:'E',tiparita_la:null,cantitate_tiparita:220}];
  expect(labelQuantityBalance(history, {cantitate:250,eticheta:'E'})).toEqual({tiparite:220,actual:250,scoase:0,surplus:0,ramase:30,utilizabile:220});
});
test('daily totals separate units and never use one store surplus for another store shortage', () => {
  const base = {produs_id:'p',produs_nume:'Spanac',numar_comanda:'1',status:'pending',data_productie:'2026-12-30',tiparita:true,eticheta:'E'};
  const rows = [{...base,id:'1',magazin:'A',cantitate:150,unitate_masura:'buc',istoric:[printedVersion(200)]},{...base,id:'2',magazin:'B',cantitate:100,unitate_masura:'buc',istoric:[]},{...base,id:'3',magazin:'C',cantitate:8,unitate_masura:'kg',istoric:[printedVersion(12)]}];
  expect(labelDailyReport(rows)).toEqual([{unitate:'buc',tiparite:200,actual:250,scoase:50,surplus:50,ramase:100,utilizabile:150},{unitate:'kg',tiparite:12,actual:8,scoase:4,surplus:4,ramase:0,utilizabile:8}]);
});
