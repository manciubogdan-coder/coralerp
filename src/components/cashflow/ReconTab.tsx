import React, { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { dnum, reconList, RECON_DEFAULT } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, type SaveOp, dayRo, money, UNMARK } from '@/lib/cashflow';

const TONE: Record<string, string> = { verde: 'border-primary text-primary', galben: 'border-amber-500 text-amber-600 dark:text-amber-400', rosu: 'border-destructive text-destructive' };
const TEXT: Record<string, string> = { verde: 'normal · așteaptă Senior', galben: 'întreabă contabilitatea', rosu: 'de verificat acum' };

export default function ReconTab({ data, save, saving }: { data: CashflowData; save: (ops: SaveOp[]) => void; saving: boolean }) {
  const list = useMemo(() => reconList(data, dnum(data.today)!), [data]);
  const p = { ...RECON_DEFAULT, ...(data.setari.praguri || {}) };
  const totals: Record<string, number> = {};
  for (const i of list) totals[i.ccy] = (totals[i.ccy] || 0) + i.amt;
  return <div className="space-y-4">
    <div>
      <h2 className="text-lg font-semibold">Plătite în aplicație, deschise în Senior</h2>
      <p className="text-sm text-muted-foreground">Facturi marcate plătite aici (fișier de bancă sau manual), pe care Senior le arată încă deschise. Dispar singure când plata e înregistrată în Senior. Verde până la {p.verde} zile, galben până la {p.galben} zile, roșu peste — pragurile se schimbă din Setări și presupun că extrasele se înregistrează zilnic în Senior.</p>
      <p className="text-sm mt-2">{list.length} facturi · {Object.entries(totals).map(([c, v]) => `${money(v)} ${c}`).join(' · ') || '—'}</p>
    </div>
    <div className="overflow-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted"><tr className="text-left"><th className="px-3 py-2">Tip</th><th className="px-3 py-2">Partener</th><th className="px-3 py-2">Document</th><th className="px-3 py-2">Marcată pe</th><th className="px-3 py-2 text-right">Zile</th><th className="px-3 py-2 text-right">Sumă</th><th className="px-3 py-2">De unde</th><th className="px-3 py-2">Stare</th><th className="px-3 py-2" /></tr></thead>
        <tbody>
          {list.map(i => <tr key={i.key} className="border-t">
            <td className="px-3 py-2">{i.dir === 'in' ? 'încasare' : 'plată'}</td><td className="px-3 py-2">{i.partener}</td>
            <td className="px-3 py-2 whitespace-nowrap">{i.doc}{!i.full && <span className="text-muted-foreground"> (parțial)</span>}</td>
            <td className="px-3 py-2 whitespace-nowrap">{dayRo(i.day)}</td><td className="px-3 py-2 text-right tabular-nums">{i.age}</td>
            <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{money(i.amt)} {i.ccy}</td>
            <td className="px-3 py-2">{i.source === 'lot' ? `Fișier de bancă${i.lot ? ` ${i.lot}` : ''}` : 'Marcată manual'}</td>
            <td className="px-3 py-2"><span className={`rounded border px-2 py-0.5 text-xs whitespace-nowrap ${TONE[i.color]}`}>{TEXT[i.color]}</span>{i.conf && <div className="text-xs text-muted-foreground">confirmată {dayRo(String(i.conf))}</div>}</td>
            <td className="px-3 py-2 whitespace-nowrap space-x-2">
              {!i.conf && <Button size="sm" variant="outline" disabled={saving} aria-label={`Confirm plata ${i.doc}`} onClick={() => save([{ colectie: 'ajustari', id: i.key, patch: { conf: '@now' } }])}>Confirm plata</Button>}
              <Button size="sm" variant="outline" disabled={saving} aria-label={`Nu e plătită ${i.doc}`} onClick={() => save([{ colectie: 'ajustari', id: i.key, patch: UNMARK }])}>Nu e plătită</Button>
            </td>
          </tr>)}
          {!list.length && <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">Nimic de verificat. Tot ce ai marcat plătit e închis și în Senior.</td></tr>}
        </tbody>
      </table>
    </div>
    <p className="text-xs text-muted-foreground">Aplicația nu marchează niciodată facturi din extrase după sumă. Listele „închise în Senior fără marcaj”, „Senior a închis altă factură” și avertizarea de plată dublă se adaugă odată cu citirea plăților din Senior.</p>
  </div>;
}
