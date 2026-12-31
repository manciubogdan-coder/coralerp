import { describe, expect, test } from 'bun:test';
import { findHomeReports } from '../src/lib/homeReportSearch';
import { REPORTS, matchesSearch } from '../src/lib/reportsCatalog';
const admin = { isAdmin: true, hasDepartment: () => true, evidentaAndrada: true };
const ids = (q: string) => findHomeReports(q, admin).map(r => r.id);

describe('Report discovery by the information it contains', () => {
  test('the cumulative order tab is found by its title, short name and purpose', () => {
    for (const query of ['cumulata', 'cumulată', 'comanda cumulata', 'necesar cumulat', 'cumulez necesarul', 'plan 7 zile']) {
      const result = findHomeReports(query, admin).find(r => r.id === 'comanda-cumulata');
      expect(result).toBeDefined();
      expect(result!.path).toBe('/achizitii?achizitii_tab=trial');
      expect(result!.shows).toContain('comenzi existente');
    }
    expect(ids('cumulata')[0]).toBe('comanda-cumulata');
    expect(findHomeReports('cumulata', { isAdmin: false, hasDepartment: d => d === 'productie', evidentaAndrada: false })).toEqual([]);
    expect(findHomeReports('cumulata', { isAdmin: false, hasDepartment: d => d === 'achizitii', evidentaAndrada: false })[0].id).toBe('comanda-cumulata');
    expect(matchesSearch(REPORTS.find(r => r.id === 'comanda-cumulata')!, 'cumulata')).toBe(true);
  });
  test('natural payment question finds the reports with invoices payable', () => {
    expect(ids('cat am de platit')).toContain('situatie-live');
    expect(ids('cat am de platit')).toContain('cash-flow');
    expect(ids('cat am de platit')).not.toContain('viteza-norma');
    expect(ids('cat am de platit')[0]).toBe('situatie-live');
    expect(ids('cat am de platit furnizorilor')).toContain('cash-flow');
  });
  test('supplier losses match inflected Romanian words and ignore conversational filler', () => {
    expect(ids('vreau sa vad pierderile pe furnizori')).toContain('raport-furnizori');
    expect(ids('pierderi pe furnizori')).not.toContain('cash-flow');
    expect(ids('ce furnizori au cele mai mari pierderi')).toContain('raport-furnizori');
  });
  test('line performance is found without its exact title', () => {
    expect(ids('operatori sub norma')).toContain('viteza-norma');
    expect(ids('cine lucreaza incet')).toContain('viteza-norma');
  });
  test('accent-free text and a small typo find the correct meaning', () => {
    expect(ids('receptiile')).toContain('receptii');
    expect(ids('furnizroi')).toEqual([]); // two transposed letters are not guessed
    expect(ids('furnizori pierdri')).toContain('raport-furnizori');
  });
  test('no invented matches for unsupported information or arbitrary phrases', () => {
    expect(ids('temperatura frigorifica')).toEqual([]);
    expect(ids('vreau sa vad')).toEqual([]);
    expect(ids('')).toEqual([]);
  });
  test('the report centre uses the same meanings and reading instructions', () => {
    const r = REPORTS.find(r => r.id === 'viteza-norma')!;
    expect(matchesSearch(r, 'sesiuni lasate deschise')).toBe(true);
    expect(matchesSearch(r, '')).toBe(true);
  });
  test('access is filtered before showing titles, descriptions or links', () => {
    const ctx = { isAdmin: false, hasDepartment: (d: string) => d === 'productie', evidentaAndrada: false };
    expect(findHomeReports('facturi', ctx)).toEqual([]);
    expect(findHomeReports('norma', ctx).map(r => r.id)).toContain('viteza-norma');
    expect(findHomeReports('lot', ctx).map(r => r.id)).not.toContain('evidenta-lot');
  });
  test('results open the selected report and exact title ranks first', () => {
    const result = findHomeReports('Viteză vs normă', admin)[0];
    expect(result.id).toBe('viteza-norma');
    expect(result.path).toBe('/rapoarte?raport=viteza-norma');
    expect(result.shows).toContain('operatori');
  });
  test('warehouse sheets, forecast and document reconciliation have direct report destinations', () => {
    expect(ids('materii prime magazie')).toContain('retetar');
    expect(ids('supliment avans')).toContain('retetar');
    expect(ids('stoc fiecare zi')).toContain('proiectie-zi');
    expect(ids('aviz NIR facturat')).toContain('aviz-nir');
    expect(ids('cat costa produsul')).toContain('calculator-pret');
    expect(ids('cat s-a produs')).toContain('rapoarte-productie');
  });
});