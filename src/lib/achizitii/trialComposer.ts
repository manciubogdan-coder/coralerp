import { addDays, dayDemand, project, type RadarRow } from './truckRadar';
import { forecastGroupOf, palletQuantityFor, type PalletSupplierRow } from '../forecastGroups';
import { proposedSupplier, supplierCountry, type OriginRow, type TransportOrigin } from './truckOrigins';

export interface TrialLine {
  row: OriginRow; supplier: string; per: number | null; step: number;
  daily: { day: string; consumption: number; ordered: number; before: number | null; after: number | null; need: number }[];
  immediate: number; cumulative: number; quantity: number; pallets: number;
  urgent: boolean; earlyShortage: boolean; coveredUntil: string | null; rounding: number;
}
export interface TrialPlan { lines: TrialLine[]; days: number; pallets: number; existingPallets: number; target: number; gap: number; urgentPallets: number; unknown: string[]; unavailable: string[]; overflow: boolean }
const EPS = 1e-7;
/** Read-only experiment: one global stock projection, never country-split stock or invented deliveries. */
export function trialPlan(rows: (RadarRow & PalletSupplierRow)[], today: string, arrival: string,
  options: { target?: number; days?: number; half?: boolean; country?: string; origins?: TransportOrigin[] } = {}): TrialPlan {
  const target = options.target ?? 26, maxDays = Math.min(5, Math.max(1, options.days ?? 4));
  const dates: string[] = [];
  for (let d = today; d <= addDays(arrival, 14); d = addDays(d, 1)) dates.push(d);
  let existingPallets = 0;
  const unknownExisting = new Set<string>();
  for (const row of rows) {
    const r=row as OriginRow, lines=(r.orderLines||[]).filter(l=>l.day===arrival&&['pending','ordered'].includes(l.status));
    let remaining=Math.max(0,row.orderedPerDate[arrival]||0);
    for (const l of lines) {
      const take=Math.min(remaining,Math.max(0,l.qty)); remaining-=take;
      const per=palletQuantityFor(row.name,row.unit,l.supplier);
      if(!options.country||supplierCountry(l.supplierId,l.supplier,options.origins||[])===options.country) {
        if(per) existingPallets+=take/per; else if(take>0) unknownExisting.add(row.name);
      }
    }
    const s=proposedSupplier(r), per=palletQuantityFor(row.name,row.unit,s.supplier);
    if(remaining&&(!options.country||supplierCountry(s.supplierId,s.supplier,options.origins||[])===options.country)) {
      if(per) existingPallets+=remaining/per; else unknownExisting.add(row.name);
    }
  }
  const prepared = rows.flatMap(row => {
    const r = row as OriginRow, supplier = proposedSupplier(r);
    if (options.country && supplierCountry(supplier.supplierId, supplier.supplier, options.origins || []) !== options.country) return [];
    const per = palletQuantityFor(row.name, row.unit, supplier.supplier);
    const herb = (row.group || forecastGroupOf(row.name)) === 'Aromate';
    const step = herb ? 1 : per ? per * (options.half && per === 220 ? .5 : 1) : 1;
    const projection = project(row, dates, today, row.orderedPerDate).map((p,i)=>({...p,day:dates[i]}));
    const daily = projection.filter(p => p.day > arrival).map(p => ({ day: p.day, consumption: dayDemand(row, p.day, today),
      ordered: row.orderedPerDate[p.day] || 0, before: p.closing, after: p.closing, need: p.closing == null ? 0 : Math.max(0, (row.buffer || 0) - p.closing) }));
    const immediate = daily[0]?.need || 0;
    // 3-day limit for leaves/herbs, 5 for sturdy goods; supplier-specific pallet norm does not classify freshness.
    const limit = herb || (palletQuantityFor(row.name, row.unit) || 0) < 400 ? 3 : 5;
    return [{ row: r, supplier: supplier.supplier, per, step, daily, immediate, limit,
      earlyShortage: projection.some(p => p.day <= arrival && p.closing != null && p.closing < -EPS) }];
  });
  const quantity = (need: number, step: number) => need > EPS ? Math.ceil((need - EPS) / step) * step : 0;
  const compose = (days: number): TrialLine[] => prepared.map(p => {
    const cumulative = Math.max(0, ...p.daily.slice(0, Math.min(days, p.limit)).map(d => d.need));
    const qty = quantity(cumulative, p.step);
    const daily = p.daily.map(d => ({ ...d, after: d.before == null ? null : d.before + qty }));
    let coveredUntil: string | null = null;
    for (const d of daily) { if (d.after == null || d.after < -EPS) break; coveredUntil = d.day; }
    return { ...p, cumulative, quantity: qty, pallets: p.per ? qty / p.per : 0, rounding: qty - cumulative,
      urgent: p.immediate > EPS, daily, coveredUntil };
  });
  const total = (ls: TrialLine[]) => existingPallets + ls.reduce((s, l) => s + l.pallets, 0);
  let days = 1, lines = compose(days);
  const urgentPallets = total(lines);
  while (days < maxDays && total(lines) < target - EPS) lines = compose(++days);
  // Undo only optional increments, never remove the quantity needed for the first day.
  if (urgentPallets <= target + EPS) {
    const reducible = [...lines].sort((a,b) => b.rounding - a.rounding || b.cumulative - a.cumulative);
    for (const l of reducible) {
      const minimum = quantity(l.immediate, l.step);
      while (l.per && l.quantity - l.step >= minimum - EPS && total(lines) - l.step / l.per >= target - EPS) {
        l.quantity -= l.step; l.pallets = l.quantity / l.per;
      }
      l.rounding = Math.max(0, l.quantity - l.cumulative);
      l.daily = l.daily.map(d => ({ ...d, after: d.before == null ? null : d.before + l.quantity }));
      l.coveredUntil = null;
      for (const d of l.daily) { if (d.after == null || d.after < -EPS) break; l.coveredUntil = d.day; }
    }
  }
  const pallets = total(lines);
  return { lines, days, pallets, existingPallets, target, gap: target - pallets, urgentPallets, overflow: pallets > target + EPS,
    unavailable: lines.filter(l=>l.daily.some(d=>d.before==null)).map(l=>l.row.name),
    unknown: [...new Set([...unknownExisting,...lines.filter(l => l.quantity > 0 && !l.per).map(l => l.row.name)])] };
}