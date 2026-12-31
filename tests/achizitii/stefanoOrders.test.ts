import { describe, expect, it } from 'vitest';
import { isStefanoSupplier, purchaseOrderRecipient, routePurchaseOrders, purchaseOrderSourceNote } from '../../src/lib/purchaseOrderIdentity';

const item = { product_code: 'RUC', product_name: 'RUCOLA VRAC', quantity: 100, unit: 'kg', expected_delivery_date: new Date('2027-01-05T12:00:00') };
describe('Orders collected by Stefano', () => {
  it.each(['Azienda Agricola De Divitiis Anielo', 'De Divitiis Aniello Az. Agr.', 'Ortonatura', 'Priante Luca', 'TIRAPELLE G&D', 'Alfagricola di Antonio Alfano'])('routes %s to Stefano, keeping the source', supplier => {
    expect(isStefanoSupplier(supplier)).toBe(true);
    expect(purchaseOrderRecipient(supplier, 'materii-prime')).toBe('Stefano (Agora)');
    expect(routePurchaseOrders([{ supplier_name: supplier, items: [item] }], 'materii-prime')[0].items[0].source_supplier_name).toBe(supplier);
    expect(purchaseOrderSourceNote(supplier, 'materii-prime')).toContain(supplier);
  });
  it.each(['Alphacom Italia', 'Coastline Farms', 'Kenya', 'Magnani', 'Natural Leaf', 'Nonalfagricola'])('leaves %s outside the group', supplier => {
    expect(purchaseOrderRecipient(supplier, 'materii-prime')).toBe(supplier);
  });
  it.each(['ambalaje', 'etichete'])('does not route other warehouses: %s', inventory => {
    expect(purchaseOrderRecipient('Ortonatura', inventory)).toBe('Ortonatura');
    expect(purchaseOrderSourceNote('Ortonatura', inventory)).toBe('');
  });
  it('creates one Stefano order without merging product lines, quantities or sources', () => {
    const source = [{ supplier_name: 'Ortonatura', items: [item] }, { supplier_name: 'Priante Luca', items: [{ ...item, quantity: 200 }] }, { supplier_name: 'Coastline Farms', items: [{ ...item, quantity: 600 }] }];
    const orders = routePurchaseOrders(source, 'materii-prime');
    expect(orders.map(o => o.supplier_name)).toEqual(['Stefano (Agora)', 'Coastline Farms']);
    expect(orders[0].items.map(i => [i.source_supplier_name, i.quantity])).toEqual([['Ortonatura', 100], ['Priante Luca', 200]]);
    expect(orders[1].items[0].quantity).toBe(600);
    expect(routePurchaseOrders(orders, 'materii-prime')).toEqual(orders);
    expect(source[0].items).toHaveLength(1);
  });
});