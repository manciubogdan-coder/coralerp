/**
 * Rețetar printouts for the end of the line and for picking: pieces, pieces per case, number of
 * cases and box type, summed per main partner or kept per delivery point. Pure rules, no React.
 */
import { packagingQuantity } from './orderPackaging';
import { bookForLine, RECIPE_LINES, recipeLine, scaleBook, type RecipeLine, type BookClient, type BookProduct } from './recipeBook';

const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
export const isLidlMediterranean = (product: string, partner: string) => /\bMEDITERANEAN\b/.test(plain(product)) && /\bLIDL\b/.test(plain(partner));

/** Partition printouts only, retaining each delivery point and recomputing each page's own totals. */
export function splitRecipePrintBook(book: BookClient[]): BookClient[] {
  return RECIPE_LINES.flatMap(line => bookForLine(book, line).flatMap(client => {
    const part = (separate: boolean) => scaleBook([client], (_c, product) => product.storeQty.filter(sq =>
      isLidlMediterranean(product.produs, `${client.client} ${sq.store}`) === separate));
    return [...part(false).map(c => ({ ...c, client: `${c.client} — ${line}` })), ...part(true).map(c => ({ ...c, client: `${c.client} — ${line} — MIX MEDITERANEAN LIDL` }))];
  }));
}

export type PackRow = {
  line?: RecipeLine;
  partner: string;
  /** Delivery point; null on the end-of-line list, where a partner's stores are summed. */
  store: string | null;
  produs: string; bucati: number;
  /** Pieces per case ("6", "6+2"); null when nothing is recorded for that store. */
  bucBax: string | null;
  /** Full cases; null when the case size is unknown or shared by several products (6+2). */
  baxuri: number | null;
  /** Pieces left outside full cases. */
  rest: number;
  cutie: string | null;
};
export type PackInfo = {
  /** Main partner of a delivery point. */
  partnerOf: (store: string) => string;
  /** Box type (and case size, used only when the order/store has none) for one product at one delivery point. */
  boxOf: (produs: string, store: string, product?: BookProduct) => { units?: string | null; box?: string | null } | undefined;
};

/**
 * One row per delivery point and product (picking), or per partner and product (end of line).
 * Case sizes are never borrowed from another store: stores of one partner with a different case
 * size or box stay on separate rows, and cases are counted store by store.
 */
export function packingRows(book: BookClient[], info: PackInfo, byStore: boolean): PackRow[] {
  const rows = new Map<string, PackRow & { produsId: string }>();
  book.forEach(c => c.products.forEach(p => p.storeQty.forEach(sq => {
    if (!sq.store || sq.bucati <= 0) return;
    const found = info.boxOf(p.produs, sq.store, p);
    const bucBax = String(sq.bucBax ?? found?.units ?? '').trim() || null;
    const cutie = String(found?.box ?? '').trim() || null;
    const q = bucBax ? packagingQuantity(sq.bucati, bucBax) : null;
    const partner = info.partnerOf(sq.store) || c.client;
    const k = [partner, byStore ? sq.store : '', p.produsId, bucBax ?? '', cutie ?? ''].join('|');
    const r = rows.get(k);
    if (!r) rows.set(k, { line: p.line ?? recipeLine(p), partner, store: byStore ? sq.store : null, produsId: p.produsId, produs: p.produs, bucati: sq.bucati, bucBax, baxuri: q ? q.fullCases : null, rest: q ? q.looseUnits : 0, cutie });
    else {
      r.bucati += sq.bucati;
      r.baxuri = r.baxuri == null || !q ? null : r.baxuri + q.fullCases;
      r.rest = q ? r.rest + q.looseUnits : 0;
    }
  })));
  const cmp = (a: string, b: string) => a.localeCompare(b, 'ro');
  return [...rows.values()].map(({ produsId: _id, ...r }) => r)
    .sort((a, b) => cmp(a.partner, b.partner) || cmp(a.store ?? '', b.store ?? '') || cmp(a.produs, b.produs) || cmp(a.bucBax ?? '', b.bucBax ?? ''));
}

/** "12 baxuri + 4 buc", or "—" when the case size is unknown. */
export const casesText = (r: Pick<PackRow, 'baxuri' | 'rest'>) =>
  r.baxuri == null ? '—' : `${r.baxuri.toLocaleString('ro-RO')}${r.rest > 0 ? ` + ${r.rest.toLocaleString('ro-RO')} buc` : ''}`;
