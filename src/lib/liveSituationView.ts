import { balanceSchedule } from '../../supabase/functions/_shared/liveSituationRules';

export type LiveRow = (string | number | null)[];
export type ViewFilters = { search?: string; partner?: string; status?: string; minDays?: string; maxDays?: string; sortColumn?: number; descending?: boolean };
export const normalizeSearch = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('ro').trim();
const financialSection = (section: string) => section === 'invoices' || section === 'payables';

export type LiveReport = { columns: string[]; rows: LiveRow[]; totals: {unit:string; quantity:number}[]; note:string; readAt:string };

/** Scope the complete current-state read before cards, table filters and Excel. */
export function scopeLiveReport(report: LiveReport, section: string, from: string, to: string, today: string): LiveReport {
  if (section === 'stock') return report;
  const financial = financialSection(section);
  const dateColumn = financial ? 3 : section === 'orders' ? 4 : 3;
  const rows = report.rows.filter(row => {
    const day = typeof row[dateColumn] === 'string' ? (row[dateColumn] as string).slice(0,10) : '';
    return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= from && day <= to;
  });
  if (!financial) return { ...report, rows, totals: selectionTotals(rows, section), note: section === 'orders'
    ? `Comenzi încă deschise acum, cu data planificată între ${from} și ${to}. Fără dată planificată nu sunt incluse. Cantitățile sunt cele planificate, nu restul fizic după producție sau recepții.`
    : report.note };
  const sums = balanceSchedule(rows.map(row => ({balance:Number(row[4]) || 0, due:String(row[3]).slice(0,10)})), today);
  const payable = section === 'payables';
  return { ...report, rows, totals: [
    {unit:payable ? 'lei de plătit' : 'lei de încasat',quantity:sums.unpaid},
    {unit:'lei restanți',quantity:sums.overdue}, {unit:'lei scadenți azi',quantity:sums.today},
    {unit:'lei în următoarele 7 zile (fără azi)',quantity:sums.next7},
    {unit:'lei cu scadență ulterioară',quantity:sums.later},
    {unit:'lei fără scadență',quantity:sums.unknown}, {unit:'lei credite nealocate',quantity:sums.credits},
  ], note:`Solduri rămase acum pentru facturile cu scadența între ${from} și ${to}, inclusiv capetele intervalului, indiferent de data emiterii. Facturile fără scadență și restanțele dinaintea intervalului nu sunt incluse; extinde începutul pentru restanțe mai vechi. ${payable ? 'Soldul pozitiv este de plătit furnizorului (semnul Senior este inversat); nu include taxe, salarii sau alte obligații fără factură furnizor.' : 'Soldul pozitiv este de încasat de la client.'} Soldurile de până la 0,05 lei inclusiv sunt ascunse. Creditele sunt separate, fără compensare automată. Nu reprezintă soldul istoric, profitul sau banii din bancă; documentele contabile nu sunt modificate.` };
}

/** Sort all matching rows before pagination; unknown values always remain last. */
export function selectLiveRows(rows: LiveRow[], section: string, filters: ViewFilters): LiveRow[] {
  const financial = financialSection(section);
  const partnerColumn = financial ? 0 : 1;
  const hasMin = financial && filters.minDays !== undefined && filters.minDays !== '';
  const hasMax = financial && filters.maxDays !== undefined && filters.maxDays !== '';
  const selected = rows.filter(row => {
    if (filters.search && !row.some(v => normalizeSearch(v).includes(normalizeSearch(filters.search)))) return false;
    if (filters.partner && !normalizeSearch(row[partnerColumn]).includes(normalizeSearch(filters.partner))) return false;
    if (financial && filters.status && row[7] !== filters.status) return false;
    if (hasMin || hasMax) {
      if (row[8] == null || typeof row[8] !== 'number') return false;
      if (hasMin && row[8] < Number(filters.minDays)) return false;
      if (hasMax && row[8] > Number(filters.maxDays)) return false;
    }
    return true;
  });
  const column = filters.sortColumn;
  if (column === undefined || !Number.isInteger(column) || column < 0) return selected;
  return selected.sort((a,b) => {
    const av = a[column], bv = b[column];
    const emptyA = av == null || av === '', emptyB = bv == null || bv === '';
    if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1;
    const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), 'ro', { numeric: true, sensitivity: 'base' });
    return filters.descending ? -cmp : cmp;
  });
}

export function selectionTotals(rows: LiveRow[], section: string): { unit: string; quantity: number }[] {
  if (section === 'stock' && (!rows.length || rows.some(row=>row.length>=9))) {
    const groups=new Map<string,number>();
    let total=0,missing=0;
    for(const row of rows) {
      if(row[7]==null) { missing++; continue; }
      const value=Number(row[7]) || 0;total+=value;
      const key=`lei · ${row[0]}`;groups.set(key,(groups.get(key)||0)+value);
    }
    return [{unit:'lei valoare stoc evaluat',quantity:total},...Array.from(groups,([unit,quantity])=>({unit,quantity})),{unit:'loturi fără preț verificat',quantity:missing}];
  }
  if (financialSection(section)) {
    let positive = 0, credits = 0;
    for (const row of rows) { const v = Number(row[4]) || 0; if (v > 0) positive += v; else credits += v; }
    return [{ unit: section === 'payables' ? 'lei de plătit' : 'lei de încasat', quantity: positive }, { unit: 'lei credite nealocate', quantity: credits }];
  }
  const quantityColumn = section === 'stock' ? 4 : section === 'deliveries' ? 6 : 5;
  const unitColumn = section === 'stock' ? 5 : section === 'deliveries' ? 7 : 6;
  const groups = new Map<string, number>();
  for (const row of rows) {
    const key = [section !== 'deliveries' ? row[0] : null, row[unitColumn] || 'UM necunoscută'].filter(Boolean).join(' · ');
    groups.set(key, (groups.get(key) || 0) + (Number(row[quantityColumn]) || 0));
  }
  return [...groups].map(([unit,quantity]) => ({ unit,quantity }));
}

export function partnerSubtotals(rows: LiveRow[]) {
  const groups = new Map<string, { partner: string; count: number; positive: number; credits: number }>();
  for (const row of rows) {
    const partner = String(row[0] || 'Partener necunoscut');
    const group = groups.get(partner) || { partner, count: 0, positive: 0, credits: 0 };
    group.count++;
    const value = Number(row[4]) || 0;
    if (value > 0) group.positive += value; else group.credits += value;
    groups.set(partner, group);
  }
  return [...groups.values()].sort((a,b) => b.positive-a.positive || a.partner.localeCompare(b.partner, 'ro'));
}