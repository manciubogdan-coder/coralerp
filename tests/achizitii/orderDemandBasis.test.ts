import { describe, expect, it } from 'bun:test';
import { commandedOrderQuantities, commandedQuantityMap } from '@/lib/achizitii/orderDemandBasis';

describe('necesar din comenzi pe cantitatea comandată', () => {
  it('folosește comandatul Senior când linia are înregistrare', () => {
    const orders = [{ id: 'a', cantitate: 200 }, { id: 'b', cantitate: 50 }];
    const commanded = commandedQuantityMap([{ comanda_id: 'a', cantitate_comandata: 500 }]);
    expect(commandedOrderQuantities(orders, commanded)).toEqual([{ id: 'a', cantitate: 500 }, { id: 'b', cantitate: 50 }]);
  });

  it('păstrează cantitatea planificată când comandatul lipsește sau e zero', () => {
    const orders = [{ id: 'a', cantitate: 200 }, { id: 'b', cantitate: 50 }];
    const commanded = commandedQuantityMap([
      { comanda_id: 'a', cantitate_comandata: 0 },
      { comanda_id: 'b', cantitate_comandata: null },
    ]);
    expect(commandedOrderQuantities(orders, commanded)).toEqual(orders);
  });

  it('nu lasă o linie fără id să moștenească comandatul altei comenzi', () => {
    const commanded = commandedQuantityMap([{ comanda_id: 'a', cantitate_comandata: 500 }]);
    expect(commandedOrderQuantities([{ id: null, cantitate: 200 }], commanded)).toEqual([{ id: null, cantitate: 200 }]);
  });
});
