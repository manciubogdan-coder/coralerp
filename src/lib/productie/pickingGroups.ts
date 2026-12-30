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

/** Same product and unit only; different pack sizes keep their own product IDs. */
export function pickingProductTotals(rows: any[]) {
  const groups = new Map<string, { key: string; name: string; unit: string; requested: number; counted: number; ready: boolean; rows: any[] }>();
  for (const row of rows) {
    const unit = row.unitate_masura || 'buc';
    const key = `${row.produs_id}|${unit}`;
    const group = groups.get(key) || { key, name: String(row.nume_produs || 'Produs').replace(/\s*\(\d+\)\s*$/, ''), unit, requested: 0, counted: 0, ready: true, rows: [] };
    group.requested += Number(row.cantitate_comandata ?? row.cantitate_produsa ?? 0);
    group.counted += Number(row.cantitate_numarata || 0);
    group.ready = group.ready && (row.gata_productie ?? row.gata ?? true);
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'ro'));
}

export function fullPickingUpdates(rows: any[]) {
  const pending = rows.filter(row => row.status === 'asteptare');
  if (pending.some(row => row.gata_productie === false)) throw new Error('Produsul nu este gata pentru toți clienții.');
  return pending.map(row => ({ id: row.id, cantitate_numarata: Number(row.cantitate_comandata || 0), cantitate_lipsa: 0, status: 'numarat',
    comanda_id: row.comanda_id || row.sesiune_lucru_id, produs_id: row.produs_id,
    cantitate_alocata: Number(row.cantitate_alocata || 0), direct_picking: row.direct_picking === true }));
}