// Argus answers keep running on the server after the user leaves; this tracks threads awaiting an answer.
const KEY = "argus_pending_threads";
export type Pending = { threadId: string; sentAt: number; question: string };

export function readPending(): Pending[] {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}
function write(list: Pending[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event("argus-pending-changed"));
}
export function markPending(threadId: string, question: string) {
  write([...readPending().filter((p) => p.threadId !== threadId), { threadId, sentAt: Date.now(), question: question.slice(0, 80) }]);
  if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
}
export function clearPending(threadId: string) {
  write(readPending().filter((p) => p.threadId !== threadId));
}
/** How long a question may wait for the server's first sign of life before it counts as lost. */
export const LOST_AFTER_MS = 2 * 60_000;
export type PendingState = "working" | "done" | "lost";
/**
 * What the page shows for a question still waiting: the server says it is working, the answer was saved,
 * or nothing is working on it any more (the question never arrived or the server run died).
 */
export function pendingState(p: Pending, updatedAt: string | undefined, now = Date.now(), running = false): PendingState {
  if (isDone(p, updatedAt, now, running)) return "done";
  return !running && now - p.sentAt > LOST_AFTER_MS ? "lost" : "working";
}
/** A pending answer is done when the thread was saved after the question was sent and no long analysis still runs (or gave up after 3 h). */
export function isDone(p: Pending, updatedAt: string | undefined, now = Date.now(), running = false) {
  if (now - p.sentAt > 3 * 60 * 60_000) return true;
  if (running) return false;
  return !!updatedAt && new Date(updatedAt).getTime() > p.sentAt;
}
