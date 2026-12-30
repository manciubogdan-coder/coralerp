// Time limits for one server run: the hosting worker is stopped after ~6 minutes, so a long analysis is split
// into segments; each segment saves the gathered data and the next one continues until the answer is complete.
// One blocked read may not hold an answer for minutes: after this it returns an error and the model splits the read.
export const TOOL_TIMEOUT_MS = 150_000;

export async function withTimeout<T>(work: Promise<T>, ms = TOOL_TIMEOUT_MS): Promise<T | { eroare: string }> {
  let timer: number | undefined;
  const late = new Promise<{ eroare: string }>((res) => {
    timer = setTimeout(() => res({ eroare: `Citirea a durat peste ${Math.round(ms / 1000)} s și a fost oprită. Folosește o perioadă mai scurtă sau o interogare mai precisă (interogare_date cu grupare), Reîncearcă cu o interogare grupată; nu prezenta cifre parțiale ca fiind complete.` }), ms) as unknown as number;
  });
  try { return await Promise.race([work, late]); } finally { clearTimeout(timer); }
}

export function timeBoxTools(tools: Record<string, any>, ms = TOOL_TIMEOUT_MS) {
  for (const t of Object.values(tools)) {
    const run = t?.execute;
    if (typeof run === "function") t.execute = (...args: unknown[]) => withTimeout(Promise.resolve().then(() => run(...args)), ms);
  }
  return tools;
}

/** A segment stops starting new steps after this; a tool started just before still fits in the worker limit. */
export const SEGMENT_MS = 100_000;
/** About an hour of work in total. */
export const MAX_SEGMENTS = 25;
export const segmentOver = (startedAt: number, now = Date.now()) => now - startedAt >= SEGMENT_MS;
export const PENDING_TEXT = "⏳ Analiza este mare și continuă în fundal. Răspunsul complet apare aici automat când e gata (poate dura mai multe minute); poți închide pagina.";

/** Tools whose result the chat shows as a card (Excel download, action to confirm). */
export const CARD_TOOLS = ["genereaza_raport", "propune_actiune"];

/** Cards produced in a background segment, as chat parts built from the raw tool results (the saved model context only keeps a compressed copy). */
export function cardParts(steps: any[]) {
  return (steps ?? []).flatMap((s: any) => s?.toolResults ?? [])
    .filter((r: any) => CARD_TOOLS.includes(r?.toolName) && r.output !== undefined)
    .map((r: any) => ({ type: `tool-${r.toolName}`, toolCallId: r.toolCallId, state: "output-available", input: r.input, output: r.output }));
}

/** Adds the cards to the saved message, before the "continues in background" note, skipping ones already there. */
export function withCards(m: any, cards: any[]) {
  const parts = [...(m?.parts ?? [])];
  const fresh = (cards ?? []).filter((c) => !parts.some((p: any) => p.toolCallId === c.toolCallId));
  const at = parts.findIndex((p: any) => p.type === "text" && p.text === PENDING_TEXT);
  parts.splice(at < 0 ? parts.length : at, 0, ...fresh);
  return { ...m, parts };
}

/** Replaces the "continues in background" note with the full answer (or a clear failure) and clears the pending mark. */
export function finalizeRunMessage(m: any, text: string, failed: string, cards: any[] = []) {
  const parts = withCards(m, cards).parts.filter((p: any) => !(p.type === "text" && p.text === PENDING_TEXT));
  const { argusRun: _r, ...meta } = m?.metadata ?? {};
  if (text) parts.push({ type: "text", text });
  if (failed) return { ...m, parts: text ? parts : [...parts, { type: "text", text: `Nu am putut termina analiza: ${failed}` }], metadata: { ...meta, ...(text ? {} : { failed: true, error: failed }) } };
  return { ...m, parts, metadata: meta };
}

/** Whole-day span limit for the heavy period overview. */
export function periodTooLong(from: string, to: string, maxDays = 92) {
  const d = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  return !(d >= 1) || d > maxDays;
}

const STEP_NAMES: Record<string, string> = {
  metrici_perioada: "tabloul pe perioadă", interogare_date: "date din aplicație", stoc_si_proiectie_achizitii: "stoc și proiecție",
  senior_sql: "date din Senior", senior_cauta_tabele: "tabele Senior", senior_descrie_tabel: "structura unui tabel Senior",
  calculeaza_pret: "fișa de preț", dosar_produs: "dosarul produsului", genereaza_raport: "raport Excel", incarca_skill: "un skill din bibliotecă",
  cauta_skill: "biblioteca de skill-uri", cauta_conversatii: "conversații mai vechi", citeste_istoric: "o conversație mai veche", schema_context: "structura datelor",
};
/** Plain words for what a finished step did, shown while the answer is still being prepared. */
export function stepNote(step: any) {
  const names = [...new Set<string>((step?.toolCalls ?? []).map((t: any) => String(t?.toolName ?? "")).filter(Boolean))];
  if (!names.length) return "Argus scrie răspunsul…";
  return `A citit: ${names.map((n) => STEP_NAMES[n] ?? n.replaceAll("_", " ")).join(", ")}`;
}
