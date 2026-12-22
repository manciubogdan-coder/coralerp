import React, { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ro } from 'date-fns/locale';
import { ChevronDown, ChevronLeft, ChevronRight, Info, Loader2, RefreshCw, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { businessDay } from '@/lib/forecastReconciliation';
import { FORECAST_GROUP_ORDER } from '@/lib/forecastGroups';
import { addDays } from '@/lib/achizitii/truckRadar';
import { SURPLUS_CHOICES, type CheckRow } from '@/lib/achizitii/orderCheck';
import { decisionsByDay, hasActivity, historyStartFor, mondayOf, reviewWeek, weekDays, type ReviewDay, type WeekFlag, type WeekReview } from '@/lib/achizitii/weekReview';
import { loadOrderDecisions, type DecisionInventoryType } from '@/lib/achizitii/orderDecisions';
import { useSurplusPct } from '@/hooks/achizitii/useSurplusPct';
import ClientOrdersForecast from './ClientOrdersForecast';
import StockDayDetailDialog, { type StockDaySelection } from './StockDayDetailDialog';

const HiddenForecast = React.memo(ClientOrdersForecast);
/** Older weeks need every stock movement since then re-read, which gets slow. */
const MAX_WEEKS_BACK = 26;
const fmt = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString('ro-RO', { maximumFractionDigits: 1 });
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;
const at = (day: string) => new Date(`${day}T12:00:00`);
const dLabel = (day: string) => format(at(day), 'EEE d MMM', { locale: ro });
const head = 'sticky top-8 z-20 bg-background border-b px-2 h-7 text-right text-[10px] font-medium whitespace-nowrap';
const cell = 'p-2 text-right tabular-nums align-top';

const FLAGS: Record<WeekFlag, { label: string; tone: string }> = {
  'receptie-minus': { label: 'Recepționat sub comandă', tone: 'text-destructive' },
  'receptie-plus': { label: 'Recepționat peste comandă', tone: 'text-amber-600 dark:text-amber-400' },
  'consum-minus': { label: 'Consum sub estimare', tone: 'text-amber-600 dark:text-amber-400' },
  'consum-plus': { label: 'Consum peste estimare', tone: 'text-destructive' },
};
type Line = { row: any; review: WeekReview };

/** Achiziții → Verificare comenzi: a past week day by day — ordered, received, estimated and real consumption, real stock. */
export default function OrderCheck({ inventoryType }: { inventoryType: DecisionInventoryType }) {
  const today = businessDay(new Date().toISOString());
  const thisWeek = mondayOf(today), oldest = addDays(thisWeek, -7 * MAX_WEEKS_BACK);
  const [params, setParams] = useSearchParams();
  const asked = params.get('sapt') || '';
  const picked = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(at(asked).getTime()) ? mondayOf(asked) : addDays(thisWeek, -7);
  const monday = picked > thisWeek ? thisWeek : picked < oldest ? oldest : picked;
  const days = useMemo(() => weekDays(monday), [monday]);
  const setWeek = (day: string) => setParams((prev) => { const next = new URLSearchParams(prev); next.set('sapt', mondayOf(day)); return next; }, { replace: true });

  const [stockDay, setStockDay] = useState<StockDaySelection | null>(null);
  const [pct, setPct] = useSurplusPct();
  const [tick, setTick] = useState(0);
  const [search, setSearch] = useState('');
  const [only, setOnly] = useState<WeekFlag | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const loadKey = `${inventoryType}|${monday}|${tick}`;
  const [loaded, setLoaded] = useState<{ key: string; rows: any[]; at: string } | null>(null);
  const onRows = useCallback((r: any[]) => {
    if (r.length) setLoaded({ key: loadKey, rows: r, at: new Date().toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' }) });
  }, [loadKey]);
  const rows = loaded?.key === loadKey ? loaded.rows : null;

  const decisions = useQuery({
    queryKey: ['order-decisions', inventoryType, monday, days[6]],
    queryFn: () => loadOrderDecisions(inventoryType, monday, days[6]),
  });
  const kept = useMemo(() => decisionsByDay(decisions.data || []), [decisions.data]);
  const lines = useMemo<Line[]>(() => (rows || [])
    .map((row) => ({ row, review: reviewWeek(row as CheckRow, monday, today, pct, kept) }))
    .filter((l) => hasActivity(l.review)), [rows, monday, today, pct, kept]);
  const counts = useMemo(() => {
    const c = { 'receptie-minus': 0, 'receptie-plus': 0, 'consum-minus': 0, 'consum-plus': 0 } as Record<WeekFlag, number>;
    lines.forEach((l) => l.review.totals.flags.forEach((f) => { c[f] += 1; }));
    return c;
  }, [lines]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lines.filter((l) => (!only || l.review.totals.flags.includes(only)) && (!q || l.row.name.toLowerCase().includes(q) || String(l.row.code || '').toLowerCase().includes(q)));
  }, [lines, only, search]);
  const groups = useMemo(() => {
    const names = [...new Set(shown.map((l) => l.row.group as string))];
    const order = [...FORECAST_GROUP_ORDER.filter((g) => names.includes(g)), ...names.filter((g) => !FORECAST_GROUP_ORDER.includes(g)).sort((a, b) => a.localeCompare(b, 'ro'))];
    return order.map((group) => ({ group, items: shown.filter((l) => l.row.group === group) }));
  }, [shown]);
  const closedDays = days.filter((d) => d < today).length;
  const noMorningStock = !!rows && closedDays > 0 && !rows.some((r) => days.some((d) => r.snapshots?.[d] != null));
  const toggle = (g: string) => setCollapsed((prev) => { const next = new Set(prev); if (next.has(g)) next.delete(g); else next.add(g); return next; });

  const dayCells = (l: Line, d: ReviewDay) => {
    const { row } = l, unit = row.unit;
    const orders = ((row.orderLines || []) as any[]).filter((o) => o.day === d.day);
    const short = d.state === 'trecut' && (d.received || 0) < d.ordered - 0.5;
    const off = d.state === 'trecut' && d.actual != null && Math.abs(d.actual - d.estimated) > 0.5
      && Math.abs(d.actual - d.estimated) >= d.estimated * pct / 100 ? (d.actual > d.estimated ? 'plus' : 'minus') : null;
    const loose = d.unexplained != null && Math.abs(d.unexplained) >= Math.max(10, Math.abs(d.opening || 0) * 0.05);
    return (
      <React.Fragment key={d.day}>
        <td className={cell} title={d.opening == null ? 'Stocul de dimineață al acestei zile nu a fost păstrat' : 'Stocul din dimineața zilei'}>{fmt(d.opening)}</td>
        <td className={cell}>
          {orders.length ? (
            <Popover>
              <PopoverTrigger asChild><button type="button" className="text-primary hover:underline tabular-nums" aria-label={`Comenzi ${row.name} ${d.day}`}>{fmt(d.ordered)}</button></PopoverTrigger>
              <PopoverContent className="w-72 max-w-[calc(100vw-2rem)] text-xs space-y-1">
                <div className="font-semibold">Comandat pentru {dLabel(d.day)} — {row.name}</div>
                {orders.map((o) => (
                  <div key={o.id} className="flex justify-between gap-3"><span>{o.supplier}{o.orderDate ? <span className="text-muted-foreground"> · comandat {format(at(o.orderDate), 'dd.MM')}</span> : null}</span>
                    <span className="tabular-nums whitespace-nowrap">{fmt(o.qty)} {unit}</span></div>
                ))}
                {d.launched != null && <div className="border-t pt-1 text-muted-foreground">La lansare: sugerat {d.suggested == null ? 'nimic (adăugat de tine)' : `${fmt(d.suggested)} ${unit}`}, comandat {fmt(d.launched)} {unit}.</div>}
              </PopoverContent>
            </Popover>
          ) : fmt(d.ordered)}
          {d.suggested != null && <span className="block text-[10px] text-muted-foreground whitespace-nowrap">sugerat {fmt(d.suggested)}</span>}
        </td>
        <td className={cn(cell, short && 'text-destructive font-medium')} title={short ? `Cu ${fmt(d.ordered - (d.received || 0))} ${unit} mai puțin decât s-a comandat pentru această zi` : undefined}>{fmt(d.received)}</td>
        <td className={cn(cell, 'text-muted-foreground')}>{fmt(d.estimated)}</td>
        <td className={cn(cell, off === 'plus' && 'text-destructive font-medium', off === 'minus' && 'text-amber-600 dark:text-amber-400 font-medium')}
          title={off ? `${signed(d.actual! - d.estimated)} ${unit} față de estimare` : d.state === 'azi' ? 'Consumul înregistrat până acum azi' : undefined}>{fmt(d.actual)}</td>
        <td className={cn(cell, 'border-r')} title={d.closing == null ? 'Stocul din dimineața următoare nu există încă sau nu a fost păstrat' : 'Stocul din dimineața următoare'}>
          {fmt(d.closing)}
          {loose && <button type="button" className="block text-[10px] text-destructive whitespace-nowrap underline decoration-dotted hover:decoration-solid" aria-label={`Mișcări ${row.name} ${d.day}`} title="Vezi recepțiile, transferurile și corecțiile din această zi" onClick={() => setStockDay({ name: row.name, productId: row.productId, unit, review: d, returned: row.returned?.[d.day] || 0, outbound: row.outbound?.[d.day] || 0 })}>{signed(d.unexplained!)} neexplicat</button>}
        </td>
      </React.Fragment>
    );
  };

  return (
    <div className="space-y-4">
      <StockDayDetailDialog selected={stockDay} inventoryType={inventoryType} onClose={() => setStockDay(null)} />
      <div className="hidden" aria-hidden><HiddenForecast key={loadKey} inventoryType={inventoryType} onRows={onRows} historyFrom={historyStartFor(monday)} /></div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-3xl">
          <h2 className="text-lg font-semibold">Verificare comenzi — ce s-a întâmplat de fapt</h2>
          <p className="text-sm text-muted-foreground">
            Aceeași listă ca în proiecția zi cu zi, dar pentru o săptămână trecută: cât ai comandat, cât a venit, cât se estima că se consumă și cât s-a consumat, cu stocul real din fiecare dimineață.
          </p>
        </div>
        <div className="space-y-1">
          <span className="text-xs font-medium block">De la ce abatere marchez</span>
          <div className="flex gap-1">
            {SURPLUS_CHOICES.map((v) => <Button key={v} size="sm" variant={pct === v ? 'default' : 'outline'} aria-pressed={pct === v} onClick={() => setPct(v)}>{v}%</Button>)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Săptămâna dinainte" disabled={monday <= oldest} onClick={() => setWeek(addDays(monday, -7))}><ChevronLeft className="h-4 w-4" /></Button>
        <div className="min-w-[190px] text-center text-sm font-semibold" aria-live="polite">
          {format(at(monday), 'd MMM', { locale: ro })} – {format(at(days[6]), 'd MMM yyyy', { locale: ro })}
          <span className="block text-xs font-normal text-muted-foreground">{monday === thisWeek ? `săptămâna aceasta · ${closedDays} din 7 zile încheiate` : monday === addDays(thisWeek, -7) ? 'săptămâna trecută' : 'săptămână încheiată'}</span>
        </div>
        <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Săptămâna următoare" disabled={monday >= thisWeek} onClick={() => setWeek(addDays(monday, 7))}><ChevronRight className="h-4 w-4" /></Button>
        <Button size="sm" variant={monday === addDays(thisWeek, -7) ? 'default' : 'outline'} onClick={() => setWeek(addDays(thisWeek, -7))}>Săptămâna trecută</Button>
        <Button size="sm" variant={monday === thisWeek ? 'default' : 'outline'} onClick={() => setWeek(thisWeek)}>Săptămâna aceasta</Button>
        <label className="flex items-center gap-2 text-xs font-medium">Altă săptămână
          <Input type="date" className="h-9 w-[150px]" value={monday} min={oldest} max={today} onChange={(e) => e.target.value && setWeek(e.target.value)} />
        </label>
        <div className="relative ml-auto">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="h-9 w-[200px] pl-8" placeholder="Caută produs" aria-label="Caută produs" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Button size="sm" variant={only ? 'outline' : 'default'} aria-pressed={!only} onClick={() => setOnly(null)}>Toate produsele ({lines.length})</Button>
        {(Object.keys(FLAGS) as WeekFlag[]).map((f) => (
          <Button key={f} size="sm" variant={only === f ? 'default' : 'outline'} aria-pressed={only === f} disabled={!counts[f] && only !== f} onClick={() => setOnly(only === f ? null : f)}>
            {FLAGS[f].label} ({counts[f]})
          </Button>
        ))}
        <span className="ml-auto flex items-center gap-2 text-muted-foreground">
          {rows ? `Date citite la ${loaded?.at}` : null}
          <Button size="sm" variant="outline" className="h-7" disabled={!rows} onClick={() => setTick((t) => t + 1)}><RefreshCw className="mr-1 h-3.5 w-3.5" /> Reîncarcă</Button>
        </span>
      </div>

      {noMorningStock && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">
          Pentru această săptămână nu s-a păstrat stocul de dimineață, deci coloanele de stoc rămân goale. Comenzile, recepțiile și consumul sunt cele reale.
        </p>
      )}
      {decisions.isError && <p className="text-xs text-destructive">Cantitățile sugerate la lansarea comenzilor nu au putut fi citite: {(decisions.error as Error)?.message}</p>}

      {!rows ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Se citesc stocurile, recepțiile și consumul săptămânii{monday < addDays(thisWeek, -28) ? ' (săptămânile mai vechi durează mai mult)' : ''}…</p>
      ) : !shown.length ? (
        <p className="text-sm text-muted-foreground">{lines.length ? 'Niciun produs nu se potrivește cu filtrul ales.' : 'În această săptămână nu există stoc, comenzi, recepții sau consum.'}</p>
      ) : groups.map((g) => {
        const closed = collapsed.has(g.group);
        return (
          <div key={g.group} className="border rounded-lg overflow-hidden">
            <button type="button" aria-expanded={!closed} onClick={() => toggle(g.group)} className="flex items-center gap-2 px-3 py-2 bg-muted/50 border-b w-full text-left hover:bg-muted/70 transition-colors">
              {closed ? <ChevronRight className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
              <span className="font-semibold text-sm">{g.group}</span>
              <Badge variant="secondary" className="text-[10px]">{g.items.length} produse</Badge>
            </button>
            {!closed && (
              <div className="overflow-auto max-h-[70vh]">
                <table className="text-xs border-collapse">
                  <thead>
                    <tr>
                      <th rowSpan={2} className="sticky top-0 left-0 z-30 bg-background border-b border-r px-2 text-left min-w-[190px]">Produs</th>
                      <th rowSpan={2} className="sticky top-0 left-[190px] z-30 bg-background border-b border-r px-2 text-left w-[56px]">U.M.</th>
                      {days.map((d) => (
                        <th key={d} colSpan={6} className={cn('sticky top-0 z-20 bg-background border-b border-r px-2 h-8 text-center whitespace-nowrap font-semibold', d >= today && 'text-muted-foreground')}>
                          {dLabel(d)}{d === today ? ' · azi, în curs' : d > today ? ' · încă nu a trecut' : ''}
                        </th>
                      ))}
                      <th colSpan={6} className="sticky top-0 z-20 bg-muted border-b px-2 h-8 text-center whitespace-nowrap font-semibold">
                        Total săptămână{closedDays < 7 ? ` · doar cele ${closedDays} zile încheiate` : ''}
                      </th>
                    </tr>
                    <tr>
                      {days.map((d) => (
                        <React.Fragment key={d}>
                          <th className={cn(head, 'text-sky-600')}>Stoc înc.</th>
                          <th className={cn(head, 'text-amber-600')}>Comandat</th>
                          <th className={cn(head, 'text-amber-700')}>Recepționat</th>
                          <th className={cn(head, 'text-muted-foreground')}>Consum estimat</th>
                          <th className={cn(head, 'text-rose-600')}>Consum real</th>
                          <th className={cn(head, 'border-r text-emerald-600')}>Stoc final</th>
                        </React.Fragment>
                      ))}
                      <th className={cn(head, 'bg-muted text-primary')}>Sugerat</th>
                      <th className={cn(head, 'bg-muted text-amber-600')}>Comandat</th>
                      <th className={cn(head, 'bg-muted text-amber-700')}>Recepționat</th>
                      <th className={cn(head, 'bg-muted text-muted-foreground')}>Consum estimat</th>
                      <th className={cn(head, 'bg-muted text-rose-600')}>Consum real</th>
                      <th className={cn(head, 'bg-muted')}>Real − estimat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.items.map((l) => {
                      const t = l.review.totals, flagged = t.flags.length > 0, bad = t.flags.includes('receptie-minus') || t.flags.includes('consum-plus');
                      return (
                        <tr key={l.row.key} className={cn('border-b hover:bg-muted/40', bad && 'bg-destructive/5')}>
                          <td className={cn('sticky left-0 z-10 bg-background border-r p-2 font-medium min-w-[190px] align-top', flagged && (bad ? 'border-l-4 border-l-destructive' : 'border-l-4 border-l-amber-500'))}>
                            {l.row.name}
                            {l.row.code ? <span className="block text-[10px] font-normal font-mono text-muted-foreground">Cod: {l.row.code}</span> : null}
                            {t.flags.map((f) => <span key={f} className={cn('block text-[10px] font-normal', FLAGS[f].tone)}>{FLAGS[f].label}</span>)}
                          </td>
                          <td className="sticky left-[190px] z-10 bg-background border-r p-2 text-muted-foreground uppercase align-top">{l.row.unit}</td>
                          {l.review.days.map((d) => dayCells(l, d))}
                          <td className={cn(cell, 'bg-muted/40 text-primary')}>{fmt(t.suggested)}</td>
                          <td className={cn(cell, 'bg-muted/40')}>{fmt(t.ordered)}</td>
                          <td className={cn(cell, 'bg-muted/40', t.flags.includes('receptie-minus') && 'text-destructive font-medium', t.flags.includes('receptie-plus') && 'text-amber-600 dark:text-amber-400 font-medium')}>
                            {fmt(t.received)}
                            {Math.abs(t.receiptDiff) > 0.5 && <span className="block text-[10px] font-normal whitespace-nowrap">{signed(t.receiptDiff)} față de comandă</span>}
                          </td>
                          <td className={cn(cell, 'bg-muted/40 text-muted-foreground')}>{fmt(t.estimated)}</td>
                          <td className={cn(cell, 'bg-muted/40')}>{fmt(t.actual)}</td>
                          <td className={cn(cell, 'bg-muted/40 font-medium whitespace-nowrap', t.flags.includes('consum-plus') && 'text-destructive', t.flags.includes('consum-minus') && 'text-amber-600 dark:text-amber-400')}>
                            {t.closedDays ? signed(t.consumptionDiff) : '—'}
                            {t.consumptionPct != null && t.closedDays > 0 && <span className="block text-[10px] font-normal">{signed(Math.round(t.consumptionPct))}%</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}

      <div className="flex gap-2 rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground max-w-5xl">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p><b className="text-foreground">Stoc înc.</b> și <b className="text-foreground">Stoc final</b> sunt stocurile reale din dimineața zilei și din dimineața următoare. <b className="text-foreground">Comandat</b> = comenzile către furnizori cu livrare în ziua aceea (apasă pe cifră pentru furnizori); <b className="text-foreground">Recepționat</b> = ce a intrat de fapt.</p>
          <p><b className="text-foreground">Consum estimat</b> = media pe aceeași zi a săptămânii din cele 4 săptămâni de dinaintea acestei săptămâni, adică ce arăta proiecția luni dimineață. <b className="text-foreground">Consum real</b> = ce a plecat din depozit spre producție și picking.</p>
          <p><b className="text-foreground">Sugerat</b> apare doar la comenzile lansate după ce aplicația a început să rețină sugestia din ziua lansării; la cele mai vechi rămâne „—”. Roșu = a venit mai puțin decât s-a comandat sau s-a consumat mai mult decât se estima; galben = invers. Marchez de la o abatere de {pct}%.</p>
        </div>
      </div>
    </div>
  );
}
