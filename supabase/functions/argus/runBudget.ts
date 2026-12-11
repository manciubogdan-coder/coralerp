// Time limits for one server run: the hosting worker is stopped after ~6 minutes, so a long analysis is split
// into segments; each segment saves the gathered data and the next one continues until the answer is complete.
export const TOOL_TIMEOUT_MS = 230_000;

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

/** Replaces the "continues in background" note with the full answer (or a clear failure) and clears the pending mark. */
export function finalizeRunMessage(m: any, text: string, failed: string) {
  const parts = (m?.parts ?? []).filter((p: any) => !(p.type === "text" && p.text === PENDING_TEXT));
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
