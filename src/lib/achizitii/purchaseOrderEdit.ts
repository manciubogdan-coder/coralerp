export type PurchaseInventoryType = 'materii-prime' | 'ambalaje' | 'etichete';
export function purchaseOrderTables(type: PurchaseInventoryType) {
  const prefix = type === 'materii-prime' ? '' : `${type}_`;
  return { orders: `${prefix}product_orders`, suppliers: `${prefix}suppliers` };
}
export interface PurchaseOrderEditForm { supplierId: string; quantity: string; delivery: string; status: string; notes: string }
export function purchaseOrderEditPatch(form: PurchaseOrderEditForm) {
  const quantity = Number(form.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Cantitatea trebuie să fie mai mare ca 0.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.delivery) || new Date(`${form.delivery}T12:00:00Z`).toISOString().slice(0,10) !== form.delivery) throw new Error('Alege o dată de livrare validă.');
  if (!['pending','ordered','delivered','cancelled'].includes(form.status)) throw new Error('Alege un status valid.');
  return { supplier_id: form.supplierId || null, quantity_ordered: quantity, expected_delivery_date: form.delivery, status: form.status, notes: form.notes.trim() || null };
}
