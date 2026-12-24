import { describe, expect, it } from 'bun:test';
import { confirmedHistoryRead, computeFlow, dnum, estWeek, snapshotOf } from '../../supabase/functions/_shared/cashflowRules';
import { resetAdjustmentOps } from '../../src/lib/cashflowSettings';

describe('Cash flow · setările din poze', () => {
  it('suma specială înlocuiește media lunii; 0 este o alegere explicită', () => {
    const start = dnum('2026-12-28')!;
    expect(estWeek({ estInc: { luni: { 12: 1000 }, sapt: { '2026-12-28': 700 } } }, start)).toBe(700);
    expect(estWeek({ estInc: { luni: { 12: 1000 }, sapt: { '2026-12-28': 0 } } }, start)).toBe(0);
    expect(estWeek({ estInc: { luni: { 12: 1000 }, sapt: {} } }, start)).toBe(1000);
  });
  it('estimarea completează doar săptămânile viitoare și nu se adună peste facturi', () => {
    const st: any = { rows: [], aj: {}, part: {}, fixe: [], esal: [], setari: { saptamani: 4, estInc: { on: true, luni: { 12: 1000, 1: 1000 }, sapt: { '2026-12-28': 700 } } } };
    const f = computeFlow(st, dnum('2026-12-24')!);
    expect(f.chainE['0'].inc).toBe(0);
    expect(f.chainE['1'].inc).toBe(700);
    st.rows = [{ key: 'k', src: 'clienti_ron', dir: 'in', ccy: 'RON', partener: 'X', doc: '1', data: '2026-12-01', scad: '2026-12-29', rest: 900 }];
    expect(computeFlow(st, dnum('2026-12-24')!).chainE['1'].inc).toBe(900);
  });
  it('resetarea nu șterge plata sau lotul și ignoră facturile doar marcate plătite', () => {
    const aj = { a: { to: '2027-01-01', marcat_la: '2026-12-24', suma: 10, lot: 'lot1' }, b: { exclus: true, achPart: [{ amt: 5 }] }, c: { marcat_la: '2026-12-24' } };
    expect(resetAdjustmentOps(aj)).toEqual([{ colectie: 'ajustari', id: 'a', patch: { to: null, exclus: null } }, { colectie: 'ajustari', id: 'b', patch: { to: null, exclus: null } }]);
    expect(aj.a.lot).toBe('lot1');
  });
});
describe('Cash flow · reluarea istoricului după o schimbare mare', () => {
  const rows = Array.from({ length: 200 }, (_, i) => ({ key: String(i), src: 'furnizori_ron', doc: String(i), partener: 'X', rest: 100, data: null, scad: null }));
  const prev = snapshotOf(rows, '2026-12-01T10:00:00Z');
  it('nu înregistrează prima dispariție masivă, dar o a doua citire concordantă o confirmă', () => {
    const candidate = snapshotOf(rows.slice(100), '2026-12-24T10:00:00Z');
    expect(confirmedHistoryRead(prev, candidate)).toBe(false);
    expect(confirmedHistoryRead(prev, snapshotOf(rows.slice(100), '2026-12-24T10:01:00Z'), candidate)).toBe(true);
  });
  it('nu acceptă încă o prăbușire a listei sau o listă goală drept confirmare', () => {
    const candidate = snapshotOf(rows.slice(100), '2026-12-24T10:00:00Z');
    expect(confirmedHistoryRead(prev, snapshotOf([], 't3'), candidate)).toBe(false);
    expect(confirmedHistoryRead(prev, snapshotOf([], 't3'), snapshotOf([], 't2'))).toBe(false);
  });
});
