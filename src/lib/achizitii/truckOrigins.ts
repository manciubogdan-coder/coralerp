import { supplierCountry, type TransportOrigin } from '../../../supabase/functions/_shared/truckOriginRules';
import { dailyOrders, HORIZON, LOOK_DAYS, type TruckItem } from './truckBuilder';
import { addDays, type RadarRow } from './truckRadar';
import { palletsFor } from '../forecastGroups';
export { supplierCountry };
export type { TransportOrigin };
export interface OriginOrderLine { id: string; day: string; supplierId?: string | null; supplier: string; qty: number; status: string; orderDate?: string | null }
export interface OriginRow extends RadarRow { code?: string | null; defaultSupplierId?: string | null; defaultSupplierName?: string | null; orderLines?: OriginOrderLine[] }
export interface ManifestLine { orderId?: string | null; supplierId: string | null; supplier: string; name: string; code?: string | null; unit: string; qty: number; proposed?: boolean }
export type ManifestGoods = ManifestLine & { pallets: number | null };
/** `trucks` is set when the day's goods are split across trucks (truckLoads); documents then print one section per truck. */
export interface ManifestCountry { country: string; lines: ManifestGoods[]; pallets: number; unknown: number; trucks?: { index: number; lines: ManifestGoods[]; pallets: number }[] }
export function groupManifest(lines: ManifestLine[], origins: TransportOrigin[]): ManifestCountry[] {
  const groups = new Map<string, ManifestCountry>();
  for (const line of lines) {
    if (!(line.qty > 0)) continue;
    const country = supplierCountry(line.supplierId, line.supplier, origins);
    const group = groups.get(country) || { country, lines: [], pallets: 0, unknown: 0 };
    const pallets = palletsFor(line.name, line.qty, line.unit, line.supplier);
    group.lines.push({ ...line, pallets }); group.pallets += pallets ?? 0; if (pallets === null) group.unknown++;
    groups.set(country, group);
  }
  return [...groups.values()].sort((a,b) => a.country === 'Italia' ? -1 : b.country === 'Italia' ? 1 : a.country.localeCompare(b.country));
}
export function proposedSupplier(row: OriginRow) {
  const last = [...(row.orderLines || [])].filter(l => l.supplierId && !['cancelled','canceled'].includes(l.status)).sort((a,b) => (b.orderDate || b.day).localeCompare(a.orderDate || a.day))[0];
  return { supplierId: last?.supplierId || row.defaultSupplierId || null, supplier: last?.supplier || row.defaultSupplierName || 'Furnizor necunoscut' };
}
/** Calculate the shortfall ONCE using every delivery; split only the transport, not the stock projection. */
export function rowsByCountry(rows: OriginRow[], origins: TransportOrigin[], today: string, horizon = HORIZON): Map<string, OriginRow[]> {
  const days = Array.from({length: horizon + LOOK_DAYS + 5}, (_,i) => addDays(today,i));
  const groups = new Map<string, OriginRow[]>();
  for (const row of rows) {
    const suggestionCountry = supplierCountry(proposedSupplier(row).supplierId, proposedSupplier(row).supplier, origins);
    const countries = new Map<string, Record<string,number>>();
    for (const [day, qty] of Object.entries(row.orderedPerDate || {})) {
      let remaining = qty;
      for (const line of row.orderLines || []) {
        if (line.day !== day || !['pending','ordered'].includes(line.status) || !(remaining > 0)) continue;
        const country = supplierCountry(line.supplierId, line.supplier, origins);
        const dates = countries.get(country) || {}; const take = Math.min(remaining, Math.max(0,line.qty));
        dates[day] = (dates[day] || 0) + take; remaining -= take; countries.set(country, dates);
      }
      if (remaining > 0) { const dates = countries.get('Neatribuit') || {}; dates[day] = (dates[day] || 0) + remaining; countries.set('Neatribuit',dates); }
    }
    if (!countries.has(suggestionCountry)) countries.set(suggestionCountry, {});
    const plan = dailyOrders(row, days, today);
    for (const [country, orderedPerDate] of countries) {
      const list = groups.get(country) || [];
      list.push({ ...row, defaultSupplierId: proposedSupplier(row).supplierId, defaultSupplierName: proposedSupplier(row).supplier, orderLines: row.orderLines?.filter(l => supplierCountry(l.supplierId,l.supplier,origins) === country), orderedPerDate, transportPlan: Object.fromEntries(days.map((d,i) => [d, country === suggestionCountry ? plan[i] : 0])) });
      groups.set(country,list);
    }
  }
  return groups;
}
export function manifestForItems(items: TruckItem[], rows: OriginRow[]): ManifestLine[] {
  return items.flatMap(item => {
    const row = rows.find(r => r.key === item.key); if (!row) return [];
    const base = { name: item.name, code: row.code, unit: item.unit || 'kg' };
    if (!item.ordered) return [{...base, ...proposedSupplier(row), qty: item.kg, proposed: true}];
    let remaining = item.kg; const lines: ManifestLine[] = [];
    for (const line of row.orderLines || []) {
      if (item.supplier && line.supplier !== item.supplier) continue;
      if (line.day !== item.due || !['pending','ordered'].includes(line.status) || remaining <= 0) continue;
      const qty = Math.min(remaining, Math.max(0,line.qty)); remaining -= qty;
      if (qty) lines.push({...base, orderId: line.id, supplierId: line.supplierId || null, supplier: line.supplier, qty});
    }
    if (remaining > 0) lines.push({...base, supplierId:null, supplier:'Furnizor necunoscut', qty:remaining});
    return lines;
  });
}

export interface TransportEditLine {id:string;name:string;kg:number;due?:string}
/** Existing draft goods follow the supplier when its origin changes, never disappear from the plan. */
export function routeTransportEdits(edits:Record<string,TransportEditLine[]>,rows:OriginRow[],origins:TransportOrigin[]) {
  const routed:Record<string,TransportEditLine[]> = {};
  for (const [key,lines] of Object.entries(edits)) {
    const [source,day] = key.includes('|') ? key.split('|') : ['Italia',key];
    if (!lines.length) routed[source+'|'+day] ||= [];
    for (const line of lines) {
      const row=rows.find(r=>r.name.trim().toLowerCase()===line.name.trim().toLowerCase());
      const supplier=row ? proposedSupplier(row) : null;
      const country=supplier ? supplierCountry(supplier.supplierId,supplier.supplier,origins) : source;
      (routed[country+'|'+day] ||= []).push(line);
    }
  }
  return routed;
}
