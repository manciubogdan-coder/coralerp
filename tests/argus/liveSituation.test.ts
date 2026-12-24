import { describe, expect, it } from 'bun:test';
import { balanceSchedule, balanceStatus, receivableTotals, remainingDelivery, unitTotals, visibleInvoiceBalances } from '../../supabase/functions/_shared/liveSituationRules';
describe('Situație live',()=>{
  it('ascunde cel mult cinci bani în ambele sensuri înainte de totaluri, fără modificarea soldurilor',()=>{
    const input = [0,0.01,0.02,-0.02,0.03,-0.03,0.04,-0.04,0.05,-0.05,0.05000000001,0.06,-0.06,100].map(balance=>({balance,due:'2026-12-23'}));
    const rows = visibleInvoiceBalances(input);
    expect(rows.map(r=>r.balance)).toEqual([0.06,-0.06,100]);
    expect(balanceSchedule(rows,'2026-12-24').unpaid).toBe(100.06);
    expect(balanceSchedule(rows,'2026-12-24').credits).toBe(-0.06);
    expect(input[2].balance).toBe(0.02);
  });
  it('împarte soldurile fără să dubleze azi în următoarele șapte zile și ține creditele separat',()=>{
    expect(balanceSchedule([{balance:100,due:'2026-12-23'},{balance:20,due:'2026-12-24'},{balance:30,due:'2026-12-31'},{balance:40,due:'2027-01-01'},{balance:50,due:null},{balance:-10,due:'2026-12-20'}],'2026-12-24')).toEqual({unpaid:240,overdue:100,today:20,next7:30,later:40,unknown:50,credits:-10});
  });
  it('explică scadența și nu atribuie întârziere creditelor sau scadențelor lipsă',()=>{
    expect(balanceStatus(-10,'2026-12-01','2026-12-24')).toBe('Credit nealocat');
    expect(balanceStatus(10,null,'2026-12-24')).toBe('Fără scadență');
    expect(balanceStatus(10,'2026-12-23','2026-12-24')).toBe('Întârziată');
    expect(balanceStatus(10,'2026-12-24','2026-12-24')).toBe('Scadentă azi');
    expect(balanceStatus(10,'2026-12-31','2026-12-24')).toBe('În următoarele 7 zile');
    expect(balanceStatus(10,'2027-01-01','2026-12-24')).toBe('În termen');
  });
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