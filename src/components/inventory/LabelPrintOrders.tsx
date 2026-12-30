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
import { groupLabelOrders, labelDisplayRows, labelPrintSummary, labelDailyReport, labelQuantityBalance, type LabelPrintOrder } from '../../../supabase/functions/_shared/labelPrintRules';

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
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  const mutation = useMutation({
    mutationFn: async ({ rows, tiparita, changed }: { rows: LabelPrintOrder[]; tiparita: boolean; changed: boolean }) => {
      for (const row of rows) {
        const mark = changed ? row.modificare : row;
        const versionId = changed ? row.modificare?.versiune_id : row.versiune_id;
        if (!versionId || (tiparita && mark?.tiparita) || (!tiparita && !mark?.tiparita)) continue;
        await setLabelPrinted(row.id, tiparita, versionId);
      }
    },
    onError: cause => toast.error(cause instanceof Error ? cause.message : 'Bifa nu a putut fi salvată. Actualizează lista.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const renderCheck = (rows: LabelPrintOrder[], changed = false) => {
    const applicable = rows.filter(o => changed ? !!o.modificare && (o.modificare.tiparita || (o.bilant || labelQuantityBalance(o.istoric || [], o)).ramase > 0) : true);
    if (!applicable.length) return null;
    const printed = applicable.filter(o => changed ? o.modificare?.tiparita : o.tiparita).length;
    const allPrinted = printed === applicable.length;
    // A partially printed group may finish its remaining lines, never unmark its printed part.
    const locked = allPrinted && !data?.can_unmark;
    const stale = !changed && applicable.some(o => o.modificare && !o.tiparita);
    return <Checkbox checked={allPrinted ? true : printed ? 'indeterminate' : false}
      disabled={mutation.isPending || locked || stale}
      title={locked ? 'Doar administratorul poate debifa' : stale ? 'Tipărește modificarea actuală, nu versiunea veche' : undefined}
      onCheckedChange={checked => mutation.mutate({ rows: applicable, tiparita: checked === true, changed })}
      aria-label={`${changed ? 'Modificare tipărită' : 'Etichetă tipărită'} pentru ${rows[0].produs_nume}, comanda ${rows.map(o => o.numar_comanda).join(', ')}`} />;
  };

  const orders = data?.orders ?? [];
  const groups = useMemo(() => groupLabelOrders(orders), [orders]);
  const summary = labelPrintSummary(orders.map(o => ({ tiparita: (o.bilant || labelQuantityBalance(o.istoric || [], o)).ramase === 0 })));
  const report = labelDailyReport(orders);
  const showReport = searchParams.get('etichete_view') === 'raport';
  const balanceOf = (o: LabelPrintOrder) => o.bilant || labelQuantityBalance(o.istoric || [], o);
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
          <p className="text-xs text-muted-foreground">Magazine separat; HoReCa centralizat pe grupă și produs. Bifele se retrag numai de administrator.</p>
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

      <div className="flex flex-wrap gap-2" aria-label="Vizualizare etichete">
        <Button variant={showReport ? 'outline' : 'default'} onClick={() => setSearchParams(previous => { const next = new URLSearchParams(previous); next.delete('etichete_view'); return next; }, { replace: true })}>Comenzi pe magazine</Button>
        <Button variant={showReport ? 'default' : 'outline'} onClick={() => setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('etichete_view', 'raport'); return next; }, { replace: true })}>Raport zilnic etichete</Button>
      </div>

      {showReport && !isLoading && !isError && <section className="space-y-3 rounded-lg border bg-card p-3">
        <h3 className="font-semibold">Raport zilnic etichete · {day}</h3>
        <p className="text-xs text-muted-foreground">Pentru comenzile din data producției aleasă, indiferent de ziua tipăririi. Tipărite = cantitățile confirmate prin bife, inclusiv suplimentările, fără a număra din nou comanda întreagă. Surplus = tipărite care nu mai corespund necesarului actual, inclusiv etichete schimbate. Nu reprezintă o măsurătoare a imprimantei.</p>
        <p className="text-xs text-muted-foreground">Bucățile și kg sunt separate. Pentru comenzile în kg, raportul arată cantitatea acoperită, nu numărul fizic de etichete.</p>
        <Table>
          <TableHeader><TableRow><TableHead>UM</TableHead><TableHead className="text-right">Tipărite</TableHead><TableHead className="text-right">Comanda actuală</TableHead><TableHead className="text-right">Utilizabile</TableHead><TableHead className="text-right">Scoase din comandă</TableHead><TableHead className="text-right">În plus</TableHead><TableHead className="text-right">De tipărit</TableHead></TableRow></TableHeader>
          <TableBody>{report.map(total => <TableRow key={total.unitate}><TableCell>{total.unitate}</TableCell>{(['tiparite','actual','utilizabile','scoase','surplus','ramase'] as const).map(key => <TableCell key={key} className={`text-right tabular-nums ${key === 'surplus' && total.surplus > 0 ? 'font-semibold text-destructive' : ''}`}>{quantity(total[key])}</TableCell>)}</TableRow>)}</TableBody>
        </Table>
        <p className="text-xs text-muted-foreground">Dedesubt vezi detaliile pe magazin sau grupă HoReCa. Surplusurile unui magazin nu acoperă automat lipsurile altuia. Evidența începe de la cantitățile salvate la tipărire; reducerile anterioare primei bife nu pot fi reconstruite.</p>
      </section>}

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
        const progress = labelPrintSummary(group.orders.map(o => ({tiparita: balanceOf(o).ramase === 0})));
        const horeca = group.store.startsWith('HoReCa · ');
        const display = labelDisplayRows(group.orders, horeca);
        return (
          <section key={group.store} className="overflow-hidden rounded-lg border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-3 py-2.5">
              <div>
                <h3 className="font-semibold">{group.store}</h3>
                <p className="text-xs text-muted-foreground">{display.length} produse · {progress.total} rânduri originale</p>
              </div>
              <Badge variant={progress.remaining === 0 ? 'secondary' : 'outline'}>{progress.printed} / {progress.total} tipărite</Badge>
            </div>
            <Table className="min-w-[1050px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="h-9 w-14">Bifă</TableHead>
                  <TableHead className="h-9">Comandă</TableHead>
                  <TableHead className="h-9">Produs</TableHead>
                  <TableHead className="h-9">Etichetă din rețeta Senior</TableHead>
                  <TableHead className="h-9 text-right">Comanda actuală</TableHead>
                  <TableHead className="h-9 text-right">Tipărite</TableHead>
                  <TableHead className="h-9 text-right">Scoase din comandă</TableHead>
                  <TableHead className="h-9 text-right">În plus</TableHead>
                  <TableHead className="h-9">Baxare</TableHead>
                  <TableHead className="h-9">Stare tipărire</TableHead>
                  <TableHead className="h-9">Modificare / suplimentare</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {display.map(row => {
                  const changed = row.orders.filter(o => o.modificare);
                  const delta = changed.reduce((n,o) => n + (o.modificare?.diferenta || 0),0);
                  const labelChanged = changed.some(o => o.modificare?.eticheta_schimbata);
                  const total = labelDailyReport(row.orders)[0];
                  const remaining = row.orders.reduce((n, o) => n + balanceOf(o).ramase, 0);
                  return <TableRow key={row.key} className={changed.length ? 'bg-accent/50' : row.orders.every(o => o.tiparita) ? 'bg-primary/5' : undefined}>
                    <TableCell className="py-2">{renderCheck(row.orders)}</TableCell>
                    <TableCell className="py-2 font-medium">{horeca ? 'Centralizat' : row.orders[0].numar_comanda || '—'}</TableCell>
                    <TableCell className="py-2">{row.name}
                      {horeca && <details className="mt-1 text-xs text-muted-foreground"><summary>Magazine și comenzi ({row.orders.length})</summary>{row.orders.map(o => <div key={o.id}>{o.magazin} · {o.numar_comanda}: {quantity(o.cantitate)} {o.unitate_masura}</div>)}</details>}
                    </TableCell>
                    <TableCell className="py-2 max-w-64">{row.label}</TableCell>
                    <TableCell className="py-2 text-right tabular-nums">{quantity(row.quantity)} {row.orders[0].unitate_masura || 'buc'}</TableCell>
                    <TableCell className="py-2 text-right tabular-nums">{quantity(total.tiparite)} {total.unitate}</TableCell>
                    <TableCell className="py-2 text-right tabular-nums">{quantity(total.scoase)} {total.unitate}</TableCell>
                    <TableCell className={`py-2 text-right tabular-nums ${total.surplus > 0 ? 'font-semibold text-destructive' : ''}`}>{quantity(total.surplus)} {total.unitate}</TableCell>
                    <TableCell className="py-2 text-muted-foreground">{horeca ? '—' : row.orders[0].baxare || '—'}</TableCell>
                    <TableCell className="py-2">
                      <div className="space-y-1">{row.orders.map(o => <div key={o.id}>{horeca && <span className="text-xs text-muted-foreground">{o.magazin}: </span>}<MarkCell order={o} /></div>)}</div>
                      {row.orders.some(o => (o.istoric?.length || 0) > 1) && <details className="mt-1 text-xs"><summary>Istoric tipărire</summary>{row.orders.flatMap(o => (o.istoric || []).map((v,i) => <div key={`${o.id}-${i}`}>{quantity(v.cantitate)} {o.unitate_masura} · {v.eticheta || '—'} · {v.tiparita_la ? `Tipărită ${markedAt(v.tiparita_la)} · ${v.tiparita_de}` : 'Netipărită'}</div>))}</details>}
                    </TableCell>
                    <TableCell className={`py-2 ${changed.length ? 'bg-accent text-accent-foreground' : ''}`}>
                      {changed.length ? <div className="space-y-2"><div className="font-semibold text-xs">{delta > 0 ? `Suplimentare +${quantity(delta)}` : delta < 0 ? `Reducere ${quantity(delta)}` : 'Modificare'} {row.orders[0].unitate_masura}</div>
                        {labelChanged && <div className="text-xs">Etichetă schimbată — retipărire</div>}
                        <div className="flex items-center gap-2">{renderCheck(changed,true)}<span className="text-xs">{remaining > 0 ? `De tipărit: ${quantity(remaining)} ${row.orders[0].unitate_masura}` : 'Nu necesită retipărire'}</span></div>
                      </div> : '—'}
                    </TableCell>
                  </TableRow>;
                })}
              </TableBody>
            </Table>
          </section>
        );
      })}
    </div>
  );
}
