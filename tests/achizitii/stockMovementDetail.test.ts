import { describe, expect, it } from 'vitest';
import { historyMovement, receiptMovement, transferMovement, matchesStockProduct } from '../../src/lib/achizitii/stockMovementDetail';
describe('stock day detail', () => {
  it('includes destruction transfers as stock outflows using net quantity, not gross', () => {
    const t = transferMovement({ id: 't', quantity: 110, net_quantity: 100, unit: 'kg' }, { id: 'h', transfer_date: '2026-12-19', destination: 'Distrugere' }, { unit: 'kg' });
    expect(t.kind).toBe('Transfer → Distrugere'); expect(t.effect).toBe(-100);
  });
  it('shows a set correction as new minus previous, preserving an explicit previous zero', () => {
    expect(historyMovement({ action: 'set', quantity: 80, previous_quantity: 100, unit: 'kg' })).toMatchObject({ before: 100, after: 80, effect: -20 });
    expect(historyMovement({ action: 'set', quantity: 20, previous_quantity: 0, unit: 'kg' }).effect).toBe(20);
    expect(historyMovement({ action: 'set', quantity: 20, unit: 'kg' }).effect).toBeNull();
  });
  it('shows receipts and returns as incoming and never guesses unknown journal actions', () => {
    expect(receiptMovement({ original_quantity: 0, net_quantity: 10, unit: 'kg' }).effect).toBe(0);
    expect(historyMovement({ action: 'return_from_production', quantity: 10, unit: 'kg' }).effect).toBe(10);
    expect(historyMovement({ action: 'unknown', quantity: 10, unit: 'kg' }).effect).toBeNull();
  });
  it('matches only the selected product using the forecast name-first identity', () => {
    const p = { productId: 'p', name: 'Spanac Mare' };
    expect(matchesStockProduct({ name: ' SPÁNAC mare ', product_id: 'old' }, p)).toBe(true);
    expect(matchesStockProduct({ name: 'Baby Spanac', product_id: 'p' }, p)).toBe(false);
    expect(matchesStockProduct({ product_id: 'p' }, p)).toBe(true);
  });
});
