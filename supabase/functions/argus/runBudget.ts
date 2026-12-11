// Time limits for one chat answer: the hosting worker is stopped after a few minutes and then nothing is saved,
// so every tool is time-boxed and the model must write its answer well before that.
export const TOOL_TIMEOUT_MS = 240_000;
export const ANSWER_DEADLINE_MS = 330_000;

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

/** True once the answer must be written from the data already gathered. */
export const mustAnswerNow = (startedAt: number, stepNumber: number, now = Date.now()) =>
  stepNumber >= 28 || now - startedAt >= ANSWER_DEADLINE_MS;

/** Whole-day span limit for the heavy period overview. */
export function periodTooLong(from: string, to: string, maxDays = 92) {
  const d = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  return !(d >= 1) || d > maxDays;
}
