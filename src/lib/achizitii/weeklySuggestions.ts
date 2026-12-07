export function rowsWithSuggestedOrder<T extends { key: string }>(
  rows: T[],
  weeklyPlan: ReadonlyMap<string, (number | null)[]>,
  weekIndex: number,
): T[] {
  return rows.filter((row) => (weeklyPlan.get(row.key)?.[weekIndex] ?? 0) > 0);
}
