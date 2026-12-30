import { addDays, dayDemand, project, type RadarRow } from './truckRadar';
import { forecastGroupOf, palletQuantityFor, type PalletSupplierRow } from '../forecastGroups';
import { proposedSupplier, supplierCountry, type OriginRow, type TransportOrigin } from './truckOrigins';
import { isArrivalDay, TINY, TRUCK_MAX, TRUCK_MIN } from './truckBuilder';

export interface TrialLine {
  row: OriginRow; supplier: string; per: number | null; step: number;
  daily: { day: string; consumption: number; ordered: number; before: number | null; after: number | null; need: number }[];
  immediate: number; cumulative: number; quantity: number; pallets: number;
  urgent: boolean; earlyShortage: boolean; coveredUntil: string | null; rounding: number;
  pastShortage: number;
  /** Days after arrival the goods may still be used (leaves/herbs 3, heads 5). */
  limit: number;
}
export interface TrialPlan { lines: TrialLine[]; days: number; pallets: number; existingPallets: number; target: number; gap: number; urgentPallets: number; unknown: string[]; unavailable: string[]; overflow: boolean }
const EPS = 1e-7;
/** Pallets already ordered for one arrival day from the chosen country (real orders only). */
export function existingLoad(rows: (RadarRow & PalletSupplierRow)[], arrival: string,
  options: { country?: string; origins?: TransportOrigin[] } = {}) {
  let pallets = 0;
  const unknown = new Set<string>();
  for (const row of rows) {
    const r=row as OriginRow, lines=(r.orderLines||[]).filter(l=>l.day===arrival&&['pending','ordered'].includes(l.status));
    let remaining=Math.max(0,row.orderedPerDate[arrival]||0);
    for (const l of lines) {
      const take=Math.min(remaining,Math.max(0,l.qty)); remaining-=take;
      const per=palletQuantityFor(row.name,row.unit,l.supplier);
      if(!options.country||supplierCountry(l.supplierId,l.supplier,options.origins||[])===options.country) {
        if(per) pallets+=take/per; else if(take>0) unknown.add(row.name);
      }
    }
    const s=proposedSupplier(r), per=palletQuantityFor(row.name,row.unit,s.supplier);
    if(remaining&&(!options.country||supplierCountry(s.supplierId,s.supplier,options.origins||[])===options.country)) {
      if(per) pallets+=remaining/per; else unknown.add(row.name);
    }
  }
  return { pallets, unknown };
}
/** Read-only experiment: one global stock projection, never country-split stock or invented deliveries. */
export function trialPlan(rows: (RadarRow & PalletSupplierRow)[], today: string, arrival: string,
  options: { target?: number; days?: number; half?: boolean; country?: string; origins?: TransportOrigin[]; mandatoryDays?: number; frozen?: boolean } = {}): TrialPlan {
  const target = options.target ?? 26, maxDays = Math.min(5, Math.max(1, options.days ?? 4));
  const dates: string[] = [];
  for (let d = today; d <= addDays(arrival, 14); d = addDays(d, 1)) dates.push(d);
  const existing = existingLoad(rows, arrival, options);
  const existingPallets = existing.pallets, unknownExisting = existing.unknown;
  const prepared = rows.flatMap(row => {
    const r = row as OriginRow, supplier = proposedSupplier(r);
    if (options.country && supplierCountry(supplier.supplierId, supplier.supplier, options.origins || []) !== options.country) return [];
    const per = palletQuantityFor(row.name, row.unit, supplier.supplier);
    const herb = (row.group || forecastGroupOf(row.name)) === 'Aromate';
    const step = herb ? 1 : per ? per * (options.half && per === 220 ? .5 : 1) : 1;
    const projection = project(row, dates, today, row.orderedPerDate).map((p,i)=>({...p,day:dates[i]}));
    const pastShortage = Math.max(0, -(projection.find(p=>p.day===arrival)?.closing || 0));
    const daily = projection.filter(p => p.day > arrival).map(p => ({ day: p.day, consumption: dayDemand(row, p.day, today),
      ordered: row.orderedPerDate[p.day] || 0, before: p.closing == null ? null : p.closing + pastShortage, after: p.closing == null ? null : p.closing + pastShortage,
      need: p.closing == null ? 0 : Math.max(0, (row.buffer || 0) - p.closing - pastShortage) }));
    const immediate = Math.max(0,...daily.slice(0,options.mandatoryDays||1).map(d=>d.need));
    // 3-day limit for leaves/herbs, 5 for sturdy goods; supplier-specific pallet norm does not classify freshness.
    const limit = herb || (palletQuantityFor(row.name, row.unit) || 0) < 400 ? 3 : 5;
    return [{ row: r, supplier: supplier.supplier, per, step, daily, immediate, limit, pastShortage,
      earlyShortage: projection.some(p => p.day <= arrival && p.closing != null && p.closing < -EPS) }];
  });
  const quantity = (need: number, step: number) => need > EPS ? Math.ceil((need - EPS) / step) * step : 0;
  const compose = (days: number): TrialLine[] => prepared.map(p => {
    const cumulative = Math.max(p.immediate, ...p.daily.slice(0, Math.min(days, p.limit)).map(d => d.need));
    // A truck loading today or tomorrow is closed: it keeps what is ordered and takes nothing new.
    const qty = options.frozen ? 0 : quantity(cumulative, p.step);
    const daily = p.daily.map(d => ({ ...d, after: d.before == null ? null : d.before + qty }));
    let coveredUntil: string | null = null;
    for (const d of daily) { if (d.after == null || d.after < -EPS) break; coveredUntil = d.day; }
    return { ...p, cumulative, quantity: qty, pallets: p.per ? qty / p.per : 0, rounding: qty - cumulative,
      urgent: p.immediate > EPS, daily, coveredUntil };
  });
  const total = (ls: TrialLine[]) => existingPallets + ls.reduce((s, l) => s + l.pallets, 0);
  let days = options.mandatoryDays||1, lines = compose(days);
  const urgentPallets = total(lines);
  while (days < maxDays && total(lines) < target - EPS) {
    const candidates=compose(++days);
    for (const candidate of candidates.sort((a,b)=>Number(b.urgent)-Number(a.urgent)||a.coveredUntil?.localeCompare(b.coveredUntil||'')||0)) {
      const l=lines.find(x=>x.row.key===candidate.row.key)!;
      while(l.quantity+candidate.step<=candidate.quantity+EPS && l.per && total(lines)+candidate.step/l.per<=target+EPS) {
        l.quantity+=candidate.step; l.pallets=l.quantity/l.per;
      }
      if(!l.per)l.quantity=candidate.quantity;
      l.cumulative=candidate.cumulative;
    }
  }
  // Undo only optional increments, never remove the quantity needed for the first day.
  {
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
  return { lines, days, pallets, existingPallets, target, gap: target - pallets, urgentPallets, overflow: pallets > TRUCK_MAX + EPS,
    unavailable: lines.filter(l=>l.daily.some(d=>d.before==null)).map(l=>l.row.name),
    unknown: [...new Set([...unknownExisting,...lines.filter(l => l.quantity > 0 && !l.per).map(l => l.row.name)])] };
}

/**
 * Future days on which the factory does not produce: no client order at all on that day while the days before and
 * right after have orders (1 January, Christmas). The weekday average would otherwise invent a full day of consumption.
 * Only gaps of one or two days count: a longer run without orders is just a period nobody has ordered for yet.
 */
export function idleProductionDays(rows: { perDate?: Record<string, number>; commandedDemand?: Record<string, number> }[], today: string, until: string) {
  const busy=new Set<string>();
  rows.forEach(r=>[r.perDate,r.commandedDemand].forEach(m=>Object.entries(m||{}).forEach(([d,q])=>{ if(q>0)busy.add(d); })));
  const out:string[]=[], has=(d:string)=>d===today||busy.has(d);
  for(let d=addDays(today,1); d<=until; d=addDays(d,1)) {
    if(has(d)||!has(addDays(d,-1))) continue;
    // Gap of one or two empty days with ordered days on both sides.
    const len=has(addDays(d,1))?1:has(addDays(d,2))?2:0;
    for(let k=0;k<len;k++) if(addDays(d,k)<=until) out.push(addDays(d,k));
  }
  return out;
}
/** First arrival that can still be ordered: order day + advance days before loading + transit (after the cutoff, one day later). */
export function firstOpenArrival(today: string, nowTime: string, rule: { advanceDays: number; transitDays: number; cutoff: string }) {
  return addDays(today, rule.advanceDays + rule.transitDays + (nowTime > rule.cutoff ? 1 : 0));
}

export type TrialStatus = 'run' | 'under' | 'none' | 'merged' | 'closed' | 'noload';
export interface TrialDay { day: string; plan: TrialPlan; trucks: number; status: TrialStatus;
  /** Urgent pallets that ride on an earlier truck instead of running this one. */
  mergedInto?: string; moved?: number }
const diff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const trucksOf = (pallets: number) => pallets > EPS ? Math.ceil((pallets - EPS) / TRUCK_MAX) : 0;
const blank = (target: number): TrialPlan => ({ lines: [], days: 0, pallets: 0, existingPallets: 0, target, gap: 0, urgentPallets: 0, unknown: [], unavailable: [], overflow: false });

/**
 * Successive trucks with the purchasing rules: Italy loads Mon–Sat (no Monday arrival unless really ordered),
 * trucks arriving before the first day that can still be ordered are closed, idle production days consume nothing, a truck runs only for urgent goods and is then filled towards 26
 * pallets with the need of the next days; urgent goods under 3 pallets or a truck under the 22 minimum ride on
 * the previous truck when it has room (≤26.5) and the goods would not be too old; otherwise it is shown under minimum.
 */
export interface TrialWeekOptions extends NonNullable<Parameters<typeof trialPlan>[3]> {
  /** First arrival that can still be ordered (default: the day after tomorrow). */
  firstOpen?: string;
  /** Days without production: no consumption projected. */
  idleDays?: string[];
  /** Arrival days the buyer ruled out (no loading the day before); real orders still count. */
  skip?: string[];
}
export function trialWeek(input: OriginRow[],today:string,from:string,options:TrialWeekOptions={}): TrialDay[] {
  const target=options.target||26, end=addDays(from,6), firstOpen=options.firstOpen||addDays(today,2);
  const rows=options.idleDays?.length?input.map(r=>({...r,idleDays:options.idleDays})):input;
  const all:string[]=[]; for(let d=addDays(today,1);d<=addDays(end,3);d=addDays(d,1))all.push(d);
  const own=new Map(all.map(d=>{const e=existingLoad(rows,d,options);return [d,e.pallets>EPS||e.unknown.size>0] as const;}));
  const base=all.filter(d=>own.get(d)||(!options.skip?.includes(d)&&(options.country!=='Italia'||isArrivalDay(d))));
  const closed=new Set<string>(), forced=new Set<string>(), merged=new Map<string,{to:string;pallets:number}>();
  const run=(stopAfter?:string)=>{
    const working=rows.map(r=>({...r,orderedPerDate:{...r.orderedPerDate},orderLines:[...(r.orderLines||[])]}));
    const open=base.filter(d=>!closed.has(d)), out=new Map<string,TrialPlan>();
    for(let i=0;i<open.length;i++) {
      const d=open[i], mandatoryDays=diff(d,open[i+1]??addDays(d,1));
      const plan=trialPlan(working,today,d,{...options,mandatoryDays,frozen:d<firstOpen});
      for(const l of plan.lines) {
        const r=working.find(r=>r.key===l.row.key)!;
        // A past shortage is unserved demand, not stock to buy again; disclose it on its own day.
        if(l.pastShortage>0)r.snapshots={...r.snapshots,[today]:(r.snapshots[today]||0)+l.pastShortage};
        if(l.quantity>0)r.orderedPerDate[d]=(r.orderedPerDate[d]||0)+l.quantity;
      }
      out.set(d,plan);
      if(stopAfter&&d>=stopAfter)break;
    }
    return out;
  };
  let plans=run();
  for(let changed=true;changed;) {
    changed=false;
    const open=[...plans.keys()];
    for(let i=0;i<open.length&&!changed;i++) {
      const d=open[i], p=plans.get(d)!;
      if(d<firstOpen||d>end||forced.has(d)||own.get(d)||p.pallets<=EPS) continue;
      const urgent=p.urgentPallets;
      // Nothing urgent: no truck. Urgent but tiny or under the minimum: try the previous truck.
      if(urgent>EPS&&urgent>=TINY&&p.pallets>=TRUCK_MIN-EPS) continue;
      let j=i-1; while(j>=0&&plans.get(open[j])!.pallets<=EPS)j--;
      const prev=open[j], next=open[i+1], lastDue=next??addDays(d,1);
      const fresh=urgent<=EPS||(prev>=firstOpen&&p.lines.every(l=>l.immediate<=EPS||diff(prev,lastDue)<=l.limit));
      const trial=open.slice(j+1,i+1);
      let ok=fresh;
      if(ok) {
        trial.forEach(x=>closed.add(x));
        const after=run(next??d);
        if(urgent>EPS) ok=trucksOf(after.get(prev)!.urgentPallets)<=Math.max(1,trucksOf(plans.get(prev)!.pallets));
        if(ok&&next) ok=trucksOf(after.get(next)!.urgentPallets)<=Math.max(1,trucksOf(plans.get(next)!.urgentPallets));
        if(!ok) trial.forEach(x=>closed.delete(x));
      }
      if(ok) { if(urgent>EPS)merged.set(d,{to:prev,pallets:urgent}); plans=run(); changed=true; }
      else forced.add(d);
    }
  }
  const week:TrialDay[]=[];
  for(let d=from;d<=end;d=addDays(d,1)) {
    const plan=plans.get(d), m=merged.get(d);
    if(!base.includes(d)) week.push({day:d,plan:blank(target),trucks:0,status:'noload'});
    else if(!plan) week.push({day:d,plan:blank(target),trucks:0,status:d<firstOpen?'closed':m?'merged':'none',mergedInto:m?.to,moved:m?.pallets});
    else week.push({day:d,plan,trucks:trucksOf(plan.pallets),
      status:d<firstOpen?'closed':plan.pallets<=EPS?'none':plan.pallets<TRUCK_MIN-EPS?'under':'run'});
  }
  return week;
}
