import React, { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CCYS, dnum, monday, rateFor } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, type SaveOp, dayRo, lei, money } from '@/lib/cashflow';
import { equalRates, parseRo, scheduleFromLines, scheduleFromSheet, type Schedule } from '@/lib/cashflowImport';
import { Chip, Field, NUM, Panel, TD, TH, nativeSelect } from './ui';
import { cn } from '@/lib/utils';

const SOURCES = [['furnizori_ron', 'Furnizori RON'], ['furnizori_eur', 'Furnizori EUR'], ['furnizori_usd', 'Furnizori USD'], ['furnizori_huf', 'Furnizori HUF'], ['clienti_ron', 'Clienți RON'], ['clienti_eur', 'Clienți EUR'], ['clienti_usd', 'Clienți USD'], ['clienti_huf', 'Clienți HUF']];

/** Where the old screen asked for Senior exports: the same sources, now read directly. */
export function SeniorDataPanel({ data, refresh, refreshing }: { data: CashflowData; refresh: () => void; refreshing: boolean }) {
  const when = new Date(data.readAt).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' });
  const cards = SOURCES.map(([id, name]) => { const rows = data.rows.filter(r => r.src === id); return { id, name, n: rows.length, sum: rows.reduce((a, r) => a + r.rest, 0), ccy: id.split('_')[1].toUpperCase() }; }).filter((c, i) => c.n || i < 6);
  return <Panel title="Date din Senior" hint="Facturile se citesc direct din Senior; nu mai trebuie încărcat niciun fișier.">
    <div className="space-y-3 p-4">
      <div className="rounded-lg border border-primary/60 p-3 space-y-2">
        <div className="flex items-center gap-2"><strong>Scadențar Senior</strong><Chip tone="ok">citit direct</Chip></div>
        <p className="text-xs text-muted-foreground">Scadențarul clienților și al furnizorilor, cu toate valutele (RON, EUR, USD, HUF), inclusiv încasările nealocate și facturile storno. Se recitește singur la deschiderea paginii și oricând apeși butonul.</p>
        <Button variant="outline" size="sm" disabled={refreshing} onClick={refresh}>Actualizează din Senior</Button>
      </div>
      {data.seniorError ? <p role="alert" className="text-sm text-destructive">{data.seniorError}</p> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{cards.map(c => <div key={c.id} className="rounded-lg border p-3 space-y-1">
        <div className="flex items-center gap-2"><strong>{c.name}</strong>{c.n ? <Chip tone="ok">citit</Chip> : <Chip>fără facturi</Chip>}</div>
        <p className="text-xs text-muted-foreground">{c.n} facturi · {money(c.sum)} {c.ccy}</p>
        <p className="text-xs text-muted-foreground">Citit din Senior la {when}</p>
      </div>)}</div>}
      {!data.seniorError && data.skipped > 0 && <p className="text-xs text-muted-foreground">{data.skipped} rânduri în altă monedă nu sunt incluse.</p>}
    </div>
  </Panel>;
}

type Draft = Schedule & { fisier: string; nume: string; beneficiar: string; past: boolean };

