import type { QualityVisionResult } from './qualityVisionRules.ts';

export type QualityAnalysisEntry = {
  status: 'processing' | 'done' | 'failed';
  result: QualityVisionResult | null;
  error_message: string | null;
};
export interface QualityAnalysisStore {
  read(key: string): Promise<QualityAnalysisEntry | null>;
  claim(key: string): Promise<boolean>;
  complete(key: string, result: QualityVisionResult): Promise<void>;
  fail(key: string, message: string): Promise<void>;
}

export async function qualityContentHash(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function qualityAnalysisKey(receiptId: string, context: unknown, photoHashes: string[], version: string): Promise<string> {
  return qualityContentHash(new TextEncoder().encode(JSON.stringify({ receiptId, context, photos: [...new Set(photoHashes)].sort(), version })));
}

export async function cachedQualityAnalysis(store: QualityAnalysisStore, key: string, generate: () => Promise<QualityVisionResult>) {
  const reuse = (entry: QualityAnalysisEntry) => {
    if (entry.status === 'done' && entry.result) return { result: entry.result, cached: true };
    if (entry.status === 'failed') throw new Error(entry.error_message || 'Analiza anterioară nu s-a încheiat. Nu am pornit un nou apel AI.');
    throw new Error('Analiza acestor poze este deja pornită. Revino la rezultat peste puțin timp; nu am pornit alt apel AI.');
  };
  const existing = await store.read(key);
  if (existing) return reuse(existing);
  if (!await store.claim(key)) {
    const concurrent = await store.read(key);
    if (concurrent) return reuse(concurrent);
    throw new Error('Analiza nu poate fi rezervată. Nu am pornit un apel AI.');
  }
  try {
    const result = await generate();
    await store.complete(key, result);
    return { result, cached: false };
  } catch (error) {
    await store.fail(key, 'Analiza anterioară nu s-a încheiat. Nu o relansăm automat pentru a evita un consum AI dublu.');
    throw error;
  }
}