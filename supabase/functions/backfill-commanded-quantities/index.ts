// Edge function: backfill-commanded-quantities
// Umple istoricul: pentru o fereastră de zile de producție citește liniile CC reale din Senior și salvează
// cantitatea comandată („Cantitate") per linie importată, ca „Necesar comenzi" să arate ce a cerut clientul.
// Tool de unică folosință: se șterge împreună cu cheia lui după ce istoricul e complet.
import { createClient } from "npm:@supabase/supabase-js@2";
import { seniorSqlAll } from '../_shared/senior.ts';

const LEGACY_URL = "https://mfcdlifjxxdrekzdatfb.supabase.co";
const LEGACY_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1mY2RsaWZqeHhkcmVremRhdGZiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDQyMTg0MTMsImV4cCI6MjA1OTc5NDQxM30.P7molAFqPEpn4hwwEvKzYTEFHRlJhhvQ8GM29CqEDxk";
const TOKEN = "f1980494e173e3b945906c640fa6bb1734c6967b24bd54ab92723c78c149c16e";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-backfill-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "content-type": "application/json" } });

const SAFE_NR = /^[0-9A-Za-z.\/-]{1,40}$/;

/** Liniile CC reale pentru comenzile din această fereastră; aceleași numere pot apărea în mai multe documente. */
export function ccLinesSql(numbers: string[]): string {
  const nrs = [...new Set(numbers.filter((n) => SAFE_NR.test(n)))];
  return `SELECT ISNULL(h.Numar_Document_Primar, CAST(h.H_Id AS varchar(20))) AS nr,
      LTRIM(RTRIM(l.Cod)) AS cod, l.Cantitate AS cantitate, l.Cantitate_Disponibila AS cantitate_acceptata
    FROM dbo.C_H_Note_Contabile h WITH (NOLOCK)
    JOIN dbo.C_Tipuri_Document t WITH (NOLOCK) ON t.Tip_Document_ID = h.Tip_Document_ID AND t.Cod = 'CC'
    JOIN dbo.C_D_Note_Contabile l WITH (NOLOCK) ON l.H_Id = h.H_Id
    WHERE ISNULL(h.Anulat, 0) = 0 AND h.Serie_Document_Primar = 'CC'
      AND ISNULL(h.Numar_Document_Primar, CAST(h.H_Id AS varchar(20))) IN (${nrs.map((n) => `N'${n}'`).join(',')})`;
}

/** Codul Senior al liniei importate; componentele unui bax mixt nu au o linie Senior proprie. */
export function seniorKeyOf(externNrAviz: unknown): string | null {
  const text = String(externNrAviz ?? '');
  const sep = text.indexOf('::');
  if (sep <= 0) return null;
  const nr = text.slice(0, sep), cod = text.slice(sep + 2);
  if (!nr || !cod || cod.includes('::')) return null;
  return `${nr}|${cod}`;
}

/** Cel mai mare comandat găsit pentru aceeași comandă și același cod (copiile aceluiași document se ignoră). */
export function commandedByLine(rows: any[]) {
  const out = new Map<string, { comandata: number; acceptata: number | null }>();
  for (const r of rows) {
    const nr = String(r.nr ?? '').trim(), cod = String(r.cod ?? '').trim();
    if (!nr || !cod) continue;
    const comandata = Number(r.cantitate);
    if (!Number.isFinite(comandata) || comandata <= 0) continue;
    const acceptata = Number.isFinite(Number(r.cantitate_acceptata)) ? Number(r.cantitate_acceptata) : null;
    const key = `${nr}|${cod}`, cur = out.get(key);
    if (!cur || comandata > cur.comandata) out.set(key, { comandata, acceptata });
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if ((req.headers.get('x-backfill-token') || '') !== TOKEN) return json({ error: 'Unauthorized' }, 401);

  const body = await req.json().catch(() => ({})) as { start?: string; end?: string };
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(body.start || '') || !day.test(body.end || '')) return json({ error: 'start and end must be yyyy-MM-dd' }, 400);

  const cloud = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
  const legacy = createClient(LEGACY_URL, LEGACY_ANON);

  const orders: any[] = [];
  for (let off = 0; ; off += 1000) {
    const { data, error } = await legacy.from('productie_comenzi')
      .select('id, numar_comanda, produs_id, data_productie, cantitate, extern_nr_aviz')
      .eq('sursa', 'senior-erp').gte('data_productie', body.start).lte('data_productie', body.end)
      .order('id').range(off, off + 999);
    if (error) return json({ error: error.message }, 500);
    orders.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  if (!orders.length) return json({ start: body.start, end: body.end, orders: 0, matched: 0, written: 0 });

  const numbers = [...new Set(orders.map((o) => String(o.numar_comanda ?? '').trim()).filter(Boolean))];
  const lines: any[] = [];
  for (let i = 0; i < numbers.length; i += 200) {
    const sql = ccLinesSql(numbers.slice(i, i + 200));
    if (!/IN \(/.test(sql)) continue;
    lines.push(...await seniorSqlAll(cloud, sql, 'ISNULL(h.Numar_Document_Primar, CAST(h.H_Id AS varchar(20))), LTRIM(RTRIM(l.Cod))'));
  }

  const byLine = commandedByLine(lines);
  const rows: any[] = [];
  for (const o of orders) {
    const key = seniorKeyOf(o.extern_nr_aviz);
    const hit = key ? byLine.get(key) : undefined;
    if (!hit) continue;
    rows.push({
      comanda_id: String(o.id),
      numar_comanda: o.numar_comanda ?? null,
      produs_id: o.produs_id ?? null,
      data_productie: String(o.data_productie ?? '').slice(0, 10) || null,
      cantitate_comandata: hit.comandata,
      cantitate_acceptata: hit.acceptata,
    });
  }

  let written = 0;
  const errors: string[] = [];
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await cloud.from('productie_comenzi_comandat')
      .upsert(rows.slice(i, i + 500), { onConflict: 'comanda_id' });
    if (error) errors.push(error.message);
    else written += Math.min(500, rows.length - i);
  }

  return json({ start: body.start, end: body.end, orders: orders.length, seniorLines: lines.length, matched: rows.length, written, errors: errors.slice(0, 5) });
});
