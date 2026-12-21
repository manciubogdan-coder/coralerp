// How the buyer split each arrival day across trucks (one row per country and day). Server-only table.
import { cleanLoadPlan, cleanLoadTarget } from '../_shared/truckLoadRules.ts';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function listTruckLoads(cloud: any, body: any) {
  const from = String(body?.from ?? ''), to = String(body?.to ?? '');
  if (!DAY.test(from) || !DAY.test(to) || from > to) throw new Error('Perioadă invalidă.');
  const plans: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await cloud.from('achizitii_camioane_incarcare').select('country, day, plan')
      .gte('day', from).lte('day', to).order('day').order('country').range(offset, offset + 499);
    if (error) throw error;
    plans.push(...(data || []));
    if (!data || data.length < 500) break;
  }
  return { plans };
}

/** `plan: null` forgets the arrangement, so the day is asked again. */
export async function saveTruckLoad(cloud: any, body: any, who: string) {
  const target = cleanLoadTarget(body);
  if (body?.plan === null || body?.plan === undefined) {
    const { error } = await cloud.from('achizitii_camioane_incarcare').delete().eq('country', target.country).eq('day', target.day);
    if (error) throw error;
    return { ...target, plan: null };
  }
  const plan = cleanLoadPlan(body.plan);
  const { error } = await cloud.from('achizitii_camioane_incarcare')
    .upsert({ ...target, plan, updated_by: who.slice(0, 200), updated_at: new Date().toISOString() });
  if (error) throw error;
  return { ...target, plan };
}
