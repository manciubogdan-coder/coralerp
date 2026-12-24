import { describe, expect, it } from 'bun:test';
import { computeFlow, dnum, dueOf, invoiceItems, reconColor, reconList, seniorOpenRow, staleMarks, withKeys } from '../../supabase/functions/_shared/cashflowRules';

const today = dnum('2026-12-24')!; // Thursday; the week starts Monday 21.12
const setari = { curs: 5, marja: 0, saptamani: 12, conturi: [{ moneda: 'RON', sold: 1000 }, { moneda: 'EUR', sold: 100 }], soldTs: '2026-12-23T08:00:00.000Z' };
const row = (o: any = {}) => ({ key: 'furnizori_ron|FF / 1|ACME', src: 'furnizori_ron', dir: 'out' as const, ccy: 'RON', partener: 'ACME', doc: 'FF / 1', data: '2026-12-01', scad: '2026-12-31', rest: 100, tipd: 'FF', val: 100, ...o });
const state = (rows: any[], aj: any = {}, part: any = {}, extra: any = {}) => ({ rows, aj, part, setari: { ...setari, ...extra.setari }, fixe: extra.fixe || [], esal: extra.esal || [] });

describe('Cash flow · citirea din Senior', () => {
  it('11 = client, 12 = furnizor cu semnul inversat; alte coduri și alte monede nu intră', () => {
    expect(seniorOpenRow({ ts: 121101, val: 1, pn: ' ACME ', ser: 'DA ', nr: '5947', dd: '2026-12-21', sc: '2027-01-04', tot: -673.14, rest: -673.14, td: 'FF' }))
      .toEqual({ src: 'furnizori_ron', dir: 'out', ccy: 'RON', partener: 'ACME', doc: 'DA  / 5947', data: '2026-12-21', scad: '2027-01-04', rest: 673.14, tipd: 'FF', val: 673.14 });
    expect(seniorOpenRow({ ts: 111101, val: 20, pn: 'X', ser: 'CBG', nr: '1', tot: 10, rest: 10 })!.rest).toBe(10);
    expect(seniorOpenRow({ ts: 111101, val: 20, pn: 'X', ser: 'CBG', nr: '1', tot: 10, rest: 10 })!.src).toBe('clienti_eur');
    expect(seniorOpenRow({ ts: 211101, val: 1, rest: 5 })).toBeNull();
    expect(seniorOpenRow({ ts: 111101, val: 7, rest: 5 })).toBeNull();
  });
  it('cheia = sursă|document|partener; documentele repetate primesc și scadența și restul', () => {
    const [a, b, c] = withKeys([row({ doc: 'A / 1' }), row({ doc: 'B / 2', scad: '2026-12-10', rest: 5 }), row({ doc: 'B / 2', scad: '2026-12-20', rest: 7 })]);
    expect(a.key).toBe('furnizori_ron|A / 1|ACME');
    expect(b.key).toBe('furnizori_ron|B / 2|ACME|2026-12-10|5');
    expect(c.key).toBe('furnizori_ron|B / 2|ACME|2026-12-20|7');
  });
});

describe('Cash flow · scadența (4.1)', () => {
  const r = row();
  it('ordinea: mutată manual, termenul partenerului, termenul implicit, scadența Senior', () => {
    expect(dueOf(r, { to: '2027-01-15' }, { termen: 10 }, { termene: { furnizori_ron: 20 } })).toEqual({ due: dnum('2027-01-15'), how: 'mutat' });
    expect(dueOf(r, {}, { termen: 10 }, { termene: { furnizori_ron: 20 } })).toEqual({ due: dnum('2026-12-11'), how: 'termen' });
    expect(dueOf(r, {}, {}, { termene: { furnizori_ron: 20 } })).toEqual({ due: dnum('2026-12-21'), how: 'implicit' });
    expect(dueOf(r, {}, undefined, {})).toEqual({ due: dnum('2026-12-31'), how: 'senior' });
  });
  it('regula zilelor de plată mută scadența pe următoarea zi permisă', () => {
    // 31.12.2026 is a Thursday; only Tuesdays (2) allowed → 05.01.2027
    expect(dueOf(r, {}, { plata: { baza: 'scadenta', zile: [2] } }, {})).toEqual({ due: dnum('2027-01-05'), how: 'regula' });
  });
});

