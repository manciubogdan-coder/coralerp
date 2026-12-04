/** Price hints for one product when ordering: last invoiced price per supplier (Senior), list price valid on the
 *  delivery day, and the cheapest listed supplier. Pure: callers pass the price list and invoice lines. */
import { matchSupplier, type InvoiceLine, type PriceList } from './supplierPriceAudit';

const norm = (s: string) => s.toUpperCase().normalize('NFD').replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
/** App product names ("Salvie") vs list/Senior names ("SALVIE VRAC"): same words once packaging words are dropped. */
const core = (s: string) => norm(s).split(' ').filter((w) => w && !['VRAC', 'BIO', 'KG'].includes(w)).join(' ');
export const sameProduct = (a: string, b: string) => { const x = core(a), y = core(b); return !!x && x === y; };

export type SupplierHint = { listExpired: boolean; listPrice: number | null; lastPrice: number | null; lastDay: string | null; cheapest: { supplier: string; price: number } | null; isCheapest: boolean | null };

/** List prices (EUR) per short supplier name for a product on a day. */
export function listPricesOn(list: PriceList, product: string, day: string, latestIfExpired = false): Record<string, number> {
  const out: Record<string, number> = {};
  if (list.periods?.length) {
    const pick = new Map<string, (typeof list.periods)[number]>();
    for (const p of list.periods) if (p.validFrom <= day && (p.validTo >= day || latestIfExpired)) {
      const cur = pick.get(p.supplier);
      if (!cur || (cur.validTo < day && p.validFrom > cur.validFrom) || p.validTo >= day) pick.set(p.supplier, p);
    }
    for (const p of pick.values()) {
      const row = p.items.find((i) => sameProduct(i.product, product));
      if (row && row.price > 0) out[p.supplier] = row.price;
    }
  } else {
    const row = list.items.find((i) => sameProduct(i.product, product));
    for (const [s, v] of Object.entries(row?.prices ?? {})) if (v > 0) out[s] = v;
  }
  return out;
}

export function supplierHint(list: PriceList, lines: InvoiceLine[], product: string, appSupplier: string, day: string): SupplierHint {
  let prices = listPricesOn(list, product, day), listExpired = false;
  if (!Object.keys(prices).length) { prices = listPricesOn(list, product, day, true); listExpired = Object.keys(prices).length > 0; }
  const short = appSupplier ? matchSupplier(appSupplier, list) : null;
  let last: InvoiceLine | null = null;
  for (const l of lines) {
    if (l.q <= 0 || l.peur == null || !sameProduct(l.art, product)) continue;
    if (!short || matchSupplier(l.sup, list) !== short) continue;
    if (!last || l.day > last.day) last = l;
  }
  let cheapest: SupplierHint['cheapest'] = null;
  for (const [supplier, price] of Object.entries(prices)) if (!cheapest || price < cheapest.price) cheapest = { supplier, price };
  const listPrice = short ? prices[short] ?? null : null;
  return { listExpired, listPrice, lastPrice: last?.peur ?? null, lastDay: last?.day ?? null, cheapest,
    isCheapest: cheapest && listPrice != null ? listPrice - cheapest.price <= 0.005 : null };
}
