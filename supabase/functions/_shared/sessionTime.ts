// Worked time of a production line: overlapping sessions (grouped orders run together) count once.
// Same rule as the line speed report (src/lib/productie/lineSpeed.ts).
export const MAX_NORM_SESSION_HOURS = 12;

/** Hours covered by the union of [start, end] intervals given in milliseconds. */
export function mergedHours(intervals: Array<[number, number]>): number {
  const iv = intervals.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a).sort((x, y) => x[0] - y[0]);
  let total = 0, a = NaN, b = NaN;
  for (const [s, e] of iv) {
    if (Number.isNaN(a) || s > b) { if (!Number.isNaN(a)) total += b - a; a = s; b = e; }
    else if (e > b) b = e;
  }
  if (!Number.isNaN(a)) total += b - a;
  return total / 3.6e6;
}
