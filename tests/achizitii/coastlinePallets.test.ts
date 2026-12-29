import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { palletQuantityFor, palletsFor, summarizePallets } from '@/lib/forecastGroups';
import { groupManifest, manifestForItems, type OriginRow } from '@/lib/achizitii/truckOrigins';
import { composeWeek, isSturdy } from '@/lib/achizitii/truckBuilder';
import { buildPurchaseOrderSheet } from '@/lib/purchaseOrderExport';
const supplier = 'COASTLINE FARMS S.L.';

describe('Coastline Farms: all kg products use 300 kg per pallet, this supplier only', () => {
  it.each(['Rucola', 'Busuioc', 'Iceberg', 'Radicchio', 'Lămâi', 'Produs necunoscut'])('%s uses the supplier coefficient without changing other suppliers', name => {
    expect(palletQuantityFor(name, 'KG', supplier)).toBe(300);
    expect(palletsFor(name, 600, 'kg', supplier)).toBe(2);
    expect(palletQuantityFor(name, 'kg', 'Alt furnizor Spania')).toBe(palletQuantityFor(name, 'kg'));
  });
  it('does not match similar suppliers or convert pieces or other units', () => {
    expect(palletQuantityFor('Rucola','kg','Coastline Farm Services')).toBe(220);
    expect(palletQuantityFor('Rucola','kg','Other CoastlineFarmss')).toBe(220);
    expect(palletQuantityFor('Bio Baby Spanac','buc',supplier)).toBe(1000);
    expect(palletQuantityFor('Lămâi','buc',supplier)).toBeNull();
    expect(palletQuantityFor('Lămâi','g',supplier)).toBeNull();
    expect(isSturdy('Iceberg')).toBe(true);
    expect(isSturdy('Rucola')).toBe(false);
  });
  it('sums mixed supplier rows without changing kilograms', () => {
    const s = summarizePallets([{name:'Rucola',qty:600,unit:'kg',supplier},{name:'Rucola',qty:220,unit:'kg',supplier:'Alt furnizor'}]);
    expect(s.kg).toBe(820); expect(s.pallets).toBe(3);
    expect(s.byClass).toContainEqual({perPalletKg:300,kg:600,pallets:2});
  });
  it('uses identical pallets in supplier Excel and country manifest', () => {
    const data={supplier_name:supplier,items:[{product_name:'Lămâi',quantity:600,unit:'kg',expected_delivery_date:new Date('2026-12-30T12:00:00')} ]};
    const result=buildPurchaseOrderSheet(data);
    const rows=XLSX.utils.sheet_to_json<any[]>(result.ws, {header:1});
    const line=rows.find(r=>r[2]==='Lămâi'); expect(line?.[3]).toBe(600); expect(line?.[5]).toBe(2);
    const groups=groupManifest([{supplierId:'coast',supplier,name:'Lămâi',unit:'kg',qty:600}], [{supplier_id:'coast',country:'Spania'}]);
    expect(groups[0].pallets).toBe(2); expect(groups[0].unknown).toBe(0);
  });
  it('keeps each supplier coefficient for the same product and day in the truck', () => {
    const today='2026-12-29', day='2026-12-30';
    const row:OriginRow={key:'rucola',name:'Rucola',unit:'kg',productId:'rucola',snapshots:{[today]:10000},received:{},returned:{},outbound:{},commitments:{},actualConsumption:{},transferAvg:Array(7).fill(0),buffer:0,defaultSupplierName:supplier,defaultSupplierId:'coast',orderedPerDate:{[day]:820},orderLines:[{id:'1',day,supplierId:'coast',supplier,qty:600,status:'ordered'},{id:'2',day,supplierId:'other',supplier:'Alt furnizor',qty:220,status:'ordered'}]};
    const truck=composeWeek([row],today,{arrivalDay:()=>true,consolidate:false,min:0}).find(t=>t.day===day)!;
    expect(truck.ordered).toBe(3);
    const goods=manifestForItems(truck.items,[row]);
    expect(goods.find(g=>g.supplier===supplier)?.qty).toBe(600);
    expect(goods.find(g=>g.supplier==='Alt furnizor')?.qty).toBe(220);
    expect(groupManifest(goods,[]).reduce((s,g)=>s+g.pallets,0)).toBe(3);
  });
});
