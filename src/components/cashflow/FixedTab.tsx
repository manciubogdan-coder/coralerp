import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CCYS, DIVERSE, dnum, fixedOccurrences, monday, weekCount } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, type SaveOp, dayRo, money } from '@/lib/cashflow';

const CATEG = ['Salarii', 'Rețineri salariale', 'Bonuri de masă', 'Contribuții salariale', 'ANAF eșalonare', 'ANAF curente', 'Bancă (rate și dobânzi)', 'Leasing', 'Grup', 'Utilități', 'Altele', DIVERSE];
const EMPTY = { nume: '', categorie: 'Altele', tip: 'lunar', zi: '1', data: '', suma: '', moneda: 'RON', de_la: '', pana_la: '' };

export default function FixedTab({ data, save, saving }: { data: CashflowData; save: (ops: SaveOp[]) => void; saving: boolean }) {
  const today = dnum(data.today)!;
  const occ = useMemo(() => fixedOccurrences(data.fixe, data.setari, today).filter(o => !o.paid && !String(o.orig).startsWith('ps:')).sort((a, b) => (a.date ?? 0) - (b.date ?? 0)), [data, today]);
  const rates = useMemo(() => data.esal.flatMap(e => (e.rate || []).filter((r: any) => !(e.platite || []).includes(r.n)).map((r: any) => ({ e, r, d: dnum(r.d) })))
    .filter(x => x.d != null && x.d <= monday(today) + 7 * weekCount(data.setari) - 1).sort((a, b) => a.d! - b.d!), [data, today]);
  const [form, setForm] = useState<any | null>(null);
  const [move, setMove] = useState<{ o: any; to: string } | null>(null);
  const field = (k: string, v: string) => setForm((f: any) => ({ ...f, [k]: v }));
  const pay = (o: any) => save([{ colectie: 'fixe', id: o.f.id, patch: o.f.tip === 'unic' ? { achitat: true, achitatTs: '@now' } : { platiteOcc: { ...(o.f.platiteOcc || {}), [o.orig]: '@now' } } }]);
  const doMove = () => { if (!move) return; const f = move.o.f; save([{ colectie: 'fixe', id: f.id, patch: f.tip === 'unic' ? { data: move.to } : { mutari: { ...(f.mutari || {}), [move.o.orig]: move.to } } }]); setMove(null); };
  const submit = () => {
    const { id, ...f } = form, suma = Number(String(f.suma).replace(',', '.'));
    save([{ colectie: 'fixe', id: id || `pf${Date.now().toString(36)}`, patch: { ...f, suma, zi: Number(f.zi) || 1, sursa: f.sursa || 'manual' } }]); setForm(null);
  };
  const valid = form && form.nume.trim() && Number(String(form.suma).replace(',', '.')) > 0 && (form.tip === 'unic' ? !!form.data : Number(form.zi) >= 1);
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Plăți fixe și diverse</h2><p className="text-sm text-muted-foreground">Leasing, utilități, rate, chirii, salarii, contribuții, bonuri și plăți unice. Mai jos sunt cele din perioada afișată în cash flow.</p></div>
      <Button onClick={() => setForm({ ...EMPTY })}>Adaugă plată</Button>
    </div>
    <div className="overflow-auto rounded-lg border bg-card max-h-[520px]">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted"><tr className="text-left"><th className="px-3 py-2">Data</th><th className="px-3 py-2">Plată</th><th className="px-3 py-2">Categorie</th><th className="px-3 py-2">Fel</th><th className="px-3 py-2 text-right">Sumă</th><th className="px-3 py-2" /></tr></thead>
        <tbody>
          {occ.map(o => <tr key={o.f.id + o.orig} className="border-t">
            <td className="px-3 py-2 whitespace-nowrap">{dayRo(o.date)}{o.moved && <span className="text-xs text-muted-foreground"> amânată</span>}{o.col === 'R' && <span className="ml-2 rounded border border-destructive px-1.5 text-xs text-destructive">restantă</span>}</td>
            <td className="px-3 py-2">{o.f.nume}{o.f.descriere && <div className="text-xs text-muted-foreground">{o.f.descriere}</div>}</td>
            <td className="px-3 py-2">{o.f.categorie}</td><td className="px-3 py-2">{o.f.tip === 'unic' ? 'o singură dată' : o.f.tip === 'saptamanal' ? 'săptămânal' : `lunar, ziua ${o.f.zi}`}</td>
            <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{money(o.amt)} {o.f.moneda || 'RON'}</td>
            <td className="px-3 py-2 whitespace-nowrap space-x-2">
              <Button size="sm" disabled={saving} aria-label={`Achitat ${o.f.nume}`} onClick={() => pay(o)}>Achitat</Button>
              <Button size="sm" variant="outline" aria-label={`Amână ${o.f.nume}`} onClick={() => setMove({ o, to: '' })}>Amână</Button>
              <Button size="sm" variant="outline" aria-label={`Modifică ${o.f.nume}`} onClick={() => setForm({ ...EMPTY, ...o.f, suma: String(o.f.suma ?? ''), zi: String(o.f.zi ?? 1) })}>Modifică</Button>
            </td>
          </tr>)}
          {!occ.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">Nicio plată fixă neachitată în perioada afișată.</td></tr>}
        </tbody>
      </table>
    </div>
    <div>
      <h2 className="text-lg font-semibold">Eșalonări și credite · rate de plătit</h2>
      <div className="overflow-auto rounded-lg border bg-card mt-2 max-h-[420px]">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted"><tr className="text-left"><th className="px-3 py-2">Data</th><th className="px-3 py-2">Eșalonare / credit</th><th className="px-3 py-2">Rata</th><th className="px-3 py-2 text-right">Sumă</th><th className="px-3 py-2" /></tr></thead>
          <tbody>
            {rates.map(({ e, r, d }) => <tr key={e.id + r.n} className="border-t">
              <td className="px-3 py-2 whitespace-nowrap">{dayRo(d)}{d! < monday(today) && <span className="ml-2 rounded border border-destructive px-1.5 text-xs text-destructive">restantă</span>}</td>
              <td className="px-3 py-2">{e.nume}</td><td className="px-3 py-2">{r.n}</td><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{money(r.t)} {e.moneda || 'RON'}</td>
              <td className="px-3 py-2"><Button size="sm" disabled={saving} aria-label={`Achitat rata ${r.n} ${e.nume}`} onClick={() => save([{ colectie: 'esalonari', id: e.id, patch: { platite: [...(e.platite || []), r.n], platiteTs: { ...(e.platiteTs || {}), [r.n]: '@now' } } }])}>Achitat</Button></td>
            </tr>)}
            {!rates.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">Nicio rată neachitată în perioada afișată.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
    <Dialog open={!!move} onOpenChange={o => !o && setMove(null)}>
      <DialogContent><DialogHeader><DialogTitle>Amână plata · {move?.o.f.nume}</DialogTitle></DialogHeader>
        <div className="flex gap-2"><Input type="date" aria-label="Data nouă" value={move?.to || ''} onChange={e => setMove(m => m && { ...m, to: e.target.value })} /><Button disabled={!move?.to || saving} onClick={doMove}>Amână</Button></div>
      </DialogContent>
    </Dialog>
    <Dialog open={!!form} onOpenChange={o => !o && setForm(null)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{form?.id ? 'Modifică plata' : 'Plată nouă'}</DialogTitle></DialogHeader>
        {form && <div className="grid grid-cols-2 gap-3">
          <label className="text-sm col-span-2">Denumire<Input aria-label="Denumire" value={form.nume} onChange={e => field('nume', e.target.value)} /></label>
          <label className="text-sm">Categorie<Select value={form.categorie} onValueChange={v => field('categorie', v)}><SelectTrigger aria-label="Categorie"><SelectValue /></SelectTrigger><SelectContent className="max-h-72 overflow-y-auto">{[...new Set([...CATEG, form.categorie])].map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></label>
          <label className="text-sm">Fel<Select value={form.tip} onValueChange={v => field('tip', v)}><SelectTrigger aria-label="Fel"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="lunar">Lunar</SelectItem><SelectItem value="saptamanal">Săptămânal</SelectItem><SelectItem value="unic">O singură dată</SelectItem></SelectContent></Select></label>
          {form.tip === 'unic' ? <label className="text-sm">Data<Input type="date" aria-label="Data" value={form.data} onChange={e => field('data', e.target.value)} /></label>
            : <label className="text-sm">{form.tip === 'lunar' ? 'Ziua din lună' : 'Ziua săptămânii (1 = luni … 7 = duminică)'}<Input type="number" min="1" max={form.tip === 'lunar' ? 31 : 7} aria-label="Ziua" value={form.zi} onChange={e => field('zi', e.target.value)} /></label>}
          <label className="text-sm">Sumă<Input aria-label="Sumă" inputMode="decimal" value={form.suma} onChange={e => field('suma', e.target.value)} /></label>
          <label className="text-sm">Monedă<Select value={form.moneda} onValueChange={v => field('moneda', v)}><SelectTrigger aria-label="Monedă"><SelectValue /></SelectTrigger><SelectContent>{CCYS.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></label>
          {form.tip !== 'unic' && <><label className="text-sm">De la<Input type="date" aria-label="De la" value={form.de_la} onChange={e => field('de_la', e.target.value)} /></label>
            <label className="text-sm">Până la<Input type="date" aria-label="Până la" value={form.pana_la} onChange={e => field('pana_la', e.target.value)} /></label></>}
          <div className="col-span-2 flex justify-between gap-2 pt-2">
            {form.id ? <Button variant="outline" disabled={saving} onClick={() => { if (window.confirm(`Ștergi plata „${form.nume}”?`)) { save([{ colectie: 'fixe', id: form.id, remove: true }]); setForm(null); } }}>Șterge</Button> : <span />}
            <Button disabled={!valid || saving} onClick={submit}>Salvează</Button>
          </div>
        </div>}
      </DialogContent>
    </Dialog>
  </div>;
}
