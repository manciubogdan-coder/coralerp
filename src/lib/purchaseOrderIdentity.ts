export interface PurchaseOrderItem {
  product_code: string | null;
  product_name: string;
  quantity: number;
  unit: string;
  expected_delivery_date: Date | null;
  source_supplier_name?: string;
}

export interface PurchaseOrderData {
  supplier_name: string;
  items: PurchaseOrderItem[];
  order_date?: Date;
}

/** Only the supplier families explicitly assigned to Stefano by the owner. */
export function isStefanoSupplier(name: string): boolean {
  const text = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ');
  return /\b(DE DIVITIIS|ORTONATURA|PRIANTE LUCA|TIRAPELLE|ALFAGRICOLA)\b/.test(text);
}

export function purchaseOrderRecipient(supplier: string, inventoryType?: string): string {
  return inventoryType === 'materii-prime' && isStefanoSupplier(supplier) ? 'Stefano (Agora)' : supplier;
}

/** Keep the selected supplier on each line; grouping changes only the document recipient. */
export function routePurchaseOrders(orders: PurchaseOrderData[], inventoryType?: string): PurchaseOrderData[] {
  const grouped = new Map<string, PurchaseOrderData>();
  for (const order of orders) {
    const recipient = purchaseOrderRecipient(order.supplier_name, inventoryType);
    const items = order.items.map(item => recipient === order.supplier_name ? item : {
      ...item, source_supplier_name: item.source_supplier_name || order.supplier_name,
    });
    const key = recipient === 'Stefano (Agora)' ? recipient : `direct:${order.supplier_name}`;
    const existing = grouped.get(key);
    if (existing) existing.items.push(...items);
    else grouped.set(key, { ...order, supplier_name: recipient, items: [...items] });
  }
  return [...grouped.values()];
}

export function purchaseOrderSourceNote(supplier: string, inventoryType?: string): string {
  const recipient = purchaseOrderRecipient(supplier, inventoryType);
  return recipient === supplier ? '' : `Comandă către ${recipient}; furnizor sursă: ${supplier}`;
}

export const PURCHASE_ORDER_COMPANY = {
  name: "SC Coral Biogreens SRL",
  cui: "RO22867705",
  address: "România, jud. Bihor, sat Mădăras, nr. 483",
  terms: "Atenție: a se livra la data specificată.",
} as const;

/** Only raw-material orders ask the supplier one day before the desired delivery date. */
export const shiftsDeliveryDateForDocument = (inventoryType?: string | null): boolean =>
  inventoryType === "materii-prime";

export const documentDeliveryDate = (date: Date, shift = true): Date => {
  if (!shift) return new Date(date.getTime());
  const shifted = new Date(date.getTime());
  shifted.setDate(shifted.getDate() - 1);
  return shifted;
};

/** CMD is the permanent series; the number contains the order day and a three-digit suffix. */
export const generatePurchaseOrderNumber = (now = new Date(), random = Math.random): string => {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const suffix = Math.floor(random() * 1000).toString().padStart(3, "0");
  return `CMD-${year}${month}${day}-${suffix}`;
};
