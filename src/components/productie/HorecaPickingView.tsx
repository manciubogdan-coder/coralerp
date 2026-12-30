import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ArrowLeft, Package } from 'lucide-react';
import { toast } from 'sonner';
import { useCreatePickingSesiune, usePickingProduse, useUpdatePickingProdus, useFinalizareSesiune, type ComenziDisponibile, type PickingSesiune } from '@/hooks/productie/usePickingSimple';
import { fullPickingUpdates, pickingProductTotals } from '@/lib/productie/pickingGroups';

const fmt = (n: number) => n.toLocaleString('ro-RO', { maximumFractionDigits: 2 });

export default function HorecaPickingView({ name, day, orders = [], sessions = [], operator, finished = false, renderProduct }: {
  name: string; day: string; orders?: ComenziDisponibile[]; sessions?: PickingSesiune[];
  operator: string; finished?: boolean; renderProduct: (row: any) => React.ReactNode;
}) {
  const [opened, setOpened] = useState(false);
  const [createdIds, setCreatedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const started = useRef(new Set<string>());
  const ids = [...new Set([...sessions.map(s => s.id), ...createdIds])];
  const products = usePickingProduse(ids);
  const create = useCreatePickingSesiune();
  const update = useUpdatePickingProdus();
  const finish = useFinalizareSesiune();
  const preview = pickingProductTotals(orders.flatMap(o => o.produse));
  const totals = pickingProductTotals(products.data || []);
  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { await action(); } catch (error) {
      toast.error(`Acțiunea nu s-a terminat: ${error instanceof Error ? error.message : String(error)}. Rândurile salvate rămân vizibile; reia numai ce a rămas.`);
    } finally { lock.current = false; setBusy(false); }
  };
  const start = () => run(async () => {
    for (const order of orders) {
      const key = `${order.magazin}|${order.punct_livrare}|${order.data}`;
      if (started.current.has(key)) continue;
      const session = await create.mutateAsync({ magazin: order.magazin, punct_livrare: order.punct_livrare,
        data_sesiune: order.data, operator_nume: operator,
        produse: order.produse.map(p => ({ sesiune_lucru_id: p.sesiune_lucru_id, produs_id: p.produs_id,
          nume_produs: p.nume_produs, cantitate_comandata: p.cantitate_produsa, unitate_masura: p.unitate_masura })) });
      started.current.add(key);
      setCreatedIds(previous => [...previous, session.id]);
    }
  });
  if (!opened) return <Card>
    <CardHeader><CardTitle className="flex flex-wrap items-center justify-between gap-2">{name}<Badge variant="secondary">{finished ? 'Finalizată' : ids.length ? 'În lucru' : 'De pregătit'}</Badge></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      <p className="text-sm text-muted-foreground">{day.split('-').reverse().join('.')} · {new Set([...orders, ...sessions].map(o => `${o.magazin}|${o.punct_livrare}`)).size} clienți · {ids.length ? totals.length : preview.length} produse</p>
      <Button variant="outline" className="w-full" onClick={() => setOpened(true)}><Package className="mr-2 h-4 w-4" />Deschide comanda {name}</Button>
    </CardContent>
  </Card>;
  return <Card><CardContent className="pt-6 space-y-4">
    <div className="flex flex-wrap items-center gap-3"><Button variant="outline" disabled={busy} onClick={() => setOpened(false)}><ArrowLeft className="mr-2 h-4 w-4" />Comenzi HoReCa</Button><h3 className="text-xl font-semibold">Picking · {name}</h3><Badge variant="outline">{day.split('-').reverse().join('.')}</Badge></div>
    {!finished && orders.length > 0 && <Button disabled={busy || !operator} onClick={start}>{busy ? 'Se salvează…' : ids.length ? 'Pornește produsele rămase' : 'Începe Picking pentru toată comanda'}</Button>}
    {products.isError && <p role="alert" className="text-destructive">Produsele nu s-au putut încărca. Nu finaliza comanda până nu apar toate rândurile.</p>}
    {ids.length > 0 && products.isLoading && <p>Se încarcă produsele…</p>}
    <div className="overflow-x-auto border rounded-md"><Table>
      <TableHeader><TableRow><TableHead>Produs / clienți</TableHead><TableHead className="text-right">Comandat</TableHead><TableHead className="text-right">Numărat</TableHead><TableHead className="text-right">Rămas</TableHead><TableHead>Stare / numărare</TableHead></TableRow></TableHeader>
      <TableBody>{(ids.length ? totals : preview).map(total => <TableRow key={total.key}>
        <TableCell className="min-w-[220px]"><p className="font-semibold">{total.name}</p>{ids.length > 0 && <details className="mt-2"><summary className="cursor-pointer text-xs text-muted-foreground">{total.rows.length} rânduri · Detalii și lipsuri pe clienți</summary><div className="mt-3 space-y-3">{total.rows.map(row => <div key={row.id}>
          <p className="text-sm font-medium mb-1">{sessions.find(s => s.id === row.sesiune_id)?.magazin || orders.find(o => o.produse.some(p => p.sesiune_lucru_id === row.sesiune_lucru_id))?.magazin || 'Client'} · {row.nume_produs}</p>
          {finished ? <p>{fmt(Number(row.cantitate_numarata || 0))} / {fmt(Number(row.cantitate_comandata || 0))} {total.unit}</p> : renderProduct(row)}
        </div>)}</div></details>}</TableCell>
        <TableCell className="text-right whitespace-nowrap">{fmt(total.requested)} {total.unit}</TableCell>
        <TableCell className="text-right whitespace-nowrap">{fmt(total.counted)} {total.unit}</TableCell>
        <TableCell className="text-right whitespace-nowrap">{fmt(Math.max(0, total.requested - total.counted))} {total.unit}</TableCell>
        <TableCell>{!finished && ids.length > 0 ? <Button size="sm" disabled={busy || !total.ready || total.rows.every(r => r.status !== 'asteptare')} onClick={() => run(async () => {
          for (const updates of fullPickingUpdates(total.rows)) await update.mutateAsync(updates);
        })}>{total.rows.some(r => r.status !== 'asteptare') ? 'Numără rândurile rămase' : 'Numără tot produsul'}</Button> : <Badge variant="secondary">{finished ? 'Finalizat' : total.ready ? 'Gata' : 'În producție'}</Badge>}</TableCell>
      </TableRow>)}</TableBody>
    </Table></div>
    {!finished && ids.length > 0 && <><p className="text-sm text-muted-foreground">Numărarea integrală se aplică tuturor clienților acestui produs. Pentru cantități parțiale, deschide detaliile și indică exact clientul cu lipsă.</p>
      <Button disabled={busy || products.isError || products.isFetching || !totals.length || orders.length > 0} onClick={() => run(async () => {
        const pending = (products.data || []).filter(p => p.status === 'asteptare');
        if (pending.length && !window.confirm(`Mai sunt ${pending.length} rânduri nepregătite. Finalizezi comanda ${name} oricum?`)) return;
        for (const id of ids) await finish.mutateAsync(id);
        setCreatedIds([]); setOpened(false);
      })}>Finalizează toată comanda {name}</Button></>}
  </CardContent></Card>;
}