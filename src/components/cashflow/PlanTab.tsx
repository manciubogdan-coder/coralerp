import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { computeFlow, critOf, diso, dnum, fold, monday, normName, planCash, planDays, planItems, rateFor } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, type SaveOp, dayMon, dayRo, fmtSums, isoWeek, lei, money, sumsByCcy, weekday } from '@/lib/cashflow';
import { Chip, Field, NUM, Panel, Pick, TD, TH, Tile, nativeSelect, useUrlState } from './ui';
import { cn } from '@/lib/utils';

const ibanOk = (v: any) => /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(String(v || '').replace(/\s/g, '').toUpperCase());

export default function PlanTab({ data, save, saving }: { data: CashflowData; save: (ops: SaveOp[]) => void; saving: boolean }) {
  const { get, set } = useUrlState();
  const today = dnum(data.today)!, s = data.setari;
  const flow = useMemo(() => computeFlow(data, today), [data, today]);
  const P = useMemo(() => planCash(flow), [flow]);
  const all = useMemo(() => planItems(flow, data.plan, today), [flow, data.plan, today]);
  const stored: Record<string, any> = data.plan?.main?.items || {};
  const days = planDays(today), defZi = diso(days[0] ?? today), dz = (iso: string) => `${weekday(dnum(iso)!)} ${dayMon(dnum(iso)!)}`;
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  useEffect(() => setAmounts({}), [data.plan]);
  const crit = (p: string) => critOf(data.part, p), iban = (p: string) => ibanOk(data.part[normName(p)]?.iban);
  const q = fold(get('pcaut'));
  const shown = all.filter(i => (!q || fold(i.partener).includes(q) || fold(i.doc).includes(q)) && (!get('pzi') || i.zi === get('pzi')) && (!get('pmon') || i.ccy === get('pmon'))
    && (!get('ptip') || (get('ptip') === 'da') === !!crit(i.partener)) && (!get('piban') || (get('piban') === 'da') === iban(i.partener)));
  const ron = (list: typeof all) => list.reduce((a, i) => a + i.amt * rateFor(s, i.ccy, 'out'), 0), planned = ron(all), left = P.disp - planned;
  const write = (items: Record<string, any>) => save([{ colectie: 'plan', id: 'main', patch: { items } }]);
  const add = (pick: (i: any) => boolean) => { const next = { ...stored }; for (const i of flow.items) if (i.dir === 'out' && !i.paid && i.rem > 0 && pick(i)) next[i.key] ??= { amt: i.rem, zi: defZi }; write(next); };
  const change = (key: string, p: Record<string, any>) => write({ ...stored, [key]: { ...stored[key], ...p } });
  const remove = (key: string) => { const { [key]: _gone, ...rest } = stored; write(rest); };
  const commit = (i: any) => { const v = Number(String(amounts[i.key] ?? '').replace(/\s/g, '').replace(',', '.')); if (v > 0 && Math.abs(v - i.amt) > 0.005) change(i.key, { amt: Math.min(v, i.rem) }); else setAmounts(a => { const { [i.key]: _x, ...r } = a; return r; }); };
  const groups = [...new Set(shown.map(i => i.zi))].sort().map(z => ({ z, items: shown.filter(i => i.zi === z).sort((a, b) => (crit(b.partener) ? 1 : 0) - (crit(a.partener) ? 1 : 0) || a.partener.localeCompare(b.partener, 'ro')) }));
  const excel = () => {
    const rows = shown.map(i => [dayRo(i.zi), i.partener, crit(i.partener), i.doc, dayRo(i.due), i.rem, i.amt, i.ccy, Math.round(i.amt * rateFor(s, i.ccy, 'out') * 100) / 100, String(data.part[normName(i.partener)]?.iban || '')]);
    const sheet = XLSX.utils.aoa_to_sheet([[`Plan de plăți – S${isoWeek(monday(today))}`], [], ['Ziua plății', 'Partener', 'Utilități / leasing', 'Document', 'Scadență', 'Rest', 'Sumă de plătit', 'Monedă', 'Sumă RON', 'IBAN'], ...rows, [], ['Total RON', '', '', '', '', '', '', '', Math.round(ron(shown) * 100) / 100]]);
    sheet['!cols'] = [12, 40, 16, 22, 12, 14, 14, 8, 14, 28].map(wch => ({ wch }));
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Plan plăți'); XLSX.writeFile(book, `plan_plati_${data.today}.xlsx`);
  };
  const filtered = !!(get('pcaut') || get('pzi') || get('ptip') || get('piban') || get('pmon'));

  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
      <Tile label="Sold bancă" value={lei(P.sold)} />
      <Tile label="+ Încasări așteptate săpt." value={lei(P.inc)} sub="facturi clienți scadente (fără estimare)" />
      <Tile label="− Fixe, eșalonări, diverse" value={lei(P.other)} sub="salarii, taxe, rate, inclusiv restanțe" />
      <Tile label="− Deja trimise la bancă" value={lei(P.sent)} sub="încă neintrate în soldul băncii" />
      <Tile label="= Disponibil pentru furnizori" value={lei(P.disp)} neg={P.disp < 0} />
      <Tile label="Planificat" value={lei(planned)} />
      <Tile label="Rămâne după plan" value={lei(left)} neg={left < 0} sub={left < 0 ? 'planul depășește banii disponibili' : undefined} />
    </div>
    <Panel title={`Plan de plăți – S${isoWeek(monday(today))}`} hint="Pregătești plățile săptămânii (preplăți) și le împarți pe zile. Planul e salvat și se vede de pe orice dispozitiv."
      actions={<>
        <Button variant="outline" size="sm" disabled={saving} onClick={() => add(i => !!crit(i.partener) && (i.col === 'R' || i.col === 0))}>+ Utilități și leasing scadente</Button>
        <Button variant="outline" size="sm" disabled={saving} onClick={() => add(i => i.col === 0)}>+ Toate scadente săpt. aceasta ({lei(P.due)})</Button>
        {all.length > 0 && <><Button variant="outline" size="sm" onClick={excel} title="Descarcă în Excel facturile afișate (ține cont de filtre)"><Download className="h-4 w-4 mr-1" />Excel</Button>
          <Button variant="outline" size="sm" className="text-destructive" disabled={saving} onClick={() => window.confirm('Golești tot planul de plăți?') && write({})}>Golește planul</Button></>}
      </>}>
      {all.length > 0 && <div className="flex flex-wrap items-end gap-3 px-4 py-3">
        <Field label="Caută" className="grow"><Input aria-label="Caută în plan" className="h-9 text-foreground" placeholder="Partener sau document" value={get('pcaut')} onChange={e => set({ pcaut: e.target.value })} /></Field>
        <Pick label="Ziua" value={get('pzi')} onChange={v => set({ pzi: v })} all="Toate zilele" options={[...new Set(all.map(i => i.zi))].sort().map(z => [z, dz(z)])} />
        <Pick label="Tip" value={get('ptip')} onChange={v => set({ ptip: v })} all="Toți furnizorii" options={[['da', 'Doar utilități și leasing'], ['nu', 'Fără utilități și leasing']]} />
        <Pick label="IBAN" value={get('piban')} onChange={v => set({ piban: v })} all="Toate" options={[['da', 'Cu IBAN'], ['nu', 'Fără IBAN']]} />
        {new Set(all.map(i => i.ccy)).size > 1 && <Pick label="Monedă" value={get('pmon')} onChange={v => set({ pmon: v })} all="Toate" options={[...new Set(all.map(i => i.ccy))].map(c => [c, c])} />}
        <span className="w-full text-sm text-muted-foreground">Afișate: {shown.length} din {all.length} facturi · {lei(ron(shown))} RON{filtered && <> <button className="underline" onClick={() => set({ pcaut: '', pzi: '', ptip: '', piban: '', pmon: '' })}>șterge filtrele</button></>}</span>
      </div>}
      {groups.map(g => <div key={g.z}>
        <div className="flex flex-wrap items-center gap-3 border-y bg-muted/50 px-4 py-2 text-sm"><strong>{dz(g.z)}</strong><span className="text-muted-foreground">{g.items.length} facturi · {fmtSums(sumsByCcy(g.items, i => i.ccy, i => i.amt))}</span></div>
        <div className="overflow-auto"><table className="w-full text-sm">
          <thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Partener</th><th className={cn(TH, 'text-left')}>Document</th><th className={cn(TH, 'text-left')}>Scadență</th><th className={cn(TH, 'text-left')}>IBAN</th><th className={cn(TH, 'text-left')}>Ziua plății</th><th className={cn(TH, 'text-right')}>Sumă de plătit</th><th /></tr></thead>
          <tbody>{g.items.map(i => <tr key={i.key} className={cn('border-b', crit(i.partener) && 'bg-destructive/5')}>
            <td className={TD}>{i.partener} {crit(i.partener) && <Chip tone="bad">{crit(i.partener)}</Chip>}</td><td className={cn(TD, 'whitespace-nowrap')}>{i.doc}</td>
            <td className={cn(TD, 'whitespace-nowrap')}>{dayRo(i.due)} {i.due != null && i.due < today && <Chip tone="bad">{today - i.due} zile</Chip>}</td>
            <td className={TD}>{iban(i.partener) ? <Chip tone="ok">IBAN</Chip> : <Chip tone="bad">lipsă IBAN</Chip>}</td>
            <td className={TD}><select aria-label={`Ziua plății ${i.doc}`} className={nativeSelect} value={i.zi} disabled={saving} onChange={e => change(i.key, { zi: e.target.value })}>{days.map(d => <option key={d} value={diso(d)}>{dz(diso(d))}</option>)}{!days.some(d => diso(d) === i.zi) && <option value={i.zi}>{dayRo(i.zi)}</option>}</select></td>
            <td className={cn(TD, NUM)}><Input aria-label={`Sumă de plătit ${i.doc}`} inputMode="decimal" className="inline-block h-8 w-32 text-right font-mono" value={amounts[i.key] ?? i.amt.toFixed(2)} onChange={e => setAmounts(a => ({ ...a, [i.key]: e.target.value }))} onBlur={() => amounts[i.key] != null && commit(i)} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /> {i.ccy}
              {i.amt < i.rem - 0.005 && <div className="font-sans"><Chip tone="warn">parțial din {money(i.rem)}</Chip></div>}</td>
            <td className={TD}><Button size="sm" variant="outline" className="text-destructive" disabled={saving} aria-label={`Scoate ${i.doc} din plan`} onClick={() => remove(i.key)}>Scoate</Button></td>
          </tr>)}</tbody>
        </table></div>
      </div>)}
      {!shown.length && <p className="px-4 py-8 text-center text-sm text-muted-foreground">{all.length ? 'Nicio factură pentru filtrele alese.' : 'Planul e gol. Adaugă cu butoanele de mai sus sau din lista de facturi: bifezi facturile și apeși „+ Adaugă în planul de plăți”.'}</p>}
      {all.length > 0 && <p className="border-t px-4 py-3 text-xs text-muted-foreground">Trimiterea la bancă (fișierele pentru ING și BT) nu este încă disponibilă aici; până atunci planul arată ce ai hotărât să plătești și în ce zi.</p>}
    </Panel>
  </div>;
}
