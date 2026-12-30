import { labelQuantityBalance, type LabelPrintOrder } from './labelPrintRules.ts';
import { packagingUnits } from './packagingRules.ts';

type QuantitySource = { cantitate: number; eticheta?: string; baxare?: string | null; unitate_masura?: string | null; tip_eticheta?: 'produs' | 'bax' | null; etichete_per_bucata?: number | null };
/** The Senior recipe role wins; the name is only a fallback for labels no longer in the recipe. */
export const isCaseLabel = (name?: string, kind?: 'produs' | 'bax' | null) => kind ? kind === 'bax' : /\b(BAX|BAXURI|CARTON)\b/i.test(name || '');
export const labelKind = (row: { eticheta?: string; tip_eticheta?: 'produs' | 'bax' | null }): 'produs' | 'bax' => isCaseLabel(row.eticheta, row.tip_eticheta) ? 'bax' : 'produs';
const pieces = (unit?: string | null) => /^(buc|bucati|pcs|piece)$/i.test(unit || 'buc');
/** Store case size first; the recipe's labels-per-piece only when the store has none. */
function caseSize(row: QuantitySource): number | null {
  const units = packagingUnits(row.baxare);
  if (units) return units.split('+').reduce((n, value) => n + Number(value), 0);
  const perUnit = Number(row.etichete_per_bucata);
  return perUnit > 0 && perUnit <= 1 ? 1 / perUnit : null;
}

/** Old orders store a total like "62 BAX"; current orders store units per case. */
export function physicalLabelCount(row: QuantitySource): number | null {
  const amount = Math.max(0, Number(row.cantitate) || 0);
  if (!amount) return 0;
  if (!isCaseLabel(row.eticheta, row.tip_eticheta)) return pieces(row.unitate_masura) ? Math.ceil(amount) : null;
  const total = String(row.baxare || '').trim().match(/^(\d+(?:[.,]\d+)?)\s*BAX(?:URI)?$/i);
  if (total) return Math.ceil(Number(total[1].replace(',', '.')));
  const size = caseSize(row);
  if (!size || !pieces(row.unitate_masura)) return null;
  return Math.ceil(amount / size - 1e-9);
}

/** Printing stays stored as covered order quantity; inputs and totals use physical labels. */
export function coveredQuantityForLabels(row: QuantitySource, count: number): number {
  const target = physicalLabelCount(row);
  if (target === null || target <= 0 || !Number.isInteger(count) || count < 0 || count > target) throw new Error('Număr de etichete invalid sau baxare nespecificată.');
  if (!isCaseLabel(row.eticheta, row.tip_eticheta)) return Math.min(row.cantitate, count);
  const size = caseSize(row) ?? row.cantitate / target;
  return Math.min(row.cantitate, count * size);
}

export function physicalLabelBalance(row: LabelPrintOrder) {
  const actual = physicalLabelCount(row);
  if (actual === null) return null;
  const history = [];
  for (const version of row.istoric || []) {
    const printed = Math.max(Number(version.cantitate_tiparita || 0), version.tiparita_la ? version.cantitate : 0);
    if (!printed) continue;
    // Never guess the old case size using today's packaging.
    const source = { ...version, unitate_masura: row.unitate_masura, tip_eticheta: row.tip_eticheta, etichete_per_bucata: row.etichete_per_bucata };
    const target = physicalLabelCount(source);
    if (target === null) return null;
    const size = (/BAX/i.test(String(version.baxare || '')) ? null : caseSize(source)) ?? version.cantitate / (target || 1);
    const count = isCaseLabel(version.eticheta, row.tip_eticheta) ? Math.min(target, Math.ceil(printed / size - 1e-9)) : Math.ceil(printed);
    history.push({ ...version, cantitate: target, cantitate_tiparita: count });
  }
  return labelQuantityBalance(history, { cantitate: actual, eticheta: row.eticheta });
}

export function physicalLabelSubtotal(rows: LabelPrintOrder[]) {
  const total = { actual: 0, tiparite: 0, ramase: 0, surplus: 0, missing: 0 };
  for (const row of rows) {
    const balance = physicalLabelBalance(row);
    if (!balance) { total.missing++; continue; }
    total.actual += balance.actual;
    total.tiparite += balance.tiparite;
    total.ramase += balance.ramase;
    total.surplus += balance.surplus;
  }
  return total;
}
/** Product and case labels are different print jobs and are never added together. */
export function physicalLabelSubtotalByKind(rows: LabelPrintOrder[]) {
  return { produs: physicalLabelSubtotal(rows.filter(r => labelKind(r) === 'produs')), bax: physicalLabelSubtotal(rows.filter(r => labelKind(r) === 'bax')) };
}
export function hasLabelsToPrint(row: LabelPrintOrder) {
  return (physicalLabelBalance(row)?.ramase ?? row.bilant?.ramase ?? 0) > 0;
}
