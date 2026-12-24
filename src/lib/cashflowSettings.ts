import type { SaveOp } from './cashflow';
/** Reset only the manual due date and exclusion, never a payment mark or a bank lot. */
export function resetAdjustmentOps(adjustments: Record<string, any>): SaveOp[] {
  return Object.entries(adjustments).filter(([, a]) => a.to || a.exclus)
    .map(([id]) => ({ colectie: 'ajustari', id, patch: { to: null, exclus: null } }));
}
