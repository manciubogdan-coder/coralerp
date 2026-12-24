import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';

const schema = z.union([
  z.object({ action: z.literal('poll') }),
  z.object({ action: z.literal('result'), id: z.string().uuid(), result: z.array(z.record(z.unknown())).max(500).optional(), error: z.string().min(1).max(2000).optional() }).refine(b => (b.result !== undefined) !== (b.error !== undefined)),
]);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Metodă invalidă.' }, 405);
  const token = Deno.env.get('LRD_CASHFLOW_BRIDGE_TOKEN');
  if (!token || req.headers.get('x-bridge-token') !== token) return json({ error: 'Cheia legăturii Coral este invalidă.' }, 401);
  let raw: string;
  try { raw = await req.text(); } catch { return json({ error: 'Mesaj invalid.' }, 400); }
  if (raw.length > 3500000) return json({ error: 'Rezultatul depășește limita de transfer.' }, 413);
  let body;
  try { body = schema.parse(JSON.parse(raw)); } catch { return json({ error: 'Mesaj invalid.' }, 400); }
  const cloud = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    if (body.action === 'poll') {
      const { data, error } = await cloud.rpc('lrd_cashflow_pull');
      if (error) throw error;
      return json({ requests: data ?? [] });
    }
    const { data, error } = await cloud.from('lrd_cashflow_requests').update({ status: body.error ? 'error' : 'done', result: body.result ?? null, error: body.error ?? null, finished_at: new Date().toISOString() }).eq('id', body.id).eq('status', 'running').select('id');
    if (error) throw error;
    return data?.length ? json({ ok: true }) : json({ error: 'Cererea a expirat sau a fost deja închisă.' }, 409);
  } catch { return json({ error: 'Legătura Coral nu a putut procesa cererea.' }, 500); }
});