export function InstallmentsPanel({ data, save, saving }: { data: CashflowData; save: (ops: SaveOp[]) => void; saving: boolean }) {
  const today = dnum(data.today)!, m0 = monday(today), file = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState({ ben: '', tot: '', ccy: 'RON', n: '12', d: '', zi: 'same' });
  const open = data.esal.find(e => e.id === openId);
  const pastOf = (d: Draft) => d.rate.filter(r => dnum(r.d)! < m0);

  const read = async (f: File) => {
    try {
      let r: Schedule | null;
      if (/\.pdf$/i.test(f.name)) {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
        const pdf = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise, lines: string[] = [];
        for (let n = 1; n <= pdf.numPages; n++) {
          const by = new Map<number, [number, string][]>();
          for (const it of (await (await pdf.getPage(n)).getTextContent()).items as any[]) if ('str' in it) { const y = Math.round(it.transform[5]); by.set(y, [...(by.get(y) || []), [it.transform[4], it.str]]); }
          [...by.entries()].sort((a, b) => b[0] - a[0]).forEach(([, a]) => lines.push(a.sort((x, y) => x[0] - y[0]).map(x => x[1]).join(' ').replace(/\s+/g, ' ').trim()));
        }
        r = scheduleFromLines(lines);
        if (!r.rate.length) { toast.error('PDF-ul este scanat (imagine) sau nu are un grafic de rate. Încarcă graficul în Excel, cu coloanele Termen plată și Total.'); return; }
      } else {
        const XLSX = await import('xlsx'), wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
        r = scheduleFromSheet(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null }) as any[][]);
        if (!r?.rate.length) { toast.error('Nu găsesc coloanele Termen plată și Total în fișier.'); return; }
      }
      setDraft({ ...r, fisier: f.name, nume: `ANAF – Decizia de eșalonare${r.nr ? ` ${r.nr}${r.data ? `/${dayRo(r.data)}` : ''}` : ''}`, beneficiar: 'ANAF', past: true });
    } catch { toast.error('Nu am putut citi fișierul.'); }
  };
  const saveDraft = () => {
    if (!draft) return;
    const id = `es${draft.nr || Date.now().toString(36)}`;
    if (data.esal.some(e => e.id === id)) { toast.error('Această decizie este deja încărcată. Șterge-o întâi pe cea veche.'); return; }
    save([{ colectie: 'esalonari', id, patch: { nume: draft.nume.trim() || 'Eșalonare', beneficiar: draft.beneficiar.trim() || 'ANAF', nr: draft.nr, data: draft.data, moneda: 'RON',
      total: draft.rate.reduce((a, r) => a + r.t, 0), sursa: draft.fisier, rate: draft.rate, platite: draft.past ? pastOf(draft).map(r => r.n) : [] } }]);
    setDraft(null);
  };
  const addEqual = (e: React.FormEvent) => {
    e.preventDefault();
    const tot = parseRo(form.tot), n = Math.round(Number(form.n));
    if (!form.ben.trim() || !(tot > 0) || !(n >= 1 && n <= 360) || !dnum(form.d)) { toast.error('Completează beneficiarul, suma, numărul de rate (1–360) și data primei rate.'); return; }
    const rate = equalRates(tot, n, form.d, form.zi === 'last');
    save([{ colectie: 'esalonari', id: `esm${Date.now().toString(36)}`, patch: { nume: `${form.ben.trim()} – ${n} rate`, beneficiar: form.ben.trim(), moneda: form.ccy, total: tot, sursa: 'adăugat manual', rate, platite: [] } }]);
    setForm({ ben: '', tot: '', ccy: 'RON', n: '12', d: '', zi: 'same' });
  };
  const toggle = (e: any, n: number) => {
    const paid = (e.platite || []).includes(n), ts = { ...(e.platiteTs || {}) };
    if (paid) delete ts[n]; else ts[n] = '@now';
    save([{ colectie: 'esalonari', id: e.id, patch: { platite: paid ? e.platite.filter((x: number) => x !== n) : [...(e.platite || []), n].sort((a, b) => a - b), platiteTs: ts } }]);
  };

  return <Panel title="Eșalonări și credite" hint="Ratele apar în cash flow pe rândul „Eșalonări”, în săptămâna termenului."
    actions={<><Button variant="outline" size="sm" onClick={() => file.current?.click()}>Încarcă eșalonare (PDF sau Excel)</Button>
      <input ref={file} type="file" accept=".pdf,.xlsx,.xls,.csv" hidden aria-label="Fișier eșalonare" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) read(f); }} /></>}>
    {draft && <div className="m-4 space-y-3 rounded-lg border border-primary/60 p-4">
      <div className="flex flex-wrap items-baseline gap-2"><h3 className="font-semibold">Import eșalonare</h3><span className="text-sm text-muted-foreground">{draft.fisier}</span></div>
      <div className="flex flex-wrap gap-3">
        <Field label="Denumire"><Input aria-label="Denumire eșalonare" className="h-9 w-96 max-w-full text-foreground" value={draft.nume} onChange={e => setDraft({ ...draft, nume: e.target.value })} /></Field>
        <Field label="Beneficiar"><Input aria-label="Beneficiar eșalonare" className="h-9 w-56 text-foreground" value={draft.beneficiar} onChange={e => setDraft({ ...draft, beneficiar: e.target.value })} /></Field>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm"><span><strong className="font-mono">{draft.rate.length}</strong> rate</span><span>Total <strong className="font-mono">{lei(draft.rate.reduce((a, r) => a + r.t, 0))} RON</strong></span>
        <span>{dayRo(draft.rate[0].d)} – {dayRo(draft.rate[draft.rate.length - 1].d)}</span>{draft.rate.some(r => r.det.length) ? <Chip tone="ok">cu detaliu pe obligații</Chip> : <Chip>doar totaluri</Chip>}</p>
      {pastOf(draft).length > 0 && <label className="flex items-center gap-2 text-sm"><Checkbox checked={draft.past} onCheckedChange={v => setDraft({ ...draft, past: !!v })} />Primele {pastOf(draft).length} rate (termen înainte de săptămâna curentă) sunt deja achitate</label>}
      <div className="overflow-auto"><table className="text-sm"><thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Rata</th><th className={cn(TH, 'text-left')}>Termen</th><th className={cn(TH, 'text-right')}>Total</th></tr></thead>
        <tbody>{draft.rate.slice(0, 6).map(r => <tr key={r.n} className="border-b"><td className={TD}>{r.n}</td><td className={TD}>{dayRo(r.d)}</td><td className={cn(TD, NUM)}>{money(r.t)}</td></tr>)}</tbody></table></div>
      <div className="flex gap-2"><Button disabled={saving} onClick={saveDraft}>Salvează eșalonarea</Button><Button variant="outline" onClick={() => setDraft(null)}>Renunță</Button></div>
    </div>}
    <div className="overflow-auto"><table className="w-full text-sm">
      <thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Eșalonare</th><th className={cn(TH, 'text-right')}>Rate</th><th className={cn(TH, 'text-right')}>Achitate</th><th className={cn(TH, 'text-right')}>Rest de plată</th><th className={cn(TH, 'text-left')}>Următoarea rată</th><th className={TH} /></tr></thead>
      <tbody>{data.esal.map(e => { const paid = new Set<number>(e.platite || []), rem = (e.rate || []).filter((r: any) => !paid.has(r.n)), next = rem[0], ccy = e.moneda || 'RON'; return <tr key={e.id} className="border-b">
        <td className={TD}>{e.nume}</td><td className={cn(TD, NUM)}>{(e.rate || []).length}</td><td className={cn(TD, NUM)}>{paid.size}</td>
        <td className={cn(TD, NUM)}>{money(rem.reduce((a: number, r: any) => a + r.t, 0))} {ccy}</td><td className={TD}>{next ? `${dayRo(next.d)} · ${money(next.t)} ${ccy}` : '–'}</td>
        <td className={cn(TD, 'whitespace-nowrap space-x-2')}><Button size="sm" variant="outline" aria-label={`Grafic ${e.nume}`} onClick={() => setOpenId(e.id)}>Grafic</Button>
          <Button size="sm" variant="outline" className="text-destructive" disabled={saving} aria-label={`Șterge ${e.nume}`} onClick={() => { if (window.confirm(`Ștergi „${e.nume}” cu toate ratele ei? Ratele neachitate dispar din cash flow.`)) save([{ colectie: 'esalonari', id: e.id, remove: true }]); }}>Șterge</Button></td>
      </tr>; })}
        {!data.esal.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">Nicio eșalonare încărcată.</td></tr>}</tbody>
    </table></div>
    <form onSubmit={addEqual} className="space-y-2 border-t p-4">
      <h3 className="text-sm font-semibold">Adaugă eșalonare / credit cu rate egale</h3>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Beneficiar"><Input aria-label="Beneficiar" className="h-9 w-56 text-foreground" placeholder="ex. furnizor, leasing" value={form.ben} onChange={e => setForm({ ...form, ben: e.target.value })} /></Field>
        <Field label="Sumă totală"><Input aria-label="Sumă totală" inputMode="decimal" className="h-9 w-36 text-foreground" value={form.tot} onChange={e => setForm({ ...form, tot: e.target.value })} /></Field>
        <Field label="Monedă"><select aria-label="Monedă eșalonare" className={cn(nativeSelect, 'h-9')} value={form.ccy} onChange={e => setForm({ ...form, ccy: e.target.value })}>{CCYS.map(c => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Număr de rate"><Input aria-label="Număr de rate" type="number" min="1" max="360" className="h-9 w-24 text-foreground" value={form.n} onChange={e => setForm({ ...form, n: e.target.value })} /></Field>
        <Field label="Prima rată"><Input aria-label="Prima rată" type="date" className="h-9 w-40 text-foreground" value={form.d} onChange={e => setForm({ ...form, d: e.target.value })} /></Field>
        <Field label="Ziua ratelor"><select aria-label="Ziua ratelor" className={cn(nativeSelect, 'h-9')} value={form.zi} onChange={e => setForm({ ...form, zi: e.target.value })}><option value="same">aceeași zi din lună</option><option value="last">ultima zi din lună</option></select></Field>
        <Button type="submit" disabled={saving}>Adaugă</Button>
      </div>
      <p className="text-xs text-muted-foreground">PDF-urile ANAF cu text se citesc automat. Dacă PDF-ul e scanat, folosește un Excel cu coloanele Termen plată și Total (opțional Obligație și Cont, câte un rând pe obligație).</p>
    </form>
    <Dialog open={!!open} onOpenChange={v => !v && setOpenId(null)}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{open?.nume}</DialogTitle></DialogHeader>
        {open && <div className="divide-y">{(open.rate || []).map((r: any) => { const paid = (open.platite || []).includes(r.n), d = dnum(r.d)!, ts = open.platiteTs?.[r.n], ccy = open.moneda || 'RON'; return <div key={r.n} className="space-y-2 py-3">
          <div className="flex flex-wrap items-center gap-2 text-sm"><Chip>rata {r.n} din {open.rate.length}</Chip><span>termen {dayRo(r.d)}</span>
            {paid && ts && <Chip tone="ok" title="Rămâne în săptămâna curentă până actualizezi soldurile din bancă">ACHITAT {dayRo(String(ts))}</Chip>}{d < today && !paid && <Chip tone="bad">restanță {today - d} zile</Chip>}
            <strong className="ml-auto font-mono">{money(r.t)} {ccy}{ccy !== 'RON' && <span className="font-normal text-muted-foreground"> ≈ {lei(r.t * rateFor(data.setari, ccy, 'out'))} RON</span>}</strong>
            <Button size="sm" variant={paid ? 'default' : 'outline'} disabled={saving} aria-label={`${paid ? 'Anulează plata ratei' : 'Achită rata'} ${r.n}`} onClick={() => toggle(open, r.n)}>{paid ? 'ACHITATĂ ✓' : 'De achitat'}</Button></div>
          {r.det?.length > 0 && <table className="w-full text-xs"><thead><tr className="border-b"><th className={cn(TH, 'text-left')}>Obligație</th><th className={cn(TH, 'text-left')}>Beneficiar / cont</th><th className={cn(TH, 'text-right')}>Sumă</th></tr></thead>
            <tbody>{r.det.map((x: any[], i: number) => <tr key={i} className="border-b"><td className="px-3 py-1">{x[0]}</td><td className="px-3 py-1 text-muted-foreground">{open.beneficiar || 'ANAF'}{x[1] ? ` · cont ${x[1]}` : ''}</td><td className={cn('px-3 py-1', NUM)}>{money(x[2])}</td></tr>)}</tbody></table>}
        </div>; })}</div>}
      </DialogContent>
    </Dialog>
  </Panel>;
}
