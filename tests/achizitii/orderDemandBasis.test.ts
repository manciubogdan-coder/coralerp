import { describe, expect, it } from 'bun:test';
import { commandedOrderQuantities, commandedQuantityMap, grossCommandedDemand } from '@/lib/achizitii/orderDemandBasis';

describe('necesar din comenzi pe cantitatea comandată', () => {
  it('păstrează separat necesarul zilnic comandat și adaugă pierderea tehnologică o singură dată', () => {
    const orders = [{ id: 'a', sursa: 'senior-erp', cantitate: 200 }];
    const commanded = commandedQuantityMap([{ comanda_id: 'a', cantitate_comandata: 500 }]);
    const quantity = Number(commandedOrderQuantities(orders, commanded)[0].cantitate);
    expect(grossCommandedDemand({ '2026-12-30': quantity * 0.5, '2026-12-31': 100, '2027-01-01': 0 }, 10)).toEqual({ '2026-12-30': 275, '2026-12-31': 110.00000000000001, '2027-01-01': 0 });
    expect(orders[0].cantitate).toBe(200);
  });
  it('folosește comandatul Senior când linia are înregistrare', () => {
    const orders = [{ id: 'a', sursa: 'senior-erp', cantitate: 200 }, { id: 'b', cantitate: 50 }];
    const commanded = commandedQuantityMap([{ comanda_id: 'a', cantitate_comandata: 500 }]);
    expect(commandedOrderQuantities(orders, commanded)).toEqual([{ id: 'a', sursa: 'senior-erp', cantitate: 500 }, { id: 'b', cantitate: 50 }]);
  });

  it('nu substituie acceptatul pentru comandatul zero sau lipsă', () => {
    const orders = [{ id: 'a', sursa: 'senior-erp', cantitate: 200 }, { id: 'b', cantitate: 50 }];
    const commanded = commandedQuantityMap([
      { comanda_id: 'a', cantitate_comandata: 0 },
      { comanda_id: 'b', cantitate_comandata: null },
    ]);
    expect(commandedOrderQuantities(orders, commanded)).toEqual([{ ...orders[0], cantitate: 0 }, orders[1]]);
  });

  it('nu lasă o linie fără id să moștenească comandatul altei comenzi', () => {
    const commanded = commandedQuantityMap([{ comanda_id: 'a', cantitate_comandata: 500 }]);
    expect(commandedOrderQuantities([{ id: null, cantitate: 200 }], commanded)).toEqual([{ id: null, cantitate: 200 }]);
  });
});

 it('nu redeschide rândurile absorbite sau anulate și calculează din comandat × rețetă', () => {
   const map = commandedQuantityMap([{ comanda_id: 'a', cantitate_comandata: 500 }]);
   const result = commandedOrderQuantities([{ id: 'a', sursa: 'senior-erp', cantitate: 200 }], map);
   expect(Number(result[0].cantitate) * 0.5).toBe(250);
   expect(commandedOrderQuantities([{ id: 'a', sursa: 'senior-erp', cantitate: 0 }], map)[0].cantitate).toBe(0);
   expect(commandedOrderQuantities([{ id: 'a', sursa: 'senior-erp', status: 'canceled_by_erp', cantitate: 200 }], map)[0].cantitate).toBe(0);
 });
