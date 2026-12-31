import {describe,it,expect} from 'bun:test';
import {trialOrders,trialOrderStatus,trialComparison,trialWorkbook,trialOrderFingerprint,trialOpeningStock} from '../../src/lib/achizitii/trialOperations';
import {trialWeek} from '../../src/lib/achizitii/trialComposer';
import {dailyPlan} from '../../src/lib/achizitii/truckBuilder';
import type {OriginRow} from '../../src/lib/achizitii/truckOrigins';
const today='2026-12-30',arrival='2027-01-02';
const row:OriginRow={key:'indivia',name:'Indivia riccia',unit:'kg',productId:'p',defaultSupplierId:'it',defaultSupplierName:'Alphacom',snapshots:{[today]:10400},received:{},returned:{},outbound:{},commitments:{},orderedPerDate:{},actualConsumption:{},transferAvg:Array(7).fill(2600),buffer:0};
const order=(id:string,status='ordered',supplier='Alphacom',supplierId='it')=>({id,day:arrival,supplier,supplierId,qty:400,status,orderDate:today});
describe('trial orders, comparison and export',()=>{
 it('shows delivery-day opening before that day’s deliveries and consumption, like daily projection',()=>{
  const r={...row,snapshots:{[today]:1000},transferAvg:Array(7).fill(100),orderedPerDate:{'2026-12-31':200,[arrival]:900}};
  expect(trialOpeningStock(r,today,arrival)).toBe(900); // 1000 − 3 × 100 + 200; arrival's 900 is not opening stock.
 });
 it('matches daily projection carry at zero, receipt replacement and holidays, not trial proposals',()=>{
  expect(trialOpeningStock({...row,snapshots:{[today]:50},transferAvg:Array(7).fill(100)},today,arrival)).toBe(0);
  const r={...row,snapshots:{[today]:1000},transferAvg:Array(7).fill(100),orderedPerDate:{'2026-12-31':500},received:{'2026-12-31':200},idleDays:['2027-01-01'],orderLines:[order('existing')]};
  expect(trialOpeningStock(r,today,arrival)).toBe(900);
  const copy=JSON.stringify(r),day=trialWeek([r],today,arrival,{country:'Italia'})[0];
  expect(trialComparison([r],day,today,'Italia',[])[0].opening).toBe(900);
  expect(JSON.stringify(r)).toBe(copy);
 });
 it('real status follows day and country, never the existence of a proposal',()=>{
  const r={...row,orderLines:[order('a'),order('b','cancelled'),order('c','ordered','Coastline','es'),{...order('d'),day:'2027-01-03'}]};
  const origins=[{supplier_id:'es',supplier_name:'Coastline',country:'Spania'}];
  const real=trialOrders([r],arrival,'Italia',origins);expect(real.map(x=>x.order.id)).toEqual(['a']);
  expect(trialOrderStatus([],400)).toBe('Nelansată');expect(trialOrderStatus(real,400)).toBe('Lansată · de completat');expect(trialOrderStatus(real,0)).toBe('Lansată');
  expect(trialOrderStatus(trialOrders([{...row,orderLines:[order('p','pending')]}],arrival,'Italia',[]),0)).toBe('În pregătire · nelansată');
 });
 it('comparison uses the exact daily projection arrival key and leaves original orders untouched',()=>{
  const r={...row,orderLines:[order('a')],orderedPerDate:{[arrival]:400},commitments:{[arrival]:400}};const copy=JSON.stringify(r);
  const day=trialWeek([r],today,arrival,{country:'Italia'})[0];const c=trialComparison([r],day,today,'Italia',[])[0];
  const dates=['2026-12-30','2026-12-31','2027-01-01','2027-01-02'];expect(c.projected).toBe(dailyPlan(r,dates,today).at(-1)!.qty);
  expect(c.ordered).toBe(400);expect(c.proposed).toBe(day.plan.lines[0].quantity);expect(c.difference).toBe(c.proposed-c.projected!);expect(JSON.stringify(r)).toBe(copy);
 });
 it('exports each day and the comparison numerically, including days with no launch',()=>{
  const days=trialWeek([row],today,arrival,{country:'Italia'}),wb=trialWorkbook([row],days,today,'Italia',[]);
  expect(wb.SheetNames).toHaveLength(8);expect(wb.Sheets[arrival].D5.t).toBe('n');expect(wb.Sheets[arrival].F5.v).toBe(days[0].plan.lines[0].quantity);expect(wb.Sheets.Plan.B5.v).toBe('Nelansată');expect(wb.Sheets.Plan.G5.t).toBe('n');
  expect(wb.Sheets[arrival].I4.v).toBe('Stoc început zi livrare');expect(wb.Sheets[arrival].I5.v).toBe(2600);expect(wb.Sheets[arrival].I5.t).toBe('n');
 });
 it('invalidates stale launch proposals when an existing order changes or a colleague launches',()=>{
  const o={id:'a',product_id:'p',supplier_id:'it',quantity_ordered:400,expected_delivery_date:arrival,status:'ordered'};
  expect(trialOrderFingerprint([o])).not.toBe(trialOrderFingerprint([{...o,quantity_ordered:800}]));
  expect(trialOrderFingerprint([o])).not.toBe(trialOrderFingerprint([o,{...o,id:'b'}]));
  expect(trialOrderFingerprint([o,{...o,id:'b'}])).toBe(trialOrderFingerprint([{...o,id:'b'},o]));
 });
});
