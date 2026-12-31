import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { POOL_MODE } from "@/lib/productie/stockPool";
import { supabaseCloud } from "@/integrations/supabase/cloudClient";
import { compensateAdvanceQuantities } from "@/lib/productie/advanceCompensation";
import { refreshProductionQueries } from '@/lib/productie/refreshProductionQueries';
import { claimSessionFinish, wholeUnits } from '@/lib/productie/finishSession';
import { applyDirectPicking, loadDirectPickingIds } from '@/lib/productie/directPicking';

export const DIRECT_PICKING_KEY = ['productie-direct-picking'] as const;
import { loadMixedCartons } from './useMixedCartons';
import { findCarton, expandCarton } from '../../../supabase/functions/_shared/mixedCartons';
import { readAll } from '../../../supabase/functions/_shared/productRecipes';
import { loadHorecaRouting, readHorecaGroupsOrDefault } from '@/lib/productie/horecaGroups';
import { createHorecaClientLookup } from '../../../supabase/functions/_shared/horecaRules';


// Types pentru datele de producție
export interface ProductieLinie {
  id: string;
  nume: string;
  capacitate_ora: number;
  status: 'activa' | 'inactiva' | 'mentenanta';
  created_at: string;
  updated_at: string;
}

export interface ProductieProds {
  id: string;
  nume: string;
  descriere?: string;
  unitate_masura: string;
  created_at: string;
  updated_at: string;
}

export interface ProductieZonaLivrare {
  id: string;
  nume_zona: string;
  descriere?: string;
  prioritate: number;
  culoare: string;
  ora_limita_plecare?: string;
  created_at: string;
  updated_at: string;
}

export interface ProductieClient {
  id: string;
  nume_magazin: string;
  nickname?: string;
  punct_livrare: string;
  adresa?: string;
  telefon?: string;
  email?: string;
  zona_livrare_id?: string;
  created_at: string;
  updated_at: string;
  productie_zone_livrare?: ProductieZonaLivrare;
}

// Tipuri specifice pentru query-uri - reflectă datele reale returnate
export interface ProductieLiniePartial {
  id: string;
  nume: string;
}

export interface ProductieComanda {
  id: string;
  numar_comanda: string;
  magazin: string;
  punct_livrare: string;
  produs_id: string;
  cantitate: number;
  baxare?: string;
  status: 'pending' | 'assigned' | 'in_progress' | 'partial' | 'completed';
  linie_id?: string;
  created_at: string;
  updated_at: string;
  cantitate_din_restock?: number;
  cantitate_reala_produsa?: number; // Added this property
  cantitate_produsa_sesiuni?: number;
  cantitate_surplus_produsa?: number;
  productie_produse?: ProductieProds;
  productie_linii?: ProductieLiniePartial;
  productie_clienti?: ProductieClient;
}

export interface ProductieSesiuneLucru {
  id: string;
  comanda_id: string;
  linie_id: string;
  nume_operator: string;
  numar_angajati: number;
  ora_start: string;
  ora_sfarsit?: string;
  cantitate_produsa?: number;
  status: 'activa' | 'finalizata' | 'partial';
  created_at: string;
  updated_at: string;
}

const esteComandaReambalare = (comanda: any) =>
  comanda?.magazin === 'REAMBALARE' || comanda?.tip_comanda === 'REAMBALARE';

const esteComandaProductieAvans = (comanda: any) =>
  comanda?.magazin === 'PRODUCTIE_AVANS' || comanda?.tip_comanda === 'PRODUCTIE_AVANS';

const refreshProductionCaches = async (queryClient: QueryClient) => {
  const queryKeys = [
    ['orders'],
    ['production-orders'],
    ['productie-comenzi'],
    ['work-sessions'],
    ['restockings'],
    ['marfa-restocata'],
    ['marfa-restocata-istoric'],
    ['products'],
    ['production-lines'],
    ['lines'],
  ];

  // Invalidăm doar query-urile ACTIVE și nu așteptăm refetch-ul complet:
  // UI-ul se actualizează în fundal, iar acțiunea utilizatorului se termină instant.
  void refreshProductionQueries(queryClient, queryKeys.map(key => key[0]));
};


// Hook pentru încărcarea liniilor de producție
export const useProductionLines = () => {
  return useQuery({
    queryKey: ['production-lines'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('productie_linii')
        .select('*')
        .order('nume');
      
      if (error) throw error;
      return data as ProductieLinie[];
    }
  });
};

// Hook pentru crearea unei linii noi
export const useCreateLine = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (lineData: {
      nume: string;
      capacitate_ora: number;
      status: 'activa' | 'inactiva' | 'mentenanta';
    }) => {
      const { data, error } = await supabase
        .from('productie_linii')
        .insert([lineData])
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['production-lines'] });
    }
  });
};

// Hook pentru actualizarea unei linii
export const useUpdateLine = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<ProductieLinie> }) => {
      const { data, error } = await supabase
        .from('productie_linii')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['production-lines'] });
    }
  });
};

// Hook pentru ștergerea unei linii
export const useDeleteLine = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('productie_linii')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['production-lines'] });
    }
  });
};

// Hook pentru distribuirea automată a comenzii pe linie
export const useAutoDistributeToLine = () => {
  const queryClient = useQueryClient();

  return useMutation({
    // Acceptă un ID sau o listă de ID-uri. Regulile și liniile se citesc o singură dată,
    // iar actualizările se fac în paralel, ca distribuirea să nu mai dureze minute.
    mutationFn: async (input: string | string[]) => {
      const ids = Array.from(new Set(Array.isArray(input) ? input : [input])).filter(Boolean);
      if (ids.length === 0) return { distribuite: 0, esuate: [] as string[] };

      const comenzi: any[] = [];
      for (let i = 0; i < ids.length; i += 50) {
        const { data, error } = await supabase
          .from('productie_comenzi')
          .select('id, produs_id, numar_comanda, magazin, punct_livrare, tip_comanda, cantitate, status')
          .in('id', ids.slice(i, i + 50));
        if (error) throw error;
        comenzi.push(...(data || []));
      }
      // Produsele „direct în picking” nu se distribuie pe linii.
      const direct = await queryClient.fetchQuery({ queryKey: DIRECT_PICKING_KEY, staleTime: 60_000, queryFn: loadDirectPickingIds });
      for (let i = comenzi.length - 1; i >= 0; i--) if (direct.has(String(comenzi[i].produs_id)) ||
        Number(comenzi[i].cantitate) <= 0 || comenzi[i].status === 'completed') comenzi.splice(i, 1);
      if (comenzi.length === 0) return { distribuite: 0, esuate: [] as string[] };
      const horeca = await loadHorecaRouting(supabase);

      const produsIds = Array.from(new Set(comenzi.map((c) => c.produs_id).filter(Boolean)));
      const [{ data: linii, error: liniiError }, reguli] = await Promise.all([
        supabase.from('productie_linii').select('id, nume, status').eq('status', 'activa').order('nume'),
        (async () => {
          const all: any[] = [];
          for (let i = 0; i < produsIds.length; i += 50) {
            const { data, error } = await supabase
              .from('productie_reguli_distribuire')
              .select('produs_id, linie_preferata_id, prioritate')
              .in('produs_id', produsIds.slice(i, i + 50))
              .order('prioritate');
            if (error) throw error;
            all.push(...(data || []));
          }
          return all;
        })(),
      ]);
      if (liniiError) throw liniiError;

      const liniiActive = new Map((linii || []).map((l: any) => [l.id, l]));
      const fallback = (linii || []).find((l: any) => l.id !== horeca.lineId);
      if (!fallback) throw new Error('Nu există linii active disponibile pentru distribuire');

      const liniePeProdus = new Map<string, string>();
      reguli.forEach((r: any) => {
        if (r.linie_preferata_id !== horeca.lineId && !liniePeProdus.has(r.produs_id) && liniiActive.has(r.linie_preferata_id)) {
          liniePeProdus.set(r.produs_id, r.linie_preferata_id);
        }
      });

      // Grupăm pe linie ca să facem câte o singură actualizare pe linie.
      const peLinie = new Map<string, string[]>();
      comenzi.forEach((c) => {
        const linieId = horeca.lookup(c) ? horeca.lineId : liniePeProdus.get(c.produs_id) || fallback.id;
        if (!peLinie.has(linieId)) peLinie.set(linieId, []);
        peLinie.get(linieId)?.push(c.id);
      });

      const esuate: string[] = [];
      let distribuite = 0;
      await Promise.all(
        Array.from(peLinie.entries()).flatMap(([linieId, idsLinie]) => {
          const parti: string[][] = [];
          for (let i = 0; i < idsLinie.length; i += 50) parti.push(idsLinie.slice(i, i + 50));
          return parti.map(async (parte) => {
            const { error } = await supabase
              .from('productie_comenzi')
              .update({ linie_id: linieId, status: 'assigned' })
              .in('id', parte);
            if (error) esuate.push(...parte);
            else distribuite += parte.length;
          });
        })
      );

      if (distribuite === 0 && esuate.length > 0) {
        throw new Error('Distribuirea a eșuat pentru toate comenzile');
      }
      return { distribuite, esuate };
    },
    onSuccess: () => {
      refreshProductionCaches(queryClient);
    }
  });
};

