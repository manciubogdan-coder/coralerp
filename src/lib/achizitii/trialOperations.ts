import XLSX from 'xlsx-js-style';
import { addDays } from './truckRadar';
import { dailyPlan } from './truckBuilder';
import { supplierCountry, proposedSupplier, type OriginRow, type TransportOrigin } from './truckOrigins';
import type { TrialDay } from './trialComposer';
import { netPendingDeliveries, reconcileProjection } from '../forecastReconciliation';
import { projectionDemand } from '../../../supabase/functions/_shared/forecastProjectionRules';

/** Daily projection opening, before this day's receipts/consumption; real orders only, no trial proposals or idle-day override. */
export function trialOpeningStock(row: OriginRow, today: string, arrival: string) {
  const dates: string[] = [];
  for (let d = today; d <= arrival; d = addDays(d, 1)) dates.push(d);
  const ordered = netPendingDeliveries({ ordered: row.orderedPerDate, received: row.received, commitments: row.commitments, today });
  return reconcileProjection({ dates, today, anchor: row.snapshots[today] ?? null, snapshots: row.snapshots,
    ordered, received: row.received, returned: row.returned, outbound: row.outbound,
    demand: dates.map(d => projectionDemand(row.actualConsumption, row.transferAvg, d, today)), allowNegative: false,
  }).at(-1)?.opening ?? null;
}

export function trialOrders(rows: OriginRow[], day: string, country: string, origins: TransportOrigin[]) {
  return rows.flatMap(row => (row.orderLines || []).filter(o => o.day === day && o.qty > 0 && !['cancelled','canceled'].includes(o.status)
    && supplierCountry(o.supplierId,o.supplier,origins) === country).map(order => ({ row, order })));
}
export function trialOrderStatus(orders: ReturnType<typeof trialOrders>, proposed: number) {
  const launched = orders.some(({order}) => ['ordered','delivered'].includes(order.status));
  return launched ? proposed > 0 ? 'Lansată · de completat' : 'Lansată' : orders.length ? 'În pregătire · nelansată' : proposed > 0 ? 'Nelansată' : 'Fără comandă';
}
/** Same dailyPlan and arrival key as the daily projection's suggestion cell (column day = arrival − 1). */
export function trialComparison(rows: OriginRow[], day: TrialDay, today: string, country: string, origins: TransportOrigin[]) {
  const dates: string[] = []; for (let d=today; d<=day.day; d=addDays(d,1)) dates.push(d);
  const actual = trialOrders(rows,day.day,country,origins);
  return rows.flatMap(row => {
    const line = day.plan.lines.find(l=>l.row.key===row.key);
    const orders = actual.filter(o=>o.row.key===row.key);
    if (supplierCountry(proposedSupplier(row).supplierId,proposedSupplier(row).supplier,origins)!==country && !orders.length) return [];
    const projected = dailyPlan(row,dates,today).find(d=>d.day===day.day)?.qty ?? null;
    const proposed = line?.quantity || 0, ordered=orders.reduce((s,o)=>s+o.order.qty,0);
    if (!proposed && !ordered && !projected && !line?.earlyShortage) return [];
    return [{ key:row.key, name:row.name, unit:row.unit, supplier:line?.supplier || orders[0]?.order.supplier || proposedSupplier(row).supplier,
      ordered, projected, proposed, difference: projected == null ? null : proposed-projected, total:ordered+proposed,
      opening: trialOpeningStock(row,today,day.day) }];
  });
}
export function trialWorkbook(rows: OriginRow[], days: TrialDay[], today: string, country: string, origins: TransportOrigin[]) {
  const wb=XLSX.utils.book_new();
  const summary: any[][]=[['Plan de camioane · Test',country],['Exportul NU lansează comenzi. Datele reprezintă sosirea la Coral.'],[],['Sosire','Stare comandă','Stare plan','Camioane','Paleți deja comandați','Paleți propuși','Paleți total']];
  for(const day of days) {
    const proposed=day.plan.lines.reduce((s,l)=>s+l.quantity,0),orders=trialOrders(rows,day.day,country,origins);
    summary.push([day.day,trialOrderStatus(orders,proposed),day.status,day.trucks,day.plan.existingPallets,day.plan.lines.reduce((s,l)=>s+l.pallets,0),day.plan.pallets]);
    const comparison=trialComparison(rows,day,today,country,origins);
    const aoa:any[][]=[[`Sosire ${day.day} · ${country}`,trialOrderStatus(orders,proposed)],['Proiecție zi cu zi: coloana '+addDays(day.day,-1)+'; comparația este între cantitățile suplimentare, fără a comanda din nou ce este lansat. Stocul de început este din ziua sosirii, înainte de intrări și consum, fără propunerile nelansate.'],[],['Produs','Furnizor','UM','Deja comandat','Sugerat proiecție','Propunere test','Diferență test − proiecție','Total cu propunere','Stoc început zi livrare']];
    comparison.forEach(c=>aoa.push([c.name,c.supplier,c.unit,c.ordered,c.projected,c.proposed,c.difference,c.total,c.opening]));
    aoa.push([],['Comenzile existente'],['Produs','Furnizor','Cantitate','UM','Stare','Lansată la','Identificator']);
    orders.forEach(({row,order})=>aoa.push([row.name,order.supplier,order.qty,row.unit,order.status,order.orderDate?.slice(0,10)||'—',order.id]));
    const ws=XLSX.utils.aoa_to_sheet(aoa); ws['!cols']=[{wch:34},{wch:28},{wch:12},...Array.from({length:6},()=>({wch:23}))];
    Object.keys(ws).filter(k=>!k.startsWith('!')).forEach(k=>{const cell=ws[k];cell.s={font:{name:'Arial',sz:10},alignment:{vertical:'center',wrapText:true}};if(cell.t==='n')cell.z='#,##0.0';});
    XLSX.utils.book_append_sheet(wb,ws,day.day);
  }
  const summarySheet=XLSX.utils.aoa_to_sheet(summary);summarySheet['!cols']=[{wch:15},{wch:30},{wch:15},...Array.from({length:4},()=>({wch:24}))];
  XLSX.utils.book_append_sheet(wb,summarySheet,'Plan'); wb.SheetNames=['Plan',...wb.SheetNames.filter(n=>n!=='Plan')];
  return wb;
}

/** Concurrent edits and launches invalidate the proposal; row order itself does not. */
export function trialOrderFingerprint(items: {id:unknown;product_id:unknown;supplier_id?:unknown;quantity_ordered:unknown;expected_delivery_date:unknown;status:string}[]) {
  return JSON.stringify(items.filter(o=>!['cancelled','canceled'].includes(o.status)).map(o=>[String(o.id),o.product_id,o.supplier_id||null,Number(o.quantity_ordered),String(o.expected_delivery_date).slice(0,10),o.status]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}
