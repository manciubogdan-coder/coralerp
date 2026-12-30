import { describe, it, expect } from 'vitest';
import { trialPlan, trialWeek } from '@/lib/achizitii/trialComposer';
import type { RadarRow } from '@/lib/achizitii/truckRadar';
const today = '2026-12-30', arrival = '2026-12-31';
const row = (name: string, daily: number, stock: number): RadarRow & {defaultSupplierName:string} => ({ key:name, name, productId:name, unit:'kg', defaultSupplierName:'Alphacom',
  snapshots:{[today]:stock}, received:{}, returned:{}, outbound:{}, commitments:{}, orderedPerDate:{}, actualConsumption:{}, transferAvg:Array(7).fill(daily), buffer:0 });
describe('trial cumulative truck', () => {
  it('starts at 200 kg missing and accumulates following days rather than judging one-day surplus', () => {
    const p = trialPlan([row('Indivia riccia',200,400)],today,arrival,{target:26,days:4});
    expect(p.lines[0].immediate).toBe(200);
    expect(p.lines[0].cumulative).toBe(800);
    expect(p.lines[0].quantity).toBe(800);
    expect(p.lines[0].pallets).toBe(2);
    expect(p.lines[0].daily[3].after).toBe(0);
  });
  it('stops when a truck is full and does not invent demand to fill one', () => {
    const p=trialPlan([row('Indivia riccia',5200,10400)],today,arrival,{target:26,days:4});
    expect(p.days).toBe(2); expect(p.pallets).toBe(26);
    expect(trialPlan([row('Indivia riccia',0,100)],today,arrival).pallets).toBe(0);
  });
  it('subtracts already placed deliveries and leaves inputs untouched', () => {
    const r=row('Indivia riccia',200,400); r.orderedPerDate={[arrival]:800};
    const old=JSON.stringify(r); const p=trialPlan([r],today,arrival,{days:4});
    expect(p.lines[0].quantity).toBe(0); expect(JSON.stringify(r)).toBe(old);
    expect(p.existingPallets).toBe(2);
  });
  it('keeps half pallets optional and herbs at small whole quantities', () => {
    const r=row('Latuga Bowl',30,60);
    expect(trialPlan([r],today,arrival,{half:true}).lines[0].quantity).toBe(110);
    expect(trialPlan([r],today,arrival,{half:false}).lines[0].quantity).toBe(220);
    expect(trialPlan([row('Menta',17,34)],today,arrival,{days:3}).lines[0].quantity).toBe(51);
  });
  it('does not bring leaves beyond three days and does not hide urgent overflow', () => {
    expect(trialPlan([row('Rucola',220,440)],today,arrival,{days:5}).lines[0].quantity).toBe(660);
    const p=trialPlan([row('Indivia riccia',12000,24000)],today,arrival);
    expect(p.urgentPallets).toBe(30); expect(p.overflow).toBe(true);
  });
  it('counts pieces separately with their norm and discloses unknown pallet sizes', () => {
    const r={...row('Spanac bio',500,1000),unit:'Buc'};
    const p=trialPlan([r,row('Morcovi',20,40)],today,arrival);
    expect(p.lines[0].per).toBe(1000); expect(p.unknown).toEqual(['Morcovi']);
  });
  it('partitions supplier countries without losing their deliveries in global stock', () => {
    const r={...row('Menta',100,200),defaultSupplierName:'Coastline Farms',defaultSupplierId:'sp'};
    const origins=[{supplier_id:'sp',supplier_name:'Coastline Farms',country:'Spania'}];
    expect(trialPlan([r],today,arrival,{country:'Italia',origins}).lines).toHaveLength(0);
    expect(trialPlan([r],today,arrival,{country:'Spania',origins}).lines[0].per).toBe(300);
  });
  it('fills only remaining room when a delivery already occupies the truck', () => {
    const r=row('Indivia riccia',5200,10400); r.orderedPerDate={[arrival]:5200};
    const p=trialPlan([r],today,arrival,{target:26});
    expect(p.existingPallets).toBe(13); expect(p.pallets).toBe(26);
    expect(p.lines[0].quantity).toBe(5200);
  });
  it('reports an unknown norm even when those goods are already ordered', () => {
    const r=row('Morcovi',0,0);r.orderedPerDate={[arrival]:100};
    expect(trialPlan([r],today,arrival).unknown).toEqual(['Morcovi']);
  });
});
describe('successive seven-day plan',()=>{
  it('does not repay an 80-pallet historical shortage in the first truck',()=>{
    const p=trialPlan([row('Indivia riccia',400,0)],today,'2027-01-05',{target:26,days:4});
    expect(p.lines[0].pastShortage).toBe(2800);
    expect(p.lines[0].quantity).toBe(1600);
  });
  it('subtracts prior proposals so rounding can leave a day with no new truck',()=>{
    const w=trialWeek([row('Indivia riccia',100,200)],today,arrival,{country:'Italia',target:26,days:4});
    expect(w[0].plan.lines[0].quantity).toBe(400);
    expect(w[1].plan.lines[0].quantity).toBe(0);
    expect(w[1].trucks).toBe(0);
  });
  it('keeps real daily demand at 26 pallets instead of accumulating 80 for a later start',()=>{
    const w=trialWeek([row('Indivia riccia',10400,20800)],today,'2027-01-02',{country:'Italia',target:26,days:4});
    expect(w[0].plan.pallets).toBe(26);
    expect(w[0].trucks).toBe(1);
    expect(w.find(d=>d.day==='2027-01-04')!.trucks).toBe(0);
    expect(w.find(d=>d.day==='2027-01-03')!.trucks).toBe(2);
  });
  it('uses more trucks only if urgent consumption needs them',()=>{
    const w=trialWeek([row('Indivia riccia',20800,41600)],today,arrival,{country:'Italia',target:26});
    expect(w[0].trucks).toBe(2);expect(w[0].plan.pallets).toBe(52);
  });
});
