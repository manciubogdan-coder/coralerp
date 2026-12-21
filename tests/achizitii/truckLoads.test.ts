import { describe, it, expect } from 'vitest';
import { cleanLoadPlan, cleanLoadTarget, distributeLoad, loadKey, moveLoad, planFromLoading, TRUCK_CAPACITY, type LoadLine } from '@/lib/achizitii/truckLoads';
import { PURCHASING_RADAR_ACTIONS } from '../../supabase/functions/_shared/crmRules';

const line = (name: string, pallets: number, supplier = 'Ortomad'): LoadLine => ({ name, supplier, supplierId: null, unit: 'kg', qty: pallets * 220, pallets });
const sum = (t: { lines: { qty: number }[] }) => t.lines.reduce((s, l) => s + l.qty, 0);

describe('împărțirea mărfii pe camioane', () => {
  it('până la 26,5 paleți încape într-un camion, fără întrebare', () => {
    const r = distributeLoad([line('Rucola', 20), line('Menta', 6.5)], null);
    expect(TRUCK_CAPACITY).toBe(26.5);
    expect(r.state).toBe('single'); expect(r.trucks).toHaveLength(1); expect(r.trucks[0].pallets).toBeCloseTo(26.5);
  });
  it('peste 26,5 paleți întreabă și arată restul pe camionul 2, tăiat la palet întreg', () => {
    const r = distributeLoad([line('Rucola', 20), line('Spanac', 10)], null);
    expect(r.state).toBe('ask'); expect(r.trucks).toHaveLength(2);
    expect(r.trucks[0].pallets).toBeCloseTo(26); expect(r.trucks[1].pallets).toBeCloseTo(4);
    expect(distributeLoad([line('Rucola', 20), line('Spanac', 10)], { mode: 'split', trucks: 2, split: {} }).state).toBe('split');
  });
  it('forțat: toată marfa rămâne în camionul 1, chiar peste capacitate', () => {
    const r = distributeLoad([line('Rucola', 20), line('Spanac', 8)], { mode: 'forced', trucks: 1, split: {} });
    expect(r.state).toBe('forced'); expect(r.trucks).toHaveLength(1); expect(r.trucks[0].pallets).toBeCloseTo(28);
  });
  it('mutarea de mână se păstrează; marfa nouă intră pe camionul 1, iar o comandă micșorată nu inventează marfă', () => {
    const lines = [line('Rucola', 20), line('Spanac', 10)];
    const plan = moveLoad(distributeLoad(lines, null), loadKey(lines[0]), 0, 1);
    const r = distributeLoad(lines, plan);
    expect(r.state).toBe('manual');
    expect(r.trucks[1].lines.find((l) => l.name === 'Rucola')!.qty).toBe(20 * 220);
    expect(r.trucks[0].lines.some((l) => l.name === 'Rucola')).toBe(false);
    const grown = distributeLoad([line('Rucola', 22), line('Spanac', 10), line('Menta', 1)], plan);
    expect(grown.trucks[0].lines.find((l) => l.name === 'Rucola')!.qty).toBe(2 * 220);
    expect(grown.trucks[0].lines.some((l) => l.name === 'Menta')).toBe(true);
    const shrunk = distributeLoad([line('Rucola', 5), line('Spanac', 10)], plan);
    expect(sum(shrunk.trucks[0]) + sum(shrunk.trucks[1])).toBe(15 * 220);
  });
  it('se poate muta doar o parte dintr-un produs și niciodată mai mult decât există', () => {
    const lines = [line('Rucola', 10)];
    const r = distributeLoad(lines, moveLoad(distributeLoad(lines, null), loadKey(lines[0]), 0, 1, 660));
    expect(r.trucks[0].lines[0].qty).toBe(1540); expect(r.trucks[1].lines[0].qty).toBe(660);
    const all = distributeLoad(lines, moveLoad(r, loadKey(lines[0]), 0, 1, 99999));
    expect(all.trucks[0].lines).toHaveLength(0); expect(sum(all.trucks[1])).toBe(2200);
  });
  it('același produs de la doi furnizori se mută separat', () => {
    const lines = [line('Rucola', 5, 'A'), line('Rucola', 5, 'B')];
    const r = distributeLoad(lines, moveLoad(distributeLoad(lines, null), loadKey(lines[1]), 0, 1));
    expect(r.trucks[0].lines.map((l) => l.supplier)).toEqual(['A']); expect(r.trucks[1].lines.map((l) => l.supplier)).toEqual(['B']);
  });
  it('un camion gol adăugat rămâne în aranjare', () => {
    expect(distributeLoad([line('Rucola', 5)], planFromLoading(distributeLoad([line('Rucola', 5)], null), 2)).trucks).toHaveLength(2);
  });
  it('serverul respinge planuri invalide și deschide acțiunile echipei de Achiziții', () => {
    expect(() => cleanLoadPlan({ mode: 'altceva', trucks: 1, split: {} })).toThrow();
    expect(() => cleanLoadPlan({ mode: 'manual', trucks: 9, split: {} })).toThrow();
    expect(() => cleanLoadPlan({ mode: 'manual', trucks: 2, split: { a: [-1] } })).toThrow();
    expect(cleanLoadPlan({ mode: 'manual', trucks: 2, split: { a: [100], b: [0] } })).toEqual({ mode: 'manual', trucks: 2, split: { a: [100] } });
    expect(() => cleanLoadTarget({ country: 'Italia', day: 'ieri' })).toThrow();
    expect(PURCHASING_RADAR_ACTIONS.has('truck_loads') && PURCHASING_RADAR_ACTIONS.has('truck_loads_save')).toBe(true);
  });
});
