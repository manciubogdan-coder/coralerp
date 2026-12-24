export const shiftDay = (day: string, offset: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
export function dashboardPeriod(today: string, mode: "yesterday" | "week" | "week-live") {
  const yesterday = shiftDay(today, -1);
  if (mode === "yesterday") return { from: yesterday, to: yesterday };
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  // Monday has no completed day in this week yet; never silently show Sunday as this week.
  return { from: shiftDay(today, -weekday), to: mode === "week-live" ? today : yesterday };
}
export const periodLabel = (from: string, to: string) => {
  const ro = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("ro-RO", { day: "2-digit", month: "short", year: "numeric" });
  return from === to ? ro(from) : `${ro(from)} – ${ro(to)}`;
};
export function reportPeriodNote(id: string): string {
  if (["productie-acum", "zile-stoc", "analytics-stoc"].includes(id)) return "Situația actuală, la momentul deschiderii; nu reprezintă bilanțul perioadei din Argus.";
  if (["capacitate", "forecast-vanzari"].includes(id)) return "Proiecție pentru zilele viitoare alese în raport, nu rezultat realizat în perioada din Argus.";
  if (id === "consum-saptamana") return "Medii istorice pe zilele săptămânii, pentru intervalul de referință al raportului; nu totalul săptămânii curente.";
  if (id === "ceo") return "Profitul contabil se prezintă pe luni contabile întregi. Activitatea comercială are propriul interval de date; nu confunda facturarea cu profitul.";
  if (id === "evidenta-lot") return "Perioada se alege în raport, după data intrării sau ziua lucrată, conform filtrului selectat.";
  return "Perioada se alege în raport. Verifică datele de început și sfârșit: deschiderea din Argus nu le schimbă automat.";
}