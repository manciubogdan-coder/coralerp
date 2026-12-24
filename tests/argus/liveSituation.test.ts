import { describe, expect, it } from 'bun:test';
import { receivableTotals, remainingDelivery, unitTotals } from '../../supabase/functions/_shared/liveSituationRules';
describe('Situație live',()=>{
  it('scade doar expediția documentată și nu permite rest negativ',()=>{
    expect(remainingDelivery(100,40)).toBe(60);
    expect(remainingDelivery(100,120)).toBe(0);
    expect(remainingDelivery(null,0)).toBe(0);
  });
  it('separă creditele și întârzierile, fără scadență nu inventează întârzierea',()=>{
    expect(receivableTotals([{balance:100,due:'2026-12-23'},{balance:50,due:null},{balance:-20,due:'2026-12-20'},{balance:30,due:'2026-12-24'}],'2026-12-24')).toEqual({unpaid:180,overdue:100,credits:-20});
  });
  it('nu adună kilograme cu bucăți sau depozite diferite',()=>{
    expect(unitTotals([{warehouse:'MP',unit:'kg',quantity:10},{warehouse:'MP',unit:'kg',quantity:5},{warehouse:'MP',unit:'buc',quantity:2},{warehouse:'Ambalaje',unit:'buc',quantity:3}])).toEqual([{unit:'MP · kg',quantity:15},{unit:'MP · buc',quantity:2},{unit:'Ambalaje · buc',quantity:3}]);
  });
});