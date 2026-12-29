import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { argusFetch } from '@/lib/argusApi';
import { supabase } from '@/integrations/supabase/client';
import { readPages } from '@/lib/forecastReconciliation';
import type { TransportOrigin } from '@/lib/achizitii/truckOrigins';
export function useTruckOrigins(enabled = true) {
  const cache = useQueryClient();
  const origins = useQuery({ queryKey: ['truck-origins'], enabled, queryFn: async () => (await argusFetch<{origins: TransportOrigin[]}>('truck_origins')).origins, staleTime: 60000 });
  const suppliers = useQuery({ queryKey: ['truck-origin-suppliers'], enabled, queryFn: async () => await readPages(() => supabase.from('suppliers').select('id, name').order('id')) as {id:string;name:string}[], staleTime: 60000 });
  const save = useMutation({ mutationFn: (origin: TransportOrigin) => argusFetch<TransportOrigin>('truck_origins_save', {}, origin), onSuccess: async () => { await cache.invalidateQueries({queryKey:['truck-origins']}); } });
  return { origins: origins.data || [], suppliers: suppliers.data || [], loading: origins.isPending, error: origins.error, supplierError: suppliers.error, save, reload: () => origins.refetch() };
}
