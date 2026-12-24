import { describe, expect, it } from 'bun:test';
import { dnum, invoiceItems, pendingAdjustment, reconList } from '../../supabase/functions/_shared/cashflowRules';
import { autoPairs, compOps, compPlan, inPeriod, markPatch, paidJournal, payAlloc, uncompOps } from '../../src/lib/cashflowSelection';

const item = (o: any = {}): any => ({ key: o.doc || 'a', src: 'furnizori_ron', dir: 'out', ccy: 'RON', partener: 'ACME', doc: 'a', data: '2026-12-01', due: dnum('2026-12-10'), rem: 100, ...o });

describe('Cash flow · facturi bifate', () => {
  it('suma întreagă închide tot; o sumă mai mică închide întâi cele mai vechi, ultima rămâne parțială, restul neatinse', () => {
    const its = [item({ doc: 'nou', due: dnum('2026-12-20'), rem: 50 }), item({ doc: 'vechi', due: dnum('2026-12-05'), rem: 100 }), item({ doc: 'mijloc', due: dnum('2026-12-10'), rem: 30 })];
    expect(payAlloc(its).map(a => [a.item.doc, a.amount, a.full])).toEqual([['vechi', 100, true], ['mijloc', 30, true], ['nou', 50, true]]);
    expect(payAlloc(its, 110).map(a => [a.item.doc, a.amount, a.full])).toEqual([['vechi', 100, true], ['mijloc', 10, false]]);
  });
  it('storno-urile și părțile deja achitate nu primesc sumă', () => {
    expect(payAlloc([item({ doc: 's', rem: -40 }), item({ doc: 'p', paid: '2026-12-23T09:00:00Z' }), item({ doc: 'f', rem: 20 })]).map(a => a.item.doc)).toEqual(['f']);
  });
  it('marcajul: integral, parțial, iar partea plătită înainte se păstrează', () => {
    expect(markPatch({}, 100, 100)).toEqual({ marcat_la: '@now', sursa_marcaj: 'manual', suma: null, restM: 100 });
    expect(markPatch({}, 40, 100)).toEqual({ marcat_la: '@now', sursa_marcaj: 'manual', suma: 40 });
    expect(markPatch({ marcat_la: 't1', suma: 40 }, 60, 60).achPart).toEqual([{ amt: 40, ts: 't1' }, { amt: 60, ts: '@now' }]);
    expect(markPatch({ achPart: [{ amt: 40, ts: 't1' }] }, 10, 60).achPart).toEqual([{ amt: 40, ts: 't1' }, { amt: 10, ts: '@now' }]);
  });
});

describe('Cash flow · compensări', () => {
  const storno = item({ doc: 'S1', rem: -740 }), fact = item({ doc: 'F1', rem: 1000 });
  it('se închide partea mai mică, doar la același partener și aceeași sursă', () => {
    expect(compPlan([storno, fact])).toEqual({ total: 740, rest: 260, items: [{ key: 'S1', doc: 'S1', amount: -740, rest: -740 }, { key: 'F1', doc: 'F1', amount: 740, rest: 1000 }] });
    expect(compPlan([storno, item({ doc: 'F2', partener: 'ALTUL' })])).toBeNull();
    expect(compPlan([fact, item({ doc: 'F3' })])).toBeNull();
  });
  it('perechile automate cer exact aceeași sumă și folosesc fiecare document o singură dată', () => {
    const pairs = autoPairs([storno, item({ doc: 'S2', rem: -740 }), item({ doc: 'F740', rem: 740 }), fact, item({ doc: 'X', partener: 'ALTUL', rem: 740 })]);
    expect(pairs.map(p => p.map(i => i.doc))).toEqual([['S1', 'F740']]);
  });
  it('compensarea și anularea ei aduc documentele la starea de dinainte', () => {
    const plan = compPlan([storno, fact])!, ops = compOps(plan, storno, { F1: { platit: 100 } }, '', 'CMP1');
    expect(ops[0]).toMatchObject({ colectie: 'compensari', id: 'CMP1', patch: { total: 740, partener: 'ACME' } });
    expect(ops.slice(1).map(o => o.patch)).toEqual([{ platit: -740, comp: 'CMP1', compEntries: [{ id: 'CMP1', amount: -740, rest: -740 }] }, { platit: 840, comp: 'CMP1', compEntries: [{ id: 'CMP1', amount: 740, rest: 1000 }] }]);
    const undo = uncompOps({ id: 'CMP1', items: plan.items }, { S1: { platit: -740, comp: 'CMP1' }, F1: { platit: 840, comp: 'CMP1' } });
    expect(undo).toEqual([{ colectie: 'ajustari', id: 'S1', patch: { platit: null, comp: null } }, { colectie: 'ajustari', id: 'F1', patch: { platit: 100, comp: null } }, { colectie: 'compensari', id: 'CMP1', remove: true }]);
  });
});

