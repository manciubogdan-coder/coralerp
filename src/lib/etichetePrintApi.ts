import { supabase } from '@/integrations/supabase/client';
import { edgeFetchJson } from '@/lib/edgeFetch';
import { withOperationalSession } from '@/lib/operationalSession';
import type { LabelPrintOrder } from '../../supabase/functions/_shared/labelPrintRules';

export type LabelPrintResponse = { day: string; can_unmark?: boolean; orders: LabelPrintOrder[] };
export type LabelPrintMark = { comanda_id: string; tiparita: boolean; tiparita_la: string | null; tiparita_de: string | null };
const FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/etichete-print`;

function call<T>(method: 'GET' | 'POST', day?: string, body?: unknown): Promise<T> {
  const query = day ? `?day=${encodeURIComponent(day)}` : '';
  return withOperationalSession(supabase.auth, token => edgeFetchJson<T>(`${FUNCTION_URL}${query}`, {
    method,
    attempts: method === 'GET' ? 3 : 1,
    headers: {
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      'x-app-token': token,
    },
    body,
  }));
}

export const fetchLabelPrintOrders = (day: string) => call<LabelPrintResponse>('GET', day);
export const setLabelPrinted = (comanda_id: string, tiparita: boolean, versiune_id?: string, cantitate_tiparita?: number) =>
  call<LabelPrintMark>('POST', undefined, { comanda_id, tiparita, versiune_id, ...(cantitate_tiparita === undefined ? {} : { cantitate_tiparita }) });