describe('Cash flow · stările unei plăți și soldul (4.2, 4.3)', () => {
  it('factura marcată iese din cash flow dacă soldul a fost introdus după marcaj', () => {
    const st = state([row()], { 'furnizori_ron|FF / 1|ACME': { marcat_la: '2026-12-22T10:00:00.000Z', sursa_marcaj: 'manual' } });
    expect(invoiceItems(st, today)).toEqual([]);
  });
  it('plata marcată după introducerea soldului se scade o singură dată, din săptămâna curentă', () => {
    const st = state([row()], { 'furnizori_ron|FF / 1|ACME': { marcat_la: '2026-12-24T09:00:00.000Z', sursa_marcaj: 'manual' } });
    const items = invoiceItems(st, today);
    expect(items.length).toBe(1);
    expect(items[0].col).toBe(0);
    const flow = computeFlow(st, today);
    expect(flow.sold).toBe(1500);
    expect(flow.chain['0'].end).toBe(1400);
    expect(flow.chain['1'].out).toBe(0);
  });
  it('marcajul parțial lasă restul în săptămâna scadenței; excluderea scoate factura', () => {
    const st = state([row()], { 'furnizori_ron|FF / 1|ACME': { marcat_la: '2026-12-22T10:00:00.000Z', suma: 40 } });
    expect(invoiceItems(st, today).map(i => [i.rem, i.col])).toEqual([[60, 1]]);
    expect(invoiceItems(state([row()], { 'furnizori_ron|FF / 1|ACME': { exclus: true, nota: 'litigiu' } }), today)).toEqual([]);
  });
  it('restanțe = scadent înainte de luni; ce e scadent săptămâna asta rămâne în ea', () => {
    const st = state([row({ scad: '2026-12-20' }), row({ key: 'k2', doc: 'FF / 2', scad: '2026-12-22' })]);
    expect(invoiceItems(st, today).map(i => i.col)).toEqual(['R', 0]);
  });
  it('marcajul dispare singur când Senior nu mai arată factura; restul ajustărilor rămân', () => {
    const aj = { a: { marcat_la: 'x', sursa_marcaj: 'lot', lot: 'CF1' }, b: { achitat: 'x', to: '2026-11-13' }, c: { marcat_la: 'x' }, d: { exclus: true, nota: 'n' } };
    expect(staleMarks(aj, new Set(['c']))).toEqual([{ key: 'a', data: null }, { key: 'b', data: { to: '2026-11-13' } }]);
  });
});

describe('Cash flow · de verificat cu Senior (4.4 A)', () => {
  it('verde până la 2 zile, galben 3–5, roșu peste 5', () => {
    expect([0, 2, 3, 5, 6].map(a => reconColor(a))).toEqual(['verde', 'verde', 'galben', 'galben', 'rosu']);
  });
  it('arată facturile marcate și încă deschise, cu vechimea marcajului', () => {
    const st = state([row(), row({ key: 'k2', doc: 'FF / 2' })], { 'furnizori_ron|FF / 1|ACME': { marcat_la: '2026-12-18T10:00:00.000Z', sursa_marcaj: 'lot', lot: 'CF1' } });
    const list = reconList(st, today);
    expect(list.length).toBe(1);
    expect([list[0].age, list[0].color, list[0].amt, list[0].source]).toEqual([6, 'rosu', 100, 'lot']);
  });
});

describe('Cash flow · tabelul pe săptămâni', () => {
  it('soldul inițial e suma conturilor în lei, iar plățile fixe lunare cad în săptămâna lor', () => {
    const st = state([row({ dir: 'in', src: 'clienti_eur', ccy: 'EUR', scad: '2026-12-29', rest: 10, key: 'c' })], {}, {}, { fixe: [{ id: 'f', nume: 'Chirie', categorie: 'Altele', tip: 'lunar', zi: 28, suma: 200, moneda: 'RON' }] });
    const flow = computeFlow(st, today);
    expect(flow.chain['R'].start).toBe(1500);
    expect(flow.rows['incEUR']['1'].sum).toBe(50);
    expect(flow.rows['fx:Altele']['1'].sum).toBe(200);
    expect(flow.chain['1'].end).toBe(1350);
  });
  it('varianta estimată ridică încasările săptămânilor viitoare, nu și pe cea curentă', () => {
    const flow = computeFlow(state([], {}, {}, { setari: { estInc: { on: true, luni: { 12: 300, 1: 300 } } } }), today);
    expect(flow.chainE['0'].inc).toBe(0);
    expect(flow.chainE['1'].inc).toBe(300);
    expect(flow.chain['1'].inc).toBe(0);
  });
});

