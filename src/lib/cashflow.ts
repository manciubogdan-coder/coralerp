// Cash flow module: one live read per company (Senior + the app's own records), one save action. Rules live in the shared rules file.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { argusFetch } from '@/lib/argusApi';
import { dnum, normName, type Firma, type HistItem, type OpenRow, type Settings, type State } from '../../supabase/functions/_shared/cashflowRules';

export type CashflowData = State & {
  firma: Firma; readAt: string; today: string; seniorError: string | null; skipped: number; closed: number;
  rows: OpenRow[]; setari: Settings & Record<string, any>; fixe: any[]; esal: any[]; plan: Record<string, any>; loturi: any[]; comp?: any[]; jurnal: any[]; angNume: Record<string, string>;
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
        const next = { ...old, aj: { ...old.aj }, plan: { ...old.plan }, part: { ...old.part }, fixe: [...old.fixe], esal: [...old.esal], loturi: [...old.loturi], comp: [...(old.comp || [])] };
        for (const s of res.saved) {
          if (s.colectie === 'setari' && s.data) next.setari = { ...old.setari, ...s.data };
          else if (s.colectie === 'ajustari' || s.colectie === 'plan') { if (s.data) next[s.colectie === 'plan' ? 'plan' : 'aj'][s.id] = s.data; else delete next[s.colectie === 'plan' ? 'plan' : 'aj'][s.id]; }
          else if (s.colectie === 'parteneri') { if (s.data) next.part[normName(s.id)] = s.data; else delete next.part[normName(s.id)]; }
          else if (s.colectie === 'compensari') { next.comp = next.comp!.filter(x => x.id !== s.id); if (s.data) next.comp.push({ ...s.data, id: s.id }); }
          else if (s.colectie === 'fixe' || s.colectie === 'esalonari' || s.colectie === 'loturi') {
            const k = s.colectie === 'fixe' ? 'fixe' : s.colectie === 'loturi' ? 'loturi' : 'esal', i = next[k].findIndex(x => x.id === s.id);
            if (!s.data) { if (i >= 0) next[k].splice(i, 1); } else if (i >= 0) next[k][i] = { ...s.data, id: s.id }; else next[k].push({ ...s.data, id: s.id });
          }
        }
        return next;
      });
    },
    onError: (e: Error) => toast.error(`Nu s-a salvat: ${e.message}`),
  });
}

export type Movement = { id: number; zi: string; tip: string; tipNume: string; intrare: boolean; contId: number; cont: string; contNume: string; banca: string; moneda: string; suma: number; ron: number; doc: string; detalii: string; comision: number; partener: string };
/** Bank and cash movements booked in Senior for a period (nothing is uploaded: accounting records the statements there). */
export const useCashflowStatements = (firma: Firma, from: string, to: string) => useQuery({
  queryKey: ['cashflow-extrase', firma, from, to],
  queryFn: () => argusFetch<{ from: string; to: string; readAt: string; rows: Movement[] }>('cashflow_statements', {}, { firma, from, to }),
  staleTime: 5 * 60000, refetchOnWindowFocus: false,
});

/** Saved bank balances per day and the invoices paid or collected between Senior reads. */
export const useCashflowHistory = (firma: Firma) => useQuery({
  queryKey: ['cashflow-istoric', firma],
  queryFn: () => argusFetch<{ solduri: any[]; items: HistItem[] }>('cashflow_history', {}, { firma }),
  staleTime: 60000, refetchOnWindowFocus: false,
});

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

const LUNI = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'noi', 'dec'];
export const ZILE = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
export const dayMon = (d: number) => { const x = new Date(d * 86400000); return `${x.getUTCDate()} ${LUNI[x.getUTCMonth()]}`; };
export const weekday = (d: number) => ZILE[new Date(d * 86400000).getUTCDay()];
/** Whole lei as the weekly table shows them: a dash for nothing. */
export const cell0 = (n: number) => Math.abs(n) < 0.5 ? '–' : lei(n);
export const sumsByCcy = <T,>(rows: T[], ccy: (r: T) => string, value: (r: T) => number | null | undefined) => {
  const m: Record<string, number> = {};
  for (const r of rows) { const v = value(r); if (v != null) m[ccy(r)] = (m[ccy(r)] || 0) + v; }
  return m;
};
export const fmtSums = (m: Record<string, number>) => Object.entries(m).map(([c, v]) => `${money(v)} ${c}`).join(' + ') || '–';
