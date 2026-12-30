import { createHorecaClientLookup, type HorecaGroupDefinition } from '../../../supabase/functions/_shared/horecaRules';

/** Presentation only: retain each customer's original picking rows and sessions. */
export function groupPickingRows<T extends { magazin: string; punct_livrare?: string }>(
  rows: T[], clients: any[], definitions: HorecaGroupDefinition[],
): { name: string; horeca: boolean; rows: T[] }[] {
  const lookup = createHorecaClientLookup(clients, definitions);
  const buckets = new Map<string | null, T[]>();
  for (const row of rows) {
    const group = lookup(row);
    buckets.set(group, [...(buckets.get(group) || []), row]);
  }
  return [
    ...definitions.filter(g => buckets.has(g.name)).map(g => ({ name: g.name, horeca: true, rows: buckets.get(g.name)! })),
    ...(buckets.has(null) ? [{ name: 'Alți clienți', horeca: false, rows: buckets.get(null)! }] : []),
  ];
}