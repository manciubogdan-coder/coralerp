import { test, expect } from 'bun:test';
import { dateWindows, readByWindow } from './seniorWindows.ts';

test('a month fits in a single window', () => {
  expect(dateWindows('2026-12-01', '2026-12-21', 21)).toEqual([{ start: '2026-12-01', end: '2026-12-21' }]);
});

test('windows cover the period once, with no gap and no overlap', () => {
  const w = dateWindows('2026-01-01', '2026-03-15', 21);
  expect(w[0]).toEqual({ start: '2026-01-01', end: '2026-01-21' });
  expect(w.at(-1)!.end).toBe('2026-03-15');
  for (let i = 1; i < w.length; i++) {
    expect(Date.parse(`${w[i].start}T00:00:00Z`) - Date.parse(`${w[i - 1].end}T00:00:00Z`)).toBe(86400000);
  }
});

test('an inverted range yields no windows', () => {
  expect(dateWindows('2026-12-21', '2026-12-01', 21)).toEqual([]);
});

test('a window the bridge gave up on is halved and retried', async () => {
  const asked: string[] = [];
  const rows = await readByWindow((w) => {
    asked.push(`${w.start}..${w.end}`);
    if (w.start === '2026-01-01' && w.end === '2026-01-21') throw new Error('Timeout: Request failed to complete in 25000ms');
    return Promise.resolve([]);
  }, '2026-01-01', '2026-01-21', 21, 1);
  expect(rows).toEqual([]);
  expect(asked).toEqual(['2026-01-01..2026-01-21', '2026-01-01..2026-01-11', '2026-01-12..2026-01-21']);
});

test('a real SQL error is not retried window by window', async () => {
  let asked = 0;
  const out = await readByWindow(() => { asked++; throw new Error('Invalid column name x.'); }, '2026-01-01', '2026-01-21', 21, 1).catch(() => 'failed');
  expect(out).toBe('failed');
  expect(asked).toBe(1);
});
