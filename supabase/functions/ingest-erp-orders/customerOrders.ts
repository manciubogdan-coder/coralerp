// Senior gives the dispatch note (AEC) and the production receipt (BIP) the same
// "CC" series and number as the customer order, with Acceptat = 0. A bridge that
// filters only on the series sends those copies next to the real order, so every
// sync zeroed and restored the same rows. Only documents of type CC define demand.

export interface OrderLine {
  cod_produs: string;
  denumire_produs?: string;
  cantitate: number;
  cantitate_acceptata?: number | null;
  um?: string | null;
  observatie?: string | null;
  baxare?: string | null;
}
export interface OrderDoc {
  nr_aviz: string;
  data_aviz: string;
  cod_magazin?: string;
  nume_magazin: string;
  observatie?: string;
  linii: OrderLine[];
}

export const docKey = (nr: unknown, partner: unknown) => `${String(nr ?? '').trim()}|${String(partner ?? '').trim()}`;

const SAFE_NR = /^[0-9A-Za-z./-]{1,40}$/;
const SAFE_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** SQL for the real customer-order lines of these numbers, or null when none is safe to query. */
export function customerOrderLinesSql(docs: OrderDoc[]): string | null {
  const nrs = [...new Set(docs.map(d => String(d.nr_aviz ?? '').trim()).filter(n => SAFE_NR.test(n)))];
  const days = docs.map(d => String(d.data_aviz ?? '').slice(0, 10)).filter(d => SAFE_DAY.test(d)).sort();
  if (!nrs.length || !days.length) return null;
  const from = new Date(`${days[0]}T12:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 30);
  return `SELECT ISNULL(h.Numar_Document_Primar, CAST(h.H_Id AS varchar(20))) AS nr,
      CAST(hp.Partener_Id AS varchar(20)) AS partener, h.H_Id AS hid, l.D_ID AS did,
      l.Cod AS cod_produs, l.Denumire AS denumire_produs, l.Cantitate AS cantitate,
      l.Cantitate_Disponibila AS cantitate_acceptata,
      COALESCE(um.Cod, CAST(l.UM_Id AS varchar(20))) AS um, l.Descriere AS observatie, bx.ContinutBAX AS baxare
    FROM dbo.C_H_Note_Contabile h
    JOIN dbo.C_Tipuri_Document t ON t.Tip_Document_ID = h.Tip_Document_ID AND t.Cod = 'CC'
    JOIN dbo.C_H_Note_Contabile_Parteneri hp ON hp.H_Id = h.H_Id
    JOIN dbo.C_D_Note_Contabile l ON l.H_Id = h.H_Id
    LEFT JOIN dbo.D_Articole_UM um ON um.UM_ID = l.UM_Id
    OUTER APPLY (SELECT TOP 1 b.ContinutBAX FROM extensions.CT_CantitateBAX b
      WHERE b.CodArticol = l.D_ID ORDER BY b.LastModifiedOn DESC, b.Id DESC) bx
    WHERE ISNULL(h.Anulat, 0) = 0 AND h.Serie_Document_Primar = 'CC'
      AND h.Data >= '${from.toISOString().slice(0, 10)}'
      AND ISNULL(h.Numar_Document_Primar, CAST(h.H_Id AS varchar(20))) IN (${nrs.map(n => `N'${n}'`).join(',')})`;
}

const num = (v: unknown) => (v == null || v === '' ? null : Number(v));

/**
 * One document per order number and store. With the live CC lines, each order
 * takes exactly those lines and copies without a live CC order are dropped
 * (never touch rows). Without them, copies of one order are merged keeping the
 * highest quantities, so a zero copy cannot cancel the real order.
 */
export function canonicalOrders(docs: OrderDoc[], liveRows: any[] | null): { docs: OrderDoc[]; dropped: string[] } {
  const groups = new Map<string, OrderDoc[]>();
  for (const d of docs) {
    const k = docKey(d.nr_aviz, d.cod_magazin);
    groups.set(k, [...(groups.get(k) || []), d]);
  }
  const out: OrderDoc[] = [];
  const dropped: string[] = [];
  if (liveRows) {
    const live = new Map<string, OrderLine[]>();
    for (const r of liveRows) {
      const k = docKey(r.nr, r.partener);
      live.set(k, [...(live.get(k) || []), {
        cod_produs: String(r.cod_produs ?? '').trim(),
        denumire_produs: r.denumire_produs || 'Produs Fără Nume',
        cantitate: Number(r.cantitate) || 0,
        cantitate_acceptata: num(r.cantitate_acceptata),
        um: r.um != null ? String(r.um) : null,
        observatie: r.observatie || null,
        baxare: r.baxare || null,
      }]);
    }
    for (const [k, group] of groups) {
      const lines = live.get(k);
      if (!lines?.length) { dropped.push(group[0].nr_aviz); continue; }
      out.push({ ...group[0], linii: lines });
    }
    return { docs: out, dropped };
  }
  for (const group of groups.values()) {
    if (group.length === 1) { out.push(group[0]); continue; }
    const byCode = new Map<string, OrderLine>();
    for (const d of group) for (const l of d.linii || []) {
      const prev = byCode.get(l.cod_produs);
      if (!prev) { byCode.set(l.cod_produs, { ...l }); continue; }
      const acc = num(l.cantitate_acceptata), prevAcc = num(prev.cantitate_acceptata);
      if (acc != null && (prevAcc == null || acc > prevAcc)) prev.cantitate_acceptata = acc;
      prev.cantitate = Math.max(Number(prev.cantitate) || 0, Number(l.cantitate) || 0);
    }
    out.push({ ...group[0], linii: [...byCode.values()] });
  }
  return { docs: out, dropped };
}
