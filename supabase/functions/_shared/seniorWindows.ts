/**
 * Splitting a long Senior read into date windows.
 * The Senior bridge aborts a statement that runs too long, so a wide period is asked window by window
 * instead of in one statement that would be killed before it finishes.
 */
const DAY_MS = 86400000;
const dayStart = (d: string) => Date.parse(`${d}T00:00:00Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export type DayWindow = { start: string; end: string };

/** Calendar windows of at most `days` days covering [start, end] inclusive; empty when the range is invalid. */
export function dateWindows(start: string, end: string, days: number): DayWindow[] {
  const out: DayWindow[] = [];
  const s = dayStart(start), e = dayStart(end);
  if (!Number.isFinite(s) || !Number.isFinite(e) || s > e) return out;
  const step = Math.max(1, Math.trunc(days)) * DAY_MS;
  for (let cur = s; cur <= e; cur += step) out.push({ start: toDay(cur), end: toDay(Math.min(e, cur + step - DAY_MS)) });
  return out;
}

/** Only a read the bridge gave up on is worth splitting; a real SQL error must surface unchanged. */
const isSlowRead = (e: unknown) => /timeout|nu a r\u0103spuns \u00een timp util/i.test((e as Error)?.message || "");

/**
 * Run `read` for every window of the period, a few at a time, halving a window that still runs too long.
 * Windows are independent reads, so results come back per window rather than in one global order.
 */
export async function readByWindow<T>(
  read: (w: DayWindow) => Promise<T[]>,
  start: string,
  end: string,
  days = 21,
  concurrency = 3,
): Promise<T[]> {
  const run = async (w: DayWindow): Promise<T[]> => {
    try {
      return await read(w);
    } catch (e) {
      const span = (dayStart(w.end) - dayStart(w.start)) / DAY_MS;
      if (span < 1 || !isSlowRead(e)) throw e;
      const mid = toDay(dayStart(w.start) + Math.floor(span / 2) * DAY_MS);
      return [...await run({ start: w.start, end: mid }), ...await run({ start: toDay(dayStart(mid) + DAY_MS), end: w.end })];
    }
  };
  const windows = dateWindows(start, end, days);
  const out: T[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), windows.length) }, async () => {
    while (next < windows.length) out.push(...await run(windows[next++]));
  }));
  return out;
}
