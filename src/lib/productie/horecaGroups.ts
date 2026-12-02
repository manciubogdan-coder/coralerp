import { argusFetch } from '@/lib/argusApi';
import { loadHorecaGroups } from '../../../supabase/functions/_shared/horecaGroupConfig';
import { DEFAULT_HORECA_GROUPS, type HorecaGroupDefinition } from '../../../supabase/functions/_shared/horecaRules';
import { loadHorecaRouting as routing } from '../../../supabase/functions/_shared/horecaRouting';
export { loadHorecaGroups };
export const readHorecaGroups = () => argusFetch<{ groups: HorecaGroupDefinition[]; version: number }>('horeca_groups_read');
/** Order screens must keep working for users who cannot read HoReCa settings (e.g. Picking) or when the call fails. */
export const readHorecaGroupsOrDefault = () =>
  readHorecaGroups().catch(error => {
    console.warn('HoReCa groups unavailable, using defaults', error);
    return { groups: DEFAULT_HORECA_GROUPS, version: 0 };
  });
export const loadHorecaRouting = async (client: any) => routing(client, (await readHorecaGroupsOrDefault()).groups);
