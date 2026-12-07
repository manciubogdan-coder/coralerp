export interface PurchaseOrderItem {
  product_code: string | null;
  product_name: string;
  quantity: number;
  unit: string;
  expected_delivery_date: Date | null;
}

export interface PurchaseOrderData {
  supplier_name: string;
  items: PurchaseOrderItem[];
  order_date?: Date;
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
