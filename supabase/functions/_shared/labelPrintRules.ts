export type LabelPrintOrder = {
  comanda_id?: string;
  eticheta_id?: string;
  /** Role of the label in the Senior recipe: one per piece or one per case. */
  tip_eticheta?: 'produs' | 'bax' | null;
  etichete_per_bucata?: number | null;
  bilant?: LabelQuantityBalance;
  eticheta?: string;
  partener?: string;
  horeca_group?: string | null;
  versiune_id?: string;
  modificare?: {
    diferenta: number;
    eticheta_schimbata: boolean;
    versiune_id: string;
    tiparita: boolean;
    tiparita_la?: string | null;
    tiparita_de?: string | null;
    cantitate_tiparita?: number;
    ultima_tiparire_la?: string | null;
    cantitate_anterioara?: number;
    cantitate_actuala?: number;
    eticheta_anterioara?: string;
    eticheta_actuala?: string;
  } | null;
  istoric?: { id?: string; cantitate: number; eticheta: string; baxare?: string | null; tiparita_la: string | null; tiparita_de: string | null; cantitate_tiparita?: number; ultima_tiparire_la?: string | null }[];
  id: string;
  numar_comanda: string;
  magazin: string;
  punct_livrare?: string | null;
  produs_id: string;
  produs_nume: string;
  unitate_masura?: string | null;
  cantitate: number;
  baxare?: string | null;
  status: string;
  data_productie: string;
  tip_comanda?: string | null;
  tiparita: boolean;
  tiparita_la?: string | null;
  tiparita_de?: string | null;
  cantitate_tiparita?: number;
  ultima_tiparire_la?: string | null;
};

export type LabelPrintGroup<T = LabelPrintOrder> = {
  store: string;
  orders: T[];
};

export type LabelPrintPartnerGroup<T = LabelPrintOrder> = {
  partner: string;
  orders: T[];
};

const excluded = new Set(['PRODUCTIE_AVANS', 'REAMBALARE']);
const upper = (value: unknown) => String(value ?? '').trim().toUpperCase();

/** Only real customer order lines need product labels; zero lines and internal work do not. */
export function isLabelPrintOrder(order: { cantitate?: unknown; magazin?: unknown; tip_comanda?: unknown }) {
  return Number(order.cantitate ?? 0) > 0
    && !excluded.has(upper(order.magazin))
    && !excluded.has(upper(order.tip_comanda));
}

export function labelStoreLabel(order: { magazin?: unknown; punct_livrare?: unknown }) {
  const store = String(order.magazin ?? '').replace(/\s+/g, ' ').trim() || 'Magazin neprecizat';
  const point = String(order.punct_livrare ?? '').replace(/\s+/g, ' ').trim();
  return point && point.toUpperCase() !== 'STANDARD' && point.toUpperCase() !== store.toUpperCase()
    ? `${store} · ${point}`
    : store;
}

/** One group per store/delivery point; every original order line stays a separate row. */
export function groupLabelOrders<T extends { magazin: string; punct_livrare?: string | null; numar_comanda: string; produs_nume: string; horeca_group?: string | null }>(orders: T[]): LabelPrintGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const order of orders) {
    const store = order.horeca_group ? `HoReCa · ${order.horeca_group}` : labelStoreLabel(order);
    groups.set(store, [...(groups.get(store) ?? []), order]);
  }
  return [...groups.entries()]
    .map(([store, rows]) => ({
      store,
      orders: [...rows].sort((a, b) =>
        a.numar_comanda.localeCompare(b.numar_comanda, 'ro', { numeric: true })
        || a.produs_nume.localeCompare(b.produs_nume, 'ro')),
    }))
    .sort((a, b) => a.store.localeCompare(b.store, 'ro'));
}

const partnerNames = ['LIDL', 'KAUFLAND', 'CARREFOUR', 'AUCHAN', 'FRESHFUL', 'LINELLA', 'SELGROS', 'PENNY', 'PROFI', 'CORA', 'REWE', 'BAMIS'];
const partnerText = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

/** Central partner for the print list; stores and delivery points stay in the row details. */
export function labelPartner(order: { magazin?: unknown; horeca_group?: unknown; partener?: unknown }) {
  const horeca = String(order.horeca_group ?? '').replace(/\s+/g, ' ').trim();
  if (horeca) return `HoReCa · ${horeca}`;
  const name = String(order.magazin ?? '').replace(/\s+/g, ' ').trim() || 'Partener neprecizat';
  const text = partnerText(name);
  if (/\bMETRO\b|\bMC\b/.test(text)) return /BULGARIA|\bBG\b/.test(text) ? 'METRO BG' : 'METRO RO';
  if (/\bMEGA IMAGE\b|\bMI\b/.test(text)) return 'MEGA IMAGE';
  const known = partnerNames.find(partner => new RegExp(`\\b${partner}\\b`).test(text));
  if (known) return known;
  return (name.split(/\s+-\s+/)[0] || name).trim().toUpperCase();
}

/** Partners are collapsed in the UI; all original order rows remain available inside each partner. */
export function groupLabelPartners<T extends { magazin: string; numar_comanda: string; produs_nume: string; horeca_group?: string | null; partener?: string | null }>(orders: T[]): LabelPrintPartnerGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const order of orders) {
    const partner = String(order.partener || labelPartner(order)).trim() || 'Partener neprecizat';
    groups.set(partner, [...(groups.get(partner) ?? []), order]);
  }
  return [...groups.entries()]
    .map(([partner, rows]) => ({
      partner,
      orders: [...rows].sort((a, b) => a.produs_nume.localeCompare(b.produs_nume, 'ro')
        || a.magazin.localeCompare(b.magazin, 'ro')
        || a.numar_comanda.localeCompare(b.numar_comanda, 'ro', { numeric: true })),
    }))
    .sort((a, b) => a.partner.localeCompare(b.partner, 'ro'));
}

