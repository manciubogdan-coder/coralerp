import { describe, expect, it } from 'bun:test';
import { cachedQualityAnalysis, qualityAnalysisKey, qualityContentHash, type QualityAnalysisEntry, type QualityAnalysisStore } from '../../supabase/functions/_shared/qualityAnalysisCache';
import type { QualityVisionResult } from '../../supabase/functions/_shared/qualityVisionRules';

const result: QualityVisionResult = { estimable: true, estimate: 6, low: 2, high: 8, confidence: 'medium', explanation: 'Frunze degradate.', defects: [], normalRemoval: '', sampleWarning: 'Eșantion vizibil.' };
function memoryStore() {
  const rows = new Map<string, QualityAnalysisEntry>();
  const store: QualityAnalysisStore = {
    read: async key => rows.get(key) ?? null,
    claim: async key => { if (rows.has(key)) return false; rows.set(key, { status: 'processing', result: null, error_message: null }); return true; },
    complete: async (key, value) => { rows.set(key, { status: 'done', result: value, error_message: null }); },
    fail: async (key, message) => { rows.set(key, { status: 'failed', result: null, error_message: message }); },
  };
  return { rows, store };
}
describe('quality analysis deduplication', () => {
  it('reuses exactly 6% across repeated reads with one generation', async () => {
    const { store } = memoryStore(); let calls = 0;
    const generate = async () => { calls++; return result; };
    expect((await cachedQualityAnalysis(store, 'lot', generate)).cached).toBe(false);
    expect(await cachedQualityAnalysis(store, 'lot', generate)).toEqual({ result, cached: true });
    expect(calls).toBe(1);
  });
  it('claims one generation across simultaneous requests', async () => {
    const { store } = memoryStore(); let calls = 0;
    const generate = async () => { calls++; return result; };
    const outcomes = await Promise.allSettled([cachedQualityAnalysis(store, 'lot', generate), cachedQualityAnalysis(store, 'lot', generate)]);
    expect(calls).toBe(1);
    expect(outcomes.filter(x => x.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
  });
  it('ignores photo order and duplicate bytes but invalidates changed photos, receipt and version', async () => {
    const a = await qualityContentHash(new Uint8Array([1, 2]));
    const b = await qualityContentHash(new Uint8Array([3, 4]));
    const key = await qualityAnalysisKey('lot', { product: 'Spanac' }, [a, b], 'v1');
    expect(await qualityAnalysisKey('lot', { product: 'Spanac' }, [b, a, a], 'v1')).toBe(key);
    expect(await qualityAnalysisKey('lot', { product: 'Spanac' }, [a], 'v1')).not.toBe(key);
    expect(await qualityAnalysisKey('other', { product: 'Spanac' }, [a, b], 'v1')).not.toBe(key);
    expect(await qualityAnalysisKey('lot', { product: 'Spanac' }, [a, b], 'v2')).not.toBe(key);
  });
  it('does not replay an unknown or failed inference', async () => {
    const { store } = memoryStore(); let calls = 0;
    const generate = async () => { calls++; throw new Error('Outcome unknown'); };
    await expect(cachedQualityAnalysis(store, 'lot', generate)).rejects.toThrow('Outcome unknown');
    await expect(cachedQualityAnalysis(store, 'lot', generate)).rejects.toThrow('Nu o relansăm automat');
    expect(calls).toBe(1);
  });
  it('does not start inference when cache reads fail', async () => {
    const { store } = memoryStore(); let calls = 0;
    store.read = async () => { throw new Error('Unavailable'); };
    await expect(cachedQualityAnalysis(store, 'lot', async () => { calls++; return result; })).rejects.toThrow();
    expect(calls).toBe(0);
  });
});