// Hook pentru încărcarea produselor
export const useProducts = () => {
  return useQuery({
    queryKey: ['products'],
    queryFn: async () => {
      const data = await readAll(supabase, 'productie_produse');
      return (data as ProductieProds[]).sort((a, b) => a.nume.localeCompare(b.nume) || a.id.localeCompare(b.id));
    }
  });
};

// Hook pentru încărcarea clienților
export const useClients = () => {
  return useQuery({
    queryKey: ['clients'],
    queryFn: async () => {
      const data = await readAll(supabase, 'productie_clienti', '*, productie_zone_livrare(*)');
      return (data as ProductieClient[]).sort((a, b) => a.nume_magazin.localeCompare(b.nume_magazin, 'ro'));
    }
  });
};

// Hook pentru crearea unui produs nou
export const useCreateProduct = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (productData: {
      nume: string;
      descriere?: string;
      unitate_masura: string;
    }) => {
      const { data, error } = await supabase
        .from('productie_produse')
        .insert([productData])
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
    }
  });
};

// Hook pentru actualizarea unui produs
export const useUpdateProduct = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<ProductieProds> }) => {
      const { data, error } = await supabase
        .from('productie_produse')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
    }
  });
};

// Hook pentru ștergerea unui produs
export const useDeleteProduct = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (id: string) => {
      // 1. Verifică dacă există comenzi pentru acest produs
      const { data: comenzi, error: comenziError } = await supabase
        .from('productie_comenzi')
        .select('id')
        .eq('produs_id', id)
        .limit(1);
      
      if (comenziError) throw comenziError;
      
      if (comenzi && comenzi.length > 0) {
        throw new Error('Nu poți șterge acest produs deoarece există comenzi asociate cu el.');
      }
      
      // 2. Șterge regulile de distribuire
      const { error: reguliError } = await supabase
        .from('productie_reguli_distribuire')
        .delete()
        .eq('produs_id', id);
      
      if (reguliError) throw reguliError;
      
      // 3. Șterge rețetele (ingredientele se șterg automat prin CASCADE)
      const { error: reteteError } = await supabase
        .from('productie_retete')
        .delete()
        .eq('produs_id', id);
      
      if (reteteError) throw reteteError;
      
      // 4. Șterge produsul
      const { error } = await supabase
        .from('productie_produse')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['recipes'] });
      queryClient.invalidateQueries({ queryKey: ['distribution-rules'] });
    }
  });
};

// Hook pentru crearea unui client nou
export const useCreateClient = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (clientData: {
      nume_magazin: string;
      punct_livrare: string;
      adresa?: string;
      telefon?: string;
      email?: string;
    }) => {
      const { data, error } = await supabase
        .from('productie_clienti')
        .insert([clientData])
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void refreshProductionQueries(queryClient, ['clients', 'orders']);
    }
  });
};

// Hook pentru actualizarea unui client
export const useUpdateClient = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<ProductieClient> }) => {
      const { data, error } = await supabase
        .from('productie_clienti')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void refreshProductionQueries(queryClient, ['clients', 'orders']);
    }
  });
};

// Hook pentru ștergerea unui client
export const useDeleteClient = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('productie_clienti')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
    }
  });
};

// La prima încărcare: ieri, azi, mâine (plus comenzile fără dată). Alte zile se
// încarcă la cerere când utilizatorul alege data respectivă.
const isoDay = (d: Date) => {
  const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const shiftDay = (day: string, n: number) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return isoDay(d); };
export const ordersWindow = (day?: string) => {
  const today = isoDay(new Date());
  const ref = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : today;
  const from = [shiftDay(today, -1), shiftDay(ref, -1)].sort()[0];
  const to = [shiftDay(today, 1), shiftDay(ref, 1)].sort()[1];
  return { from, to };
};

