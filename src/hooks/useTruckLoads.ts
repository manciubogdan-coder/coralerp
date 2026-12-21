import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { argusFetch } from '@/lib/argusApi';
import { planKey, type LoadPlan, type SavedLoad } from '@/lib/achizitii/truckLoads';

/** How each arrival day is split across trucks (shared by everyone in Achiziții, kept in Lovable Cloud). */
export function useTruckLoads(from: string, to: string) {
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ['truck-loads', from, to],
    queryFn: async () => (await argusFetch<{ plans: SavedLoad[] }>('truck_loads', {}, { from, to })).plans,
    staleTime: 30000,
  });
  const save = useMutation({
    mutationFn: (v: { country: string; day: string; plan: LoadPlan | null }) => argusFetch<SavedLoad>('truck_loads_save', {}, v),
    // Shown at once (dragging must feel direct); a failed save reloads what is really stored.
    onMutate: (v) => {
      cache.setQueriesData<SavedLoad[]>({ queryKey: ['truck-loads'] }, (old) => {
        if (!old) return old;
        const rest = old.filter((p) => !(p.country === v.country && p.day === v.day));
        return v.plan ? [...rest, { country: v.country, day: v.day, plan: v.plan }] : rest;
      });
    },
    onSettled: () => cache.invalidateQueries({ queryKey: ['truck-loads'] }),
  });
  const plans = useMemo(() => new Map((query.data || []).map((p) => [planKey(p.country, p.day), p.plan])), [query.data]);
  return { plans, loading: query.isPending, error: query.error as Error | null, save, reload: () => query.refetch() };
}
