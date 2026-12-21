import React, { useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ro } from 'date-fns/locale';
import { AlertTriangle, CheckCircle2, Info, Loader2, Pencil, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { businessDay } from '@/lib/forecastReconciliation';
import { addDays } from '@/lib/achizitii/truckRadar';
import { REVIEW_DAYS, SURPLUS_CHOICES, digestChanges, inputDigest, reviewDecisions, surplusAlerts, type CheckRow, type InputChange, type DecisionReview, type SurplusAlert } from '@/lib/achizitii/orderCheck';
import { loadOrderDecisions, type DecisionInventoryType } from '@/lib/achizitii/orderDecisions';
import { useSurplusPct } from '@/hooks/achizitii/useSurplusPct';
import ClientOrdersForecast from './ClientOrdersForecast';
import EditPurchaseOrderDialog, { type PurchaseOrderSelection } from './EditPurchaseOrderDialog';
import { SurplusExplanation } from './SurplusBadge';
import PurchaseOrdersPopover from './PurchaseOrdersPopover';

const HiddenForecast = React.memo(ClientOrdersForecast);
const fmt = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString('ro-RO', { maximumFractionDigits: 1 });
const signed = (n: number) => `${n > 0 ? '+' : ''}${fmt(n)}`;
const dLabel = (day: string) => format(new Date(`${day}T12:00:00`), 'EEE dd.MM', { locale: ro });
const th = 'sticky top-0 z-10 bg-background border-b px-2 py-2 text-left text-xs font-semibold whitespace-nowrap';
const td = 'px-2 py-2 align-top';

const VERDICT: Record<DecisionReview['verdict'], { label: string; variant: 'destructive' | 'secondary' | 'outline' }> = {
  'prea-mult': { label: 'Prea mult', variant: 'destructive' },
  'prea-putin': { label: 'Prea puțin', variant: 'destructive' },
  bine: { label: 'Comandat bine', variant: 'secondary' },
  'fara-sugestie': { label: 'Fără sugestie', variant: 'outline' },
  necunoscut: { label: 'Nu se mai poate verifica', variant: 'outline' },
};

/** Achiziții → Verificare comenzi: orders on their way that became too large, and past orders against what was suggested. */
export default function OrderCheck({ inventoryType }: { inventoryType: DecisionInventoryType }) {
  const weekly = inventoryType !== 'materii-prime';
  const today = businessDay(new Date().toISOString());
  const [pct, setPct] = useSurplusPct();
  const [rows, setRows] = useState<any[]>([]);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<PurchaseOrderSelection | null>(null);
  const [from, setFrom] = useState(addDays(today, -14));
  const [to, setTo] = useState(addDays(today, 14));
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [readAt, setReadAt] = useState<string | null>(null);
  const [moved, setMoved] = useState<{ since: string; list: InputChange[] } | null>(null);
  // Each read is compared with the previous one of the same day, so a change in figures can be traced to the data that moved.
  const onRows = useCallback((r: any[]) => {
    setRows(r);
    if (!r.length) return;
    const at = new Date().toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
    setReadAt(at);
    const storeKey = `achizitii-verificare-citire:${inventoryType}`;
    const digest = inputDigest(r as CheckRow[], today);
    try {
      const prev = JSON.parse(sessionStorage.getItem(storeKey) || 'null');
      const list = prev?.day === today ? digestChanges(prev.digest, digest) : [];
      if (list.length) setMoved({ since: prev.at, list });
      if (list.length || prev?.day !== today) sessionStorage.setItem(storeKey, JSON.stringify({ day: today, at, digest }));
    } catch { /* storage blocked: the comparison is skipped */ }
  }, [inventoryType, today]);
  const reload = () => { setMoved(null); setRows([]); setTick((t) => t + 1); };

  const alerts = useMemo(() => rows.flatMap((r) => surplusAlerts(r as CheckRow, today, { thresholdPct: pct, weekly }))
    .sort((a, b) => a.day.localeCompare(b.day) || b.surplus - a.surplus), [rows, today, pct, weekly]);
  const validRange = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;
  const decisions = useQuery({
    queryKey: ['order-decisions', inventoryType, from, to], enabled: validRange,
    queryFn: () => loadOrderDecisions(inventoryType, from, to),
  });
  const reviews = useMemo(() => reviewDecisions(decisions.data || [], rows as CheckRow[], today, pct)
    .sort((a, b) => b.decision.delivery_date.localeCompare(a.decision.delivery_date) || a.decision.product_name.localeCompare(b.decision.product_name, 'ro')),
  [decisions.data, rows, today, pct]);
  const shown = onlyIssues ? reviews.filter((v) => v.verdict === 'prea-mult' || v.verdict === 'prea-putin') : reviews;
  const issues = reviews.filter((v) => v.verdict === 'prea-mult' || v.verdict === 'prea-putin').length;

  // Orders still open for that product and arrival day (several suppliers can deliver the same day).
  const ordersFor = (a: SurplusAlert) => ((rows.find((r) => r.key === a.key)?.orderLines || []) as any[])
    .filter((o) => o.day === a.day && ['pending', 'ordered'].includes(o.status));

  return (
    <div className="space-y-6">
      <div className="hidden" aria-hidden><HiddenForecast key={`${inventoryType}-${tick}`} inventoryType={inventoryType} onRows={onRows} /></div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-3xl">
          <h2 className="text-lg font-semibold">Verificare comenzi</h2>
          <p className="text-sm text-muted-foreground">
            Sus vezi comenzile aflate în drum care au devenit prea mari față de consumul de acum, ca să le poți micșora din timp.
            Jos vezi, pentru fiecare comandă lansată, cât ți-a sugerat aplicația în ziua aceea, cât ai comandat și cum a ieșit consumul.
          </p>
        </div>
        <div className="space-y-1">
          <span className="text-xs font-medium block">Prag de alertă (cât din comandă e în plus)</span>
          <div className="flex gap-1">
            {SURPLUS_CHOICES.map((v) => (
              <Button key={v} size="sm" variant={pct === v ? 'default' : 'outline'} aria-pressed={pct === v} onClick={() => setPct(v)}>{v}%</Button>
            ))}
          </div>
        </div>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{readAt ? `Date citite la ${readAt}. Cifrele nu se actualizează singure cât timp fila rămâne deschisă.` : 'Se citesc datele…'}</span>
          <Button size="sm" variant="outline" className="h-7" onClick={reload} disabled={!rows.length}><RefreshCw className="mr-1 h-3.5 w-3.5" /> Reîncarcă</Button>
        </div>
        {rows.length > 0 && !rows.some((r) => r.snapshots?.[today] != null) && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">
            Stocul de început al zilei de azi lipsește, deci cifrele de mai jos pornesc de la stoc zero și nu sunt de încredere. Reîncarcă după ce apare stocul zilei.
          </p>
        )}
        {moved && (
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <p className="flex items-center gap-2 font-medium"><Info className="h-4 w-4" /> Față de citirea de la {moved.since} s-au schimbat datele la {moved.list.length} {moved.list.length === 1 ? 'produs' : 'produse'}</p>
            <ul className="mt-1 max-h-40 overflow-y-auto space-y-0.5 text-xs text-muted-foreground">
              {moved.list.map((m) => (
                <li key={m.key}><span className="font-medium text-foreground">{m.name}:</span>{' '}
                  {m.changes.map((c) => c.from === null && c.to === null ? c.label : `${c.label} ${c.from === null ? 'lipsă' : fmt(c.from)} → ${c.to === null ? 'lipsă' : fmt(c.to)} ${m.unit}`).join('; ')}</li>
              ))}
            </ul>
          </div>
        )}
        <h3 className="font-semibold flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" /> Comenzi în drum care par prea mari
          {rows.length > 0 && <Badge variant={alerts.length ? 'destructive' : 'secondary'}>{alerts.length}</Badge>}
        </h3>
        {!rows.length ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Se calculează proiecția de stoc…</p>
        ) : !alerts.length ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Nicio comandă în drum nu are peste {pct}% marfă în plus față de consumul de acum.</p>
        ) : (
          <div className="overflow-auto max-h-[60vh] border rounded-lg text-sm">
            <table className="w-full border-collapse">
              <thead><tr>
                <th className={th}>Produs</th><th className={th}>Sosește</th><th className={`${th} text-right`}>Comandat</th>
                <th className={`${th} text-right`}>Stoc la sosire</th><th className={`${th} text-right`}>Consum până la următoarea livrare</th>
                <th className={`${th} text-right`}>Necesar din comandă</th><th className={`${th} text-right`}>În plus</th><th className={th} />
              </tr></thead>
              <tbody>
                {alerts.map((a) => (
                  <tr key={`${a.key}-${a.day}`} className="border-b hover:bg-muted/40">
                    <td className={`${td} font-medium`}>{a.name}<span className="block text-xs font-normal text-muted-foreground">{a.group}</span></td>
                    <td className={`${td} whitespace-nowrap`}>{dLabel(a.day)}</td>
                    <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{fmt(a.ordered)} {a.unit}</td>
                    <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{fmt(a.stockAtArrival)} {a.unit}</td>
                    <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{fmt(a.consumption)} {a.unit}<span className="block text-xs text-muted-foreground">până pe {dLabel(a.coverTo)}</span></td>
                    <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{fmt(a.needed)} {a.unit}</td>
                    <td className={`${td} text-right tabular-nums whitespace-nowrap font-semibold text-amber-600 dark:text-amber-400`}>
                      <Popover>
                        <PopoverTrigger asChild><button type="button" className="hover:underline" aria-label={`Cum s-a calculat surplusul ${a.name} ${a.day}`}>+{fmt(a.surplus)} {a.unit} ({Math.round(a.pct)}%)</button></PopoverTrigger>
                        <PopoverContent className="w-80 max-w-[calc(100vw-2rem)]"><SurplusExplanation alert={a} /></PopoverContent>
                      </Popover>
                    </td>
                    <td className={`${td} text-right`}>
                      {(() => {
                        const orders = ordersFor(a);
                        if (orders.length === 1) return <Button size="sm" variant="outline" onClick={() => setEditing({ id: orders[0].id, name: a.name, unit: a.unit })}><Pencil className="mr-1 h-3.5 w-3.5" /> Modifică comanda</Button>;
                        if (!orders.length) return null;
                        return <span className="text-xs whitespace-nowrap">{orders.length} comenzi: <PurchaseOrdersPopover name={a.name} unit={a.unit} quantity={a.ordered} orders={orders} label={`Comenzi ${a.name} ${a.day}`} onEdit={setEditing} /></span>;
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="font-semibold">Ce am comandat față de ce mi s-a sugerat {reviews.length > 0 && <Badge variant="secondary" className="ml-1">{reviews.length}</Badge>}</h3>
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-1 text-xs font-medium">Livrare de la
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-[150px]" />
            </label>
            <label className="space-y-1 text-xs font-medium">până la
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-[150px]" />
            </label>
            <Button size="sm" variant={onlyIssues ? 'default' : 'outline'} aria-pressed={onlyIssues} onClick={() => setOnlyIssues((v) => !v)}>Doar cu probleme ({issues})</Button>
          </div>
        </div>
        {!validRange ? <p className="text-sm text-destructive">Alege o perioadă validă.</p>
          : decisions.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Se încarcă comenzile…</p>
          : decisions.isError ? <p className="text-sm text-destructive">Comenzile nu au putut fi citite: {(decisions.error as Error)?.message}</p>
          : !shown.length ? (
            <p className="text-sm text-muted-foreground">
              {reviews.length ? 'Nicio comandă cu probleme în perioada aleasă.' : 'Nicio comandă reținută în perioada aleasă. Aici apar comenzile lansate de acum înainte; pentru cele mai vechi sugestia din ziua comenzii nu a fost păstrată.'}
            </p>
          ) : (
            <div className="overflow-auto max-h-[65vh] border rounded-lg text-sm">
              <table className="w-full border-collapse">
                <thead><tr>
                  <th className={th}>Comandat în</th><th className={th}>Livrare</th><th className={th}>Produs</th>
                  <th className={`${th} text-right`}>Stoc atunci</th><th className={`${th} text-right`}>Sugerat</th><th className={`${th} text-right`}>Comandat</th>
                  <th className={`${th} text-right`}>Față de sugestie</th><th className={`${th} text-right`}>Comandat acum</th>
                  <th className={`${th} text-right`}>Consum estimat atunci</th><th className={`${th} text-right`}>Consum real</th><th className={th}>Rezultat</th>
                </tr></thead>
                <tbody>
                  {shown.map((v) => {
                    const d = v.decision; const diff = d.suggested_qty == null ? null : Number(d.ordered_qty) - Number(d.suggested_qty);
                    return (
                      <tr key={d.id} className="border-b hover:bg-muted/40">
                        <td className={`${td} whitespace-nowrap`}>{dLabel(d.order_day)}<span className="block text-xs text-muted-foreground">{d.source === 'camion' ? 'din camion' : 'din forecast'}</span></td>
                        <td className={`${td} whitespace-nowrap`}>{dLabel(d.delivery_date)}</td>
                        <td className={`${td} font-medium`}>{d.product_name}<span className="block text-xs font-normal text-muted-foreground">{d.supplier_name || '—'}</span></td>
                        <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{fmt(d.stock_now)}</td>
                        <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{fmt(d.suggested_qty)}</td>
                        <td className={`${td} text-right tabular-nums whitespace-nowrap font-medium`}>{fmt(d.ordered_qty)} {d.unit}</td>
                        <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{diff == null ? '—' : signed(diff)}</td>
                        <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{fmt(v.orderedNow)}</td>
                        <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{fmt(v.expected)}</td>
                        <td className={`${td} text-right tabular-nums whitespace-nowrap`}>
                          {fmt(v.actual)}
                          {v.shiftPct != null && <span className="block text-xs text-muted-foreground">{signed(Math.round(v.shiftPct))}% {v.closed ? '' : '· în curs'}</span>}
                        </td>
                        <td className={td}>
                          <Badge variant={VERDICT[v.verdict].variant}>{VERDICT[v.verdict].label}{v.balance != null && v.verdict !== 'bine' ? ` ${signed(v.balance)} ${d.unit}` : ''}</Badge>
                          {v.neededNow != null && <span className="block text-xs text-muted-foreground mt-1">ar fi trebuit {fmt(v.neededNow)} {d.unit}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        <p className="text-xs text-muted-foreground max-w-4xl">
          „Sugerat” și „Stoc atunci” sunt cele din clipa în care ai lansat comanda. „Consum real” adună consumul din zilele pentru care era gândită marfa
          (zilele trecute sunt reale, cele rămase sunt estimarea de azi). „Ar fi trebuit” = sugestia de atunci, corectată cu diferența dintre consumul real și cel estimat.
          Rezultatul apare ca „Prea mult” sau „Prea puțin” de la o abatere de {pct}%. Se pot verifica doar comenzile din ultimele {REVIEW_DAYS} zile.
        </p>
      </section>

      <EditPurchaseOrderDialog selection={editing} inventoryType={inventoryType} onClose={() => setEditing(null)} onSaved={() => setTick((t) => t + 1)} />
    </div>
  );
}