// Hook pentru încărcarea comenzilor recente (inclusiv finalizate) cu relațiile corecte
export const useOrders = (day?: string) => {
  const queryClient = useQueryClient();
  const win = ordersWindow(day);
  return useQuery({
    queryKey: ['orders', win.from, win.to],
    placeholderData: (prev: any) => prev,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    queryFn: async () => {
      const PAGE = 1000;
      const selectStr =
        '*, productie_produse(id, nume, unitate_masura, created_at, updated_at), productie_linii(id, nume)';

      // Ecranele de producție lucrează pe zilele curente: citim doar comenzile din
      // fereastra ieri–mâine (sau ziua aleasă ±1), plus comenzile
      // cele fără dată. Întregul istoric (~30.000 comenzi, ~18 MB) bloca încărcarea.
      const windowFilter = `and(data_productie.gte.${win.from},data_productie.lte.${win.to}),data_productie.is.null`;

      // Paginăm DOAR după cheia primară (indexată). Sortarea după updated_at pe tot
      // tabelul (fără index) depășea timpul limită al bazei; ordinea se reface local.
      const fetchPage = async (from: number) => {
        const { data, error } = await supabase
          .from('productie_comenzi')
          .select(selectStr)
          .or(windowFilter)
          .order('id', { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) throw error;
        return data || [];
      };

      // Paginare limitată: câteva pagini simultan, nu toate odată și nici una câte una.
      const fetchOrders = async () => {
        const { count, error } = await supabase
          .from('productie_comenzi')
          .select('id', { count: 'exact', head: true })
          .or(windowFilter);
        if (error) throw error;
        const total = Number(count || 0);
        const offsets: number[] = [];
        for (let o = 0; o < total + PAGE; o += PAGE) offsets.push(o);
        const pages: any[][] = new Array(offsets.length);
        const CONCURRENCY = 4;
        let next = 0;
        const worker = async () => {
          while (next < offsets.length) {
            const i = next++;
            pages[i] = await fetchPage(offsets[i]);
          }
        };
        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, offsets.length) }, worker));
        const seen = new Set<string>();
        const rows: any[] = [];
        for (const page of pages) for (const r of page || []) {
          if (seen.has(r.id)) continue;
          seen.add(r.id);
          rows.push(r);
        }
        const ts = (v: any) => (v ? new Date(v).getTime() : 0);
        rows.sort((a, b) =>
          ts(b.updated_at) - ts(a.updated_at) ||
          ts(b.created_at) - ts(a.created_at) ||
          String(a.id).localeCompare(String(b.id)));
        return rows;
      };

      // Comenzi, clienți și sesiuni — toate în paralel (nu secvențial)
      const fetchSessions = async () => {
        const sessions: any[] = [];
        let from = 0;
        while (true) {
          const { data: rows, error } = await supabase.from('productie_sesiuni_lucru')
            .select('id, comanda_id, cantitate_produsa, status')
            .in('status', ['finalizata', 'partial']).order('id').range(from, from + PAGE - 1);
          if (error) throw error;
          sessions.push(...(rows || []));
          if (!rows || rows.length < PAGE) break;
          from += PAGE;
        }
        return sessions;
      };
      const [data, clients, sessions, directIds, horecaConfig] = await Promise.all([
        fetchOrders(),
        queryClient.fetchQuery({
          queryKey: ['clients', 'production-order-lookup'], staleTime: 5 * 60_000,
          queryFn: async () => {
            const rows: any[] = [];
            let from = 0;
            while (true) {
              const { data, error } = await supabase.from('productie_clienti')
                .select('*, productie_zone_livrare(*)').order('id').range(from, from + PAGE - 1);
              if (error) throw error;
              rows.push(...(data || []));
              if (!data || data.length < PAGE) break;
              from += PAGE;
            }
            return rows;
          },
        }),
        fetchSessions(),
        queryClient.fetchQuery({ queryKey: DIRECT_PICKING_KEY, staleTime: 60_000, queryFn: loadDirectPickingIds })
          // A passing error keeps the last known list instead of an empty one, so orders do not flip.
          .catch(() => queryClient.getQueryData<Set<string>>(DIRECT_PICKING_KEY) ?? new Set<string>()),
        readHorecaGroupsOrDefault(),
      ]);

      const clientiMap = new Map<string, any>();
      const horecaLookup = createHorecaClientLookup(clients, horecaConfig.groups);
      clients.forEach((c: any) => {
        clientiMap.set(`${c.nume_magazin}||${c.punct_livrare}`, c);
      });

      // Un singur query pentru sesiuni (înainte: câte un request la fiecare 50 de comenzi)
      const sesiuniMap = new Map<string, number>();
      sessions.forEach((s: any) => {
        const prev = sesiuniMap.get(s.comanda_id) || 0;
        sesiuniMap.set(s.comanda_id, prev + Number(s.cantitate_produsa || 0));
      });


      const comandiCuClienti = data.map((comanda: any) => {
        const client = clientiMap.get(`${comanda.magazin}||${comanda.punct_livrare}`) || null;
        const totalProdusDinSesiuni = sesiuniMap.get(comanda.id) || 0;
        const cantitateDinRestock = esteComandaReambalare(comanda) ? 0 : Number(comanda.cantitate_din_restock || 0);
        const necesarMaximDinProductie = Math.max(0, Number(comanda.cantitate || 0) - cantitateDinRestock);
        const cantitateRealaProadusa = Math.min(totalProdusDinSesiuni, necesarMaximDinProductie);
        return applyDirectPicking({
          ...comanda,
          productie_clienti: client,
          horeca_group: horecaLookup(comanda),
          cantitate_din_restock: cantitateDinRestock,
          cantitate_reala_produsa: cantitateRealaProadusa,
          cantitate_produsa_sesiuni: totalProdusDinSesiuni,
          cantitate_surplus_produsa: Math.max(0, totalProdusDinSesiuni - cantitateRealaProadusa)
        }, directIds);
      });
      
      // Alocare automată din restocări — BATCH-uită pentru performanță.
      // Citim restocările o singură dată per produs (nu per comandă) și
      // efectuăm update-urile DOAR pentru produsele care au comenzi neacoperite.
      const uncoveredByProduct = new Map<string, any[]>();
      for (const com of comandiCuClienti) {
        const produsId = (com as any).produs_id;
        if (!produsId) continue;
        if (esteComandaProductieAvans(com) || esteComandaReambalare(com)) continue;
        const status = (com as any).status || '';
        if (!['pending', 'assigned', 'in_progress', 'alocata', 'allocated'].includes(status)) continue;
        const acoperit = (com as any).cantitate_reala_produsa + ((com as any).cantitate_din_restock || 0);
        const necesar = Math.max(0, (com as any).cantitate - acoperit);
        if (necesar <= 0) continue;
        if (!uncoveredByProduct.has(produsId)) uncoveredByProduct.set(produsId, []);
        uncoveredByProduct.get(produsId)!.push(com);
      }

      // În POOL_MODE nu mai alocăm automat din pool către comenzi:
      // alocarea se face doar la picking (numărare) sau manual din redistribuire.
      if (!POOL_MODE && uncoveredByProduct.size > 0) {

        const produsIds = Array.from(uncoveredByProduct.keys());
        // Un singur query pentru toate restocările disponibile (lista e mică)
        const restocariByProduct = new Map<string, any[]>();
        const { data: rows } = await supabase
          .from('productie_restocari')
          .select('*')
          .eq('status', 'disponibil')
          .gt('cantitate_surplus', 0)
          .order('data_productie', { ascending: true });
        const produsIdSet = new Set(produsIds);
        (rows || []).forEach((r: any) => {
          if (!produsIdSet.has(r.produs_id)) return;
          if (!restocariByProduct.has(r.produs_id)) restocariByProduct.set(r.produs_id, []);
          restocariByProduct.get(r.produs_id)!.push(r);
        });

        // Colectăm update-urile și le executăm în paralel (înainte: secvențial)
        const pendingWrites: Promise<any>[] = [];

        for (const [produsId, comenzi] of uncoveredByProduct.entries()) {
          const restocari = restocariByProduct.get(produsId);
          if (!restocari || restocari.length === 0) continue;
          for (const com of comenzi) {
            const acoperit = (com as any).cantitate_reala_produsa + ((com as any).cantitate_din_restock || 0);
            let necesar = Math.max(0, (com as any).cantitate - acoperit);
            if (necesar <= 0) continue;
            let folosit = 0;
            for (const r of restocari) {
              if (necesar <= 0) break;
              const surplus = Number(r.cantitate_surplus || 0);
              if (surplus <= 0) continue;
              const take = Math.min(necesar, surplus);
              if (take <= 0) continue;
              if (take >= surplus) {
                pendingWrites.push(
                  supabase.from('productie_restocari').update({ status: 'redistribuit', cantitate_surplus: 0 }).eq('id', r.id) as any
                );
                r.cantitate_surplus = 0;
              } else {
                pendingWrites.push(
                  supabase.from('productie_restocari').update({ cantitate_surplus: surplus - take }).eq('id', r.id) as any
                );
                r.cantitate_surplus = surplus - take;
              }
              folosit += take;
              necesar -= take;
            }
            if (folosit > 0) {
              const cantVeche = Number((com as any).cantitate_din_restock || 0);
              pendingWrites.push(
                supabase
                  .from('productie_comenzi')
                  .update({ cantitate_din_restock: cantVeche + folosit, updated_at: new Date().toISOString() })
                  .eq('id', (com as any).id) as any
              );
              (com as any).cantitate_din_restock = cantVeche + folosit;
            }
          }
        }

        if (pendingWrites.length > 0) await Promise.all(pendingWrites);
      }


      // === COMPENSARE PRODUCȚIE ÎN AVANS ↔ COMENZI FERME (calcul de afișare) ===
      // Comenzile ferme pentru același produs, venite după comanda în avans, se scad
      // din avans: partea deja produsă în avans acoperă comenzile ferme, iar din
      // avans rămâne de produs doar diferența — ca să nu se dubleze cantitățile.
      {
        const dayOf = (o: any) => String(o?.data_productie || o?.created_at || '').slice(0, 10);
        const lookback = new Date();
        lookback.setDate(lookback.getDate() - 21);
        const minDay = lookback.toISOString().slice(0, 10);
        // Avansurile generate AUTOMAT (cron/matrice) sunt marcate în auditul din Cloud —
        // ele se reduc cu orice comandă fermă din aceeași zi, chiar dacă comanda a fost
        // importată din Senior înainte de generarea avansului. Avansurile manuale rămân
        // protejate: le reduc doar comenzile ferme create strict după ele.
        const autoAvansIds = new Set<string>();
        try {
          let audFrom = 0;
          for (;;) {
            const { data: aud } = await supabaseCloud
              .from('productie_comenzi_audit')
              .select('comanda_ids')
              .eq('source', 'productie-avans-auto')
              .order('id')
              .range(audFrom, audFrom + 999);
            (aud || []).forEach((r: any) => (r.comanda_ids || []).forEach((id: any) => autoAvansIds.add(String(id))));
            if (!aud || aud.length < 1000) break;
            audFrom += 1000;
          }
        } catch { /* dacă auditul nu poate fi citit, avansurile rămân tratate ca manuale */ }
        // Cheia de potrivire: grupa de ambalare (dacă produsul e într-o grupă),
        // altfel numele produsului normalizat (acoperă produsele duplicate cu același nume).
        let grupMap: Record<string, string> = {};
        try {
          let from = 0;
          while (true) {
            const { data: gr, error } = await supabaseCloud.from('productie_grupare_ambalare')
              .select('produs_id, grup_nume').order('produs_id').range(from, from + PAGE - 1);
            if (error) throw error;
            (gr || []).forEach((r: any) => { if (r.grup_nume) grupMap[r.produs_id] = String(r.grup_nume).trim().toLowerCase(); });
            if (!gr || gr.length < PAGE) break;
            from += PAGE;
          }
        } catch { grupMap = {}; }
        const keyOf = (c: any) => {
          const g = grupMap[c.produs_id];
          if (g) return `grp:${g}`;
          const n = String(c.productie_produse?.nume || '').toLowerCase().replace(/\s+/g, ' ').trim();
          return n ? `name:${n}` : `id:${c.produs_id}`;
        };
        const advByProd = new Map<string, any[]>();
        const firmByProd = new Map<string, any[]>();
        for (const c of comandiCuClienti as any[]) {
          if (!c.produs_id || dayOf(c) < minDay) continue;
          if (esteComandaReambalare(c)) continue;
          const k = keyOf(c);
          // Read by the Rețetar to show what firm orders ask above the advance.
          c.cheie_avans = k;
          if (esteComandaProductieAvans(c)) {
            c.avans_automat = autoAvansIds.has(String(c.id));
            c.cantitate_initiala_avans = Number(c.cantitate || 0);
            const advances = advByProd.get(k) || [];
            advances.push(c);
            advByProd.set(k, advances);
          } else if (Number(c.cantitate || 0) > 0) {
            const firms = firmByProd.get(k) || [];
            firms.push(c);
            firmByProd.set(k, firms);
          }
        }
        const byCreated = (a: any, b: any) => String(a.created_at).localeCompare(String(b.created_at));
        for (const [produsId, advs] of advByProd.entries()) {
          const firms = firmByProd.get(produsId);
          if (!firms || firms.length === 0) continue;
          advs.sort(byCreated);
          firms.sort(byCreated);
          compensateAdvanceQuantities(
            advs.map(order => ({ order, automatic: autoAvansIds.has(String(order.id)) })), firms,
          );
        }
      }

      // Sortăm comenzile după prioritatea zonei de livrare, apoi după data actualizării
      const sortedData = comandiCuClienti.sort((a, b) => {
        // Primul criteriu: statusul (comenzile în progres și pending primul)
        const statusPriorityA = a.status === 'in_progress' ? 0 : a.status === 'pending' ? 1 : a.status === 'assigned' ? 2 : 3;
        const statusPriorityB = b.status === 'in_progress' ? 0 : b.status === 'pending' ? 1 : b.status === 'assigned' ? 2 : 3;
        
        if (statusPriorityA !== statusPriorityB) return statusPriorityA - statusPriorityB;
        
        // Al doilea criteriu: updated_at descendent (cel mai recent modificat primul)
        const dateComparison = new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
        if (dateComparison !== 0) return dateComparison;
        
        // Al treilea criteriu: prioritatea zonei de livrare
        const priorityA = a.productie_clienti?.productie_zone_livrare?.prioritate || 999;
        const priorityB = b.productie_clienti?.productie_zone_livrare?.prioritate || 999;
        return priorityA - priorityB;
      });
      
      return sortedData as ProductieComanda[];
    }
  });
};

