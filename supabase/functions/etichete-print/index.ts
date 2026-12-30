import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.25.76';
import { LEGACY_URL, LEGACY_ANON } from '../_shared/appData.ts';
import { isLabelPrintOrder } from '../_shared/labelPrintRules.ts';

const headers = {
  ...corsHeaders,
  'Access-Control-Allow-Headers': `${corsHeaders['Access-Control-Allow-Headers'] ?? 'authorization, x-client-info, apikey, content-type'}, x-app-token`,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...headers, 'Content-Type': 'application/json' },
});
const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const markSchema = z.object({ comanda_id: z.string().uuid(), tiparita: z.boolean() });
const authOptions = { auth: { persistSession: false, autoRefreshToken: false } };

async function ordersForDay(legacy: any, day: string) {
  const orders: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await legacy.from('productie_comenzi')
      .select('id,numar_comanda,magazin,punct_livrare,produs_id,cantitate,baxare,status,tip_comanda,data_productie,productie_produse(nume,unitate_masura)')
      .eq('data_productie', day).gt('cantitate', 0).order('id').range(offset, offset + 999);
    if (error) throw error;
    orders.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return orders.filter(isLabelPrintOrder);
}

async function printMarks(cloud: any, ids: string[]) {
  const marks: any[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await cloud.from('etichete_tiparire_comenzi')
      .select('comanda_id,tiparita_la,tiparita_de').in('comanda_id', ids.slice(i, i + 100));
    if (error) throw error;
    marks.push(...(data ?? []));
  }
  return new Map(marks.map(mark => [mark.comanda_id, mark]));
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (!['GET', 'POST'].includes(req.method)) return json({ error: 'Metodă neacceptată.' }, 405);
  try {
    const token = req.headers.get('x-app-token');
    if (!token) return json({ error: 'Autentificare necesară.' }, 401);
    const legacy = createClient(LEGACY_URL, LEGACY_ANON, {
      ...authOptions, global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: auth, error: authError } = await legacy.auth.getUser(token);
    if (authError || !auth.user) return json({ error: 'Sesiune invalidă. Reautentifică-te.' }, 401);
    const [profileResult, rolesResult] = await Promise.all([
      legacy.from('app_profiles').select('approved').eq('user_id', auth.user.id).maybeSingle(),
      legacy.from('app_user_roles').select('role').eq('user_id', auth.user.id),
    ]);
    if (profileResult.error || rolesResult.error) return json({ error: 'Drepturile contului nu pot fi verificate.' }, 403);
    if (!profileResult.data?.approved) return json({ error: 'Contul nu este aprobat.' }, 403);
    if (!rolesResult.data?.some((row: any) => ['admin', 'etichete'].includes(row.role))) {
      return json({ error: 'Acces rezervat echipei Etichete și administratorilor.' }, 403);
    }
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return json({ error: 'Serviciul nu este configurat.' }, 503);
    const cloud = createClient(url, key, authOptions);

    if (req.method === 'GET') {
      const parsed = daySchema.safeParse(new URL(req.url).searchParams.get('day'));
      if (!parsed.success) return json({ error: 'Alege o dată validă.' }, 400);
      const day = parsed.data;
      const orders = await ordersForDay(legacy, day);
      const marks = await printMarks(cloud, orders.map(order => order.id));
      return json({
        day,
        orders: orders.map(order => {
          const product = Array.isArray(order.productie_produse) ? order.productie_produse[0] : order.productie_produse;
          const mark = marks.get(order.id);
          return {
            id: order.id,
            numar_comanda: String(order.numar_comanda ?? ''),
            magazin: String(order.magazin ?? ''),
            punct_livrare: order.punct_livrare ?? null,
            produs_id: order.produs_id,
            produs_nume: product?.nume ?? 'Produs neprecizat',
            unitate_masura: product?.unitate_masura ?? 'buc',
            cantitate: Number(order.cantitate),
            baxare: order.baxare ?? null,
            status: String(order.status ?? ''),
            data_productie: day,
            tiparita: !!mark,
            tiparita_la: mark?.tiparita_la ?? null,
            tiparita_de: mark?.tiparita_de ?? null,
          };
        }),
      });
    }

    const parsed = markSchema.safeParse(await req.json());
    if (!parsed.success) return json({ error: 'Comanda sau starea tipăririi este invalidă.' }, 400);
    const { comanda_id, tiparita } = parsed.data;
    const { data: order, error: orderError } = await legacy.from('productie_comenzi')
      .select('id,cantitate,magazin,tip_comanda').eq('id', comanda_id).maybeSingle();
    if (orderError) throw orderError;
    if (!order) return json({ error: 'Comanda nu mai există.' }, 404);
    if (!isLabelPrintOrder(order)) return json({ error: 'Această comandă nu intră în lista de etichete.' }, 400);

    if (!tiparita) {
      const { error } = await cloud.from('etichete_tiparire_comenzi').delete().eq('comanda_id', comanda_id);
      if (error) throw error;
      return json({ comanda_id, tiparita: false, tiparita_la: null, tiparita_de: null });
    }
    const now = new Date().toISOString();
    const { data, error } = await cloud.from('etichete_tiparire_comenzi').upsert({
      comanda_id,
      tiparita_la: now,
      tiparita_de: String(auth.user.email ?? auth.user.id).slice(0, 200),
      actualizat_la: now,
    }, { onConflict: 'comanda_id' }).select('comanda_id,tiparita_la,tiparita_de').single();
    if (error) throw error;
    return json({ comanda_id, tiparita: true, tiparita_la: data.tiparita_la, tiparita_de: data.tiparita_de });
  } catch (error) {
    console.error('etichete-print', error);
    return json({ error: error instanceof Error ? error.message : 'Evidența tipăririi nu este disponibilă.' }, 500);
  }
});