import { lrdDatabaseProblem } from '../../supabase/functions/_shared/cashflowRules';
describe('LRD database proof', () => {
  it('refuses an answer that comes from the Coral database', () => {
    expect(lrdDatabaseProblem('CoralBiogreens', 'coralbiogreens')).toMatch(/citește tot baza Coral/);
    expect(lrdDatabaseProblem('', 'coralbiogreens')).toMatch(/nu a spus/);
  });
  it('accepts a different database', () => {
    expect(lrdDatabaseProblem('LongRoadDistribution', 'coralbiogreens')).toBeNull();
  });
});

import { critOf, docKind, flowKpis, planCash, planItems, rateFor, soldTotal } from '../../supabase/functions/_shared/cashflowRules';
describe('Cash flow · ecranele vechi', () => {
  it('marja de schimb: plățile în valută mai scumpe, încasările și soldurile mai ieftine (2% dacă nu e setată)', () => {
    expect(rateFor({ curs: 5 }, 'EUR', 'out')).toBeCloseTo(5.1); expect(rateFor({ curs: 5 }, 'EUR', 'in')).toBeCloseTo(4.9);
    expect(rateFor({ curs: 5, marja: 0 }, 'EUR', 'out')).toBe(5); expect(rateFor({ curs: 5 }, 'RON', 'out')).toBe(1);
    expect(soldTotal({ curs: 5, conturi: [{ moneda: 'RON', sold: 1000 }, { moneda: 'EUR', sold: 100 }] })).toBeCloseTo(1490);
  });
  it('coloana „achitat”: marcajele din săptămâna curentă, iar „de achitat” nu le mai numără', () => {
    // mark after the balances → still pending in week 0; mark before the balances (this week) → paid, already in the balance
    const f = computeFlow(state([row({ key: 'a', scad: '2026-12-23', rest: 100 }), row({ key: 'b', scad: '2026-12-23', rest: 40 }), row({ key: 'c', scad: '2026-12-23', rest: 7 })],
      { a: { marcat_la: '2026-12-23T09:00:00.000Z' }, b: { marcat_la: '2026-12-22T09:00:00.000Z' } }), today);
    expect(f.rows.fRON.A.sum).toBe(140); expect(f.rows.fRON.A.pend).toBe(100);
    expect(f.rows.fRON['0'].sum - f.rows.fRON.A.pend!).toBe(7);
    expect(f.chain['0'].out).toBe(107);
  });
  it('plata închisă între timp de Senior rămâne la achitat în săptămâna ei', () => {
    const f = computeFlow({ ...state([]), jurnal: [{ key: 'x', dir: 'out', ccy: 'RON', partener: 'ACME', doc: 'FF / 9', amt: 55, paid: '2026-12-22T10:00:00.000Z' }, { key: 'y', dir: 'out', ccy: 'RON', amt: 9, paid: '2026-12-18T10:00:00.000Z' }] }, today);
    expect(f.rows.fRON.A.sum).toBe(55); expect(f.chain['0'].out).toBe(0);
  });
  it('utilitățile și leasingul sunt recunoscute după nume sau după marcajul partenerului', () => {
    expect(critOf({}, 'E.ON ENERGIE ROMANIA SA')).toBe('Utilități'); expect(critOf({}, 'BT LEASING TRANSILVANIA')).toBe('Leasing');
    expect(critOf({ 'E.ON ENERGIE ROMANIA SA': { critic: 'nu' } }, 'E.ON ENERGIE ROMANIA SA')).toBe(''); expect(critOf({}, 'ACME')).toBe('');
    const f = computeFlow(state([row({ key: 'u', partener: 'ENGIE ROMANIA', scad: '2026-12-10', rest: 300 }), row({ key: 'n', scad: '2026-12-10', rest: 50 })]), today);
    expect(f.rows.crit.R.sum).toBe(300); expect(flowKpis(f, state([])).critR).toBe(300);
  });
  it('restanța unui client cu zi fixă de plată intră în săptămâna curentă', () => {
    const r = row({ key: 'k', src: 'clienti_ron', dir: 'in', partener: 'METRO', scad: '2026-12-01', rest: 500 });
    expect(invoiceItems(state([r], {}, { METRO: { plata: { baza: 'scadenta', zile: [] } } }), today)[0].col).toBe('R');
    const it = invoiceItems(state([{ ...r, scad: '2026-12-11' }], {}, { METRO: { plata: { baza: 'scadenta', zile: [2] } } }), today)[0];
    expect(it.how).toBe('regula'); expect(it.col).toBe(0); expect(it.ruleR).toBe(true); // pay day 15.12 has passed: expected this week, not lost among arrears
  });
  it('avansul = rest negativ pe document de plată; altfel storno', () => {
    expect(docKind({ rem: -5, tipd: 'ECP' })).toBe('avans'); expect(docKind({ rem: -5, tipd: 'FF' })).toBe('storno'); expect(docKind({ rem: 5, tipd: 'FF' })).toBe('factura');
  });
  it('planul de plăți: disponibil = sold + încasări − fixe și restanțe − deja trimise; suma planificată nu depășește restul', () => {
    const st = state([row({ key: 'p', scad: '2026-12-23', rest: 100 }), row({ key: 's', scad: '2026-12-23', rest: 30 }), row({ key: 'i', src: 'clienti_ron', dir: 'in', scad: '2026-12-23', rest: 200 })],
      { s: { marcat_la: '2026-12-23T09:00:00.000Z' } }, {}, { fixe: [{ id: 'f', nume: 'Chirie', categorie: 'Altele', tip: 'unic', data: '2026-12-10', suma: 400 }] });
    const f = computeFlow(st, today), p = planCash(f);
    expect(p).toMatchObject({ sold: 1500, inc: 200, other: 400, sent: 30, disp: 1270, due: 100 });
    expect(planItems(f, { main: { items: { p: { amt: 250, zi: '2026-12-24' }, s: { amt: 30 }, gone: { amt: 5 } } } }, today).map(i => [i.key, i.amt, i.zi])).toEqual([['p', 100, '2026-12-24']]);
  });
});

