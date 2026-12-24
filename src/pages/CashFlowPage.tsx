import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import BackToHubButton from '@/components/BackToHubButton';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FIRME, dnum, invoiceItems, rateOf, type Firma } from '../../supabase/functions/_shared/cashflowRules';
import { dayRo, useCashflow, useCashflowSave } from '@/lib/cashflow';
import FlowTab from '@/components/cashflow/FlowTab';
import InvoicesTab from '@/components/cashflow/InvoicesTab';
import PlanTab from '@/components/cashflow/PlanTab';
import BankTab from '@/components/cashflow/BankTab';
import StatementsTab from '@/components/cashflow/StatementsTab';
import FixedTab from '@/components/cashflow/FixedTab';
import SettingsTab from '@/components/cashflow/SettingsTab';
import PartnersTab from '@/components/cashflow/PartnersTab';
import HistoryTab from '@/components/cashflow/HistoryTab';
import { InstallmentsPanel, SeniorDataPanel } from '@/components/cashflow/ImportTab';
import { cn } from '@/lib/utils';

// Same order as the screens the team already works with.
const TABS = [['flux', 'Cash flow'], ['facturi', 'Facturi'], ['plan', 'Plan plăți'], ['banca', 'Plăți la bancă'], ['extrase', 'Extrase'], ['fixe', 'Plăți fixe'], ['diverse', 'Plăți diverse'], ['parteneri', 'Parteneri & IBAN'], ['istoric', 'Istoric'], ['setari', 'Import & setări']];
const NEEDS_SENIOR = new Set(['flux', 'facturi', 'plan', 'parteneri']);
// Filters of one tab must not follow the user into another tab or company.
const KEEP = new Set(['firma', 'tab']);

export default function CashFlowPage() {
  const [params, setParams] = useSearchParams();
  const firma = (FIRME.find(f => f.id === params.get('firma'))?.id || 'coral') as Firma;
  const tab = params.get('tab') === 'verificat' ? 'facturi' : TABS.find(t => t[0] === params.get('tab'))?.[0] || 'flux';
  const go = (values: Record<string, string>) => setParams(p => { const next = new URLSearchParams(); p.forEach((v, k) => { if (KEEP.has(k)) next.set(k, v); }); Object.entries(values).forEach(([k, v]) => next.set(k, v)); return next; });
  const open = (t: string, extra: Record<string, string> = {}) => go({ firma, tab: t, ...extra });
  const query = useCashflow(firma), mutation = useCashflowSave(firma), data = query.data;
  const save = (body: any) => mutation.mutate(Array.isArray(body) ? { ops: body } : body, { onSuccess: () => toast.success('Salvat.') });
  const planned = useMemo(() => { if (!data || data.seniorError) return 0; const openKeys = new Set(invoiceItems(data, dnum(data.today)!).filter(i => i.dir === 'out' && !i.paid && i.rem > 0).map(i => i.key)); return Object.keys(data.plan?.main?.items || {}).filter(k => openKeys.has(k)).length; }, [data]);
  const blocked = data?.seniorError && NEEDS_SENIOR.has(tab);
  return <div className="container mx-auto p-3 md:p-6 space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="text-xl font-bold">Cash Flow</h1>
      <Select value={firma} onValueChange={v => go({ firma: v, tab })}>
        <SelectTrigger aria-label="Firmă" className="h-9 w-64"><SelectValue /></SelectTrigger>
        <SelectContent>{FIRME.map(f => <SelectItem key={f.id} value={f.id}>{f.nume}</SelectItem>)}</SelectContent>
      </Select>
      <div className="ml-auto"><BackToHubButton /></div>
    </div>
    <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Secțiuni cash flow">
      {TABS.map(([id, name]) => <button key={id} role="tab" aria-selected={id === tab} onClick={() => open(id)}
        className={cn('rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground', id === tab && 'bg-primary/15 text-primary')}>{name}</button>)}
      <Button variant="outline" size="sm" className="ml-2" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={cn('h-4 w-4 mr-1.5', query.isFetching && 'animate-spin')} />Actualizează din Senior</Button>
    </div>
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {data && <span className="mr-auto">Citit din Senior la {new Date(data.readAt).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' })}{data.seniorError ? '' : ` · ${data.rows.length} documente deschise`}{data.closed ? ` · ${data.closed} plăți marcate au fost închise în Senior` : ''}{data.skipped ? ` · ${data.skipped} rânduri în altă monedă nu sunt incluse` : ''}</span>}
      {data && <Button variant="outline" size="sm" onClick={() => open('plan')}><ClipboardList className="h-4 w-4 mr-1.5" />Plan plăți <span className="ml-1.5 rounded-full bg-muted px-1.5 font-mono">{planned}</span></Button>}
      {data && <span className="font-mono">Azi {dayRo(data.today)} · curs EUR {rateOf(data.setari, 'EUR').toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>}
    </div>
    {query.isPending && <p className="rounded-lg border bg-card p-4">Se citesc facturile deschise din Senior… durează de obicei sub un minut.</p>}
    {query.isError && <div role="alert" className="rounded-lg border bg-card p-4 text-destructive space-y-2"><p>{query.error.message}</p><Button variant="outline" onClick={() => query.refetch()}>Reîncearcă</Button></div>}
    {blocked && <div role="alert" className="rounded-lg border bg-card p-4 space-y-2"><p className="text-destructive">{data!.seniorError}</p><p className="text-sm text-muted-foreground">Fără facturile din Senior, cash flow-ul acestei firme nu poate fi calculat. Plățile fixe, plățile la bancă și setările rămân disponibile.</p></div>}
    {data && !blocked && <>
      {tab === 'flux' && <FlowTab data={data} save={save} saving={mutation.isPending} go={open} />}
      {tab === 'facturi' && <InvoicesTab data={data} save={save} saving={mutation.isPending} />}
      {tab === 'plan' && <PlanTab data={data} save={save} saving={mutation.isPending} />}
      {tab === 'banca' && <BankTab data={data} save={save} saving={mutation.isPending} />}
      {tab === 'extrase' && <StatementsTab firma={firma} today={data.today} />}
      {tab === 'fixe' && <FixedTab key="fixe" data={data} save={save} saving={mutation.isPending} />}
      {tab === 'diverse' && <FixedTab key="diverse" diverse data={data} save={save} saving={mutation.isPending} />}
      {tab === 'parteneri' && <PartnersTab data={data} save={save} saving={mutation.isPending} go={open} />}
      {tab === 'istoric' && <HistoryTab firma={firma} />}
      {tab === 'setari' && <div className="space-y-4">
        <SeniorDataPanel data={data} refresh={() => query.refetch()} refreshing={query.isFetching} />
        <InstallmentsPanel data={data} save={save} saving={mutation.isPending} />
        <div className="rounded-lg border bg-card p-4"><SettingsTab data={data} save={save} saving={mutation.isPending} /></div>
      </div>}
    </>}
  </div>;
}