// Hook pentru crearea unei comenzi noi - cu verificare automată de restocări ȘI ACTUALIZARE STATUS
export const useCreateOrder = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (orderData: {
      magazin: string;
      punct_livrare: string;
      produs_id: string;
      cantitate: number;
      baxare?: string;
      linie_id?: string | null;
      status?: string;
      tip_comanda?: string;
      data_productie?: string | null;
    }) => {
      console.log('🆕 Creez comandă nouă:', orderData);
      const definitions = await loadMixedCartons();
      const carton = findCarton(definitions, orderData.produs_id);
      const [horeca, directIds] = await Promise.all([loadHorecaRouting(supabase), loadDirectPickingIds()]);
      const assignedLine = horeca.lookup(orderData) && !directIds.has(orderData.produs_id) && orderData.cantitate > 0
        ? horeca.lineId : orderData.linie_id || null;
      if (carton) {
        const components = expandCarton(carton, orderData.cantitate);
        const { data, error } = await supabase.from('productie_comenzi').insert(components.map(c => ({
          ...orderData, produs_id: c.produs_id, cantitate: c.quantity,
          baxare: String(c.units), numar_comanda: '', cantitate_din_restock: 0,
          status: assignedLine ? 'assigned' : orderData.status ?? 'pending',
          linie_id: horeca.lookup(orderData) && !directIds.has(c.produs_id) ? horeca.lineId : orderData.linie_id ?? null,
        }))).select();
        if (error) throw error;
        const first = data?.[0];
        if (!first) throw new Error('Baxul nu a putut fi desfăcut în comenzi.');
        return { ...first, component_orders: data };
      }
      
      let cantitateRamasa = orderData.cantitate;
      let cantitatedinRestock = 0;
      let statusFinal = orderData.status || 'pending';
      
      // IMPORTANT: Pentru comenzile PRODUCTIE_AVANS și REAMBALARE nu se ia din restocări
      const esteProductieAvans = esteComandaProductieAvans(orderData);
      const esteReambalare = esteComandaReambalare(orderData);
      
      if (esteProductieAvans) {
        console.log('🔧 Comandă de producție în avans - NU se alocă din restocări');
      }
      if (esteReambalare) {
        console.log('🔁 Comandă de reambalare - NU se alocă din restocări');
      }
      
      // NU mai acoperim automat comenzile noi din stoc: operatorul este întrebat
      // la pornirea producției dacă ia marfa din stoc (Picking) sau produce.
      if (false && !esteProductieAvans && !esteReambalare) {
        const { data: restocariDisponibile } = await supabase
          .from('productie_restocari')
          .select('*')
          .eq('produs_id', orderData.produs_id)
          .eq('status', 'disponibil')
          .gt('cantitate_surplus', 0)
          .order('created_at');
        
        // Dacă există restocări disponibile, încearcă să le utilizeze
        if (restocariDisponibile && restocariDisponibile.length > 0) {
          console.log('📦 Găsit restocări disponibile:', restocariDisponibile.length);
          
          for (const restocate of restocariDisponibile) {
            if (cantitateRamasa <= 0) break;
            
            const surplusDisponibil = Number(restocate.cantitate_surplus || 0);
            if (surplusDisponibil <= 0) continue;
            const cantitateUtilizata = Math.min(cantitateRamasa, surplusDisponibil);
            cantitatedinRestock += cantitateUtilizata;
            cantitateRamasa -= cantitateUtilizata;
            
            // Actualizează restocarea
            if (cantitateUtilizata >= surplusDisponibil) {
              // Restocarea este complet utilizată
              await supabase
                .from('productie_restocari')
                .update({ status: 'redistribuit', cantitate_surplus: 0 })
                .eq('id', restocate.id);
              console.log('✅ Restocarea completă utilizată:', restocate.id);
            } else {
              // Restocarea este parțial utilizată
              await supabase
                .from('productie_restocari')
                .update({ cantitate_surplus: surplusDisponibil - cantitateUtilizata })
                .eq('id', restocate.id);
              console.log('📝 Restocarea parțial utilizată:', restocate.id, 'Rămas:', surplusDisponibil - cantitateUtilizata);
            }
          }
          
          // ACTUALIZARE FINALĂ STATUS - Dacă comanda este 100% acoperită din restocări
          if (cantitateRamasa === 0) {
            statusFinal = 'completed';
            console.log('🎉 Comanda 100% acoperită din restocări - STATUS: completed');
          } else {
            console.log('⚠️ Comanda parțial acoperită din restocări. Rămas de produs:', cantitateRamasa);
          }
        }
      }
      
      // Creează comanda cu statusul corect
      const { data, error } = await supabase
        .from('productie_comenzi')
        .insert([{
          magazin: orderData.magazin,
          punct_livrare: orderData.punct_livrare,
          produs_id: orderData.produs_id,
          cantitate: orderData.cantitate,
          baxare: orderData.baxare || undefined,
          linie_id: assignedLine,
          status: assignedLine === horeca.lineId && statusFinal === 'pending' ? 'assigned' : statusFinal,
          cantitate_din_restock: esteReambalare ? 0 : cantitatedinRestock,
          tip_comanda: orderData.tip_comanda,
          data_productie: orderData.data_productie || null,
          numar_comanda: ''
        } as any])
        .select()
        .single();
      
      if (error) throw error;
      
      console.log('✅ Comandă creată cu succes:', {
        id: data.id,
        status: statusFinal,
        cantitate_din_restock: esteReambalare ? 0 : cantitatedinRestock,
        cantitate_ramasa_de_produs: cantitateRamasa,
        procent_acoperire: Math.round((cantitatedinRestock / orderData.cantitate) * 100)
      });
      
      return data;
    },
    onSuccess: async () => {
      await refreshProductionCaches(queryClient);
    }
  });
};

