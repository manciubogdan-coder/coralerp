import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CATEG, CCYS, DIVERSE, dnum, fixedOccurrences, monday, weekCount } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, type SaveOp, dayRo, money } from '@/lib/cashflow';
import { Chip, Field, NUM, Panel, TD, TH, nativeSelect } from './ui';
import { cn } from '@/lib/utils';

const ZILE = ['', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă', 'Duminică'];
const empty = (diverse: boolean) => ({ nume: '', categorie: diverse ? DIVERSE : 'Salarii', tip: diverse ? 'unic' : 'lunar', zi: '25', data: '', suma: '', moneda: 'RON', de_la: '', pana_la: '', beneficiar: '', iban: '', cui: '', detalii: '', dosar: '' });
const amountOf = (v: any) => Number(String(v).replace(/\s/g, '').replace(',', '.'));

/** Plăți fixe (salaries, taxes, instalments, leasing) and, with `diverse`, the one-off other payments: same records, different category. */
export default function FixedTab({ data, save, saving, diverse = false }: { data: CashflowData; save: (ops: SaveOp[]) => void; saving: boolean; diverse?: boolean }) {
  const today = dnum(data.today)!;
  const mine = (f: any) => (f.categorie === DIVERSE) === diverse;
  const list = useMemo(() => data.fixe.filter(mine).sort((a, b) => diverse ? String(b.data || '').localeCompare(String(a.data || '')) : (a.categorie || '').localeCompare(b.categorie || '', 'ro') || String(a.nume).localeCompare(String(b.nume), 'ro')), [data.fixe, diverse]); // eslint-disable-line react-hooks/exhaustive-deps
  const occ = useMemo(() => fixedOccurrences(data.fixe.filter(mine), data.setari, today).filter(o => !o.paid && !String(o.orig).startsWith('ps:')).sort((a, b) => (a.date ?? 0) - (b.date ?? 0)), [data, today, diverse]); // eslint-disable-line react-hooks/exhaustive-deps
  const rates = useMemo(() => diverse ? [] : data.esal.flatMap(e => (e.rate || []).filter((r: any) => !(e.platite || []).includes(r.n)).map((r: any) => ({ e, r, d: dnum(r.d) })))
    .filter(x => x.d != null && x.d <= monday(today) + 7 * weekCount(data.setari) - 1).sort((a, b) => a.d! - b.d!), [data, today, diverse]);
  const [form, setForm] = useState<any>(empty(diverse));
  const [move, setMove] = useState<{ o: any; to: string } | null>(null);
  const field = (k: string, v: string) => setForm((f: any) => ({ ...f, [k]: v }));
  const cats = [...new Set([...CATEG, ...data.fixe.map(f => f.categorie).filter(c => c && c !== DIVERSE), form.categorie])].filter(c => c !== DIVERSE);
  const valid = form.nume.trim() && amountOf(form.suma) > 0 && (form.tip === 'unic' ? !!form.data : Number(form.zi) >= 1);
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); if (!valid) return;
    const { id, ...f } = form;
    save([{ colectie: 'fixe', id: id || `pf${Date.now().toString(36)}`, patch: { ...f, nume: f.nume.trim(), suma: amountOf(f.suma), zi: Number(f.zi) || 1, iban: String(f.iban || '').replace(/\s/g, '').toUpperCase(), sursa: f.sursa || (diverse ? 'diverse' : 'manual') } }]);
    setForm(empty(diverse));
  };
  const edit = (f: any) => { setForm({ ...empty(diverse), ...f, suma: String(f.suma ?? ''), zi: String(f.zi ?? 25) }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const togglePaid = (f: any) => save([{ colectie: 'fixe', id: f.id, patch: f.achitat ? { achitat: false, achitatTs: null } : { achitat: true, achitatTs: '@now' } }]);
  const pay = (o: any) => save([{ colectie: 'fixe', id: o.f.id, patch: o.f.tip === 'unic' ? { achitat: true, achitatTs: '@now' } : { platiteOcc: { ...(o.f.platiteOcc || {}), [o.orig]: '@now' } } }]);
  const doMove = () => { if (!move) return; const f = move.o.f; save([{ colectie: 'fixe', id: f.id, patch: f.tip === 'unic' ? { data: move.to } : { mutari: { ...(f.mutari || {}), [move.o.orig]: move.to } } }]); setMove(null); };
  const when = (f: any) => f.tip === 'unic' ? <>{dayRo(f.data)} {f.achitat && <Chip tone="ok">achitat</Chip>}</> : f.tip === 'saptamanal' ? `în fiecare ${(ZILE[+f.zi || 1] || '').toLowerCase()}` : `lunar, ziua ${+f.zi >= 31 ? 'ultima' : f.zi}`;
  const input = (k: string, label: string, props: any = {}, cls = '') => <Field label={label} className={cls}><Input aria-label={label} className="h-9 text-foreground" value={form[k] ?? ''} onChange={e => field(k, e.target.value)} {...props} /></Field>;
  const select = (k: string, label: string, options: string[][]) => <Field label={label}><select aria-label={label} className={cn(nativeSelect, 'h-9')} value={form[k]} onChange={e => field(k, e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>;

  return <div className="space-y-4">
    <Panel title={form.id ? 'Modifică plata' : diverse ? 'Adaugă plată diversă' : 'Adaugă plată fixă'} hint={diverse ? 'Plăți care nu au factură în Senior: proforme, avansuri, restituiri, plăți cu cardul.' : 'Salarii, contribuții, rate ANAF, rate bancare, leasing, transferuri în grup.'}>
      <form onSubmit={submit} className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {input('nume', 'Denumire', { placeholder: diverse ? 'ex. proformă nr. 123, motorină' : 'ex. Salarii luna precedentă', required: true }, diverse ? 'xl:col-span-2' : '')}
        {!diverse && select('categorie', 'Categorie', cats.map(c => [c, c]))}
        {input('suma', 'Sumă', { inputMode: 'decimal', required: true })}
        {select('moneda', 'Monedă', CCYS.map(c => [c, c]))}
        {!diverse && select('tip', 'Frecvență', [['lunar', 'Lunar'], ['saptamanal', 'Săptămânal'], ['unic', 'O singură dată']])}
        {!diverse && (form.tip === 'saptamanal' ? select('zi', 'Ziua săptămânii', ZILE.slice(1).map((z, i) => [String(i + 1), z])) : input('zi', 'Ziua din lună (31 = ultima)', { type: 'number', min: 1, max: 31, disabled: form.tip === 'unic' }))}
        {input('data', diverse ? 'Data plății' : 'Data (o singură dată)', { type: 'date', disabled: form.tip !== 'unic' })}
        {!diverse && input('de_la', 'Începe din', { type: 'date', disabled: form.tip === 'unic' })}
        {!diverse && input('pana_la', 'Până la', { type: 'date', disabled: form.tip === 'unic' })}
        {input('beneficiar', 'Beneficiar (pentru plata la bancă)', { placeholder: 'ex. Trezoreria Oradea, BCR Leasing' })}
        {input('iban', 'IBAN beneficiar', { placeholder: 'RO..', className: 'h-9 font-mono text-foreground' })}
        {input('cui', 'CUI beneficiar')}
        {input('detalii', 'Detalii plată', { placeholder: 'ex. rata leasing contract 123' })}
        {!diverse && input('dosar', 'Nr. dosar (ANAF, executare, eșalonare)', { placeholder: 'ex. dosar fiscal 12345/2026' })}
        <div className="flex items-end gap-2"><Button type="submit" disabled={!valid || saving}>{form.id ? 'Salvează' : 'Adaugă'}</Button>{form.id && <Button type="button" variant="outline" onClick={() => setForm(empty(diverse))}>Renunță</Button>}</div>
      </form>
    </Panel>

    <Panel title={diverse ? 'Plăți diverse' : 'Plăți fixe'} hint={`${list.length} înregistrări`}>
      <div className="overflow-auto max-h-[640px]"><table className="w-full text-sm">
        <thead className="sticky top-0 bg-card"><tr className="border-b"><th className={cn(TH, 'text-left')}>Denumire</th><th className={cn(TH, 'text-left')}>{diverse ? 'Fel' : 'Categorie'}</th><th className={cn(TH, 'text-left')}>Când</th><th className={cn(TH, 'text-right')}>Sumă</th>{!diverse && <th className={cn(TH, 'text-left')}>Perioadă</th>}<th /></tr></thead>
        <tbody>{list.map(f => <tr key={f.id} className="border-b">
          <td className={TD}>{f.nume}{(f.iban || f.dosar) && <div className="text-xs text-muted-foreground">{f.iban && <>{f.beneficiar} · <span className="font-mono">{f.iban}</span></>}{f.iban && f.dosar ? ' · ' : ''}{f.dosar && `dosar ${f.dosar}`}</div>}</td>
          <td className={TD}>{diverse ? f.fel || '—' : f.categorie}</td><td className={cn(TD, 'whitespace-nowrap')}>{when(f)}</td><td className={cn(TD, NUM)}>{money(+f.suma)} {f.moneda || 'RON'}</td>
          {!diverse && <td className={cn(TD, 'whitespace-nowrap text-muted-foreground')}>{f.tip === 'unic' ? '' : `${f.de_la ? dayRo(f.de_la) : 'acum'} → ${f.pana_la ? dayRo(f.pana_la) : 'fără termen'}`}</td>}
          <td className={TD}><div className="flex flex-nowrap justify-end gap-1">
            {f.tip === 'unic' && <Button size="sm" variant="outline" disabled={saving} aria-label={`${f.achitat ? 'Nu e achitat' : 'Achitat'} ${f.nume}`} onClick={() => togglePaid(f)}>{f.achitat ? 'Nu e achitat' : 'Achitat'}</Button>}
            <Button size="sm" variant="outline" aria-label={`Modifică ${f.nume}`} onClick={() => edit(f)}>Modifică</Button>
            <Button size="sm" variant="outline" className="text-destructive" disabled={saving} aria-label={`Șterge ${f.nume}`} onClick={() => window.confirm(`Ștergi plata „${f.nume}”?`) && save([{ colectie: 'fixe', id: f.id, remove: true }])}>Șterge</Button>
          </div></td></tr>)}
          {!list.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">{diverse ? 'Nicio plată diversă.' : 'Nicio plată fixă. Adaugă salariile și ratele ANAF mai sus.'}</td></tr>}</tbody>
      </table></div>
    </Panel>

    <Panel title="De plătit în perioada afișată în cash flow" hint="Fiecare scadență neachitată, cu restanțele marcate. De aici o achiți sau o amâni.">
      <div className="overflow-auto max-h-[480px]"><table className="w-full text-sm">
        <thead className="sticky top-0 bg-card"><tr className="border-b"><th className={cn(TH, 'text-left')}>Data</th><th className={cn(TH, 'text-left')}>Plată</th><th className={cn(TH, 'text-left')}>Categorie</th><th className={cn(TH, 'text-right')}>Sumă</th><th /></tr></thead>
        <tbody>{occ.map(o => <tr key={o.f.id + o.orig} className="border-b">
          <td className={cn(TD, 'whitespace-nowrap')}>{dayRo(o.date)} {o.moved && <Chip>amânată</Chip>} {o.col === 'R' && <Chip tone="bad">restantă</Chip>}</td>
          <td className={TD}>{o.f.nume}</td><td className={TD}>{o.f.categorie}</td><td className={cn(TD, NUM)}>{money(o.amt)} {o.f.moneda || 'RON'}</td>
          <td className={TD}><div className="flex justify-end gap-1"><Button size="sm" disabled={saving} aria-label={`Achitat ${o.f.nume} ${dayRo(o.date)}`} onClick={() => pay(o)}>Achitat</Button><Button size="sm" variant="outline" aria-label={`Amână ${o.f.nume} ${dayRo(o.date)}`} onClick={() => setMove({ o, to: '' })}>Amână</Button></div></td></tr>)}
          {!occ.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">Nimic neachitat în perioada afișată.</td></tr>}</tbody>
      </table></div>
    </Panel>

    {!diverse && <Panel title="Eșalonări și credite · rate de plătit" hint={`${data.esal.length} eșalonări și credite`}>
      <div className="overflow-auto max-h-[420px]"><table className="w-full text-sm">
        <thead className="sticky top-0 bg-card"><tr className="border-b"><th className={cn(TH, 'text-left')}>Data</th><th className={cn(TH, 'text-left')}>Eșalonare / credit</th><th className={cn(TH, 'text-left')}>Rata</th><th className={cn(TH, 'text-right')}>Sumă</th><th /></tr></thead>
        <tbody>{rates.map(({ e, r, d }) => <tr key={e.id + r.n} className="border-b">
          <td className={cn(TD, 'whitespace-nowrap')}>{dayRo(d)} {d! < monday(today) && <Chip tone="bad">restantă</Chip>}</td><td className={TD}>{e.nume}</td><td className={TD}>{r.n}</td><td className={cn(TD, NUM)}>{money(r.t)} {e.moneda || 'RON'}</td>
          <td className={cn(TD, 'text-right')}><Button size="sm" disabled={saving} aria-label={`Achitat rata ${r.n} ${e.nume}`} onClick={() => save([{ colectie: 'esalonari', id: e.id, patch: { platite: [...(e.platite || []), r.n], platiteTs: { ...(e.platiteTs || {}), [r.n]: '@now' } } }])}>Achitat</Button></td></tr>)}
          {!rates.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">Nicio rată neachitată în perioada afișată.</td></tr>}</tbody>
      </table></div>
    </Panel>}

    <Dialog open={!!move} onOpenChange={o => !o && setMove(null)}>
      <DialogContent><DialogHeader><DialogTitle>Amână plata · {move?.o.f.nume}</DialogTitle></DialogHeader>
        <div className="flex gap-2"><Input type="date" aria-label="Data nouă" value={move?.to || ''} onChange={e => setMove(m => m && { ...m, to: e.target.value })} /><Button disabled={!move?.to || saving} onClick={doMove}>Amână</Button></div>
      </DialogContent>
    </Dialog>
  </div>;
}
