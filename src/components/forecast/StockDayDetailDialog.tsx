import { useQuery } from '@tanstack/react-query';
import { formatInTimeZone } from 'date-fns-tz';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { businessDay, dayBounds } from '@/lib/forecastReconciliation';
import { matchesStockProduct, receiptMovement, transferMovement, historyMovement, type StockMovement } from '@/lib/achizitii/stockMovementDetail';
import type { DecisionInventoryType } from '@/lib/achizitii/orderDecisions';
import type { ReviewDay } from '@/lib/achizitii/weekReview';

export interface StockDaySelection { name: string; productId?: string; unit: string; review: ReviewDay; returned: number; outbound: number }
const fmt = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString('ro-RO', { maximumFractionDigits: 1 });
const signed = (n: number | null) => n == null ? '—' : `${n > 0 ? '+' : ''}${fmt(n)}`;
const when = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s} · oră nepăstrată` : formatInTimeZone(s, 'Europe/Bucharest', 'dd.MM.yyyy HH:mm');
// Counted pagination also handles a Data API cap smaller than our requested page.
async function all(build: () => any): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    const { data, error, count } = await build().range(rows.length, rows.length + 999);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
    if (count != null && rows.length >= count) return rows;
  }
}
export async function loadStockDay(type: DecisionInventoryType, selected: StockDaySelection) {
  const prefix = type === 'materii-prime' ? '' : `${type}_`;
  const day = selected.review.day, bounds = dayBounds(day);
  const [receipts, headers, history] = await Promise.all([
    all(() => supabase.from(`${prefix}reception_records`).select('*', { count: 'exact' }).gte('receipt_date', bounds.start).lte('receipt_date', bounds.end).order('id')),
    all(() => supabase.from(`${prefix}stock_transfers`).select('*', { count: 'exact' }).gte('transfer_date', type === 'etichete' ? bounds.start : day).lte('transfer_date', type === 'etichete' ? bounds.end : `${day}T23:59:59.999`).order('id')),
    all(() => supabase.from(`${prefix}inventory_history`).select('*', { count: 'exact' }).gte('operation_date', type === 'etichete' ? bounds.start : day).lte('operation_date', type === 'etichete' ? bounds.end : `${day}T23:59:59.999`).order('id')),
  ]);
  const items: any[] = [];
  for (let i = 0; i < headers.length; i += 50) {
    items.push(...await all(() => supabase.from(`${prefix}stock_transfer_items`).select('*', { count: 'exact' }).in('transfer_id', headers.slice(i, i + 50).map(h => h.id)).order('id')));
  }
  const ids = [...new Set(items.map(i => i.inventory_item_id).filter(Boolean))];
  const inventory = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 50) {
    (await all(() => supabase.from(`${prefix}inventory`).select('*', { count: 'exact' }).in('id', ids.slice(i, i + 50)).order('id'))).forEach(r => inventory.set(r.id, r));
  }
  const hMap = new Map(headers.map(h => [h.id, h]));
  const movements: StockMovement[] = receipts.filter(r => businessDay(r.receipt_date) === day && matchesStockProduct(r, selected)).map(receiptMovement);
  items.forEach(t => {
    const inv = inventory.get(t.inventory_item_id), h = hMap.get(t.transfer_id);
    if (inv && h && businessDay(h.transfer_date) === day && matchesStockProduct(inv, selected)) movements.push(transferMovement(t, h, inv));
  });
  const journal = history.filter(h => businessDay(h.operation_date) === day && matchesStockProduct(h, selected)).map(historyMovement);
  const sort = (a: StockMovement, b: StockMovement) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
  return { movements: movements.sort(sort), journal: journal.sort(sort), missingLots: items.filter(t => !inventory.has(t.inventory_item_id)).length };
}

function MovementTable({ rows, label }: { rows: StockMovement[]; label: string }) {
  return <section className="space-y-2"><h3 className="font-semibold text-sm">{label} ({rows.length})</h3>
    {!rows.length ? <p className="text-sm text-muted-foreground">Nicio înregistrare pentru acest produs în ziua aleasă.</p> : <div className="overflow-x-auto border rounded-md"><table className="w-full text-xs"><thead className="bg-muted"><tr>
      {['Data / ora', 'Operațiune', 'Document / lot', 'Cantitate', 'Efect stoc', 'Înainte → după', 'Observații'].map(h => <th key={h} className="p-2 text-left whitespace-nowrap">{h}</th>)}
    </tr></thead><tbody>{rows.map(r => <tr key={r.id} className="border-t align-top"><td className="p-2 whitespace-nowrap">{when(r.date)}</td><td className="p-2">{r.kind}</td><td className="p-2 break-all">{r.document}<span className="block text-muted-foreground">Lot: {r.lot}</span></td><td className="p-2 whitespace-nowrap tabular-nums">{fmt(r.quantity)} {r.unit}</td><td className="p-2 whitespace-nowrap tabular-nums">{signed(r.effect)} {r.unit}</td><td className="p-2 whitespace-nowrap tabular-nums">{r.before != null || r.after != null ? `${fmt(r.before)} → ${fmt(r.after)}` : '—'}</td><td className="p-2 min-w-[150px] whitespace-pre-wrap">{r.notes || '—'}</td></tr>)}</tbody></table></div>}
  </section>;
}
export default function StockDayDetailDialog({ selected, inventoryType, onClose }: { selected: StockDaySelection | null; inventoryType: DecisionInventoryType; onClose: () => void }) {
  const query = useQuery({ queryKey: ['stock-day-detail', inventoryType, selected?.productId, selected?.name, selected?.review.day], queryFn: () => loadStockDay(inventoryType, selected!), enabled: !!selected, staleTime: 0 });
  const d = selected?.review;
  const expected = d?.opening == null ? null : d.opening + (d.received || 0) + selected!.returned - d.stockOutbound;
  return <Dialog open={!!selected} onOpenChange={open => !open && onClose()}><DialogContent className="max-w-6xl max-h-[90vh] flex flex-col overflow-hidden"><DialogHeader>
    <DialogTitle>Mișcări de stoc — {selected?.name}</DialogTitle>
    <DialogDescription>{d?.day} · {selected?.unit}. Diferența este scriptică, nu o pierdere fizică dovedită.</DialogDescription>
  </DialogHeader><div className="overflow-y-auto space-y-5 pr-1">
    {selected && <div className="rounded-lg border p-3 text-sm space-y-2"><p>Stoc început <b>{fmt(d!.opening)}</b> + recepții <b>{fmt(d!.received)}</b> + retururi <b>{fmt(selected.returned)}</b> − ieșiri inițiale din jurnal <b>{fmt(d!.stockOutbound)}</b> = <b>{fmt(expected)} {selected.unit}</b> calculat.</p><p>Stoc salvat în dimineața următoare: <b>{fmt(d!.closing)} {selected.unit}</b>. Diferență: <b>{signed(d!.unexplained)} {selected.unit}</b>.</p></div>}
    <p className="text-xs text-muted-foreground">Bonurile includ toate destinațiile, inclusiv distrugerea. După retur, bonul arată cantitatea rămasă; bilanțul folosește ieșirea inițială din jurnal și adaugă returul o singură dată. Jurnalul este separat: poate descrie aceleași recepții și transferuri, deci nu îl adunăm încă o dată. O setare de stoc arată efectul doar dacă există cantitatea anterioară.</p>
    {query.isPending && <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Se citesc documentele și jurnalul…</p>}
    {query.isError && <div role="alert" className="text-destructive text-sm">Nu s-au putut citi toate mișcările. Nu putem confirma cauza diferenței.<Button variant="outline" size="sm" className="ml-2" onClick={() => query.refetch()}>Reîncearcă</Button></div>}
    {query.data && !query.isError && <><MovementTable rows={query.data.movements} label="Recepții și bonuri de transfer" /><MovementTable rows={query.data.journal} label="Jurnal și corecții de stoc" />{query.data.missingLots > 0 && <p role="alert" className="text-sm text-destructive">Unele loturi din transferurile zilei nu au putut fi citite. Lista acestui produs poate fi incompletă.</p>}</>}
    <p className="text-xs text-muted-foreground">Comparația folosește stocurile automate de dimineață și mișcările pe zi calendaristică. Ora înregistrării sau o corecție poate produce diferențe; simpla prezență a unui bon ori a unei corecții nu dovedește singură cauza. Aici doar consulți datele, nu modifici stocul.</p>
  </div></DialogContent></Dialog>;
}