// Creare în masă pentru comenzi de producție în avans (șabloane): un singur insert,
// fără restocări (avansul nu ia din restocări) și o singură reîmprospătare la final.
export const useCreateAdvanceOrdersBulk = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (orders: Array<{
      produs_id: string;
      cantitate: number;
      baxare?: string;
      linie_id?: string | null;
      data_productie?: string | null;
    }>) => {
      if (orders.length === 0) return [] as any[];
      const { data, error } = await supabase
        .from('productie_comenzi')
        .insert(orders.map((o) => ({
          magazin: 'PRODUCTIE_AVANS',
          punct_livrare: 'PRODUCTIE_AVANS',
          produs_id: o.produs_id,
          cantitate: o.cantitate,
          baxare: o.baxare || undefined,
          linie_id: o.linie_id || null,
          status: o.linie_id ? 'assigned' : 'pending',
          cantitate_din_restock: 0,
          tip_comanda: 'PRODUCTIE_AVANS',
          data_productie: o.data_productie || null,
          numar_comanda: '',
        })) as any)
        .select('id, linie_id');
      if (error) throw error;
      return data || [];
    },
  });
};

export const refreshProductionData = (queryClient: QueryClient) => refreshProductionCaches(queryClient);

// Hook pentru actualizarea unei comenzi
export const useUpdateOrder = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: any }) => {
      console.log('🔄 === ACTUALIZARE COMANDĂ ===');
      console.log('📊 ID comandă:', id);
      console.log('📋 Actualizări:', updates);
      if ('linie_id' in updates || 'magazin' in updates || 'punct_livrare' in updates || 'produs_id' in updates) {
        const { data: current, error } = await supabase.from('productie_comenzi').select('*').eq('id', id).single();
        if (error) throw error;
        const [horeca, direct] = await Promise.all([loadHorecaRouting(supabase), loadDirectPickingIds()]);
        const merged = { ...current, ...updates };
        if (merged.status !== 'completed' && Number(merged.cantitate) > 0 && horeca.lookup(merged) && !direct.has(String(merged.produs_id))) {
          updates = { ...updates, linie_id: horeca.lineId };
        }
      }
      
      // VALIDARE NOUĂ: Nu permite setarea statusului "completed" dacă nu este 100% finalizată
      if (updates.status === 'completed') {
        console.log('🚫 Verificare validare status completed...');
        
        // Citesc datele actuale ale comenzii
        const { data: comandaData, error: fetchError } = await supabase
          .from('productie_comenzi')
          .select('cantitate, cantitate_reala_produsa, magazin, produs_id, tip_comanda')
          .eq('id', id)
          .single();
        
        if (fetchError) {
          console.error('❌ EROARE LA CITIRE COMANDĂ:', fetchError);
          throw new Error(`Eroare la citirea comenzii: ${fetchError.message}`);
        }
        
        const cantitateComandată = comandaData.cantitate;
        const cantitateReală = comandaData.cantitate_reala_produsa || 0;
        const esteComandeAvans = esteComandaProductieAvans(comandaData);
        const esteReambalareCom = esteComandaReambalare(comandaData);
        
        console.log('📊 Verificare cantități:', {
          cantitateComandată,
          cantitateReală,
          esteComandeAvans,
          procentProgres: cantitateComandată > 0 ? Math.round((cantitateReală / cantitateComandată) * 100) : 0
        });
        
        if (!esteComandeAvans && !esteReambalareCom && cantitateReală < cantitateComandată) {
          const procentProgres = cantitateComandată > 0 ? Math.round((cantitateReală / cantitateComandată) * 100) : 0;
          throw new Error(`Nu poți finaliza comanda! Ai produs doar ${cantitateReală} din ${cantitateComandată} bucăți (${procentProgres}%). Trebuie să ai cel puțin 100% pentru a marca comanda ca finalizată.`);
        }
        
        // CREARE RESTOCăRI pentru comenzile de producție în avans / reambalare când sunt finalizate manual
        if ((esteComandeAvans || esteReambalareCom) && cantitateReală > 0) {
          console.log('🎯 COMANDĂ DE PRODUCȚIE ÎN AVANS FINALIZATĂ MANUAL - creez restocată pentru:', cantitateReală);
          
          // Verifică dacă nu există deja o restocată pentru această comandă
          const { data: restocareExistenta } = await supabase
            .from('productie_restocari')
            .select('id')
            .eq('comanda_originala_id', id)
            .single();
          
          if (!restocareExistenta) {
            const restockingData = {
              comanda_originala_id: id,
              produs_id: comandaData.produs_id,
              cantitate_surplus: cantitateReală,
              data_productie: new Date().toISOString().split('T')[0],
              status: 'disponibil'
            };
            
            console.log('📦 Creez restocarea pentru producție în avans finalizată manual:', restockingData);
            
            const { data: restockingResult, error: restockingError } = await supabase
              .from('productie_restocari')
              .insert([restockingData])
              .select()
              .single();
            
            if (restockingError) {
              console.error('❌ EROARE la crearea restocării pentru producția în avans:', restockingError);
            } else {
              console.log('✅ RESTOCAREA PENTRU PRODUCȚIA ÎN AVANS FINALIZATĂ MANUAL A FOST CREATĂ:', restockingResult);
            }
          } else {
            console.log('ℹ️ Restocarea pentru această comandă de producție în avans există deja');
          }
        }
        
        console.log('✅ Validare trecută - comanda poate fi finalizată');
      }
      
      const { data, error } = await supabase
        .from('productie_comenzi')
        .update(updates)
        .eq('id', id)
        .select(`
          *,
          productie_produse (
            id,
            nume,
            unitate_masura
          ),
          productie_linii (
            id,
            nume
          )
        `)
        .single();

      if (error) {
        console.error('❌ EROARE UPDATE:', error);
        throw error;
      }
      
      console.log('✅ COMANDĂ ACTUALIZATĂ CU SUCCES:', {
        id: data.id,
        status: data.status,
        cantitate_comandata: data.cantitate,
        cantitate_reala: data.cantitate_reala_produsa
      });

      return data;
    },
    onSuccess: async () => {
      console.log('🎯 Invalidez cache-urile după actualizarea comenzii...');
      await refreshProductionCaches(queryClient);
      toast({
        title: "Succes",
        description: "Comanda actualizată cu succes!"
      });
    },
    onError: (error) => {
      console.error('❌ EROARE LA ACTUALIZARE COMANDĂ:', error);
      toast({
        variant: "destructive",
        title: "Eroare",
        description: error.message
      });
    }
  });
};

