import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { argusFetch } from '@/lib/argusApi';

/** The order the buyer gave the products of the daily projection (shared, one list per warehouse). */
export function useProductOrder(inventoryType: string) {
  const cache = useQueryClient();
  const key = ['product-order', inventoryType];
  const query = useQuery({ queryKey: key, queryFn: async () => (await argusFetch<{ order: string[] }>('product_order', {}, { inventory_type: inventoryType })).order, staleTime: 60000 });
  const save = useMutation({
    mutationFn: (order: string[]) => argusFetch<{ order: string[] }>('product_order_save', {}, { inventory_type: inventoryType, order }),
    onSuccess: (r) => { cache.setQueryData(key, r.order); },
  });
  return { order: query.data, loading: query.isPending, error: query.error as Error | null, save };
}
