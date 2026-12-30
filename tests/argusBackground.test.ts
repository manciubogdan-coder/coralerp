import { expect, test } from "bun:test";
import { isDone, pendingState, LOST_AFTER_MS } from "../src/lib/argus/backgroundWatch";
const p = { threadId: "t", sentAt: Date.parse("2026-11-10T10:00:00Z"), question: "q" };
test("answer done only when thread saved after question", () => {
  expect(isDone(p, "2026-11-10T09:59:00Z", p.sentAt + 1000)).toBe(false);
  expect(isDone(p, "2026-11-10T10:01:00Z", p.sentAt + 1000)).toBe(true);
});
test("a long analysis still running is not done, whatever the thread says", () => {
  expect(isDone(p, "2026-11-10T10:01:00Z", p.sentAt + 1000, true)).toBe(false);
});
test("gives up after 3 hours", () => {
  expect(isDone(p, undefined, p.sentAt + 31 * 60_000)).toBe(false);
  expect(isDone(p, undefined, p.sentAt + 3 * 60 * 60_000 + 1)).toBe(true);
});
test("while the server reports work, the question is never shown as unanswered", () => {
  expect(pendingState(p, undefined, p.sentAt + 40 * 60_000, true)).toBe("working");
});
test("a fresh question gets time to reach the server before it counts as lost", () => {
  expect(pendingState(p, undefined, p.sentAt + LOST_AFTER_MS - 1, false)).toBe("working");
  expect(pendingState(p, undefined, p.sentAt + LOST_AFTER_MS + 1, false)).toBe("lost");
});
test("a saved answer wins over lost", () => {
  expect(pendingState(p, "2026-11-10T10:05:00Z", p.sentAt + 10 * 60_000, false)).toBe("done");
});
