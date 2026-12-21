import { describe, expect, it } from 'vitest';
import { orderDocumentProducts, rememberProjectionOrder } from '@/lib/purchaseDocumentOrder';

describe('Document order matches daily projection', () => {
  it('matches historical unit labels and punctuation without losing the projection rank', () => {
    rememberProjectionOrder([{name:'Baby Spanac',unit:'kg'}, {name:'Rucola',unit:'kg'}], 'materii-prime');
    const items = [{name:'Rucola',unit:'KG'}, {name:'BABY-SPANAC',unit:'buc'}];
    expect(orderDocumentProducts(items, p => p).map(p => p.name)).toEqual(['BABY-SPANAC', 'Rucola']);
  });

  it('keeps global product order across alternating suppliers in a country manifest', () => {
    rememberProjectionOrder([{name:'Spanac Mare'}, {name:'Rucola'}, {name:'Valeriana'}, {name:'Busuioc'}], 'materii-prime');
    const lines = [{name:'Busuioc',supplier:'B'}, {name:'Valeriana',supplier:'A'}, {name:'Rucola',supplier:'B'}, {name:'Spanac Mare',supplier:'A'}];
    expect(orderDocumentProducts(lines, p => p).map(p => `${p.name}:${p.supplier}`)).toEqual(['Spanac Mare:A', 'Rucola:B', 'Valeriana:A', 'Busuioc:B']);
  });

  it('keeps the actual projection order within Salate, then Aromate, then vegetables', () => {
    const rows = [{name:'Busuioc',unit:'kg'}, {name:'Spanac Mare',unit:'kg'}, {name:'Rucola',unit:'kg'}, {name:'Morcov',unit:'kg'}];
    rememberProjectionOrder(rows, 'materii-prime');
    const reversed = [...rows].reverse();
    expect(orderDocumentProducts(reversed, p => p).map(p => p.name)).toEqual(['Spanac Mare', 'Rucola', 'Busuioc', 'Morcov']);
    expect(reversed.map(p => p.name)).toEqual(['Morcov', 'Rucola', 'Spanac Mare', 'Busuioc']);
  });

  it('preserves projection order in each supplier section of the manifest', () => {
    rememberProjectionOrder([{name:'Spanac Mare',unit:'kg'}, {name:'Rucola',unit:'kg'}, {name:'Busuioc',unit:'kg'}], 'materii-prime');
    const lines = [{name:'Busuioc',unit:'kg',supplier:'B',qty:200}, {name:'Rucola',unit:'kg',supplier:'A',qty:440}, {name:'Spanac Mare',unit:'kg',supplier:'A',qty:1100}];
    const ordered = orderDocumentProducts(lines, p => p);
    expect(ordered.filter(p => p.supplier === 'A').map(p => p.name)).toEqual(['Spanac Mare', 'Rucola']);
    expect(ordered.reduce((sum, p) => sum + p.qty, 0)).toBe(1740);
  });

  it('keeps warehouse orders isolated and retains unknown products', () => {
    rememberProjectionOrder([{name:'Eticheta Z',unit:'buc'}, {name:'Eticheta A',unit:'buc'}], 'etichete');
    const rows = [{name:'Eticheta A',unit:'buc'}, {name:'Eticheta noua',unit:'buc'}, {name:'Eticheta Z',unit:'buc'}];
    expect(orderDocumentProducts(rows, p => p, 'etichete').map(p => p.name)).toEqual(['Eticheta Z','Eticheta A','Eticheta noua']);
  });
});
import { productOrderKey, sortBySavedOrder } from '@/lib/purchaseDocumentOrder';
describe('ordinea fixă a produselor din proiecție', () => {
  const items = [{ name: 'Rucola' }, { name: 'Test' }, { name: 'Busuioc' }, { name: 'Mentă' }, { name: 'Lolo Biondo' }, { name: 'Coriandru' }];
  it('fără ordine salvată, produsele stau alfabetic, cu Lolo Biondo și Test la final', () => {
    expect(sortBySavedOrder(items).map((i) => i.name)).toEqual(['Busuioc', 'Coriandru', 'Mentă', 'Rucola', 'Lolo Biondo', 'Test']);
  });
  it('ordinea aranjată de utilizator se păstrează; produsele noi vin după ea, alfabetic', () => {
    const saved = ['Rucola', 'Mentă'].map(productOrderKey);
    expect(sortBySavedOrder(items, saved).map((i) => i.name)).toEqual(['Rucola', 'Mentă', 'Busuioc', 'Coriandru', 'Lolo Biondo', 'Test']);
  });
});
