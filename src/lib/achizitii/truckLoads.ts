// Splitting an arrival day across trucks: the rules live with the server validation, the app only re-exports them.
import type { ManifestCountry } from './truckOrigins';
import { distributeLoad, type LoadPlan } from '../../../supabase/functions/_shared/truckLoadRules';
export * from '../../../supabase/functions/_shared/truckLoadRules';
export interface SavedLoad { country: string; day: string; plan: LoadPlan }

/** The manifest of a country with its goods placed on trucks, as the buyer arranged them. */
export function manifestWithTrucks(group: ManifestCountry, plan: LoadPlan | null | undefined): ManifestCountry {
  return { ...group, trucks: distributeLoad(group.lines, plan).trucks.filter((t) => t.lines.length > 0) };
}
