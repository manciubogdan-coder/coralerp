import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.25.76';
import { LEGACY_URL, LEGACY_ANON } from '../_shared/appData.ts';
import { isLabelPrintOrder, canUnmarkLabel, labelPrintedQuantity } from '../_shared/labelPrintRules.ts';

import { hasLabelsToPrint, physicalLabelBalance, physicalLabelCount } from '../_shared/labelPhysicalQuantity.ts';
import { enrichOrders } from './versions.ts';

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
const markSchema = z.object({ comanda_id: z.string().uuid(), tiparita: z.boolean(), versiune_id: z.string().uuid().optional(), cantitate_tiparita: z.number().finite().nonnegative().optional() });
const authOptions = { auth: { persistSession: false, autoRefreshToken: false } };

async function ordersForDay(legacy: any, day: string) {
  const orders: any[] = [];
  for (let offset = 0; ;) {
    const { data, error } = await legacy.from('productie_comenzi')
      .select('id,numar_comanda,magazin,punct_livrare,produs_id,cantitate,baxare,status,tip_comanda,data_productie,productie_produse(nume,unitate_masura)')
      .eq('data_productie', day).order('id').range(offset, offset + 999);
    if (error) throw error;
    orders.push(...(data ?? []));
    if (!data?.length) break;
    offset += data.length;
  }
  // Zeroed customer lines remain available for comparison with already printed versions.
  return orders.filter(order => isLabelPrintOrder({ ...order, cantitate: 1 }));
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
      const enriched = await enrichOrders(legacy, cloud, orders, marks);
      return json({ day, can_unmark: rolesResult.data?.some((r: any) => r.role === 'admin'), orders: enriched });
    }

    const parsed = markSchema.safeParse(await req.json());
    if (!parsed.success) return json({ error: 'Comanda sau starea tipăririi este invalidă.' }, 400);
    const { comanda_id, tiparita, versiune_id, cantitate_tiparita } = parsed.data;
    const isAdmin = rolesResult.data?.some((r: any) => r.role === 'admin') === true;
    if (!tiparita && !canUnmarkLabel(isAdmin)) return json({ error: 'Doar administratorul poate retrage o bifă de tipărire.' }, 403);
    const { data: order, error: orderError } = await legacy.from('productie_comenzi')
      .select('id,cantitate,magazin,tip_comanda').eq('id', comanda_id).maybeSingle();
    if (orderError) throw orderError;
    if (!order) return json({ error: 'Comanda nu mai există.' }, 404);
    if (!isLabelPrintOrder({ ...order, cantitate: 1 }) || (tiparita && !isLabelPrintOrder(order))) return json({ error: 'Această comandă nu intră în lista de etichete.' }, 400);

    if (versiune_id) {
      const { data: version, error: readError } = await cloud.from('etichete_comenzi_versiuni').select('*').eq('id', versiune_id).eq('comanda_id', comanda_id).maybeSingle();
      if (readError) throw readError;
      if (!version) return json({ error: 'Versiunea nu mai există. Actualizează lista.' }, 409);
      if (tiparita) {
        const full = await ordersForDay(legacy, version.continut.data_productie);
        const currentOrder = full.find(o => o.id === comanda_id);
        if (!currentOrder) return json({ error: 'Comanda s-a modificat. Actualizează lista.' }, 409);
        const enriched = await enrichOrders(legacy, cloud, [currentOrder], await printMarks(cloud, [comanda_id]));
        const current = enriched.find(row => row.eticheta_id === version.continut.eticheta_id);
        if (!current) return json({ error: 'Eticheta s-a modificat. Actualizează lista.' }, 409);
        if (!version.tiparita_la && !hasLabelsToPrint(current)) return json({ error: 'Nu sunt etichete suplimentare de tipărit. Reducerea rămâne în raport.' }, 409);
        if ((current.modificare?.versiune_id || current.versiune_id) !== versiune_id && !version.tiparita_la) return json({ error: 'Comanda s-a modificat. Tipărește versiunea actuală.' }, 409);
        const target = Math.max(0, Number(version.continut.cantitate) || 0);
        if (cantitate_tiparita !== undefined) {
          if (version.tiparita_la) return json({ error: 'Versiunea este deja tipărită integral.' }, 409);
          if (cantitate_tiparita <= 0 || cantitate_tiparita > target) return json({ error: `Cantitatea parțială trebuie să fie între 0 și ${target}.` }, 400);
          const previous = labelPrintedQuantity(current.istoric || [], version.continut.eticheta || '');
          const physicalPrevious = physicalLabelBalance(current)?.utilizabile;
          const physicalNext = physicalLabelCount({ ...current, cantitate: cantitate_tiparita, baxare: version.continut.baxare });
          if (physicalPrevious !== undefined && physicalNext !== null ? physicalNext <= physicalPrevious : cantitate_tiparita <= previous) return json({ error: `Cantitatea trebuie să depășească totalul deja tipărit (${previous}).` }, 409);
        }
      }
      const now = new Date().toISOString();
      const actor = String(auth.user.email || auth.user.id).slice(0, 200);
      const target = Math.max(0, Number(version.continut.cantitate) || 0);
      const partial = tiparita && cantitate_tiparita !== undefined && cantitate_tiparita < target;
      const patch = !tiparita
        ? { tiparita_la: null, tiparita_de: null, cantitate_tiparita: 0, ultima_tiparire_la: null }
        : partial
          ? { tiparita_la: null, tiparita_de: actor, cantitate_tiparita, ultima_tiparire_la: now }
          : { tiparita_la: version.tiparita_la || now, tiparita_de: actor, cantitate_tiparita: target, ultima_tiparire_la: now };
      // First print wins: repeated clicks must not overwrite the operator or time.
      let write = cloud.from('etichete_comenzi_versiuni').update(patch).eq('id', versiune_id);
      write = write.eq('comanda_id', comanda_id).eq('cantitate_tiparita', Number(version.cantitate_tiparita || 0));
      if (tiparita && !version.tiparita_la) write = write.is('tiparita_la', null);
      const { data: written, error } = await write.select('id');
      if (error) throw error;
      if (!written?.length) return json({ error: 'Tipărirea s-a schimbat între timp. Actualizează lista.' }, 409);
      return json({ comanda_id, versiune_id, tiparita, cantitate_tiparita: patch.cantitate_tiparita });
    }
    // Older published clients remain compatible, but may not acknowledge unseen changes.
    const versions = await cloud.from('etichete_comenzi_versiuni').select('id').eq('comanda_id', comanda_id);
    if (versions.error) throw versions.error;
    if (versions.data?.length) return json({ error: 'Actualizează aplicația pentru a confirma versiunea etichetelor.' }, 409);
    if (!tiparita) {
      const { error } = await cloud.from('etichete_tiparire_comenzi').delete().eq('comanda_id', comanda_id);
      if (error) throw error;
      return json({ comanda_id, tiparita: false, tiparita_la: null, tiparita_de: null });
    }
    const { data, error } = await cloud.from('etichete_tiparire_comenzi').upsert({ comanda_id, tiparita_la: new Date().toISOString(), tiparita_de: String(auth.user.email || auth.user.id).slice(0,200) }, { onConflict: 'comanda_id', ignoreDuplicates: true });
    if (error) throw error;
    return json({ comanda_id, tiparita: true });
  } catch (error) {
    console.error('etichete-print', error);
    return json({ error: error instanceof Error ? error.message : 'Evidența tipăririi nu este disponibilă.' }, 500);
  }
});
