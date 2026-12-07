import { describe,it,expect } from 'vitest';
import { purchaseOrderTables,purchaseOrderEditPatch } from '@/lib/achizitii/purchaseOrderEdit';
describe('edit supplier orders from forecast',()=>{
 it.each(['materii-prime','ambalaje','etichete'] as const)('updates only the selected warehouse %s',type=>{const tables=purchaseOrderTables(type);expect(tables).toEqual(type==='materii-prime'?{orders:'product_orders',suppliers:'suppliers'}:type==='ambalaje'?{orders:'ambalaje_product_orders',suppliers:'ambalaje_suppliers'}:{orders:'etichete_product_orders',suppliers:'etichete_suppliers'});});
 it('preserves decimal quantities, supplier and chosen delivery date',()=>{expect(purchaseOrderEditPatch({supplierId:'supplier-2',quantity:'125.75',delivery:'2026-12-10',status:'ordered',notes:' Promoție '})).toEqual({supplier_id:'supplier-2',quantity_ordered:125.75,expected_delivery_date:'2026-12-10',status:'ordered',notes:'Promoție'});});
 it.each(['0','-1','NaN','Infinity'])('rejects invalid quantity %s',quantity=>expect(()=>purchaseOrderEditPatch({supplierId:'',quantity,delivery:'2026-12-10',status:'ordered',notes:''})).toThrow());
 it('rejects an impossible delivery date',()=>expect(()=>purchaseOrderEditPatch({supplierId:'',quantity:'1',delivery:'2026-02-30',status:'ordered',notes:''})).toThrow());
});
