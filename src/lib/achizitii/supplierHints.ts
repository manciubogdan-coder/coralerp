/** Price hints for one product when ordering: last invoiced price per supplier (Senior), list price valid on the
 *  delivery day, and the cheapest listed supplier. Pure: callers pass the price list and invoice lines. */
import { matchSupplier, type InvoiceLine, type PriceList } from './supplierPriceAudit';

const norm = (s: string) => s.replace(/['’]/g, '').toUpperCase().normalize('NFD').replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
/** App product names ("Salvie") vs list/Senior names ("SALVIE VRAC"): same words once packaging words are dropped. */
/** Packaging/size words dropped, single letters dropped (BULL'S), doubled letters collapsed (RADICCHIO/RADICHIO, BLOOD/BLOD, RICCIA/RICIA). */
const core = (s: string) => norm(s).split(' ').filter((w) => w.length > 1 && !['VRAC', 'BIO', 'KG', 'MARE', 'IT'].includes(w))
  .map((w) => w.replace(/(.)\1+/g, '$1')).join(' ');
export const sameProduct = (a: string, b: string) => { const x = core(a), y = core(b); return !!x && x === y; };
/** Senior invoice article vs app product: same core, or the invoice name extends the app name with extra words. */
const invoiceMatches = (art: string, product: string) => { const x = core(art), y = core(product); return !!y && (x === y || x.startsWith(y + ' ')); };
/** App supplier vs Senior partner, independent of the price list: every word of the shorter name appears in the longer one. */
const sameSupplier = (a: string, b: string) => {
  const wa = norm(a).split(' ').filter((w) => w.length > 2 && !['SRL', 'SPA', 'SAS', 'SNC', 'DI', 'DE'].includes(w));
  const wb = new Set(norm(b).split(' '));
  return wa.length > 0 && wa.every((w) => wb.has(w));
};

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
  const short = appSupplier ? (matchSupplier(appSupplier, list)
    ?? list.suppliers.find((s) => sameSupplier(appSupplier, s.name) || sameSupplier(s.name, appSupplier))?.name ?? null) : null;
  let last: InvoiceLine | null = null;
  for (const l of lines) {
    if (l.q <= 0 || l.peur == null || !invoiceMatches(l.art, product)) continue;
    if (!appSupplier || !(sameSupplier(appSupplier, l.sup) || (short != null && matchSupplier(l.sup, list) === short))) continue;
    if (!last || l.day > last.day) last = l;
  }
  let cheapest: SupplierHint['cheapest'] = null;
  for (const [supplier, price] of Object.entries(prices)) if (!cheapest || price < cheapest.price) cheapest = { supplier, price };
  const listPrice = short ? prices[short] ?? null : null;
  return { listExpired, listPrice, lastPrice: last?.peur ?? null, lastDay: last?.day ?? null, cheapest,
    isCheapest: cheapest && listPrice != null ? listPrice - cheapest.price <= 0.005 : null };
}
