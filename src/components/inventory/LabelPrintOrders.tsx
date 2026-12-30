import { Fragment, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, CalendarDays, ChevronDown, Loader2, PackageOpen, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { fetchLabelPrintOrders, setLabelPrinted } from '@/lib/etichetePrintApi';
import { coveredQuantityForLabels, physicalLabelCount, physicalLabelBalance, physicalLabelSubtotal, physicalLabelSubtotalByKind, labelKind, hasLabelsToPrint } from '../../../supabase/functions/_shared/labelPhysicalQuantity';
import { groupPrintOrdersByLabel, labelPartnerDisplayRows, labelPackagingDisplay, visibleLabelOrders } from '@/lib/labelPrintGrouping';
import { groupLabelPartners, labelDailyReport, labelDisplayRows, labelPartner, labelPrintSummary, labelPrintedQuantity, labelQuantityBalance, type LabelPrintOrder } from '../../../supabase/functions/_shared/labelPrintRules';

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
const searchText = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('ro-RO');
const labelCountText = (value: number | null) => value === null ? 'Baxare / UM de verificat' : `${quantity(value)} etichete`;
const KIND_TITLE = { produs: 'Etichete de produs', bax: 'Etichete de bax' } as const;
const KIND_HINT = { produs: 'una pe fiecare bucată', bax: 'una pe fiecare bax' } as const;
function KindBadge({ kind }: { kind: 'produs' | 'bax' }) {
  return <Badge variant={kind === 'bax' ? 'default' : 'secondary'} className="whitespace-nowrap">{kind === 'bax' ? 'Etichetă de bax' : 'Etichetă de produs'}</Badge>;
}
function KindTotals({ rows }: { rows: LabelPrintOrder[] }) {
  const totals = physicalLabelSubtotalByKind(rows);
  return <>{(['produs', 'bax'] as const).filter(kind => rows.some(row => labelKind(row) === kind)).map(kind => <span key={kind} className="block text-xs font-semibold">{KIND_TITLE[kind]}: {quantity(totals[kind].actual)} necesare · {quantity(totals[kind].ramase)} de tipărit{totals[kind].missing > 0 ? ' · incomplet (baxare de verificat)' : ''}</span>)}</>;
}
const orderPartner = (order: LabelPrintOrder) => order.partener || labelPartner(order);

function MarkCell({ order }: { order: LabelPrintOrder }) {
  const balance = order.bilant || labelQuantityBalance(order.istoric || [], order);
  if (!order.tiparita && balance.tiparite <= 0) return <span className="text-xs text-muted-foreground">Netipărită</span>;
  if (!order.tiparita) {
    return (
      <div className="min-w-0 text-xs">
        <div className="font-semibold text-primary">Parțial · {labelCountText(physicalLabelBalance(order)?.tiparite ?? null)}</div>
        <div className="text-muted-foreground">De tipărit: {labelCountText(physicalLabelBalance(order)?.ramase ?? null)}</div>
        {order.ultima_tiparire_la && <div className="text-muted-foreground">{markedAt(order.ultima_tiparire_la)}</div>}
        {order.tiparita_de && <div className="max-w-44 truncate text-muted-foreground" title={order.tiparita_de}>{order.tiparita_de}</div>}
      </div>
    );
  }
  return (
    <div className="min-w-0 text-xs">
      <div className="font-semibold text-primary">Tipărită integral</div>
      {order.tiparita_la && <div className="text-muted-foreground">{markedAt(order.tiparita_la)}</div>}
      {order.tiparita_de && <div className="max-w-44 truncate text-muted-foreground" title={order.tiparita_de}>{order.tiparita_de}</div>}
    </div>
  );
}

type PartialSelection = { rows: LabelPrintOrder[]; changed: boolean };

type PartialDetail = { row: LabelPrintOrder; printed: number; target: number; remaining: number };

function PartialPrintDialog({ selection, pending, onClose, onSubmit }: {
  selection: PartialSelection;
  pending: boolean;
  onClose: () => void;
  onSubmit: (totals: Record<string, number>) => void;
}) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const details: PartialDetail[] = selection.rows.map(row => {
    return {
      row,
      printed: physicalLabelBalance(row)?.utilizabile ?? 0,
      target: physicalLabelCount(row) ?? 0,
      remaining: physicalLabelBalance(row)?.ramase ?? 0,
    };
  });
  const submit = () => {
    const totals: Record<string, number> = {};
    for (const detail of details) {
      const raw = amounts[detail.row.id]?.trim();
      if (!raw) continue;
      const added = Number(raw);
      if (!Number.isInteger(added) || added <= 0) {
        setError('Introdu un număr întreg de etichete, mai mare decât zero.');
        return;
      }
      const total = detail.printed + added;
      if (total > detail.target + 0.000001) {
        setError(`${detail.row.produs_nume}: totalul nu poate depăși ${quantity(detail.target)} etichete.`);
        return;
      }
      totals[detail.row.id] = coveredQuantityForLabels(detail.row, total);
    }
    if (!Object.keys(totals).length) {
      setError('Introdu cel puțin o cantitate tipărită acum.');
      return;
    }
    setError('');
    onSubmit(totals);
  };
  return (
    <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Tipărire parțială</DialogTitle>
          <DialogDescription>
            Bifa din listă înseamnă că s-a tipărit tot. Aici introduci câte ai scos acum; cantitatea se adaugă la totalul deja tipărit pentru eticheta curentă.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {details.map(({ row, printed, target, remaining }) => {
            const added = Number(amounts[row.id] || 0);
            return (
              <div key={row.id} className="space-y-2 rounded-md border p-3">
                <div className="font-medium">{row.produs_nume}</div>
                <div className="text-xs text-muted-foreground">{row.magazin} · comanda {row.numar_comanda || '—'} · {row.eticheta || 'Etichetă neprecizată'} · <strong>{labelKind(row) === 'bax' ? 'etichetă de bax' : 'etichetă de produs'}</strong></div>
                <div className="text-xs">Deja tipărite: <strong>{quantity(printed)}</strong> · De tipărit: <strong>{quantity(remaining)}</strong> etichete</div>
                <Label htmlFor={`partial-${row.id}`}>Câte ai tipărit acum?</Label>
                <Input
                  id={`partial-${row.id}`}
                  type="number"
                  min="0"
                  step="1"
                  inputMode="decimal"
                  value={amounts[row.id] || ''}
                  onChange={event => setAmounts(previous => ({ ...previous, [row.id]: event.target.value }))}
                  disabled={pending}
                />
                <div className="text-xs text-muted-foreground">Total după salvare: {quantity(printed + (Number.isFinite(added) ? added : 0))} / {quantity(target)} etichete</div>
              </div>
            );
          })}
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Renunță</Button>
          <Button type="button" onClick={submit} disabled={pending}>{pending ? 'Se salvează…' : 'Salvează parțial'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function LabelPrintOrders() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [partial, setPartial] = useState<PartialSelection | null>(null);
  const [changesOpen, setChangesOpen] = useState(false);
  const [printDetails, setPrintDetails] = useState<LabelPrintOrder[] | null>(null);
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
  const balanceOf = (order: LabelPrintOrder) => order.bilant || labelQuantityBalance(order.istoric || [], order);
  const mutation = useMutation({
    mutationFn: async ({ rows, tiparita, changed, totals }: { rows: LabelPrintOrder[]; tiparita: boolean; changed: boolean; totals?: Record<string, number> }) => {
      for (const row of rows) {
        const mark = changed ? row.modificare : row;
        const versionId = changed ? row.modificare?.versiune_id : row.versiune_id;
        if (!versionId) continue;
        if (totals) {
          const total = totals[row.id];
          if (total === undefined) continue;
          await setLabelPrinted(row.comanda_id || row.id, true, versionId, total);
          continue;
        }
        if ((tiparita && mark?.tiparita) || (!tiparita && !mark?.tiparita && !(mark?.cantitate_tiparita || 0))) continue;
        await setLabelPrinted(row.comanda_id || row.id, tiparita, versionId);
      }
    },
    onSuccess: () => setPartial(null),
    onError: cause => toast.error(cause instanceof Error ? cause.message : 'Bifa nu a putut fi salvată. Actualizează lista.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const renderCheck = (rows: LabelPrintOrder[], changed = false) => {
    const applicable = rows.filter(order => changed
      ? !!order.modificare && (order.modificare.tiparita || hasLabelsToPrint(order))
      : true);
    if (!applicable.length) return null;
    const printed = applicable.filter(order => changed ? order.modificare?.tiparita : order.tiparita).length;
    const hasAnyPrint = applicable.some(order => {
      const mark = changed ? order.modificare : order;
      return !!mark?.tiparita || Number(mark?.cantitate_tiparita || 0) > 0 || balanceOf(order).tiparite > 0;
    });
    const allPrinted = printed === applicable.length;
    // A partially printed group may finish its remaining lines, never unmark its printed part.
    const locked = allPrinted && !data?.can_unmark;
    const stale = !changed && applicable.some(order => order.modificare && !order.tiparita);
    return <Checkbox checked={allPrinted ? true : printed ? 'indeterminate' : false}
      disabled={mutation.isPending || locked || stale}
      title={locked ? 'Doar administratorul poate debifa' : stale ? 'Tipărește modificarea actuală, nu versiunea veche' : undefined}
      onCheckedChange={checked => {
        if (checked !== true && hasAnyPrint && !data?.can_unmark) return;
        mutation.mutate({ rows: applicable, tiparita: checked === true, changed });
      }}
      aria-label={`${changed ? 'Modificare tipărită' : 'Etichetă tipărită'} pentru ${rows[0].produs_nume}, comanda ${rows.map(order => order.numar_comanda).join(', ')}, ${rows[0].eticheta || 'etichetă neidentificată'}, ${orderPartner(rows[0])}`} />;
  };
  const renderPartial = (rows: LabelPrintOrder[], changed = false) => {
    const applicable = rows.filter(order => {
      const balance = balanceOf(order);
      if (!physicalLabelBalance(order)) return false;
      return changed
        ? !!order.modificare && !order.modificare.tiparita && hasLabelsToPrint(order)
        : !order.modificare && !order.tiparita && hasLabelsToPrint(order);
    });
    if (!applicable.length) return null;
    return <Button type="button" variant="outline" size="sm" disabled={mutation.isPending} onClick={() => setPartial({ rows: applicable, changed })}>Parțial</Button>;
  };

  const orders = data?.orders ?? [];
  const hideHoreca = searchParams.get('etichete_ascunde_horeca') === '1';
  const visibleOrders = useMemo(() => visibleLabelOrders(orders, hideHoreca), [orders, hideHoreca]);
  const partnerFilter = searchParams.get('etichete_partener') || 'all';
  const labelFilter = searchParams.get('etichete_eticheta') || 'all';
  const search = searchParams.get('etichete_cautare') || '';
  const partnerOptions = useMemo(() => [...new Set(visibleOrders.map(orderPartner))].sort((a, b) => a.localeCompare(b, 'ro')), [visibleOrders]);
  const labelOptions = useMemo(() => [...new Set(visibleOrders.map(order => String(order.eticheta || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ro')), [visibleOrders]);
  const filteredOrders = useMemo(() => visibleOrders.filter(order => {
    if (partnerFilter !== 'all' && orderPartner(order) !== partnerFilter) return false;
    if (labelFilter !== 'all' && String(order.eticheta || '') !== labelFilter) return false;
    if (!search.trim()) return true;
    const needle = searchText(search.trim());
    return searchText([orderPartner(order), order.magazin, order.produs_nume, order.eticheta, order.numar_comanda].join(' ')).includes(needle);
  }), [visibleOrders, partnerFilter, labelFilter, search]);
  const byLabel = searchParams.get('etichete_grupare') === 'eticheta';
  const groups = useMemo(() => byLabel ? groupPrintOrdersByLabel(filteredOrders) : groupLabelPartners(filteredOrders), [filteredOrders, byLabel]);
  const summary = labelPrintSummary(filteredOrders.map(order => ({ tiparita: physicalLabelBalance(order)?.ramase === 0 })));
  const report = labelDailyReport(visibleOrders);
  const changedOrders = visibleOrders.filter(order => order.modificare);
  const physicalTotal = physicalLabelSubtotal(filteredOrders);
  const kindTotal = physicalLabelSubtotalByKind(filteredOrders);
  const showReport = searchParams.get('etichete_view') === 'raport';
  const setParam = (key: string, value: string | null) => setSearchParams(previous => {
    const next = new URLSearchParams(previous);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });
  const setDay = (value: string) => {
    if (!validDay(value)) return;
    setParam('data', value === currentDay ? null : value);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <Label htmlFor="etichete-print-date" className="flex items-center gap-2 text-sm font-semibold">
            <CalendarDays className="h-4 w-4" /> Data producției
          </Label>
          <Input id="etichete-print-date" type="date" value={day} onChange={event => setDay(event.target.value)} className="w-full bg-background md:w-44" />
          <p className="text-xs text-muted-foreground">{byLabel ? 'Etichetele sunt pliate. Deschide un tip de etichetă pentru comenzile separate pe partener central; magazinele rămân în detalii.' : 'Partenerii sunt pliați. Deschide un partener pentru produse; magazinele rămân în detalii.'} Fiecare etichetă are bifă separată și scrie dacă este de produs sau de bax, după rețeta din Senior. Etichetă de produs: una pe bucată. Etichetă de bax: una pe bax (inclusiv baxul incomplet), după baxarea produsului și magazinului. Cele două nu se adună între ele. Bifa = tot, „Parțial” = doar cantitatea introdusă.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{groups.length} {byLabel ? 'tipuri de etichete' : 'parteneri'}</Badge>
          <Badge variant="secondary">{summary.printed} tipărite</Badge>
          <Badge variant="outline">{summary.remaining} de tipărit</Badge>
          <Button type="button" variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /> Actualizează
          </Button>
        </div>
      </div>

      <div className="grid gap-2 rounded-lg border bg-card p-3 md:grid-cols-[minmax(0,1fr)_220px_240px]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Caută partener sau etichetă" placeholder="Caută partener, produs, comandă sau etichetă" className="pl-9" value={search} onChange={event => setParam('etichete_cautare', event.target.value || null)} />
        </div>
        <Select value={partnerFilter} onValueChange={value => setParam('etichete_partener', value === 'all' ? null : value)}>
          <SelectTrigger aria-label="Filtrează după partener"><SelectValue placeholder="Toți partenerii" /></SelectTrigger>
          <SelectContent className="max-h-72">
            <SelectItem value="all">Toți partenerii</SelectItem>
            {partnerOptions.map(partner => <SelectItem key={partner} value={partner}>{partner}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={labelFilter} onValueChange={value => setParam('etichete_eticheta', value === 'all' ? null : value)}>
          <SelectTrigger aria-label="Filtrează după etichetă"><SelectValue placeholder="Toate etichetele" /></SelectTrigger>
          <SelectContent className="max-h-72">
            <SelectItem value="all">Toate etichetele</SelectItem>
            {labelOptions.map(label => <SelectItem key={label} value={label}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {changedOrders.length > 0 && <div className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <p className="font-semibold">{changedOrders.length} comenzi au modificări sau suplimentări</p>
            <p className="text-xs text-muted-foreground">Deschide alerta pentru cantitățile vechi și noi, diferențe și etichete schimbate.</p>
          </div>
        </div>
        <Button type="button" variant="outline" onClick={() => setChangesOpen(true)}>Vezi ce s-a modificat</Button>
      </div>}

      <div className="flex flex-wrap gap-2" aria-label="Vizualizare etichete">
        <Button aria-pressed={!showReport && !byLabel} variant={!showReport && !byLabel ? 'default' : 'outline'} onClick={() => setSearchParams(previous => { const next = new URLSearchParams(previous); next.delete('etichete_view'); next.delete('etichete_grupare'); return next; }, { replace: true })}>Comenzi pe parteneri</Button>
        <Button aria-pressed={!showReport && byLabel} variant={!showReport && byLabel ? 'default' : 'outline'} onClick={() => setSearchParams(previous => { const next = new URLSearchParams(previous); next.delete('etichete_view'); next.set('etichete_grupare', 'eticheta'); return next; }, { replace: true })}>Comenzi pe tip de etichetă</Button>
        <Button variant={showReport ? 'default' : 'outline'} onClick={() => setParam('etichete_view', 'raport')}>Raport zilnic etichete</Button>
        <Button aria-pressed={hideHoreca} variant={hideHoreca ? 'default' : 'outline'} onClick={() => setParam('etichete_ascunde_horeca', hideHoreca ? null : '1')}>{hideHoreca ? 'Arată HoReCa' : 'Ascunde HoReCa'}</Button>
      </div>
      {hideHoreca && <p className="text-xs text-muted-foreground">HoReCa este ascunsă din listă, alertă și totalurile afișate, inclusiv din raportul zilnic. Comenzile și tipăririle rămân păstrate.</p>}

      {showReport && !isLoading && !isError && <section className="space-y-3 rounded-lg border bg-card p-3">
        <h3 className="font-semibold">Raport zilnic etichete · {day}</h3>
        <p className="text-xs text-muted-foreground">Pentru comenzile din data producției aleasă, indiferent de ziua tipăririi. Tipărite = cantitățile confirmate integral sau parțial, inclusiv suplimentările, fără a număra din nou comanda întreagă. Surplus = tipărite care nu mai corespund necesarului actual, inclusiv etichete schimbate. Nu reprezintă o măsurătoare a imprimantei.</p>
        <Table aria-label="Raport număr etichete"><TableHeader><TableRow><TableHead>Etichetă</TableHead><TableHead>Tip</TableHead><TableHead>Necesare</TableHead><TableHead>Tipărite</TableHead><TableHead>De tipărit</TableHead><TableHead>În plus</TableHead></TableRow></TableHeader><TableBody>{groupPrintOrdersByLabel(visibleOrders).map(group => { const t = physicalLabelSubtotal(group.orders); return <TableRow key={`${group.kind}:${group.partner}`}><TableCell>{group.partner}</TableCell><TableCell><KindBadge kind={group.kind} /></TableCell><TableCell>{t.missing ? 'Incomplet' : labelCountText(t.actual)}</TableCell><TableCell>{labelCountText(t.tiparite)}</TableCell><TableCell>{labelCountText(t.ramase)}</TableCell><TableCell>{labelCountText(t.surplus)}</TableCell></TableRow>; })}</TableBody></Table>
        <p className="text-xs text-muted-foreground">Mai jos: cantități de comandă acoperite, nu etichete. Bucățile și kg sunt separate. Pentru comenzile în kg, raportul arată cantitatea acoperită, nu numărul fizic de etichete.</p>
        <Table>
          <TableHeader><TableRow><TableHead>UM</TableHead><TableHead className="text-right">Tipărite</TableHead><TableHead className="text-right">Comanda actuală</TableHead><TableHead className="text-right">Utilizabile</TableHead><TableHead className="text-right">Scoase din comandă</TableHead><TableHead className="text-right">În plus</TableHead><TableHead className="text-right">De tipărit</TableHead></TableRow></TableHeader>
          <TableBody>{report.map(total => <TableRow key={total.unitate}><TableCell>{total.unitate}</TableCell>{(['tiparite','actual','utilizabile','scoase','surplus','ramase'] as const).map(key => <TableCell key={key} className={`text-right tabular-nums ${key === 'surplus' && total.surplus > 0 ? 'font-semibold text-destructive' : ''}`}>{quantity(total[key])}</TableCell>)}</TableRow>)}</TableBody>
        </Table>
        <p className="text-xs text-muted-foreground">Dedesubt vezi detaliile pe partener, cu magazinele și comenzile originale în detalii. Surplusurile unui magazin nu acoperă automat lipsurile altuia. Evidența începe de la cantitățile salvate la tipărire; reducerile anterioare primei bife nu pot fi reconstruite.</p>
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
      {!isLoading && !isError && orders.length > 0 && !groups.length && (
        <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">Nicio comandă nu corespunde filtrelor alese.</div>
      )}

      <div className="rounded-lg border bg-muted/30 p-3 text-sm" aria-label="Total etichete filtrate"><strong>Total selecție</strong>{(['produs', 'bax'] as const).map(kind => <div key={kind}><strong>{KIND_TITLE[kind]}: {quantity(kindTotal[kind].actual)} necesare</strong> · {quantity(kindTotal[kind].tiparite)} tipărite · {quantity(kindTotal[kind].ramase)} de tipărit · {quantity(kindTotal[kind].surplus)} în plus</div>)}{physicalTotal.missing > 0 && <p className="text-destructive">Total incomplet: {physicalTotal.missing} rânduri cu baxare / UM de verificat.</p>}</div>

      {groups.map((group, index) => {
        const kind = byLabel ? (group as { kind?: 'produs' | 'bax' }).kind : undefined;
        const previousKind = index > 0 ? (groups[index - 1] as { kind?: 'produs' | 'bax' }).kind : undefined;
        const sectionRows = kind ? filteredOrders.filter(order => labelKind(order) === kind) : [];
        const subtotal = physicalLabelSubtotal(group.orders);
        const progress = labelPrintSummary(group.orders.map(order => ({ tiparita: physicalLabelBalance(order)?.ramase === 0 })));
        const display = (byLabel ? labelPartnerDisplayRows(group.orders) : [[group.partner, group.orders] as [string, LabelPrintOrder[]]])
          .flatMap(([partner, orders]) => labelDisplayRows(orders, true).map(row => ({ ...row, key: `${partner}:${row.key}`, partner, kind: labelKind(row.orders[0]) })))
          .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'produs' ? -1 : 1));
        return (
          <Fragment key={`${byLabel ? `eticheta:${kind}` : 'partener'}:${group.partner}`}>
          {kind && kind !== previousKind && <div className="rounded-lg border-l-4 border-primary bg-muted/40 px-3 py-2" role="heading" aria-level={3}>
            <div className="text-base font-bold">{KIND_TITLE[kind]} <span className="text-xs font-normal text-muted-foreground">— {KIND_HINT[kind]}</span></div>
            <KindTotals rows={sectionRows} />
          </div>}
          <Collapsible defaultOpen={groups.length === 1 || partnerFilter !== 'all' || labelFilter !== 'all' || !!search.trim()} className="overflow-hidden rounded-lg border bg-card">
            <div className="flex items-center gap-2 border-b bg-muted/30 px-3 py-2.5">
              <CollapsibleTrigger className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left" aria-label={`Deschide ${byLabel ? 'eticheta' : 'partenerul'} ${group.partner}`}>
                <span className="min-w-0">
                  <span className="flex min-w-0 items-center gap-2"><span className="truncate font-semibold">{group.partner}</span>{kind && <KindBadge kind={kind} />}</span>
                  <span className="block text-xs text-muted-foreground">{display.length} produse · {progress.total} rânduri originale</span>{kind ? <span className="block text-xs font-semibold">Subtotal: {quantity(subtotal.actual)} etichete de {kind} · {quantity(subtotal.ramase)} de tipărit{subtotal.missing > 0 ? ' · incomplet (baxare de verificat)' : ''}</span> : <KindTotals rows={group.orders} />}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 transition-transform data-[state=open]:rotate-180" />
              </CollapsibleTrigger>
              <Badge variant={progress.remaining === 0 ? 'secondary' : 'outline'}>{progress.printed} / {progress.total} tipărite</Badge>
            </div>
            <CollapsibleContent>
              <div className="overflow-x-auto">
                <Table className="min-w-[1200px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="h-9 w-32">Tipărire</TableHead>
                      {byLabel && <TableHead className="h-9">Partener central</TableHead>}
                      <TableHead className="h-9">Comandă</TableHead>
                      <TableHead className="h-9">Produs</TableHead>
                      <TableHead className="h-9">Etichetă din rețeta Senior</TableHead>
                      <TableHead className="h-9 text-right">Comanda actuală</TableHead>
                      <TableHead className="h-9 text-right">Etichete necesare</TableHead>
                      <TableHead className="h-9 text-right">Etichete de tipărit</TableHead>
                      <TableHead className="h-9 text-right">Tipărite</TableHead>
                      <TableHead className="h-9 text-right">Scoase din comandă</TableHead>
                      <TableHead className="h-9 text-right">În plus</TableHead>
                      <TableHead className="h-9">Baxare (buc/bax)</TableHead>
                      <TableHead className="h-9 text-right">Nr. baxuri</TableHead>
                      <TableHead className="h-9 min-w-44 whitespace-nowrap">Stare tipărire</TableHead>
                      <TableHead className="h-9">Modificare / suplimentare</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {display.map(row => {
                      const changed = row.orders.filter(order => order.modificare);
                      const delta = changed.reduce((total, order) => total + (order.modificare?.diferenta || 0), 0);
                      const labelChanged = changed.some(order => order.modificare?.eticheta_schimbata);
                      const total = labelDailyReport(row.orders)[0];
                      const physical = physicalLabelSubtotal(row.orders);
                      const remaining = physical.ramase;
                      const packaging = labelPackagingDisplay(row.orders);
                      return <TableRow key={row.key} className={changed.length ? 'bg-accent/50' : row.orders.every(order => order.tiparita) ? 'bg-primary/5' : undefined}>
                        <TableCell className="py-2"><div className="flex flex-col items-start gap-1">{renderCheck(row.orders)}{renderPartial(row.orders)}</div></TableCell>
                        {byLabel && <TableCell className="py-2 font-semibold">{row.partner}</TableCell>}
                        <TableCell className="py-2 font-medium">{row.orders.length > 1 ? 'Centralizat' : row.orders[0].numar_comanda || '—'}</TableCell>
                        <TableCell className="py-2">{row.name}
                          {row.orders.length > 1 && <details className="mt-1 text-xs text-muted-foreground"><summary>Magazine și comenzi ({row.orders.length})</summary>{row.orders.map(order => <div key={order.id}>{order.magazin} · {order.numar_comanda}: {quantity(order.cantitate)} {order.unitate_masura}</div>)}</details>}
                        </TableCell>
                        <TableCell className="max-w-64 py-2"><div className="space-y-1"><KindBadge kind={row.kind} /><div>{row.label}</div></div></TableCell>
                        <TableCell className="py-2 text-right tabular-nums">{quantity(row.quantity)} {row.orders[0].unitate_masura || 'buc'}</TableCell>
                        <TableCell className="py-2 text-right font-semibold tabular-nums">{physical.missing ? 'Baxare / UM de verificat' : labelCountText(physical.actual)}</TableCell>
                        <TableCell className="py-2 text-right font-semibold text-primary tabular-nums">{physical.missing ? '—' : labelCountText(physical.ramase)}</TableCell>
                        <TableCell className="py-2 text-right tabular-nums">{physical.missing ? '—' : labelCountText(physical.tiparite)}</TableCell>
                        <TableCell className="py-2 text-right tabular-nums">{physical.missing ? '—' : labelCountText(row.orders.reduce((sum, order) => sum + (physicalLabelBalance(order)?.scoase ?? 0), 0))}</TableCell>
                        <TableCell className={`py-2 text-right tabular-nums ${total.surplus > 0 ? 'font-semibold text-destructive' : ''}`}>{physical.missing ? '—' : labelCountText(physical.surplus)}</TableCell>
                        <TableCell className="py-2 text-muted-foreground">{packaging.sizes.length > 0 ? packaging.sizes.map(size => `${quantity(size)} buc/bax`).join(' · ') : '—'}{packaging.missingSize && <div className="text-xs">Baxare nespecificată{row.orders.length > 1 ? ' la unele magazine' : ''}</div>}</TableCell>
                        <TableCell className="py-2 text-right tabular-nums">{packaging.cases === null ? '—' : `${quantity(packaging.cases)} baxuri`}</TableCell>
                        <TableCell className="min-w-44 whitespace-nowrap py-2">
                          <button type="button" className="whitespace-nowrap text-xs font-medium underline decoration-dotted underline-offset-4" aria-label={`Detalii tipărire pentru ${row.name}, ${row.label}, ${row.partner}`} onClick={() => setPrintDetails(row.orders)}>
                            {row.orders.every(order => order.tiparita) ? 'Tipărită' : row.orders.every(order => !order.tiparita && balanceOf(order).tiparite <= 0) ? 'Netipărită' : physical.missing ? 'Parțial' : `Parțial · ${quantity(physical.tiparite)}/${quantity(physical.actual)}`}
                          </button>
                        </TableCell>
                        <TableCell className={`py-2 ${changed.length ? 'bg-accent text-accent-foreground' : ''}`}>
                          {changed.length ? <div className="space-y-2"><div className="text-xs font-semibold">{delta > 0 ? `Suplimentare +${quantity(delta)}` : delta < 0 ? `Reducere ${quantity(delta)}` : 'Modificare'} {row.orders[0].unitate_masura}</div>
                            {labelChanged && <div className="text-xs">Etichetă schimbată — retipărire</div>}
                            <div className="flex flex-wrap items-center gap-2">{renderCheck(changed, true)}{renderPartial(changed, true)}<span className="text-xs">{remaining > 0 ? `De tipărit: ${physical.missing ? 'baxare / UM de verificat' : labelCountText(physical.ramase)}` : 'Nu necesită retipărire'}</span></div>
                          </div> : '—'}
                        </TableCell>
                      </TableRow>;
                    })}
                  </TableBody>
                </Table>
              </div>
            </CollapsibleContent>
          </Collapsible>
          </Fragment>
        );
      })}

      <Dialog open={changesOpen} onOpenChange={setChangesOpen}>
        <DialogContent className="max-h-[85vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Modificări la comenzi · {day}</DialogTitle>
            <DialogDescription>Alerta include suplimentări, reduceri și schimbări de etichetă. Reducerile nu cer etichete noi; suplimentările au bifă și opțiune parțială separate.</DialogDescription>
          </DialogHeader>
          <div className="overflow-x-auto">
            <Table className="min-w-[760px]">
              <TableHeader><TableRow><TableHead>Partener / magazin</TableHead><TableHead>Comandă</TableHead><TableHead>Produs</TableHead><TableHead className="text-right">Înainte</TableHead><TableHead className="text-right">Acum</TableHead><TableHead className="text-right">Diferență</TableHead><TableHead>Etichetă</TableHead></TableRow></TableHeader>
              <TableBody>{changedOrders.map(order => {
                const modification = order.modificare!;
                const before = modification.cantitate_anterioara ?? order.cantitate - modification.diferenta;
                const after = modification.cantitate_actuala ?? order.cantitate;
                return <TableRow key={order.id}>
                  <TableCell>{orderPartner(order)}<div className="text-xs text-muted-foreground">{order.magazin}</div></TableCell>
                  <TableCell>{order.numar_comanda || '—'}</TableCell>
                  <TableCell>{order.produs_nume}</TableCell>
                  <TableCell className="text-right tabular-nums">{quantity(before)} {order.unitate_masura || 'buc'}</TableCell>
                  <TableCell className="text-right tabular-nums">{quantity(after)} {order.unitate_masura || 'buc'}</TableCell>
                  <TableCell className={`text-right tabular-nums ${modification.diferenta > 0 ? 'font-semibold text-primary' : ''}`}>{modification.diferenta > 0 ? '+' : ''}{quantity(modification.diferenta)}</TableCell>
                  <TableCell><KindBadge kind={labelKind(order)} />{modification.eticheta_schimbata ? <div className="text-xs"><div>{modification.eticheta_anterioara || '—'}</div><div className="font-semibold">→ {modification.eticheta_actuala || '—'}</div></div> : (order.eticheta || '—')}</TableCell>
                </TableRow>;
              })}</TableBody>
            </Table>
          </div>
          <DialogFooter><DialogClose asChild><Button type="button" variant="outline">Închide</Button></DialogClose></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!printDetails} onOpenChange={open => { if (!open) setPrintDetails(null); }}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>Detalii tipărire</DialogTitle><DialogDescription>Starea pe fiecare magazin, persoana care a tipărit și istoricul păstrat.</DialogDescription></DialogHeader>
          <div className="space-y-3">{printDetails?.map(order => <div key={order.id} className="space-y-2 rounded-md border p-3">
            <div className="text-sm font-semibold">{order.magazin} · {order.numar_comanda || '—'} · {order.produs_nume}</div>
            <MarkCell order={order} />
            {!!order.istoric?.length && <div className="space-y-1 text-xs"><strong>Istoric tipărire</strong>{order.istoric.map((version, index) => <div key={version.id || index}>{quantity(version.cantitate)} {order.unitate_masura} · {version.eticheta || '—'} · {version.tiparita_la ? `Tipărită ${markedAt(version.tiparita_la)}` : version.cantitate_tiparita ? `Parțial ${quantity(version.cantitate_tiparita)}` : 'Netipărită'}{version.tiparita_de ? ` · ${version.tiparita_de}` : ''}</div>)}</div>}
          </div>)}</div>
          <DialogFooter><DialogClose asChild><Button type="button" variant="outline">Închide</Button></DialogClose></DialogFooter>
        </DialogContent>
      </Dialog>

      {partial && <PartialPrintDialog
        key={`${partial.changed}-${partial.rows.map(row => row.id).join('-')}`}
        selection={partial}
        pending={mutation.isPending}
        onClose={() => setPartial(null)}
        onSubmit={totals => mutation.mutate({ rows: partial.rows, tiparita: true, changed: partial.changed, totals })}
      />}
    </div>
  );
}
