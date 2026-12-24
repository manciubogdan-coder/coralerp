import React, { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { CCYS, computeFlow, diso, dnum, monday, RECON_DEFAULT, rateFor } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, lei } from '@/lib/cashflow';

const SOURCES = [['furnizori_ron', 'Furnizori RON'], ['furnizori_eur', 'Furnizori EUR'], ['furnizori_usd', 'Furnizori USD'], ['furnizori_huf', 'Furnizori HUF'], ['clienti_ron', 'Clienți RON'], ['clienti_eur', 'Clienți EUR']];
const MONTHS = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'noi', 'dec'];
const num = (v: any) => v === '' || v == null ? null : Number(String(v).replace(',', '.'));

export default function SettingsTab({ data, save, saving }: { data: CashflowData; save: (body: { ops: any[]; sold?: boolean; prognoza?: any }) => void; saving: boolean }) {
  const s = data.setari;
  const [accounts, setAccounts] = useState<any[]>([]);
  const [form, setForm] = useState<any>({});
  useEffect(() => {
    setAccounts((s.conturi || []).map((a: any) => ({ ...a, sold: a.sold ?? '' })));
    setForm({ curs: s.curs ?? '', curs_usd: s.curs_usd ?? '', curs_huf: s.curs_huf ?? '', marja: s.marja ?? '', prag: s.prag ?? 0, saptamani: s.saptamani ?? 12, termene: { ...(s.termene || {}) },
      praguri: { ...RECON_DEFAULT, ...(s.praguri || {}) }, estInc: { on: !!s.estInc?.on, rInc: !!s.estInc?.rInc, luni: { ...(s.estInc?.luni || {}) }, sapt: { ...(s.estInc?.sapt || {}) } } });
  }, [s]);
  const total = useMemo(() => accounts.reduce((a, c) => a + (num(c.sold) || 0) * rateFor(s, c.moneda, 'in'), 0), [accounts, s]);
  const edit = (i: number, k: string, v: any) => setAccounts(list => list.map((a, j) => j === i ? { ...a, [k]: v } : a));
  const cleanAccounts = () => accounts.map(a => ({ ...a, iban: String(a.iban || '').replace(/\s/g, '').toUpperCase(), sold: num(a.sold) }));
  const saveBalances = () => {
    const conturi = cleanAccounts(), today = dnum(data.today)!;
    const flow = data.seniorError ? null : computeFlow({ ...data, setari: { ...s, conturi, soldTs: new Date().toISOString() } }, today);
    save({ ops: [{ colectie: 'setari', id: 'main', patch: { conturi } }], sold: true,
      prognoza: flow ? { sigur: Math.round(flow.chain['0'].end), estimat: Math.round(flow.chainE['0'].end), sapt: diso(monday(today)) } : undefined });
  };
  const saveRules = () => save({ ops: [{ colectie: 'setari', id: 'main', patch: {
    curs: num(form.curs), curs_usd: num(form.curs_usd), curs_huf: num(form.curs_huf), marja: num(form.marja), prag: num(form.prag) || 0, saptamani: Math.min(26, Math.max(4, Number(form.saptamani) || 12)),
    termene: Object.fromEntries(Object.entries(form.termene).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, Number(v)])),
    praguri: { verde: Number(form.praguri.verde) || 0, galben: Number(form.praguri.galben) || 0 },
    estInc: { ...form.estInc, luni: Object.fromEntries(Object.entries(form.estInc.luni).map(([k, v]) => [k, num(v) || 0])) },
  } }] });
  if (!form.estInc) return null;
  return <div className="space-y-8">
    <section className="space-y-3">
      <div><h2 className="text-lg font-semibold">Conturi bancare și solduri</h2><p className="text-sm text-muted-foreground">Când salvezi soldurile, aplicația reține momentul: plățile marcate înainte sunt considerate deja scăzute de bancă, cele marcate după se scad din săptămâna curentă.{s.soldTs ? ` Ultima introducere: ${new Date(s.soldTs).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' })}.` : ''}</p></div>
      <div className="overflow-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted"><tr className="text-left"><th className="px-3 py-2">Bancă</th><th className="px-3 py-2">IBAN</th><th className="px-3 py-2">Monedă</th><th className="px-3 py-2">Sold</th><th className="px-3 py-2" /></tr></thead>
          <tbody>{accounts.map((a, i) => <tr key={a.id} className="border-t">
            <td className="px-3 py-2"><Input aria-label={`Bancă cont ${i + 1}`} className="w-28" value={a.banca || ''} onChange={e => edit(i, 'banca', e.target.value)} /></td>
            <td className="px-3 py-2"><Input aria-label={`IBAN cont ${i + 1}`} className="w-72 font-mono" value={a.iban || ''} onChange={e => edit(i, 'iban', e.target.value)} /></td>
            <td className="px-3 py-2"><select aria-label={`Monedă cont ${i + 1}`} className="h-10 rounded-md border bg-background px-2" value={a.moneda} onChange={e => edit(i, 'moneda', e.target.value)}>{CCYS.map(c => <option key={c}>{c}</option>)}</select></td>
            <td className="px-3 py-2"><Input aria-label={`Sold ${a.banca} ${a.moneda}`} className="w-40 text-right" inputMode="decimal" value={a.sold} onChange={e => edit(i, 'sold', e.target.value)} /></td>
            <td className="px-3 py-2"><Button variant="ghost" size="icon" aria-label={`Șterge contul ${i + 1}`} onClick={() => setAccounts(l => l.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => setAccounts(l => [...l, { id: `c${Date.now().toString(36)}`, banca: '', iban: '', moneda: 'RON', sold: '' }])}>Adaugă cont</Button>
        <Button disabled={saving} onClick={saveBalances}>Salvează soldurile de acum</Button>
        <span className="text-sm">Total: <strong>{lei(total)} lei</strong></span>
      </div>
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Cursuri și perioadă</h2>
      <div className="flex flex-wrap gap-3">
        <label className="text-sm">Curs EUR<Input aria-label="Curs EUR" className="w-32" inputMode="decimal" value={form.curs} onChange={e => setForm({ ...form, curs: e.target.value })} /></label>
        <label className="text-sm">Curs USD<Input aria-label="Curs USD" className="w-32" inputMode="decimal" value={form.curs_usd} onChange={e => setForm({ ...form, curs_usd: e.target.value })} /></label>
        <label className="text-sm">Marjă schimb valutar (%)<Input aria-label="Marjă schimb valutar" className="w-32" inputMode="decimal" placeholder="2" value={form.marja} onChange={e => setForm({ ...form, marja: e.target.value })} /></label>
        <label className="text-sm">Prag sold minim (lei)<Input aria-label="Prag sold minim" className="w-32" inputMode="decimal" value={form.prag} onChange={e => setForm({ ...form, prag: e.target.value })} /></label>
        <label className="text-sm">Curs 100 HUF<Input aria-label="Curs 100 HUF" className="w-32" inputMode="decimal" value={form.curs_huf} onChange={e => setForm({ ...form, curs_huf: e.target.value })} /></label>
        <label className="text-sm">Săptămâni afișate (4–26)<Input type="number" min="4" max="26" aria-label="Săptămâni afișate" className="w-32" value={form.saptamani} onChange={e => setForm({ ...form, saptamani: e.target.value })} /></label>
      </div>
    </section>
    <section className="space-y-3">
      <div><h2 className="text-lg font-semibold">Termene implicite de plată (zile de la data facturii)</h2><p className="text-sm text-muted-foreground">Ordinea scadenței: mutată de tine → termenul partenerului → termenul implicit de aici → scadența din Senior. Lasă gol ca să rămână scadența din Senior.</p></div>
      <div className="flex flex-wrap gap-3">{SOURCES.map(([k, label]) => <label key={k} className="text-sm">{label}<Input type="number" min="0" aria-label={`Termen ${label}`} className="w-32" value={form.termene[k] ?? ''} onChange={e => setForm({ ...form, termene: { ...form.termene, [k]: e.target.value } })} /></label>)}</div>
    </section>
    <section className="space-y-3">
      <div><h2 className="text-lg font-semibold">Praguri „De verificat cu Senior”</h2><p className="text-sm text-muted-foreground">Presupun că extrasele se înregistrează zilnic în Senior.</p></div>
      <div className="flex flex-wrap gap-3">
        <label className="text-sm">Verde până la (zile)<Input type="number" min="0" aria-label="Prag verde" className="w-32" value={form.praguri.verde} onChange={e => setForm({ ...form, praguri: { ...form.praguri, verde: e.target.value } })} /></label>
        <label className="text-sm">Galben până la (zile)<Input type="number" min="0" aria-label="Prag galben" className="w-32" value={form.praguri.galben} onChange={e => setForm({ ...form, praguri: { ...form.praguri, galben: e.target.value } })} /></label>
      </div>
    </section>
    <section className="space-y-3">
      <div><h2 className="text-lg font-semibold">Încasări estimate pe lună (lei pe săptămână)</h2><p className="text-sm text-muted-foreground">Folosite doar în varianta „Estimat”: fiecare săptămână viitoare e ridicată până la suma lunii ei, dacă facturile emise sunt sub ea.</p></div>
      <div className="flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 text-sm"><Switch aria-label="Folosește estimări" checked={form.estInc.on} onCheckedChange={v => setForm({ ...form, estInc: { ...form.estInc, on: v } })} />Folosește estimări</label>
        <label className="flex items-center gap-2 text-sm"><Switch aria-label="Adună încasările restante la sold" checked={form.estInc.rInc} onCheckedChange={v => setForm({ ...form, estInc: { ...form.estInc, rInc: v } })} />Adună încasările restante la sold</label>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">{MONTHS.map((m, i) => <label key={m} className="text-sm">{m}<Input aria-label={`Estimare ${m}`} inputMode="numeric" value={form.estInc.luni[i + 1] ?? ''} onChange={e => setForm({ ...form, estInc: { ...form.estInc, luni: { ...form.estInc.luni, [i + 1]: e.target.value } } })} /></label>)}</div>
    </section>
    <Button disabled={saving} onClick={saveRules}>Salvează cursurile, termenele, pragurile și estimările</Button>
  </div>;
}
