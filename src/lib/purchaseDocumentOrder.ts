import { FORECAST_GROUP_ORDER, PACK_TYPES, forecastGroupOf, packGroupOf } from './forecastGroups';

type Product = { name: string; unit?: string | null; group?: string };
const normalize = (value: string) => value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
// Unit labels differ between projection and historical orders; they are not product identity.
const key = (product: Product) => normalize(product.name);
const storageKey = (type: string) => `purchase-document-order-v1:${type}`;
const snapshots = new Map<string, string[]>();

/** Preserve the projection's within-group order (which depends on live stock). */
export function projectionProductOrder<T extends Product>(products: T[], type: string): T[] {
  const groupOf = type === 'materii-prime' ? forecastGroupOf : packGroupOf;
  const known = type === 'materii-prime' ? FORECAST_GROUP_ORDER : PACK_TYPES.map(([group]) => group);
  const productGroup = (p: Product) => p.group || groupOf(p.name);
  const groups = [...known, ...[...new Set(products.map(productGroup))].filter(g => !known.includes(g)).sort()];
  return groups.flatMap(group => products.filter(p => productGroup(p) === group));
}

export function rememberProjectionOrder(products: Product[], type: string): void {
  if (!products.length) return;
  const order = projectionProductOrder(products, type).map(key);
  snapshots.set(type, order);
  try { sessionStorage.setItem(storageKey(type), JSON.stringify(order)); } catch { /* memory works without browser storage */ }
}

/** Sort a copy, leaving order quantities, supplier grouping and dates untouched. */
export function orderDocumentProducts<T>(items: T[], productOf: (item: T) => Product, type = 'materii-prime'): T[] {
  let snapshot = snapshots.get(type);
  if (!snapshot) {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey(type)) || 'null');
      if (Array.isArray(saved) && saved.every(value => typeof value === 'string')) {
        snapshot = saved.map(value => normalize(value.split('|')[0]));
      }
    } catch { /* no current projection: preserve within-group input order */ }
  }
  const ranks = new Map<string, number>();
  (snapshot || []).forEach((value, index) => { if (!ranks.has(value)) ranks.set(value, index); });
  const grouped = projectionProductOrder(items.map(item => ({ ...productOf(item), item })), type);
  return grouped.sort((a, b) => (ranks.get(key(a)) ?? Infinity) - (ranks.get(key(b)) ?? Infinity)).map(p => p.item);
}