// Hook pentru ștergerea mai multor comenzi deodată (bulk)
export const useDeleteOrdersBulk = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (ids: string[]) => {
      if (!ids.length) return;
      const { error } = await supabase
        .from('productie_comenzi')
        .delete()
        .in('id', ids);

      if (error) throw error;
    },
    onSuccess: async () => {
      await refreshProductionCaches(queryClient);
    }
  });
};

// Hook pentru ștergerea unei comenzi
export const useDeleteOrder = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('productie_comenzi')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: async () => {
      await refreshProductionCaches(queryClient);
    }
  });
};

// Hook pentru sesiunile de lucru
export const useWorkSessions = (day?: string) => {
  return useQuery({
    queryKey: day ? ['work-sessions', day] : ['work-sessions'],
    queryFn: async () => {
      const data: any[] = [];
      const center = day ? new Date(`${day}T12:00:00Z`) : null;
      const from = center ? new Date(center.getTime() - 36 * 3600000).toISOString() : '';
      const to = center ? new Date(center.getTime() + 36 * 3600000).toISOString() : '';
      for (let offset = 0; ; offset += 1000) {
        let query = supabase.from('productie_sesiuni_lucru').select('*');
        if (day) query = query.or(`status.eq.activa,and(ora_start.gte.${from},ora_start.lt.${to})`);
        const { data: rows, error } = await query.order('id').range(offset, offset + 999);
        if (error) throw error;
        data.push(...(rows || []));
        if (!rows || rows.length < 1000) break;
      }
      return data.sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at))) as ProductieSesiuneLucru[];
    }
  });
};

// Hook pentru crearea unei sesiuni de lucru
export const useCreateWorkSession = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (sessionData: {
      comanda_id: string;
      linie_id: string;
      nume_operator: string;
      numar_angajati: number;
    }) => {
      const { data: order, error: readError } = await supabase.from('productie_comenzi').select('magazin,punct_livrare,tip_comanda,produs_id').eq('id', sessionData.comanda_id).single();
      if (readError) throw readError;
      const [horeca, direct] = await Promise.all([loadHorecaRouting(supabase), loadDirectPickingIds()]);
      if (horeca.lookup(order)) {
        if (direct.has(String(order.produs_id))) throw new Error('Produsul este gata ambalat și rămâne direct în Picking.');
        sessionData = { ...sessionData, linie_id: horeca.lineId };
      }
      const { data, error } = await supabase
        .from('productie_sesiuni_lucru')
        .insert([sessionData])
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await refreshProductionCaches(queryClient);
    }
  });
};