describe('Cash flow · restul achitat după o plată parțială', () => {
  it('partea intrată deja în sold nu se mai scade; doar restul marcat după sold rămâne în săptămâna curentă', () => {
    const f = computeFlow(state([row({ key: 'a', rest: 1000 })], { a: { achPart: [{ amt: 400, ts: '2026-12-22T09:00:00.000Z' }, { amt: 600, ts: '2026-12-23T12:00:00.000Z' }] } }), today);
    expect(f.chain['0'].out).toBe(600); expect(f.rows.fRON.A.sum).toBe(1000);
  });
});

import { closedSince, detectedDay, historyItems, ibanOk, plausibleClose, snapshotOf } from '../../supabase/functions/_shared/cashflowRules';
import { equalRates, parseDay, parseRo, partnerLines, scheduleFromLines, scheduleFromSheet } from '../../src/lib/cashflowImport';

describe('Cash flow · istoricul plăților între două citiri din Senior', () => {
  const before = snapshotOf([row({ key: 'a', doc: 'FF / 1', rest: 100 }), row({ key: 'b', doc: 'FF / 2', rest: 300 }), row({ key: 'c', doc: 'FF / 3', rest: -50 }), row({ key: 'd', doc: 'FF / 4', rest: 40 }),
    row({ key: 'e1', doc: 'FF / 5', rest: 10, scad: '2026-12-20' }), row({ key: 'e2', doc: 'FF / 5', rest: 20, scad: '2026-12-10' })], 't1');
  const after = snapshotOf([row({ key: 'b', doc: 'FF / 2', rest: 120 }), row({ key: 'd', doc: 'FF / 4', rest: 60 }), row({ key: 'e2', doc: 'FF / 5', rest: 20, scad: '2026-12-10' })], 't2');
  it('factura dispărută e plătită integral, cea scăzută parțial; storno-urile și creșterile nu sunt plăți', () => {
    expect(closedSince(before, after).map(c => [c.doc, c.amt, c.rest])).toEqual([['FF / 1', 100, 0], ['FF / 2', 180, 120], ['FF / 5', 10, 20]]);
  });
  it('documentul cu două scadențe se urmărește ca un singur sold', () => { expect(before.rows['furnizori_ron|FF / 5|ACME']).toEqual([30, '2026-12-01', '2026-12-10']); });
  it('o citire din care dispare o mare parte din listă nu se trece în istoric', () => {
    const many = snapshotOf(Array.from({ length: 200 }, (_, i) => row({ key: `k${i}`, doc: `FF / ${i}` })), 't');
    expect(plausibleClose(many, closedSince(many, snapshotOf([], 't2')))).toBe(false);
    expect(plausibleClose(before, closedSince(before, after))).toBe(true);
  });
  it('citirea de sâmbătă sau de luni dimineața se trece pe vineri', () => {
    expect(detectedDay('2026-12-19T09:00:00Z')).toBe('2026-12-18'); // sâmbătă
    expect(detectedDay('2026-12-21T07:00:00Z')).toBe('2026-12-18'); // luni 09:00
    expect(detectedDay('2026-12-21T13:00:00Z')).toBe('2026-12-21'); // luni 15:00
  });
  it('listele vechi și cele noi dau aceleași rânduri; facturile excluse lipsesc', () => {
    const docs = [{ sursa: 'clienti_eur', curs: 5, importat: '2026-12-23T09:00:00Z', items: [['X', 'CBG / 1', '2026-12-01', '2026-12-15', 100, 0], ['Y', 'CBG / 2', '2026-12-01', '2026-12-15', 50, 1]] },
      { importat: '2026-12-24T09:00:00Z', items: [{ src: 'furnizori_ron', partener: 'ACME', doc: 'FF / 1', data: '2026-12-01', scad: '2026-12-31', amt: 70, rest: 30, ron: 70, paid: '2026-12-22T10:00:00Z' }] }];
    const list = historyItems(docs, { aj: { 'clienti_eur|CBG / 2|Y': { exclus: true } }, part: {}, setari });
    expect(list).toEqual([
      { dir: 'in', ccy: 'EUR', partener: 'X', doc: 'CBG / 1', data: '2026-12-01', scad: '2026-12-15', amt: 100, partial: false, ron: 500, day: '2026-12-23' },
      { dir: 'out', ccy: 'RON', partener: 'ACME', doc: 'FF / 1', data: '2026-12-01', scad: '2026-12-31', amt: 70, partial: true, ron: 70, day: '2026-12-22' }]);
  });
});