describe('Cash flow · marcate plătite', () => {
  const rows: any[] = [{ key: 'furnizori_ron|F1|ACME', dir: 'out', ccy: 'RON', partener: 'ACME', doc: 'F1', rest: 100 }];
  it('fiecare factură apare cu felul în care a fost închisă, iar plata din fișierul de bancă nu apare de două ori', () => {
    const j = paidJournal({ rows, loturi: [{ id: 'L1', creat: '2026-12-22T10:00:00Z', cont: 'BT RON', items: [{ key: 'furnizori_ron|F1|ACME', amount: 100 }] }],
      aj: { 'furnizori_ron|F1|ACME': { marcat_la: '2026-12-22T10:00:00Z', lot: 'L1' }, 'furnizori_ron|F2|ACME': { marcat_la: '2026-12-23T10:00:00Z', suma: 30 }, 'clienti_eur|C1|X': { exclus: true, nota: 'În litigiu' } } },
      [{ dir: 'out', ccy: 'RON', partener: 'ACME', doc: 'F1', data: null, scad: null, amt: 100, partial: false, ron: 100, day: '2026-12-23' }, { dir: 'out', ccy: 'RON', partener: 'ACME', doc: 'F9', data: null, scad: null, amt: 5, partial: false, ron: 5, day: '2026-12-01' }]);
    expect(j.map(e => [e.doc, e.how, e.amt, e.ccy])).toEqual([['F1', 'bank', 100, 'RON'], ['F2', 'part', 30, 'RON'], ['C1', 'exclus', null, 'EUR'], ['F9', 'senior', 5, 'RON']]);
    const today = dnum('2026-12-24')!;
    expect(j.filter(e => inPeriod(e, today, 1)).map(e => e.doc)).toEqual(['F1', 'F2', 'C1']);
  });
});


describe('Compensări după actualizarea Senior', () => {
  const aj = { platit: 740, compEntries: [{ id: 'c1', amount: 740, rest: 1000 }] };
  it('1000 − 740 rămâne 260, inclusiv după ce Senior înregistrează cei 740', () => {
    const state: any = { rows: [item({ rest: 260 })], aj: { a: aj }, part: {}, setari: {} };
    expect(pendingAdjustment(1000, aj)).toBe(740);
    expect(pendingAdjustment(700, aj)).toBe(440);
    expect(invoiceItems(state, dnum('2026-12-24')!)[0].rem).toBe(260);
    state.aj.a.marcat_la = '2026-12-23';
    expect(reconList(state, dnum('2026-12-24')!)[0].amt).toBe(260);
  });
  it('storno negativ și sume fără reper Senior păstrează semnul și compatibilitatea', () => {
    expect(pendingAdjustment(-260, { platit: -740, compEntries: [{ id: 'n', amount: -740, rest: -1000 }] })).toBe(0);
    expect(pendingAdjustment(260, { platit: 100 })).toBe(100);
    expect(pendingAdjustment(260, { ...aj, platit: 840 })).toBe(100);
  });
  it('două compensări nu folosesc de două ori aceeași reducere Senior', () => {
    const a = { platit: 940, compEntries: [...aj.compEntries, { id: 'c2', amount: 200, rest: 260 }] };
    const plan: any = { total: 200, items: [{ key: 'a', doc: 'a', amount: 200, rest: 1000 }] };
    const next = compOps(plan, item(), { a: aj }, '', 'c2')[1].patch;
    expect(next.compEntries[1].rest).toBe(260);
    expect(pendingAdjustment(260, next)).toBe(200);
    expect(pendingAdjustment(260, a)).toBe(200);
    expect(pendingAdjustment(60, a)).toBe(0);
    const ops = uncompOps({ id: 'c2', items: [{ key: 'a', amount: 200 }] }, { a });
    expect(ops[0].patch).toMatchObject({ platit: 740, compEntries: aj.compEntries });
  });
});
