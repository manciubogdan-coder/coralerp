import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { ChevronDown, ChevronRight, Download } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { diso, dnum, normName, r2, rateFor } from '../../../supabase/functions/_shared/cashflowRules';
import { type CashflowData, type SaveOp, dayRo, money } from '@/lib/cashflow';
import { Chip, Field, NUM, Panel, TD, TH, useUrlState } from './ui';
import { cn } from '@/lib/utils';

const ym = (pm: string) => { const [y, m] = String(pm || '').split('-'); return m ? `${['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'][+m - 1]} ${y}` : ''; };
const dayOf = (l: any) => String(l.dataExec || String(l.creat || '').slice(0, 10));

export default function BankTab({ data, save, saving }: { data: CashflowData; save: (ops: SaveOp[]) => void; saving: boolean }) {
  const { get, set } = useUrlState();
  const today = dnum(data.today)!, from = get('din') || diso(today - 30), to = get('pana') || diso(today + 30);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const lots = data.loturi.filter(l => dayOf(l) >= from && dayOf(l) <= to).sort((a, b) => String(b.creat).localeCompare(String(a.creat)));
  const line = (l: any, it: any): [string, string, number] => {
    if (l.tip === 'fixe') { const f = data.fixe.find(x => x.id === it.fid); return [it.beneficiar || f?.beneficiar || f?.nume || it.nume || 'Plată fixă', f?.nume || it.nume || 'plată fixă', +it.amount || 0]; }
    if (l.tip === 'salarii') return [data.angNume[String(it.marca)] || `Marca ${it.marca}`, 'salariu', +it.amount || 0];
    const [, doc, part] = String(it.key || '').split('|'); return [part || it.beneficiar || '?', doc || '', +it.amount || 0];
  };
  /** Undo a lot: every payment it marked returns to the cash flow, then the lot is removed. */
  const undo = (l: any) => {
    if (!window.confirm(`Anulezi lotul din ${dayRo(dayOf(l))} (${money(l.total)} ${l.ccy})? Plățile din el revin în cash flow.`)) return;
    const ops: SaveOp[] = [];
    if (l.tip === 'fixe') {
      // One change per fixed payment: a lot can hold several dates of the same payment.
      const by = new Map<string, string[]>();
      for (const it of l.items || []) by.set(it.fid, [...(by.get(it.fid) || []), String(it.orig)]);
      for (const [fid, origs] of by) { const f = data.fixe.find(x => x.id === fid); if (!f) continue;
        ops.push({ colectie: 'fixe', id: f.id, patch: f.tip === 'unic' && !origs.some(o => o.startsWith('am:')) ? { achitat: false, achitatTs: null } : { platiteOcc: Object.fromEntries(Object.entries(f.platiteOcc || {}).filter(([k]) => !origs.includes(k))) } }); }
    } else if (l.tip === 'salarii') {
      const f = data.fixe.find(x => x.id === `st-${l.pm}-net`);
      if (f) { const rest = (f.platiteSal || []).filter((x: any) => x.lot !== l.id);
        ops.push({ colectie: 'fixe', id: f.id, patch: (f.platiteSal || []).some((x: any) => x.lot === l.id) ? { platiteSal: rest.length ? rest : null } : { platit: r2((+f.platit || 0) - l.total) > 0.005 ? r2((+f.platit || 0) - l.total) : null } }); }
    } else for (const it of l.items || []) {
      const a = data.aj[it.key]; if (!a) continue;
      const p: Record<string, any> = {};
      if (a.lot === l.id) { p.lot = null; p.sursa_marcaj = null; p.conf = null; p.restM = null; if (a.achitat || a.marcat_la) { p.achitat = null; p.marcat_la = null; p.suma = null; } else { const left = r2((+a.platit || 0) - it.amount); p.platit = left > 0.005 ? left : null; } }
      if (a.achPart) { const parts = a.achPart.filter((x: any) => x.lot !== l.id); p.achPart = parts.length ? parts : null; }
      if (Object.keys(p).length) ops.push({ colectie: 'ajustari', id: it.key, patch: p });
    }
    save([...ops, { colectie: 'loturi', id: l.id, remove: true }]);
  };
  const excel = () => {
    const ls = lots.filter(l => l.tip !== 'salarii').sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
    if (!ls.length) { toast.info('Nicio plată la furnizori în perioada aleasă.'); return; }
    const title = `${dayRo(from)} – ${dayRo(to)}`, det: any[][] = [[`Plăți la bancă pe furnizori – ${title}`], [], ['Data plății', 'Lot', 'Cont plătitor', 'Furnizor', 'Document', 'Sumă', 'Monedă', 'Sumă RON']], sum = new Map<string, any>();
    for (const l of ls) for (const it of l.items || []) {
      const [p, doc, a] = line(l, it), amt = r2(a), ron = r2(amt * rateFor(data.setari, l.ccy || 'RON', 'out')), k = `${normName(p)}|${l.ccy}`, x = sum.get(k) || { p, ccy: l.ccy || 'RON', n: 0, s: 0, ron: 0, first: '', last: '' };
      det.push([dayRo(dayOf(l)), l.id, l.cont || '', p, doc, amt, l.ccy || 'RON', ron]);
      x.n++; x.s += amt; x.ron += ron; if (!x.first || dayOf(l) < x.first) x.first = dayOf(l); if (dayOf(l) > x.last) x.last = dayOf(l); sum.set(k, x);
    }
    const rows = [...sum.values()].sort((a, b) => b.ron - a.ron);
    const s1 = [[`Total pe furnizori – ${title}`], [], ['Furnizor', 'Nr. documente', 'Sumă plătită', 'Monedă', 'Sumă RON', 'Prima plată', 'Ultima plată', 'IBAN'],
      ...rows.map(x => [x.p, x.n, r2(x.s), x.ccy, r2(x.ron), dayRo(x.first), dayRo(x.last), String(data.part[normName(x.p)]?.iban || '')]), [], ['TOTAL RON', rows.reduce((a, x) => a + x.n, 0), '', '', r2(rows.reduce((a, x) => a + x.ron, 0))]];
    const book = XLSX.utils.book_new(), w1 = XLSX.utils.aoa_to_sheet(s1), w2 = XLSX.utils.aoa_to_sheet(det);
    w1['!cols'] = [40, 12, 14, 8, 14, 12, 12, 28].map(wch => ({ wch })); w2['!cols'] = [12, 18, 30, 40, 22, 14, 8, 14].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(book, w1, 'Pe furnizori'); XLSX.utils.book_append_sheet(book, w2, 'Detaliat pe facturi'); XLSX.writeFile(book, `plati_furnizori_${from}_${to}.xlsx`);
  };
  return <Panel title="Plăți trimise la bancă" hint="Fișierele generate cu „Trimite la bancă”. Apasă pe un lot ca să vezi ce conține. Anulează lotul dacă banca l-a respins."
    actions={<>
      <Field label="Din"><Input type="date" aria-label="Din" className="h-9 w-40 text-foreground" value={from} onChange={e => set({ din: e.target.value })} /></Field>
      <Field label="Până la"><Input type="date" aria-label="Până la" className="h-9 w-40 text-foreground" value={to} onChange={e => set({ pana: e.target.value })} /></Field>
      <Button variant="outline" size="sm" className="h-9" onClick={excel} title="Plățile la furnizori trimise la bancă în perioadă (după data plății), pe furnizori și pe facturi"><Download className="h-4 w-4 mr-1" />Excel pe furnizori</Button>
    </>}>
    <div className="overflow-auto"><table className="w-full text-sm">
      <thead><tr className="border-b"><th className="w-8" /><th className={cn(TH, 'text-left')}>Generat</th><th className={cn(TH, 'text-left')}>Data plății</th><th className={cn(TH, 'text-left')}>Tip</th><th className={cn(TH, 'text-left')}>Monedă</th><th className={cn(TH, 'text-right')}>Plăți</th><th className={cn(TH, 'text-right')}>Documente</th><th className={cn(TH, 'text-right')}>Total</th><th /></tr></thead>
      <tbody>{lots.map(l => { const isOpen = open.has(l.id); return <React.Fragment key={l.id}>
        <tr className="border-b cursor-pointer hover:bg-muted/40" onClick={() => setOpen(s => { const n = new Set(s); isOpen ? n.delete(l.id) : n.add(l.id); return n; })}>
          <td className="pl-3"><button aria-label={`${isOpen ? 'Ascunde' : 'Arată'} lotul ${l.id}`} aria-expanded={isOpen}>{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button></td>
          <td className={cn(TD, 'whitespace-nowrap')}>{l.creat ? new Date(l.creat).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' }) : '—'}</td><td className={cn(TD, 'whitespace-nowrap')}>{dayRo(dayOf(l))}</td>
          <td className={TD}><Chip>{l.tip === 'salarii' ? `salarii ${ym(l.pm)}` : l.tip === 'fixe' ? 'plăți fixe' : 'furnizori'}</Chip></td>
          <td className={TD}>{l.ccy}{l.cont && <div className="text-xs text-muted-foreground">din {String(l.cont).split(' ')[0]} …{String(l.cont).slice(-4)}</div>}</td>
          <td className={cn(TD, NUM)}>{l.nrPlati}</td><td className={cn(TD, NUM)}>{(l.items || []).length}</td><td className={cn(TD, NUM, 'font-semibold')}>{money(l.total)}</td>
          <td className={TD}><Button size="sm" variant="outline" className="text-destructive" disabled={saving} aria-label={`Anulează lotul ${l.id}`} onClick={e => { e.stopPropagation(); undo(l); }}>Anulează lotul</Button></td>
        </tr>
        {isOpen && <tr className="border-b bg-muted/30"><td /><td colSpan={8} className="pb-3 pr-3"><table className="w-full text-sm">
          <thead><tr><th className={cn(TH, 'text-left')}>{l.tip === 'salarii' ? 'Angajat' : 'Partener'}</th><th className={cn(TH, 'text-left')}>{l.tip === 'salarii' ? '' : 'Document'}</th><th className={cn(TH, 'text-right')}>Sumă</th></tr></thead>
          <tbody>{(l.items || []).map((it: any, n: number) => { const [p, doc, a] = line(l, it); return <tr key={n} className="border-t"><td className="px-3 py-1.5">{p}</td><td className="px-3 py-1.5">{doc}</td><td className={cn('px-3 py-1.5', NUM)}>{money(a)} {l.ccy}</td></tr>; })}</tbody>
        </table></td></tr>}
      </React.Fragment>; })}
      {!lots.length && <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">Niciun lot în perioada aleasă.</td></tr>}</tbody>
    </table></div>
    <p className="border-t px-4 py-3 text-xs text-muted-foreground">{lots.length} din {data.loturi.length} loturi. Generarea unui fișier nou pentru bancă (ING, BT) nu este încă disponibilă aici.</p>
  </Panel>;
}
