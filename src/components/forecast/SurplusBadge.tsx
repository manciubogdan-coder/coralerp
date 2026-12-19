import { format } from 'date-fns';
import { AlertTriangle } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { SurplusAlert } from '@/lib/achizitii/orderCheck';

const fmt = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString('ro-RO', { maximumFractionDigits: 1 });
const dm = (day: string) => format(new Date(`${day}T12:00:00`), 'dd.MM');

/** How the surplus of one order still on its way was worked out. */
export function SurplusExplanation({ alert: a }: { alert: SurplusAlert }) {
  const line = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-3 ${strong ? 'font-semibold border-t pt-1' : ''}`}><span>{label}</span><span className="tabular-nums whitespace-nowrap">{value}</span></div>
  );
  return (
    <div className="space-y-1 text-xs">
      <div className="font-semibold">{a.name} — sosire {dm(a.day)}</div>
      <p className="text-muted-foreground">Consumul de acum este mai mic decât cel pentru care s-a comandat. Dacă nu se schimbă nimic, o parte din marfă rămâne pe stoc.</p>
      {line('Stoc la sosire', `${fmt(a.stockAtArrival)} ${a.unit}`)}
      {line('Comandat', `+${fmt(a.ordered)} ${a.unit}`)}
      {line(`Consum estimat ${dm(a.day)} – ${dm(a.coverTo)}`, `−${fmt(a.consumption)} ${a.unit}`)}
      {line('De păstrat până la următoarea livrare', `−${fmt(a.keep)} ${a.unit}`)}
      {line('Din comandă este nevoie de', `${fmt(a.needed)} ${a.unit}`, true)}
      {line('În plus', `${fmt(a.surplus)} ${a.unit} (${Math.round(a.pct)}% din comandă)`, true)}
    </div>
  );
}

/** Small warning under the ordered quantity of a day/week in the projection. */
export default function SurplusBadge({ alerts }: { alerts: SurplusAlert[] }) {
  if (!alerts.length) return null;
  const total = alerts.reduce((s, a) => s + a.surplus, 0);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="flex items-center justify-end gap-0.5 w-full text-[10px] font-semibold text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap"
          aria-label={`Comandă prea mare ${alerts[0].name}: ${fmt(total)} ${alerts[0].unit} în plus`}>
          <AlertTriangle className="h-3 w-3" /> +{fmt(total)} în plus
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto space-y-3">
        {alerts.map((a) => <SurplusExplanation key={a.day} alert={a} />)}
        <p className="text-[11px] text-muted-foreground">Poți micșora comanda apăsând pe cantitatea comandată, apoi „Editează”.</p>
      </PopoverContent>
    </Popover>
  );
}
