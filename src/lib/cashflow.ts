// Cash flow module: one live read per company (Senior + the app's own records), one save action. Rules live in the shared rules file.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { argusFetch } from '@/lib/argusApi';
import { dnum, type Firma, type OpenRow, type Settings, type State } from '../../supabase/functions/_shared/cashflowRules';

export type CashflowData = State & {
  firma: Firma; readAt: string; today: string; seniorError: string | null; skipped: number; closed: number;
  rows: OpenRow[]; setari: Settings & Record<string, any>; fixe: any[]; esal: any[]; plan: Record<string, any>; loturi: any[];
};
export type SaveOp = { colectie: string; id: string; patch?: Record<string, any>; remove?: boolean };

export const useCashflow = (firma: Firma) => useQuery({
  queryKey: ['cashflow', firma],
  queryFn: () => argusFetch<CashflowData>('cashflow_state', {}, { firma }),
  staleTime: 5 * 60000, refetchOnWindowFocus: false,
});

export function useCashflowSave(firma: Firma) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { ops: SaveOp[]; sold?: boolean; prognoza?: any }) => argusFetch<{ saved: { colectie: string; id: string; data: any }[] }>('cashflow_save', {}, { firma, ...body }),
    onSuccess: res => {
      // Apply what the server stored, so the screen changes at once without asking Senior again.
      client.setQueryData<CashflowData>(['cashflow', firma], old => {
        if (!old) return old;
        const next = { ...old, aj: { ...old.aj }, plan: { ...old.plan }, part: { ...old.part }, fixe: [...old.fixe], esal: [...old.esal] };
        for (const s of res.saved) {
          if (s.colectie === 'setari' && s.data) next.setari = { ...old.setari, ...s.data };
          else if (s.colectie === 'ajustari' || s.colectie === 'plan') { if (s.data) next[s.colectie === 'plan' ? 'plan' : 'aj'][s.id] = s.data; else delete next[s.colectie === 'plan' ? 'plan' : 'aj'][s.id]; }
          else if (s.colectie === 'fixe' || s.colectie === 'esalonari') {
            const k = s.colectie === 'fixe' ? 'fixe' : 'esal', i = next[k].findIndex(x => x.id === s.id);
            if (!s.data) { if (i >= 0) next[k].splice(i, 1); } else if (i >= 0) next[k][i] = { ...s.data, id: s.id }; else next[k].push({ ...s.data, id: s.id });
          }
        }
        return next;
      });
    },
    onError: (e: Error) => toast.error(`Nu s-a salvat: ${e.message}`),
  });
}

export const lei = (v: number, digits = 0) => (Number(v) || 0).toLocaleString('ro-RO', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const money = (v: number) => lei(v, 2);
export const dayRo = (d: number | null | string | undefined) => {
  const n = typeof d === 'string' ? dnum(d) : d;
  return n == null ? '—' : new Date(n * 86400000).toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
};
export const dayShort = (d: number) => new Date(d * 86400000).toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
export function isoWeek(d: number) {
  const t = new Date(d * 86400000); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}
export const SRC_LABEL: Record<string, string> = { incRON: 'Încasări RON', incEUR: 'Încasări EUR', incUSD: 'Încasări USD', incHUF: 'Încasări HUF', fRON: 'Furnizori RON', fEUR: 'Furnizori EUR', fUSD: 'Furnizori USD', fHUF: 'Furnizori HUF', es: 'Eșalonări și credite', div: 'Plăți diverse' };
export const rowLabel = (k: string) => SRC_LABEL[k] || (k.startsWith('fx:') ? k.slice(3) : k);
/** Remove every trace of a payment mark from an invoice (it returns to the cash flow). */
export const UNMARK = { marcat_la: null, achitat: null, achPart: null, sursa_marcaj: null, suma: null, lot: null, conf: null };