// Hook pentru finalizarea unei sesiuni de lucru - cu logging îmbunătățit
export const useFinishWorkSession = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ 
      id, 
      cantitate_produsa, 
      status,
      comanda_id,
      verifyWrites = false
    }: { 
      id: string; 
      cantitate_produsa: number; 
      status: 'finalizata' | 'partial';
      comanda_id: string;
      verifyWrites?: boolean;
    }) => {
      console.log('🔄 ÎNCEPE finalizarea sesiunii:', { id, cantitate_produsa, status, comanda_id });
      
      // Finalizez sesiunea de lucru
      const sessionData = await claimSessionFinish(supabase, id, cantitate_produsa, status);
      queryClient.setQueryData<ProductieSesiuneLucru[]>(['work-sessions'], previous =>
        previous?.map(session => session.id === id ? { ...session, ...sessionData } : session));

      console.log('✅ Sesiunea finalizată cu succes:', sessionData);

      // Obțin detaliile comenzii pentru a verifica surplus-ul
      const { data: comanda, error: comandaError } = await supabase
        .from('productie_comenzi')
        .select('*')
        .eq('id', comanda_id)
        .single();
      
      if (comandaError) {
        console.error('❌ Eroare la încărcarea comenzii:', comandaError);
        throw comandaError;
      }

      console.log('📋 Detalii comandă:', {
        numar_comanda: comanda.numar_comanda,
        magazin: comanda.magazin,
        cantitate_necesara: comanda.cantitate,
        cantitate_produsa_acum: cantitate_produsa,
        cantitate_din_restock: comanda.cantitate_din_restock
      });

      const esteComandeAvans = esteComandaProductieAvans(comanda);
      const esteReambalareCom = esteComandaReambalare(comanda);

      // ALOCĂ AUTOMAT DIN RESTOCĂRI LA FINALIZARE pentru a acoperi comanda
      // Producția în avans nu trebuie să se acopere singură din restocări.
      // 1) Calculez totalul produs până acum pentru această comandă
      const { data: sesiuniLucru, error: sesiuniErr } = await supabase
        .from('productie_sesiuni_lucru')
        .select('cantitate_produsa, status')
        .eq('comanda_id', comanda_id)
        .in('status', ['finalizata', 'partial']);

      if (sesiuniErr) {
        console.error('❌ Eroare la citirea sesiunilor pentru comandă:', sesiuniErr);
        if (verifyWrites) throw sesiuniErr;
      }

      const totalProdus = (sesiuniLucru || []).reduce((acc, s) => acc + Number(s.cantitate_produsa || 0), 0);
      const restockDejaAlocat = Number(comanda.cantitate_din_restock || 0);
      // FIX: scădem și restocările deja alocate ca să nu alocăm dublu
      // Cantitățile se salvează în unități întregi; o comandă de 8,4 kg se acoperă cu 9 kg.
      const cerutIntreg = wholeUnits(comanda.cantitate);
      let necesarDinRestocari = Math.max(0, cerutIntreg - totalProdus - restockDejaAlocat);
      let alocatDinRestocari = 0;

      if (!POOL_MODE && !esteComandeAvans && !esteReambalareCom && necesarDinRestocari > 0) {
        console.log('📦 Trebuie alocat din restocări:', necesarDinRestocari);
        // 2) Ia restocările disponibile FIFO
        const { data: restocariDisponibile, error: restocariError } = await supabase
          .from('productie_restocari')
          .select('*')
          .eq('produs_id', comanda.produs_id)
          .eq('status', 'disponibil')
          .gt('cantitate_surplus', 0)
          .order('data_productie', { ascending: true });

        if (restocariError) {
          console.error('❌ Eroare la încărcarea restocărilor:', restocariError);
        } else if (!restocariDisponibile || restocariDisponibile.length === 0) {
          console.warn('⚠️ Nu există restocări disponibile pentru acest produs.');
        } else {
          for (const restocata of restocariDisponibile) {
            if (necesarDinRestocari <= 0) break;

            const folosesc = Math.min(necesarDinRestocari, Number(restocata.cantitate_surplus || 0));
            if (folosesc <= 0) continue;

            if (folosesc === restocata.cantitate_surplus) {
              // Consum total lotul de restocare
               await supabase
                 .from('productie_restocari')
                 .update({ status: 'redistribuit', cantitate_surplus: 0 })
                 .eq('id', restocata.id);
            } else {
              // Consum parțial lotul
              await supabase
                .from('productie_restocari')
                .update({ cantitate_surplus: Number(restocata.cantitate_surplus) - folosesc })
                .eq('id', restocata.id);
            }

            alocatDinRestocari += folosesc;
            necesarDinRestocari -= folosesc;
          }

          // 3) Actualizez comanda cu cantitatea alocată din restocări
          if (alocatDinRestocari > 0) {
            const cantRestockVeche = Number(comanda.cantitate_din_restock || 0);
            const acoperireFinala = totalProdus + cantRestockVeche + alocatDinRestocari;
            const esteComplet = acoperireFinala >= cerutIntreg;

            const { error: updErr } = await supabase
              .from('productie_comenzi')
              .update({
                cantitate_din_restock: cantRestockVeche + alocatDinRestocari,
                status: esteComplet ? 'completed' : comanda.status,
                updated_at: new Date().toISOString()
              })
              .eq('id', comanda_id);

            if (updErr) {
              console.error('❌ Eroare la actualizarea comenzii cu restocări:', updErr);
            } else {
              console.log(`✅ Alocat ${alocatDinRestocari} din restocări pentru comanda ${comanda.numar_comanda}`);
            }
          }

          if (necesarDinRestocari > 0) {
            console.warn('⚠️ Restocări insuficiente: a mai rămas neacoperit', necesarDinRestocari);
          }
        }
      }

      // Recalculez corect acoperirea comenzii: producția contează doar până la necesarul rămas după restocări
      // Cantitatea din restocări folosită după alocarea de mai sus
      const restockFolositFinal = esteReambalareCom ? 0 : Number(comanda.cantitate_din_restock || 0) + alocatDinRestocari;
      // În POOL_MODE, `cantitate_din_restock` reprezintă marfa ALOCATĂ pentru livrare
      // (se scade din pool doar la picking), deci nu reduce necesarul de producție.
      const necesarDinProductie = POOL_MODE
        ? cerutIntreg
        : Math.max(0, cerutIntreg - restockFolositFinal);

      // Producția totală (toate sesiunile) care poate fi luată în considerare pentru această comandă
      const produsConsideratPentruComanda = Math.min(totalProdus, necesarDinProductie);

      // Actualizez cantitatea reală produsă în comanda (clamped)
      const { error: updProdErr } = await supabase
        .from('productie_comenzi')
        .update({
          cantitate_reala_produsa: produsConsideratPentruComanda,
          updated_at: new Date().toISOString()
        })
        .eq('id', comanda_id);
      if (updProdErr) {
        console.error('❌ Eroare la setarea cantității reale produse:', updProdErr);
        if (verifyWrites) throw updProdErr;
      }

      // Calculez surplusul acestei sesiuni (ce nu încape în comandă)
      // POOL_MODE: TOT ce se produce intră în pool (restocări) și se scade abia la picking.
      const produsAnteriorPentruComanda = Number(comanda.cantitate_reala_produsa || 0);
      const alocatDinAceastaSesiuneLaComanda = Math.max(0, produsConsideratPentruComanda - produsAnteriorPentruComanda);
      const surplusDinAceastaSesiune = (POOL_MODE || esteComandeAvans || esteReambalareCom)
        ? Number(cantitate_produsa || 0)
        : Math.max(0, Number(cantitate_produsa || 0) - alocatDinAceastaSesiuneLaComanda);

      if (surplusDinAceastaSesiune > 0) {
        const ziPool = new Date().toISOString().split('T')[0];
        // Consolidez într-un singur lot pe (comandă, produs, zi) ca să nu se
        // umple pool-ul cu zeci de rânduri identice.
        const { data: lotExistent } = await supabase
          .from('productie_restocari')
          .select('id, cantitate_surplus')
          .eq('comanda_originala_id', comanda_id)
          .eq('produs_id', comanda.produs_id)
          .eq('data_productie', ziPool)
          .eq('status', 'disponibil')
          .limit(1)
          .maybeSingle();

        if (lotExistent?.id) {
          const { error: updPoolErr } = await supabase
            .from('productie_restocari')
            .update({ cantitate_surplus: Number(lotExistent.cantitate_surplus || 0) + surplusDinAceastaSesiune })
            .eq('id', lotExistent.id);
          if (updPoolErr) {
            console.error('❌ EROARE la actualizarea restocării:', updPoolErr);
            if (verifyWrites) throw updPoolErr;
          }
        } else {
          const { error: restockingError } = await supabase
            .from('productie_restocari')
            .insert([{
              comanda_originala_id: comanda_id,
              produs_id: comanda.produs_id,
              cantitate_surplus: surplusDinAceastaSesiune,
              data_productie: ziPool,
              status: 'disponibil'
            }]);
          if (restockingError) {
            console.error('❌ EROARE la crearea restocării:', restockingError);
            if (verifyWrites) throw restockingError;
          }
        }
      }


      // Actualizez statusul comenzii în funcție de acoperire totală (producție considerată + restocări)
      const totalAcoperit = POOL_MODE
        ? produsConsideratPentruComanda
        : produsConsideratPentruComanda + restockFolositFinal;
      const esteCompletAcoperita = totalAcoperit >= cerutIntreg;


      if (esteCompletAcoperita) {
        const { error: updateError } = await supabase
          .from('productie_comenzi')
          .update({ status: 'completed', updated_at: new Date().toISOString() })
          .eq('id', comanda_id);
        if (updateError) {
          console.error('❌ Eroare la actualizarea statusului comenzii:', updateError);
          if (verifyWrites) throw updateError;
        } else {
          console.log('✅ Comanda marcată ca finalizată în baza de date');
        }
      } else if (status === 'partial') {
        const { error: updateError } = await supabase
          .from('productie_comenzi')
          .update({ status: 'partial', updated_at: new Date().toISOString() })
          .eq('id', comanda_id);
        if (updateError) {
          console.error('❌ Eroare la actualizarea statusului comenzii la partial:', updateError);
          if (verifyWrites) throw updateError;
        } else {
          console.log('✅ Comanda marcată ca parțială în baza de date');
        }
      }
      
      console.log('🏁 Finalizarea sesiunii s-a completat cu succes');
      return sessionData;
    },
    onSuccess: async () => {
      console.log('🔄 Invalidez cache-urile...');
      await refreshProductionCaches(queryClient);
      queryClient.invalidateQueries({ queryKey: ['orders-for-reports'] });
      console.log('✅ Cache-urile au fost invalidate');
    }
  });
};

