import { FORECAST_GROUP_ORDER, PACK_TYPES, forecastGroupOf, packGroupOf } from './forecastGroups';

type Product = { name: string; unit?: string | null; group?: string };
const normalize = (value: string) => value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
// Unit labels differ between projection and historical orders; they are not product identity.
const key = (product: Product) => normalize(product.name);
/** Products the owner wants at the end of every projection list and document. */
const LIST_TAIL = new Set(['lolobiondo', 'test', 'test2']);
export const isListTail = (name: string) => LIST_TAIL.has(normalize(name));
export const productOrderKey = (name: string) => normalize(name);
/**
 * Fixed list order: the buyer's saved order first, products never arranged after them alphabetically,
 * Lolo Biondo/Test/Test2 last. Never by stock, so the list looks the same every day.
 */
export function sortBySavedOrder<T extends { name: string }>(items: T[], saved: string[] = []): T[] {
  const ranks = new Map<string, number>();
  saved.forEach((k, i) => { if (!ranks.has(k)) ranks.set(k, i); });
  const rank = (i: T) => ranks.get(normalize(i.name)) ?? Infinity;
  return [...items].sort((a, b) => (isListTail(a.name) ? 1 : 0) - (isListTail(b.name) ? 1 : 0)
    || (rank(a) === rank(b) ? 0 : rank(a) - rank(b))
    || a.name.localeCompare(b.name, 'ro', { sensitivity: 'base', numeric: true }));
}
const storageKey = (type: string) => `purchase-document-order-v1:${type}`;
const snapshots = new Map<string, string[]>();
const browserStores = (): Storage[] => {
  const stores: Storage[] = [];
  try { if (typeof localStorage !== 'undefined') stores.push(localStorage); } catch { /* blocked storage */ }
  try { if (typeof sessionStorage !== 'undefined') stores.push(sessionStorage); } catch { /* blocked storage */ }
  return stores;
};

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
  // localStorage survives reloads and other tabs: Istoric comenzi can be opened before the projection finishes loading.
  for (const store of browserStores()) { try { store.setItem(storageKey(type), JSON.stringify(order)); } catch { /* memory works without browser storage */ } }
}

/** Sort a copy, leaving order quantities, supplier grouping and dates untouched. */
export function orderDocumentProducts<T>(items: T[], productOf: (item: T) => Product, type = 'materii-prime'): T[] {
  let snapshot = snapshots.get(type);
  if (!snapshot) {
    for (const store of browserStores()) {
      try {
        const saved: unknown = JSON.parse(store.getItem(storageKey(type)) || 'null');
        if (Array.isArray(saved) && saved.every(value => typeof value === 'string')) {
          snapshot = saved.map(value => normalize(value.split('|')[0]));
          break;
        }
      } catch { /* no current projection: preserve within-group input order */ }
    }
  }
  const ranks = new Map<string, number>();
  (snapshot || []).forEach((value, index) => { if (!ranks.has(value)) ranks.set(value, index); });
  const grouped = projectionProductOrder(items.map(item => ({ ...productOf(item), item })), type);
  return grouped.sort((a, b) => (isListTail(a.name) ? 1 : 0) - (isListTail(b.name) ? 1 : 0) || (ranks.get(key(a)) ?? Infinity) - (ranks.get(key(b)) ?? Infinity)).map(p => p.item);
}