import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.25.76';
import { LEGACY_URL, LEGACY_ANON } from '../_shared/appData.ts';
import { canReadFleet, freshGps, truckTrip } from './rules.ts';
const headers = { ...corsHeaders, 'Access-Control-Allow-Headers': `${corsHeaders['Access-Control-Allow-Headers']}, x-app-token`, 'Content-Type': 'application/json' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { headers, status });
const schema = z.object({ action: z.enum(['fleet', 'route']), inventoryType: z.enum(['materii-prime', 'ambalaje', 'etichete']), plate: z.string().min(2).max(30).optional() });
const position = z.object({ PlateNumber: z.string(), DateTime: z.string(), Latitude: z.number().min(-90).max(90).nullable(), Longitude: z.number().min(-180).max(180).nullable(), Speed: z.number().nullable(), CurrentStatus: z.string().nullable() });
let cache: { rows: z.infer<typeof position>[]; at: number } | null = null;
let pending: Promise<z.infer<typeof position>[]> | null = null;
async function positions() {
  if (cache && Date.now() - cache.at < 60_000) return cache.rows;
  if (pending) return pending;
  pending = (async () => {
    const key = Deno.env.get('UDC_ITRACK_API_KEY'), auth = Deno.env.get('LOVABLE_API_KEY');
    if (!key || !auth) throw new Error('Conexiunea iTrack nu este configurată.');
    const response = await fetch('https://connector-gateway.lovable.dev/udc_itrack/v1/fleet/currentstatus', { headers: { Authorization: `Bearer ${auth}`, 'X-Connection-Api-Key': key }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) { console.error('iTrack status', response.status); throw new Error(`iTrack nu răspunde (cod ${response.status}).`); }
    const rows = z.array(position).parse(await response.json());
    cache = { rows, at: Date.now() }; return rows;
  })();
  try { return await pending; } finally { pending = null; }
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json({ error: 'Metodă neacceptată.' }, 405);
  try {
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return json({ error: 'Cerere invalidă.' }, 400);
    const token = req.headers.get('x-app-token');
    if (!token) return json({ error: 'Autentificare necesară.' }, 401);
    const db = createClient(LEGACY_URL, LEGACY_ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) return json({ error: 'Sesiune invalidă.' }, 401);
    const [profile, roles] = await Promise.all([db.from('app_profiles').select('approved').eq('user_id', data.user.id).maybeSingle(), db.from('app_user_roles').select('role').eq('user_id', data.user.id)]);
    if (profile.error || roles.error) return json({ error: 'Nu pot verifica accesul.' }, 503);
    if (!canReadFleet(profile.data?.approved === true, (roles.data ?? []).map(r => r.role), parsed.data.inventoryType)) return json({ error: 'Nu ai acces la acest depozit.' }, 403);
    const rows = await positions();
    const configured = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).safeParse(JSON.parse(Deno.env.get('CORAL_FLEET_DESTINATION') || 'null'));
    const destination = configured.success ? configured.data : null;
    if (parsed.data.action === 'fleet') return json({ fetchedAt: new Date(cache?.at ?? Date.now()).toISOString(), destination, vehicles: rows.map(r => ({ plate: r.PlateNumber, lat: r.Latitude, lon: r.Longitude, speed: r.Speed ?? 0, status: r.CurrentStatus ?? 'Fără semnal', updatedAt: r.DateTime, fresh: freshGps(r.DateTime) })) });
    const v = rows.find(r => r.PlateNumber === parsed.data.plate);
    if (!v) return json({ error: 'Mașina nu este în flotă.' }, 404);
    if (!destination) return json({ route: null, reason: 'Poarta Coral nu este încă stabilită.' });
    if (!freshGps(v.DateTime) || v.Latitude === null || v.Longitude === null) return json({ route: null, reason: 'Poziție GPS veche sau indisponibilă.' });
    const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${v.Longitude},${v.Latitude};${destination.lon},${destination.lat}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return json({ route: null, reason: 'Estimarea traseului nu este disponibilă.' });
    const result = await response.json(), route = result.routes?.[0];
    return json({ route: route ? { km: route.distance / 1000, ...truckTrip(route.distance / 1000, route.duration / 60), coordinates: route.geometry.coordinates } : null, reason: route ? undefined : 'Nu există traseu rutier disponibil.' });
  } catch (error) { return json({ error: error instanceof z.ZodError ? 'Date iTrack neașteptate.' : error instanceof Error ? error.message : 'Harta nu este disponibilă.' }, 503); }
});