export function labelPrintSummary(orders: { tiparita: boolean }[]) {
  const printed = orders.filter(order => order.tiparita).length;
  return { total: orders.length, printed, remaining: orders.length - printed };
}

export function canUnmarkLabel(isAdmin: boolean) { return isAdmin; }
export function labelSnapshot(order: any) {
  return { cantitate: Number(order.cantitate), eticheta: String(order.eticheta || ''), ...(order.eticheta_id === undefined ? {} : { eticheta_id: String(order.eticheta_id) }), unitate_masura: String(order.unitate_masura || 'buc'), magazin: String(order.magazin || ''), punct_livrare: String(order.punct_livrare || ''), data_productie: String(order.data_productie || ''), baxare: String(order.baxare || '') };
}
export function labelChange(before: ReturnType<typeof labelSnapshot>, after: ReturnType<typeof labelSnapshot>) {
  return { diferenta: after.cantitate - before.cantitate, eticheta_schimbata: before.eticheta !== after.eticheta };
}
/** A partner/HoReCa row sums only the same product/unit/label; source marks stay independent. */
export function labelDisplayRows(orders: LabelPrintOrder[], aggregate: boolean): { key: string; orders: LabelPrintOrder[]; quantity: number; name: string; label: string }[] {
  const grouped = new Map<string, LabelPrintOrder[]>();
  for (const order of orders) {
    const key = aggregate ? JSON.stringify([order.produs_id,order.unitate_masura,order.eticheta]) : order.id;
    grouped.set(key,[...(grouped.get(key) || []),order]);
  }
  return [...grouped].map(([key, rows]) => ({ key, orders: rows, quantity: rows.reduce((n,o) => n+o.cantitate,0), name: rows[0].produs_nume, label: rows[0].eticheta || '—' }));
}

export function nextLabelFingerprint(snapshot: ReturnType<typeof labelSnapshot>, fingerprint: string, last?: { id: string; amprenta: string; continut: any }) {
  if (!last) return fingerprint;
  return JSON.stringify(labelSnapshot(last.continut)) === JSON.stringify(snapshot) ? last.amprenta : `${fingerprint}:${last.id}`;
}

export function labelVersionState(history: any[], latest: any) {
  const hasPrint = (v: any) => !!v.tiparita_la || Number(v.cantitate_tiparita || 0) > 0;
  const base = history.find(hasPrint) || latest;
  const reference = history.filter(v => hasPrint(v) && v.id !== latest.id).at(-1) || base;
  return { base, reference, changed: base.id !== latest.id };
}

export type LabelQuantityBalance = { tiparite: number; actual: number; scoase: number; surplus: number; ramase: number; utilizabile: number };

function versionPrintedQuantity(version: { cantitate: number; tiparita_la: string | null; cantitate_tiparita?: number }) {
  const quantity = Math.max(0, Number(version.cantitate) || 0);
  const stored = Math.max(0, Number(version.cantitate_tiparita) || 0);
  // Old full marks did not have a quantity column; a full mark always means the whole snapshot.
  return Math.min(quantity, Math.max(stored, version.tiparita_la ? quantity : 0));
}

export function labelPrintedQuantity(history: { cantitate: number; eticheta: string; tiparita_la: string | null; cantitate_tiparita?: number }[], eticheta?: string) {
  return history.filter(version => (version.eticheta || '') === (eticheta || ''))
    .reduce((total, version) => Math.max(total, versionPrintedQuantity(version)), 0);
}

/** Printed snapshots are targets, not repeated full print runs. Reductions never erase physical labels. */
export function labelQuantityBalance(history: { cantitate: number; eticheta: string; tiparita_la: string | null; cantitate_tiparita?: number }[], current: { cantitate: number; eticheta?: string }): LabelQuantityBalance {
  const available = new Map<string, number>();
  for (const version of history) {
    const quantity = versionPrintedQuantity(version);
    if (quantity <= 0) continue;
    const label = version.eticheta || '';
    available.set(label, Math.max(available.get(label) || 0, quantity));
  }
  const tiparite = [...available.values()].reduce((n, q) => n + q, 0);
  const actual = Math.max(0, Number(current.cantitate) || 0);
  const usable = available.get(current.eticheta || '') || 0;
  const utilizabile = Math.min(actual, usable);
  return { tiparite, actual, scoase: Math.max(0, usable - actual), surplus: tiparite - utilizabile, ramase: Math.max(0, actual - usable), utilizabile };
}

export function labelDailyReport(orders: LabelPrintOrder[]) {
  const units = new Map<string, LabelQuantityBalance>();
  for (const order of orders) {
    const unit = order.unitate_masura || 'buc';
    const balance = order.bilant || labelQuantityBalance(order.istoric || [], order);
    const total = units.get(unit) || { tiparite: 0, actual: 0, scoase: 0, surplus: 0, ramase: 0, utilizabile: 0 };
    for (const key of Object.keys(total) as (keyof LabelQuantityBalance)[]) total[key] += balance[key];
    units.set(unit, total);
  }
  return [...units].map(([unitate, total]) => ({ unitate, ...total }));
}