describe('Cash flow · parteneri și eșalonări din fișiere', () => {
  it('IBAN-ul se verifică cu cifra de control', () => { expect(ibanOk('RO49 AAAA 1B31 0075 9384 0000')).toBe(true); expect(ibanOk('RO48AAAA1B31007593840000')).toBe(false); expect(ibanOk('')).toBe(false); });
  it('sume și date românești', () => { expect(parseRo('1.234,56')).toBe(1234.56); expect(parseRo('12,5')).toBe(12.5); expect(parseRo('1234.5')).toBe(1234.5); expect(parseDay('25.12.2026')).toBe('2026-12-25'); expect(parseDay(46381)).toBe('2026-12-25'); expect(parseDay('31.02.2026')).toBeNull(); });
  it('fișierul de parteneri cere coloana Partener și una dintre IBAN, CUI, termen', () => {
    expect(partnerLines([['Nume', 'Oraș'], ['ACME', 'Oradea']])).toBeNull();
    expect(partnerLines([['raport'], ['Furnizor', 'IBAN', 'Termen plată'], [' acme  srl ', 'ro49 aaaa 1b31 0075 9384 0000', 30], ['FĂRĂ DATE', null, null], ['ALT', null, '45']]))
      .toEqual([{ nume: 'acme srl', iban: 'RO49AAAA1B31007593840000', termen: 30 }, { nume: 'ALT', termen: 45 }]);
  });
  it('graficul din Excel adună obligațiile aceleiași zile', () => {
    const s = scheduleFromSheet([['Termen plată', 'Obligație', 'Cont', 'Total'], ['25.01.2027', 'TVA', 'RO1', '1.000,50'], ['25.01.2027', 'CAS', 'RO2', 200], ['25.02.2027', 'TVA', 'RO1', 300]])!;
    expect(s.rate.map(r => [r.n, r.d, r.t, r.det.length])).toEqual([[1, '2027-01-25', 1200.5, 2], [2, '2027-02-25', 300, 1]]);
    expect(scheduleFromSheet([['a', 'b']])).toBeNull();
  });
  it('decizia ANAF: graficul sintetic, cu împărțirea pe impozite', () => {
    const s = scheduleFromLines(['Decizia de eșalonare nr. 123 din data de 05.11.2026', 'GRAFIC SINTETIC', '1 25.01.2027 1.200,50', '2 25.02.2027 300,00', 'IMPOZIT: 412 - TVA', 'Contul in care se plateste: RO1', '1 25.01.2027 1.000,50', '2 25.02.2027 300,00']);
    expect(s.nr).toBe('123'); expect(s.data).toBe('2026-11-05');
    expect(s.rate.map(r => [r.n, r.d, r.t])).toEqual([[1, '2027-01-25', 1200.5], [2, '2027-02-25', 300]]);
    expect(s.rate[0].det).toEqual([['TVA', 'RO1', 1000.5]]);
  });
  it('ratele egale păstrează totalul exact și ziua din lună', () => {
    const r = equalRates(100, 3, '2027-01-31');
    expect(r.map(x => [x.d, x.t])).toEqual([['2027-01-31', 33.33], ['2027-02-28', 33.33], ['2027-03-31', 33.34]]);
    expect(equalRates(100, 2, '2027-01-10', true).map(x => x.d)).toEqual(['2027-01-31', '2027-02-28']);
  });
});
