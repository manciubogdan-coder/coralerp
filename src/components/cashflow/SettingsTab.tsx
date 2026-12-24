import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { CCYS, cleanIban, ibanOk, computeFlow, diso, dnum, monday, RECON_DEFAULT, rateFor } from '../../../supabase/functions/_shared/cashflowRules';
import { resetAdjustmentOps } from '@/lib/cashflowSettings';
import { type CashflowData, dayRo, isoWeek, lei } from '@/lib/cashflow';

const SOURCES = [['furnizori_ron', 'Furnizori RON'], ['furnizori_eur', 'Furnizori EUR'], ['furnizori_usd', 'Furnizori USD'], ['furnizori_huf', 'Furnizori HUF'], ['clienti_ron', 'Clienți RON'], ['clienti_eur', 'Clienți EUR']];
const FORMATS = [['xml', 'XML SEPA (pain.001)'], ['ing_mt100', 'TXT MT100 ING (RON, fără zip)'], ['ing_xml', 'XML ING (pain.001.001.09)'], ['bt_xls', 'CSV BT'], ['bt_xml', 'XML BT (.RXI / .RXA)']];
const MONTHS = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'noi', 'dec'];
const num = (v: any) => v === '' || v == null ? null : Number(String(v).replace(',', '.'));

export default function SettingsTab({ data, save, saving }: { data: CashflowData; save: (body: { ops: any[]; sold?: boolean; prognoza?: any }) => void; saving: boolean }) {
  const s = data.setari;
  const [accounts, setAccounts] = useState<any[]>([]);
  const [form, setForm] = useState<any>({});
  const [specialDay, setSpecialDay] = useState('');
  const [specialAmount, setSpecialAmount] = useState('');
  const weekStart = monday(dnum(data.today)!);
  const weeks = Array.from({ length: Math.min(26, Math.max(4, Number(form.saptamani) || 12)) - 1 }, (_, i) => weekStart + (i + 1) * 7);
  const moved = Object.entries(data.aj).filter(([, a]) => a.to || a.exclus);
  const addSpecial = () => {
    const day = specialDay || diso(weeks[0]), amount = num(specialAmount);
    if (amount == null || !Number.isFinite(amount) || amount < 0) { toast.error('Introdu o sumă de cel puțin 0 lei.'); return; }
    setForm((f: any) => ({ ...f, estInc: { ...f.estInc, sapt: { ...f.estInc.sapt, [day]: amount } } }));
    setSpecialAmount('');
  };
  const resetMoves = () => {
    if (!window.confirm('Resetezi scadențele mutate și excluderile manuale? Marcajele de plată rămân neschimbate.')) return;
    save({ ops: resetAdjustmentOps(data.aj).slice(0, 500) });
  };
  useEffect(() => {
    setAccounts((s.conturi || []).map((a: any) => ({ ...a, sold: a.sold ?? '' })));
    setForm({ firma: s.firma ?? '', cui: s.cui ?? '', bic: s.bic ?? '', curs_data: s.curs_data ?? '', iban_ron: s.iban_ron ?? '', iban_eur: s.iban_eur ?? '', iban_usd: s.iban_usd ?? '', iban_huf: s.iban_huf ?? '', curs: s.curs ?? '', curs_usd: s.curs_usd ?? '', curs_huf: s.curs_huf ?? '', marja: s.marja ?? '', prag: s.prag ?? 0, saptamani: s.saptamani ?? 12, termene: { ...(s.termene || {}) },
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
    firma: form.firma.trim(), cui: form.cui.trim(), bic: form.bic.trim().toUpperCase(), curs_data: form.curs_data,
    ...Object.fromEntries(CCYS.map(c => ['iban_' + c.toLowerCase(), cleanIban(form['iban_' + c.toLowerCase()])])),
    curs: num(form.curs), curs_usd: num(form.curs_usd), curs_huf: num(form.curs_huf), marja: num(form.marja), prag: num(form.prag) || 0, saptamani: Math.min(26, Math.max(4, Number(form.saptamani) || 12)),
    termene: Object.fromEntries(Object.entries(form.termene).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, Number(v)])),
    praguri: { verde: Number(form.praguri.verde) || 0, galben: Number(form.praguri.galben) || 0 },
    estInc: { ...form.estInc, luni: Object.fromEntries(Object.entries(form.estInc.luni).map(([k, v]) => [k, num(v) || 0])) },
  } }] });
  if (!form.estInc) return null;
  return <div className="space-y-8">
    <section className="space-y-3">
      <div><h2 className="text-lg font-semibold">Estimare încasări</h2><p className="text-sm text-muted-foreground">În fiecare săptămână viitoare se ia suma mai mare dintre facturile clienților și estimare; nu se adună estimarea peste facturi. Săptămâna curentă rămâne doar pe facturi. Suma specială înlocuiește media lunii pentru săptămâna aleasă (luni–duminică).</p></div>
      <div className="flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 text-sm"><Switch aria-label="Folosește estimări" checked={form.estInc.on} onCheckedChange={v => setForm({ ...form, estInc: { ...form.estInc, on: v } })} />Folosește estimări</label>
        <label className="flex items-center gap-2 text-sm"><Switch aria-label="Adună încasările restante la sold" checked={form.estInc.rInc} onCheckedChange={v => setForm({ ...form, estInc: { ...form.estInc, rInc: v } })} />Adună încasările restante la sold</label>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">{MONTHS.map((m, i) => <label key={m} className="text-sm">{m}<Input aria-label={`Estimare ${m}`} inputMode="numeric" value={form.estInc.luni[i + 1] ?? ''} onChange={e => setForm({ ...form, estInc: { ...form.estInc, luni: { ...form.estInc.luni, [i + 1]: e.target.value } } })} /></label>)}</div>
      <h3 className="font-semibold text-sm">Săptămâni cu sumă specială</h3>
      <div className="space-y-2">{Object.entries(form.estInc.sapt).sort(([a], [b]) => a.localeCompare(b)).map(([day, amount]) => <div key={day} className="flex flex-wrap items-center gap-3 text-sm"><span>S{isoWeek(dnum(day)!)} · {dayRo(day)} – {dayRo(dnum(day)! + 6)}</span><strong>{lei(Number(amount))} RON</strong><Button size="sm" variant="outline" aria-label={`Șterge estimarea ${day}`} onClick={() => { const sapt = { ...form.estInc.sapt }; delete sapt[day]; setForm({ ...form, estInc: { ...form.estInc, sapt } }); }}>Șterge</Button></div>)}
        {!Object.keys(form.estInc.sapt).length && <p className="text-sm text-muted-foreground">Nicio sumă specială.</p>}
        <div className="flex flex-wrap gap-3"><select aria-label="Săptămâna estimării speciale" className="h-10 rounded-md border bg-background px-2" value={specialDay || diso(weeks[0])} onChange={e => setSpecialDay(e.target.value)}>{weeks.map(d => <option key={d} value={diso(d)}>S{isoWeek(d)} · {dayRo(d)} – {dayRo(d + 6)}</option>)}</select><Input aria-label="Sumă specială" className="w-40" inputMode="decimal" value={specialAmount} onChange={e => setSpecialAmount(e.target.value)} placeholder="sumă în lei" /><Button variant="outline" onClick={addSpecial}>Adaugă săptămâna</Button></div>
        <p className="text-xs text-muted-foreground">Adăugarea și ștergerea sunt salvate doar când apeși butonul de mai jos.</p>
      </div>
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Setări · cursuri și perioadă</h2>
      <div className="flex flex-wrap gap-3">
        <label className="text-sm">Data cursului<Input type="date" aria-label="Data cursului" value={form.curs_data} onChange={e => setForm({ ...form, curs_data: e.target.value })} /></label>
        <label className="text-sm">Curs EUR<Input aria-label="Curs EUR" className="w-32" inputMode="decimal" value={form.curs} onChange={e => setForm({ ...form, curs: e.target.value })} /></label>
        <label className="text-sm">Curs USD<Input aria-label="Curs USD" className="w-32" inputMode="decimal" value={form.curs_usd} onChange={e => setForm({ ...form, curs_usd: e.target.value })} /></label>
        <label className="text-sm">Marjă schimb valutar (%)<Input aria-label="Marjă schimb valutar" className="w-32" inputMode="decimal" placeholder="2" value={form.marja} onChange={e => setForm({ ...form, marja: e.target.value })} /></label>
        <label className="text-sm">Prag sold minim (lei)<Input aria-label="Prag sold minim" className="w-32" inputMode="decimal" value={form.prag} onChange={e => setForm({ ...form, prag: e.target.value })} /></label>
        <label className="text-sm">Curs 100 HUF<Input aria-label="Curs 100 HUF" className="w-32" inputMode="decimal" value={form.curs_huf} onChange={e => setForm({ ...form, curs_huf: e.target.value })} /></label>
        <label className="text-sm">Săptămâni afișate (4–26)<Input type="number" min="4" max="26" aria-label="Săptămâni afișate" className="w-32" value={form.saptamani} onChange={e => setForm({ ...form, saptamani: e.target.value })} /></label>
      </div>
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Firma plătitoare</h2>
      <div className="flex flex-wrap gap-3">{[['firma', 'Firma plătitoare'], ['cui', 'CUI firmă'], ['bic', 'BIC bancă (opțional)'], ...CCYS.map(c => ['iban_' + c.toLowerCase(), 'IBAN plătitor ' + c])].map(([k, label]) => <label key={k} className="text-sm">{label}<Input aria-label={label} className="w-64" value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>)}</div>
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
    <Button disabled={saving} onClick={saveRules}>Salvează cursurile, termenele, pragurile și estimările</Button>
    <section className="space-y-3">
      <div><h2 className="text-lg font-semibold">Conturi bancare și solduri</h2><p className="text-sm text-muted-foreground">Când salvezi soldurile, aplicația reține momentul: plățile marcate înainte sunt considerate deja scăzute de bancă, cele marcate după se scad din săptămâna curentă.{s.soldTs ? ` Ultima introducere: ${new Date(s.soldTs).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' })}.` : ''}</p></div>
      <div className="overflow-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted"><tr className="text-left"><th className="px-3 py-2">Bancă</th><th className="px-3 py-2">IBAN</th><th className="px-3 py-2">Monedă</th><th className="px-3 py-2">BIC</th><th className="px-3 py-2">Format fișier bancă</th><th className="px-3 py-2">Sold</th><th className="px-3 py-2" /></tr></thead>
          <tbody>{accounts.map((a, i) => <tr key={a.id} className="border-t">
            <td className="px-3 py-2"><Input aria-label={`Bancă cont ${i + 1}`} className="w-28" value={a.banca || ''} onChange={e => edit(i, 'banca', e.target.value)} /></td>
            <td className="px-3 py-2"><Input aria-label={`IBAN cont ${i + 1}`} className="w-72 font-mono" value={a.iban || ''} onChange={e => edit(i, 'iban', e.target.value)} /><span className={ibanOk(a.iban) ? 'text-primary text-xs' : 'text-destructive text-xs'}>{a.iban ? (ibanOk(a.iban) ? 'valid' : 'invalid') : 'lipsă'}</span></td>
            <td className="px-3 py-2"><select aria-label={`Monedă cont ${i + 1}`} className="h-10 rounded-md border bg-background px-2" value={a.moneda} onChange={e => edit(i, 'moneda', e.target.value)}>{CCYS.map(c => <option key={c}>{c}</option>)}</select></td>
            <td className="px-3 py-2"><Input aria-label={`BIC cont ${i + 1}`} className="w-32" value={a.bic || ''} onChange={e => edit(i, 'bic', e.target.value.toUpperCase())} /></td>
            <td className="px-3 py-2"><select aria-label={`Format fișier cont ${i + 1}`} className="h-10 rounded-md border bg-background px-2" value={a.format === 'ing_xls' ? 'ing_mt100' : a.format || (/ING/i.test(a.banca) ? (a.moneda === 'RON' ? 'ing_mt100' : 'ing_xml') : /BT|TRANSILVANIA/i.test(a.banca) ? (a.moneda === 'RON' ? 'bt_xls' : 'bt_xml') : 'xml')} onChange={e => edit(i, 'format', e.target.value)}>{FORMATS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></td>
            <td className="px-3 py-2"><Input aria-label={`Sold ${a.banca} ${a.moneda}`} className="w-40 text-right" inputMode="decimal" value={a.sold} onChange={e => edit(i, 'sold', e.target.value)} /></td>
            <td className="px-3 py-2"><Button variant="ghost" size="icon" aria-label={`Șterge contul ${i + 1}`} onClick={() => setAccounts(l => l.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => setAccounts(l => [...l, { id: `c${Date.now().toString(36)}`, banca: '', iban: '', moneda: 'RON', sold: '' }])}>Adaugă cont</Button>
        <Button variant="outline" disabled={saving} onClick={() => save({ ops: [{ colectie: 'setari', id: 'main', patch: { conturi: cleanAccounts() } }] })}>Salvează conturile fără actualizarea soldului</Button>
        <Button disabled={saving} onClick={saveBalances}>Salvează soldurile de acum</Button>
        <span className="text-sm">Total: <strong>{lei(total)} lei</strong></span>
        <p className="w-full text-xs text-muted-foreground">BIC și formatul se salvează împreună cu conturile. Generarea fișierelor ING/BT nu este încă disponibilă.</p>
      </div>
    </section>
    <div className="text-sm text-muted-foreground">{moved.length} facturi mutate sau excluse manual. {moved.length > 0 && <Button variant="link" disabled={saving} onClick={resetMoves}>Resetează mutările{moved.length > 500 ? ' (primele 500)' : ''}</Button>}<p className="text-xs">Resetarea păstrează toate marcajele de plată și loturile trimise la bancă.</p></div>
  </div>;
}
