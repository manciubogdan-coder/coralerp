export type LiveRow = (string | number | null)[];
export type ViewFilters = { search?: string; partner?: string; status?: string; minDays?: string; maxDays?: string; sortColumn?: number; descending?: boolean };
export const normalizeSearch = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('ro').trim();
const financialSection = (section: string) => section === 'invoices' || section === 'payables';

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