import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, CalendarDays, Loader2, PackageOpen, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { fetchLabelPrintOrders, setLabelPrinted, type LabelPrintResponse } from '@/lib/etichetePrintApi';
import { groupLabelOrders, labelPrintSummary, type LabelPrintOrder } from '../../../supabase/functions/_shared/labelPrintRules';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
const validDay = (value: string | null): value is string => {
  if (!value || !DAY.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const quantity = (value: number) => new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2 }).format(value);
const markedAt = (value?: string | null) => value
  ? new Date(value).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  : '';

function MarkCell({ order }: { order: LabelPrintOrder }) {
  if (!order.tiparita) return <span className="text-xs text-muted-foreground">Netipărită</span>;
  return (
    <div className="min-w-0 text-xs">
      <div className="font-semibold text-primary">Tipărită</div>
      {order.tiparita_la && <div className="text-muted-foreground">{markedAt(order.tiparita_la)}</div>}
      {order.tiparita_de && <div className="max-w-44 truncate text-muted-foreground" title={order.tiparita_de}>{order.tiparita_de}</div>}
    </div>
  );
}

export default function LabelPrintOrders() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const currentDay = today();
  const requestedDay = searchParams.get('data');
  const day = validDay(requestedDay) ? requestedDay : currentDay;
  const queryKey = ['etichete-print-orders', day];
  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchLabelPrintOrders(day),
    staleTime: 30_000,
  });
  const mutation = useMutation({
    mutationFn: ({ comanda_id, tiparita }: { comanda_id: string; tiparita: boolean }) => setLabelPrinted(comanda_id, tiparita),
    onMutate: async ({ comanda_id, tiparita }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<LabelPrintResponse>(queryKey);
      queryClient.setQueryData<LabelPrintResponse>(queryKey, old => old ? {
        ...old,
        orders: old.orders.map(order => order.id === comanda_id
          ? { ...order, tiparita, ...(tiparita ? {} : { tiparita_la: null, tiparita_de: null }) }
          : order),
      } : old);
      return { previous };
    },
    onError: (cause, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      toast.error(cause instanceof Error ? cause.message : 'Bifa nu a putut fi salvată. Reîncearcă.');
    },
    onSuccess: mark => {
      queryClient.setQueryData<LabelPrintResponse>(queryKey, old => old ? {
        ...old,
        orders: old.orders.map(order => order.id === mark.comanda_id ? { ...order, ...mark } : order),
      } : old);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  const orders = data?.orders ?? [];
  const groups = useMemo(() => groupLabelOrders(orders), [orders]);
  const summary = labelPrintSummary(orders);
  const setDay = (value: string) => {
    if (!validDay(value)) return;
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (value === currentDay) next.delete('data'); else next.set('data', value);
      return next;
    }, { replace: true });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <Label htmlFor="etichete-print-date" className="flex items-center gap-2 text-sm font-semibold">
            <CalendarDays className="h-4 w-4" /> Data producției
          </Label>
          <Input id="etichete-print-date" type="date" value={day} onChange={event => setDay(event.target.value)} className="w-full bg-background md:w-44" />
          <p className="text-xs text-muted-foreground">Comenzile pe magazine pentru ziua selectată.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{groups.length} magazine</Badge>
          <Badge variant="secondary">{summary.printed} tipărite</Badge>
          <Badge variant="outline">{summary.remaining} de tipărit</Badge>
          <Button type="button" variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /> Actualizează
          </Button>
        </div>
      </div>

      {isLoading && <div className="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Se încarcă comenzile…</div>}
      {isError && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center">
          <AlertCircle className="h-6 w-6 text-destructive" />
          <p className="text-sm">{error instanceof Error ? error.message : 'Comenzile nu pot fi citite.'}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Reîncearcă</Button>
        </div>
      )}
      {!isLoading && !isError && !orders.length && (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-14 text-center">
          <PackageOpen className="h-8 w-8 text-muted-foreground" />
          <p className="font-medium">Nu există comenzi pentru data selectată</p>
          <p className="text-sm text-muted-foreground">Alege altă zi pentru lista de etichete.</p>
        </div>
      )}

      {groups.map(group => {
        const progress = labelPrintSummary(group.orders);
        return (
          <section key={group.store} className="overflow-hidden rounded-lg border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-3 py-2.5">
              <div>
                <h3 className="font-semibold">{group.store}</h3>
                <p className="text-xs text-muted-foreground">{progress.total} rânduri de tipărit</p>
              </div>
              <Badge variant={progress.remaining === 0 ? 'secondary' : 'outline'}>{progress.printed} / {progress.total} tipărite</Badge>
            </div>
            <Table className="min-w-[720px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="h-9 w-14">Bifă</TableHead>
                  <TableHead className="h-9">Comandă</TableHead>
                  <TableHead className="h-9">Produs</TableHead>
                  <TableHead className="h-9 text-right">Cantitate</TableHead>
                  <TableHead className="h-9">Baxare</TableHead>
                  <TableHead className="h-9">Stare tipărire</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {group.orders.map(order => (
                  <TableRow key={order.id} className={order.tiparita ? 'bg-primary/5' : undefined}>
                    <TableCell className="py-2">
                      <Checkbox
                        checked={order.tiparita}
                        disabled={mutation.isPending}
                        onCheckedChange={checked => mutation.mutate({ comanda_id: order.id, tiparita: checked === true })}
                        aria-label={`Etichetă tipărită pentru ${order.produs_nume}, comanda ${order.numar_comanda}`}
                      />
                    </TableCell>
                    <TableCell className="py-2 font-medium">{order.numar_comanda || '—'}</TableCell>
                    <TableCell className="py-2">{order.produs_nume}</TableCell>
                    <TableCell className="py-2 text-right tabular-nums">{quantity(order.cantitate)} {order.unitate_masura || 'buc'}</TableCell>
                    <TableCell className="py-2 text-muted-foreground">{order.baxare || '—'}</TableCell>
                    <TableCell className="py-2"><MarkCell order={order} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        );
      })}
    </div>
  );
}
