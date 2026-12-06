import { argusFetch } from '@/lib/argusApi';
import { loadHorecaGroups } from '../../../supabase/functions/_shared/horecaGroupConfig';
import { DEFAULT_HORECA_GROUPS, type HorecaGroupDefinition } from '../../../supabase/functions/_shared/horecaRules';
import { loadHorecaRouting as routing } from '../../../supabase/functions/_shared/horecaRouting';
export { loadHorecaGroups };
export const readHorecaGroups = () => argusFetch<{ groups: HorecaGroupDefinition[]; version: number }>('horeca_groups_read');
/** Order screens must keep working for users who cannot read HoReCa settings (e.g. Picking) or when the call fails. */
type HorecaConfig = { groups: HorecaGroupDefinition[]; version: number };
const CACHE_KEY = 'coral.horecaGroups';
let lastGood: HorecaConfig | null = null;
const remembered = (): HorecaConfig | null => {
  if (lastGood) return lastGood;
  try { const raw = globalThis.localStorage?.getItem(CACHE_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
};
/**
 * Order screens must keep working for users who cannot read HoReCa settings (e.g. Picking) or when the call fails.
 * A failed read reuses the last saved groups: falling back to the built-in defaults on a passing
 * error moved orders of the extra groups off the HoReCa line and back on the next refresh.
 */
export const readHorecaGroupsOrDefault = (): Promise<HorecaConfig> =>
  readHorecaGroups().then(config => {
    lastGood = config;
    try { globalThis.localStorage?.setItem(CACHE_KEY, JSON.stringify(config)); } catch { /* storage full or blocked */ }
    return config;
  }).catch(error => {
    const previous = remembered();
    console.warn(previous ? 'HoReCa groups unavailable, using last read groups' : 'HoReCa groups unavailable, using defaults', error);
    return previous ?? { groups: DEFAULT_HORECA_GROUPS, version: 0 };
  });
export const loadHorecaRouting = async (client: any) => routing(client, (await readHorecaGroupsOrDefault()).groups);
