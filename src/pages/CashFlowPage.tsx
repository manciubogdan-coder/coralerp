import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import BackToHubButton from '@/components/BackToHubButton';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FIRME, dnum, reconList, type Firma } from '../../supabase/functions/_shared/cashflowRules';
import { useCashflow, useCashflowSave } from '@/lib/cashflow';
import FlowTab from '@/components/cashflow/FlowTab';
import InvoicesTab from '@/components/cashflow/InvoicesTab';
import ReconTab from '@/components/cashflow/ReconTab';
import FixedTab from '@/components/cashflow/FixedTab';
import SettingsTab from '@/components/cashflow/SettingsTab';

const TABS = [['flux', 'Cash flow'], ['facturi', 'Facturi'], ['verificat', 'De verificat cu Senior'], ['fixe', 'Plăți fixe'], ['setari', 'Setări']];
// Filters of one tab must not follow the user into another tab or company.
const KEEP = new Set(['firma', 'tab']);

export default function CashFlowPage() {
  const [params, setParams] = useSearchParams();
  const firma = (FIRME.find(f => f.id === params.get('firma'))?.id || 'coral') as Firma;
  const tab = TABS.find(t => t[0] === params.get('tab'))?.[0] || 'flux';
  const go = (values: Record<string, string>) => setParams(p => { const next = new URLSearchParams(); p.forEach((v, k) => { if (KEEP.has(k)) next.set(k, v); }); Object.entries(values).forEach(([k, v]) => next.set(k, v)); return next; });
  const query = useCashflow(firma), mutation = useCashflowSave(firma), data = query.data;
  const save = (body: any) => mutation.mutate(Array.isArray(body) ? { ops: body } : body, { onSuccess: () => toast.success('Salvat.') });
  const toCheck = data && !data.seniorError ? reconList(data, dnum(data.today)!).length : 0;
  const needsSenior = tab === 'flux' || tab === 'facturi' || tab === 'verificat';
  return <div className="container mx-auto p-3 md:p-6 space-y-5">
    <div className="flex flex-wrap justify-between gap-3">
      <div><h1 className="text-2xl font-bold">Cash flow</h1><p className="text-muted-foreground">Ce intră și ce iese din bani, săptămână cu săptămână. Facturile se citesc direct din Senior.</p></div>
      <BackToHubButton />
    </div>
    <Card className="p-4 flex flex-wrap items-center gap-3">
      <div className="flex gap-2" role="group" aria-label="Firmă">{FIRME.map(f => <Button key={f.id} variant={f.id === firma ? 'default' : 'outline'} onClick={() => go({ firma: f.id, tab })}>{f.nume}</Button>)}</div>
      <Button variant="outline" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={`h-4 w-4 mr-2 ${query.isFetching ? 'animate-spin' : ''}`} />Actualizează din Senior</Button>
      {data && <span className="text-sm text-muted-foreground">Citit din Senior la {new Date(data.readAt).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' })} · {data.rows.length} documente deschise{data.closed ? ` · ${data.closed} marcaje șterse, facturile fiind închise în Senior` : ''}{data.skipped ? ` · ${data.skipped} rânduri în altă monedă nu sunt incluse` : ''}</span>}
    </Card>
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Secțiuni cash flow">{TABS.map(([id, name]) => <Button key={id} role="tab" aria-selected={id === tab} variant={id === tab ? 'default' : 'outline'} onClick={() => go({ firma, tab: id })}>{name}{id === 'verificat' && toCheck > 0 ? ` · ${toCheck}` : ''}</Button>)}</div>
    <Card className="p-4">
      {query.isPending && <p>Se citesc facturile deschise din Senior… durează de obicei sub un minut.</p>}
      {query.isError && <div role="alert" className="text-destructive space-y-2"><p>{query.error.message}</p><Button variant="outline" onClick={() => query.refetch()}>Reîncearcă</Button></div>}
      {data && data.seniorError && needsSenior && <div role="alert" className="space-y-2"><p className="text-destructive">{data.seniorError}</p><p className="text-sm text-muted-foreground">Fără facturile din Senior, cash flow-ul acestei firme nu poate fi calculat. Plățile fixe și setările rămân disponibile.</p></div>}
      {data && !(data.seniorError && needsSenior) && <>
        {tab === 'flux' && <FlowTab data={data} />}
        {tab === 'facturi' && <InvoicesTab data={data} save={save} saving={mutation.isPending} />}
        {tab === 'verificat' && <ReconTab data={data} save={save} saving={mutation.isPending} />}
        {tab === 'fixe' && <FixedTab data={data} save={save} saving={mutation.isPending} />}
        {tab === 'setari' && <SettingsTab data={data} save={save} saving={mutation.isPending} />}
      </>}
    </Card>
  </div>;
}
