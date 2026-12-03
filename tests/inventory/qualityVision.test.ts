import { describe, expect, it } from 'bun:test';
import { canAnalyzeQuality, parseQualityVision, qualityDiscrepancy, qualityPhotoPaths, qualityVisionContext } from '../../supabase/functions/_shared/qualityVisionRules';
import { requireQualityReader } from '../../supabase/functions/_shared/qualityVisionAccess';

const result = { estimable: true, estimate: 35, low: 32, high: 38, confidence: 'medium', explanation: 'Tije excesive.', defects: ['Tije', 'Inventat'], normalRemoval: 'Tulpini normale excluse.', sampleWarning: 'Cântăriți eșantionul.' };
describe('quality vision recommendations', () => {
  it('keeps team percentages 38 and 32 and recorded defects out of the model context', () => {
    for (const percentage of [38, 32]) {
      const receipt = { name: 'Busuioc', pierdere_calitativa_procent: percentage, defects: ['Putrezire'], quantity: 154.2 };
      const context = qualityVisionContext(receipt.name, ['Frunze oxidate']);
      expect(context).toEqual({ product: 'Busuioc', defectCatalogue: ['Frunze oxidate'], teamHistory: null });
      expect(context).not.toHaveProperty('pierdere_calitativa_procent');
      expect(context).not.toHaveProperty('defects');
    }
  });
  it('keeps 35% within 32–38 and only known defects', () => {
    expect(parseQualityVision(result, ['Tije'])).toMatchObject({ estimate: 35, low: 32, high: 38, defects: ['Tije'] });
  });
  it('does not offer a percentage on an insufficient or low-confidence photo', () => {
    expect(parseQualityVision({ ...result, confidence: 'low' }).estimate).toBeNull();
    expect(parseQualityVision({ ...result, estimable: false }).estimable).toBe(false);
  });
  it('does not expose a contradictory 2–8% when the model cannot estimate sorting loss', () => {
    const r = parseQualityVision({ ...result, estimable: false, confidence: 'low', explanation: 'Pierdere orientativă 2–8%.' });
    expect(r.estimate).toBeNull();
    expect(r.explanation).not.toContain('2–8%');
  });
  it('flags 10 versus 40 in both directions without changing the manual value', () => {
    const r = parseQualityVision({ ...result, estimate: 40, low: 38, high: 43 });
    expect(qualityDiscrepancy('10', r)).toBe(true);
    expect(qualityDiscrepancy('70', r)).toBe(true);
    expect(qualityDiscrepancy('25', r)).toBe(false);
    expect(qualityDiscrepancy('', r)).toBe(false);
  });
  it('gives no percentage when the interval is wider than ±3 points (10–35%)', () => {
    const r = parseQualityVision({ ...result, estimate: 22, low: 10, high: 35 });
    expect(r.estimable).toBe(false);
    expect(r.estimate).toBeNull();
    expect(r.sampleWarning).toContain('10–35%');
    expect(parseQualityVision({ ...result, estimate: 22, low: 19, high: 25 }).estimate).toBe(22);
  });
  it('rejects impossible percentages and inverted intervals', () => {
    expect(() => parseQualityVision({ ...result, estimate: 101 })).toThrow();
    expect(() => parseQualityVision({ ...result, low: 36, estimate: 35 })).toThrow();
  });
  it('accepts only the current receipt paths, rejecting traversal and external URLs', () => {
    expect(qualityPhotoPaths(['materii-prime/lot/a.jpg'], 'lot')).toEqual(['materii-prime/lot/a.jpg']);
    for (const path of ['materii-prime/other/a.jpg', 'materii-prime/lot/../b.jpg', 'https://example.org/a.jpg'])
      expect(() => qualityPhotoPaths([path], 'lot')).toThrow();
  });
  it('requires approved quality/admin roles and refuses picking/operators', () => {
    expect(canAnalyzeQuality(true, ['calitate'])).toBe(true);
    expect(canAnalyzeQuality(true, ['admin'])).toBe(true);
    expect(canAnalyzeQuality(false, ['admin'])).toBe(false);
    expect(canAnalyzeQuality(true, ['operator', 'picking'])).toBe(false);
  });
  it('denies signed-out requests before fetching any business data', async () => {
    expect(await requireQualityReader(null, 'https://example.org', 'public')).toMatchObject({ status: 401 });
  });
});