// Hook pentru încărcarea regulilor de distribuire
export const useDistributionRules = () => {
  return useQuery({
    queryKey: ['distribution-rules'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('productie_reguli_distribuire')
        .select('*')
        .order('prioritate');
      
      if (error) throw error;
      return data;
    }
  });
};

// Hook pentru crearea unei reguli de distribuire
export const useCreateDistributionRule = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (ruleData: {
      produs_id: string;
      linie_preferata_id: string;
      prioritate: number;
    }) => {
      const { data, error } = await supabase
        .from('productie_reguli_distribuire')
        .insert([ruleData])
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['distribution-rules'] });
    }
  });
};

// Hook pentru actualizarea unei reguli de distribuire
export const useUpdateDistributionRule = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: any }) => {
      const { data, error } = await supabase
        .from('productie_reguli_distribuire')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['distribution-rules'] });
    }
  });
};

// Hook pentru ștergerea unei reguli de distribuire
export const useDeleteDistributionRule = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('productie_reguli_distribuire')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['distribution-rules'] });
    }
  });
};

// Hook pentru încărcarea zonelor de livrare
export const useDeliveryZones = () => {
  return useQuery({
    queryKey: ['delivery-zones'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('productie_zone_livrare')
        .select('*')
        .order('prioritate');
      
      if (error) throw error;
      return data as ProductieZonaLivrare[];
    }
  });
};

// Hook pentru crearea unei zone de livrare
export const useCreateDeliveryZone = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (zoneData: {
      nume_zona: string;
      descriere?: string;
      prioritate: number;
      culoare?: string;
    }) => {
      const { data, error } = await supabase
        .from('productie_zone_livrare')
        .insert([zoneData])
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['delivery-zones'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    }
  });
};

// Hook pentru actualizarea unei zone de livrare
export const useUpdateDeliveryZone = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<ProductieZonaLivrare> }) => {
      const { data, error } = await supabase
        .from('productie_zone_livrare')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['delivery-zones'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    }
  });
};

// Hook pentru ștergerea unei zone de livrare
export const useDeleteDeliveryZone = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('productie_zone_livrare')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['delivery-zones'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    }
  });
};

// Hook pentru încărcarea stocurilor
export const useInventoryStock = () => {
  return useQuery({
    queryKey: ['inventory-stock'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('inventory')
        .select('*')
        .order('name');
      
      if (error) throw error;
      return data;
    }
  });
};

// Hook pentru detectarea surplus-ului de producție și crearea restocărilor
export const useCreateSurplusRestocking = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ 
      comandaId, 
      cantitateRealizata, 
      cantitateComanda 
    }: { 
      comandaId: string; 
      cantitateRealizata: number; 
      cantitateComanda: number; 
    }) => {
      if (cantitateRealizata <= cantitateComanda) {
        return null; // Nu există surplus
      }
      
      const surplus = cantitateRealizata - cantitateComanda;
      
      // Obține detaliile comenzii
      const { data: comanda, error: comandaError } = await supabase
        .from('productie_comenzi')
        .select('produs_id')
        .eq('id', comandaId)
        .single();
      
      if (comandaError) throw comandaError;
      
      // Creează restocarea
      const { data, error } = await supabase
        .from('productie_restocari')
        .insert([{
          comanda_originala_id: comandaId,
          produs_id: comanda.produs_id,
          cantitate_surplus: surplus,
          data_productie: new Date().toISOString().split('T')[0],
          status: 'disponibil'
        }])
        .select()
        .single();
      
      if (error) throw error;
      
      // Redistribuire automată dezactivată - restocarea rămâne disponibilă
      
      return data;
    },
    onSuccess: async () => {
      await refreshProductionCaches(queryClient);
    }
  });
};

// Funcție pentru redistribuirea automată - actualizată să includă comenzile assigned
const tryAutoRedistribution = async (restockingId: string, produsId: string, cantitateDisponibila: number) => {
  console.log('🔄 Încep redistribuirea automată pentru:', { restockingId, produsId, cantitateDisponibila });
  
  // Caută comenzi pending ȘI assigned pentru același produs - ACTUALIZAT
  const { data: comenziDisponibile } = await supabase
    .from('productie_comenzi')
    .select('*')
    .eq('produs_id', produsId)
    .in('status', ['pending', 'assigned'])
    .order('created_at');
  
  if (!comenziDisponibile || comenziDisponibile.length === 0) {
    console.log('ℹ️ Nu există comenzi pending sau assigned pentru redistribuire - restocarea rămâne disponibilă');
    return;
  }
  
  let cantitateRamasa = cantitateDisponibila;
  let comenziModificate = 0;
  
  for (const comanda of comenziDisponibile) {
    if (cantitateRamasa <= 0) break;
    
    const cantitateNecesara = comanda.cantitate - (comanda.cantitate_din_restock || 0);
    
    if (cantitateNecesara <= cantitateRamasa) {
      // Poate fi satisfăcută complet din restock
      await supabase
        .from('productie_comenzi')
        .update({ 
          status: 'completed',
          cantitate_din_restock: (comanda.cantitate_din_restock || 0) + cantitateNecesara
        })
        .eq('id', comanda.id);
      
      cantitateRamasa -= cantitateNecesara;
      comenziModificate++;
      console.log('✅ Comandă completată din restock:', comanda.id, 'Status anterior:', comanda.status, 'Cantitate folosită:', cantitateNecesara);
    } else if (cantitateRamasa > 0) {
      // Poate fi satisfăcută parțial
      await supabase
        .from('productie_comenzi')
        .update({ 
          cantitate_din_restock: (comanda.cantitate_din_restock || 0) + cantitateRamasa
        })
        .eq('id', comanda.id);
      
      comenziModificate++;
      console.log('✅ Comandă parțial completată din restock:', comanda.id, 'Status anterior:', comanda.status, 'Cantitate folosită:', cantitateRamasa);
      cantitateRamasa = 0;
    }
  }
  
  // Actualizează statusul restocării doar dacă s-au redistribuit produse
  if (comenziModificate > 0) {
    if (cantitateRamasa === 0) {
      await supabase
        .from('productie_restocari')
        .update({ status: 'redistribuit' })
        .eq('id', restockingId);
      console.log('✅ Restocarea a fost complet redistribuită');
    } else {
      // Actualizează cantitatea rămasă
      await supabase
        .from('productie_restocari')
        .update({ cantitate_surplus: cantitateRamasa })
        .eq('id', restockingId);
      console.log('ℹ️ Restocarea parțial redistribuită, rămân:', cantitateRamasa, 'bucăți');
    }
  } else {
    console.log('ℹ️ Nu s-au putut redistribui produse - restocarea rămâne disponibilă');
  }
};
