import { assertEquals } from "jsr:@std/assert@1";
import { mustAnswerNow, periodTooLong, withTimeout } from "./runBudget.ts";
Deno.test("slow tool returns an error instead of hanging", async () => {
  const r: any = await withTimeout(new Promise((res) => setTimeout(() => res(1), 200)), 20);
  assertEquals(typeof r.eroare, "string");
  await new Promise((res) => setTimeout(res, 250));
});
Deno.test("answer forced after the deadline", () => {
  assertEquals(mustAnswerNow(0, 3, 329_000), false);
  assertEquals(mustAnswerNow(0, 3, 330_000), true);
  assertEquals(mustAnswerNow(0, 28, 1), true);
});
Deno.test("period overview limited to 92 days", () => {
  assertEquals(periodTooLong("2026-09-11", "2026-12-11"), false);
  assertEquals(periodTooLong("2026-01-01", "2026-12-11"), true);
});
