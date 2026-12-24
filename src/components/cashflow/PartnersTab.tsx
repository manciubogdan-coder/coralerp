import React, { useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { cleanIban, fold, ibanOk, normName, rateFor } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, type SaveOp, lei } from '@/lib/cashflow';
import { partnerLines } from '@/lib/cashflowImport';
import { Chip, NUM, Panel, TD, TH, useUrlState } from './ui';
import { cn } from '@/lib/utils';

const MAX = 400;

export default function PartnersTab({ data, save, saving, go }: { data: CashflowData; save: (ops: SaveOp[]) => void; saving: boolean; go: (tab: string, extra?: Record<string, string>) => void }) {
  const { get, set } = useUrlState();
  const file = useRef<HTMLInputElement>(null);
  const q = fold(get('cautare')), onlyMissing = get('faraiban') === '1';
  const all = useMemo(() => {
    const m = new Map<string, { k: string; name: string; rem: number; ccy: Set<string> }>();
    for (const r of data.rows) if (r.dir === 'out') {
      const k = normName(r.partener), x = m.get(k) || { k, name: r.partener, rem: 0, ccy: new Set<string>() };
      x.ccy.add(r.ccy); x.rem += r.rest * rateFor(data.setari, r.ccy, 'out'); m.set(k, x);
    }
    for (const [k, p] of Object.entries(data.part)) if (!m.has(k)) m.set(k, { k, name: p.nume || k, rem: 0, ccy: new Set() });
    return [...m.values()].sort((a, b) => b.rem - a.rem || a.name.localeCompare(b.name, 'ro'));
  }, [data]);
  const missing = all.filter(x => !ibanOk(data.part[x.k]?.iban)).length;
  const list = all.filter(x => (!q || fold(x.name).includes(q)) && (!onlyMissing || !ibanOk(data.part[x.k]?.iban)));
  const edit = (x: { k: string; name: string }, field: 'iban' | 'cui' | 'termen', raw: string) => {
    const old = data.part[x.k]?.[field], v = field === 'iban' ? cleanIban(raw) : field === 'termen' ? (raw.trim() === '' ? null : Math.round(Number(raw))) : raw.trim();
    if (field === 'termen' && v != null && !(Number(v) >= 0 && Number(v) <= 365)) { toast.error('Termenul este între 0 și 365 de zile.'); return; }
    if ((old ?? '') === (v ?? '')) return;
    save([{ colectie: 'parteneri', id: x.k, patch: { nume: data.part[x.k]?.nume || x.name, [field]: v === '' ? null : v } }]);
  };
  const importFile = async (f: File) => {
    try {
      const XLSX = await import('xlsx'), wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const lines = partnerLines(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null }) as any[][]);
      if (!lines) { toast.error('Nu găsesc coloana Partener și cel puțin una dintre IBAN, CUI sau termen.'); return; }
      if (!lines.length) { toast.error('Fișierul nu are niciun rând completat.'); return; }
      if (lines.length > 500) { toast.error('Fișierul are peste 500 de parteneri. Împarte-l în două.'); return; }
      save(lines.map(({ nume, ...rest }) => ({ colectie: 'parteneri', id: normName(nume), patch: { nume: data.part[normName(nume)]?.nume || nume, ...rest } })));
      toast.message(`${lines.length} parteneri citiți din fișier.`);
    } catch { toast.error('Nu am putut citi fișierul.'); }
  };
  return <Panel title="Parteneri & IBAN" hint={`${all.length} furnizori · ${missing} fără IBAN valid`}
    actions={<><Button variant="outline" size="sm" disabled={saving} onClick={() => file.current?.click()}>Importă din Excel (IBAN, CUI, termen)</Button>
      <input ref={file} type="file" accept=".xlsx,.xls,.csv" hidden aria-label="Fișier parteneri" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f); }} /></>}>
    <div className="flex flex-wrap items-center gap-4 px-4 py-3">
      <Input aria-label="Caută furnizor" placeholder="Caută furnizor" className="h-9 min-w-48 flex-1" value={get('cautare')} onChange={e => set({ cautare: e.target.value })} />
      <label className="flex items-center gap-2 text-sm"><Checkbox aria-label="Doar fără IBAN" checked={onlyMissing} onCheckedChange={v => set({ faraiban: v ? '1' : '' })} />Doar fără IBAN</label>
    </div>
    <div className="overflow-auto"><table className="w-full text-sm">
      <thead><tr className="border-y"><th className={cn(TH, 'text-left')}>Furnizor</th><th className={cn(TH, 'text-left')}>Monedă</th><th className={cn(TH, 'text-right')}>Datorie (RON)</th><th className={cn(TH, 'text-left')}>IBAN</th><th className={cn(TH, 'text-left')}>CUI</th><th className={cn(TH, 'text-left')}>Termen zile</th><th className={TH} /></tr></thead>
      <tbody>{list.slice(0, MAX).map(x => { const p = data.part[x.k] || {}; return <tr key={x.k} className="border-b">
        <td className={TD}><button className="text-left text-primary underline underline-offset-2" onClick={() => go('facturi', { tip: 'out', partener: x.name })}>{x.name}</button>{p.tip && <> <Chip>{p.tip}</Chip></>}</td>
        <td className={cn(TD, 'text-muted-foreground')}>{[...x.ccy].join(', ')}</td>
        <td className={cn(TD, NUM)}>{lei(x.rem)}</td>
        <td className={TD}><Input key={p.iban || ''} aria-label={`IBAN ${x.name}`} defaultValue={p.iban || ''} placeholder="RO.." className="h-8 w-64 font-mono" onBlur={e => edit(x, 'iban', e.target.value)} /></td>
        <td className={TD}><Input key={p.cui || ''} aria-label={`CUI ${x.name}`} defaultValue={p.cui || ''} className="h-8 w-28" onBlur={e => edit(x, 'cui', e.target.value)} /></td>
        <td className={TD}><Input key={p.termen ?? ''} aria-label={`Termen ${x.name}`} type="number" min="0" max="365" defaultValue={p.termen ?? ''} className="h-8 w-20" onBlur={e => edit(x, 'termen', e.target.value)} /></td>
        <td className={TD}>{p.iban ? ibanOk(p.iban) ? <Chip tone="ok">valid</Chip> : <Chip tone="bad">invalid</Chip> : <Chip>lipsă</Chip>}</td>
      </tr>; })}
        {!list.length && <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">Niciun furnizor.</td></tr>}</tbody>
    </table></div>
    {list.length > MAX && <p className="px-4 py-3 text-sm text-muted-foreground">Sunt afișați primii {MAX} din {list.length}. Caută după nume ca să ajungi la ceilalți.</p>}
  </Panel>;
}
