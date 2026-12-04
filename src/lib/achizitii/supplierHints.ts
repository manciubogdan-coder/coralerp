/** Price hints for one product when ordering: last invoiced price per supplier (Senior), list price valid on the
 *  delivery day, and the cheapest listed supplier. Pure: callers pass the price list and invoice lines. */
import { matchSupplier, type InvoiceLine, type PriceList } from './supplierPriceAudit';

const norm = (s: string) => s.toUpperCase().normalize('NFD').replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export type SupplierHint = { listPrice: number | null; lastPrice: number | null; lastDay: string | null; cheapest: { supplier: string; price: number } | null; isCheapest: boolean | null };

/** List prices (EUR) per short supplier name for a product on a day. */
export function listPricesOn(list: PriceList, product: string, day: string): Record<string, number> {
  const out: Record<string, number> = {}, key = norm(product);
  if (list.periods?.length) {
    for (const p of list.periods) if (p.validFrom <= day && p.validTo >= day) {
      const row = p.items.find((i) => norm(i.product) === key);
      if (row && row.price > 0) out[p.supplier] = row.price;
    }
  } else {
    const row = list.items.find((i) => norm(i.product) === key);
    for (const [s, v] of Object.entries(row?.prices ?? {})) if (v > 0) out[s] = v;
  }
  return out;
}

export function supplierHint(list: PriceList, lines: InvoiceLine[], product: string, appSupplier: string, day: string): SupplierHint {
  const prices = listPricesOn(list, product, day);
  const short = appSupplier ? matchSupplier(appSupplier, list) : null;
  const key = norm(product);
  let last: InvoiceLine | null = null;
  for (const l of lines) {
    if (l.q <= 0 || l.peur == null || norm(l.art) !== key) continue;
    if (!short || matchSupplier(l.sup, list) !== short) continue;
    if (!last || l.day > last.day) last = l;
  }
  let cheapest: SupplierHint['cheapest'] = null;
  for (const [supplier, price] of Object.entries(prices)) if (!cheapest || price < cheapest.price) cheapest = { supplier, price };
  const listPrice = short ? prices[short] ?? null : null;
  return { listPrice, lastPrice: last?.peur ?? null, lastDay: last?.day ?? null, cheapest,
    isCheapest: cheapest && listPrice != null ? listPrice - cheapest.price <= 0.005 : null };
}
