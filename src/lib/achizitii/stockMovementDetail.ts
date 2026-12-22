import { materialQuantity, transferStockQuantity } from '@/lib/forecastReconciliation';

export interface StockMovement {
  id: string; date: string; kind: string; document: string; lot: string;
  quantity: number; unit: string; effect: number | null; notes: string;
  before?: number | null; after?: number | null;
}
export const stockProductKey = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
export function matchesStockProduct(item: any, product: { name: string; productId?: string }) {
  // Same name-first resolution as the forecast; a conflicting name must not borrow another product's ID.
  return item.name ? stockProductKey(item.name) === stockProductKey(product.name) : !!product.productId && item.product_id === product.productId;
}
export function receiptMovement(r: any): StockMovement {
  const q = materialQuantity(r.original_quantity ?? r.net_quantity, r.unit);
  return { id: `receipt-${r.id}`, date: r.receipt_date, kind: 'Recepție', document: r.entry_number || r.document_number || '—', lot: r.lot_number || '—', quantity: q, unit: r.unit, effect: q, notes: r.notes || '' };
}
export function transferMovement(t: any, header: any, inv: any): StockMovement {
  const q = transferStockQuantity(t, inv.unit);
  return { id: `transfer-${t.id}`, date: header.transfer_date, kind: `Transfer → ${header.destination || 'destinație nespecificată'}`, document: header.document_number || header.id, lot: inv.lot_number || '—', quantity: q, unit: inv.unit, effect: -q, notes: header.notes || '' };
}
const ACTIONS: Record<string, string> = { add: 'Adăugare stoc', remove: 'Scădere stoc', set: 'Setare stoc', transfer_out: 'Ieșire transfer (jurnal)', transfer_in: 'Intrare transfer (jurnal)', return: 'Retur', return_from_production: 'Retur din producție' };
export function historyMovement(h: any): StockMovement {
  const q = materialQuantity(h.quantity, h.unit);
  const before = h.previous_quantity == null ? null : materialQuantity(h.previous_quantity, h.unit);
  const effect = h.action === 'set' ? (before == null ? null : q - before)
    : ['remove', 'transfer_out'].includes(h.action) ? -q
    : ['add', 'transfer_in', 'return', 'return_from_production'].includes(h.action) ? q : null;
  const after = h.action === 'set' ? q : before != null && effect != null ? before + effect : null;
  return { id: `history-${h.id}`, date: h.operation_date, kind: ACTIONS[h.action] || `Jurnal: ${h.action}`, document: h.document_number || '—', lot: h.lot_number || '—', quantity: q, unit: h.unit, effect, before, after, notes: h.notes || '' };
}
