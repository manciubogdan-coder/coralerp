const DAY = 86400000;

function weekThursday(d: number) {
  const t = new Date(d * DAY);
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return t;
}

export function isoWeek(d: number) {
  const t = weekThursday(d);
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
}

/** ISO weeks belong to the year of their Thursday, not necessarily their Monday. */
export function cashflowWeekLabel(start: number) {
  const date = (d: number) => new Date(d * DAY).toLocaleDateString('ro-RO', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
  });
  return `S${isoWeek(start)} · ${weekThursday(start).getUTCFullYear()} (${date(start)} – ${date(start + 6)})`;
}