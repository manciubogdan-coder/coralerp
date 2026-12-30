import { assertEquals } from "jsr:@std/assert@1";
import { cardParts, withCards, finalizeRunMessage, PENDING_TEXT, segmentOver, periodTooLong, withTimeout } from "./runBudget.ts";
Deno.test("slow tool returns an error instead of hanging", async () => {
  const r: any = await withTimeout(new Promise((res) => setTimeout(() => res(1), 200)), 20);
  assertEquals(typeof r.eroare, "string");
  await new Promise((res) => setTimeout(res, 250));
});
Deno.test("segment ends after its time, then work continues", () => {
  assertEquals(segmentOver(0, 99_000), false);
  assertEquals(segmentOver(0, 100_000), true);
});
Deno.test("final answer replaces the background note", () => {
  const m = { role: "assistant", parts: [{ type: "tool-x" }, { type: "text", text: PENDING_TEXT }], metadata: { argusRun: "r" } };
  const done = finalizeRunMessage(m, "Raport complet", "");
  assertEquals(done.parts.map((p: any) => p.text ?? p.type), ["tool-x", "Raport complet"]);
  assertEquals(done.metadata.argusRun, undefined);
  assertEquals(finalizeRunMessage(m, "", "x").metadata.failed, true);
});
Deno.test("period overview limited to 92 days", () => {
  assertEquals(periodTooLong("2026-09-11", "2026-12-11"), false);
  assertEquals(periodTooLong("2026-01-01", "2026-12-11"), true);
});
Deno.test("report and action cards made in the background reach the chat", () => {
  const steps = [{ toolResults: [
    { toolName: "interogare_date", toolCallId: "a", input: {}, output: { rows: 1 } },
    { toolName: "genereaza_raport", toolCallId: "b", input: { titlu: "T" }, output: { url: "u" } },
  ] }, { toolResults: [{ toolName: "propune_actiune", toolCallId: "c", input: {}, output: { id: "x" } }] }];
  const cards = cardParts(steps);
  assertEquals(cards.map((c: any) => [c.type, c.state, c.toolCallId]), [["tool-genereaza_raport", "output-available", "b"], ["tool-propune_actiune", "output-available", "c"]]);
  const m = { role: "assistant", parts: [{ type: "text", text: PENDING_TEXT }], metadata: { argusRun: "r" } };
  const mid = withCards(m, [cards[0]]);
  assertEquals(mid.parts.map((p: any) => p.toolCallId ?? p.text), ["b", PENDING_TEXT]);
  const done = finalizeRunMessage(mid, "Gata", "", cards);
  assertEquals(done.parts.map((p: any) => p.toolCallId ?? p.text), ["b", "c", "Gata"]);
  assertEquals(done.parts[0].output, { url: "u" });
});
Deno.test("a finished step is described in plain words", async () => {
  const { stepNote } = await import("./runBudget.ts");
  assertEquals(stepNote({ toolCalls: [{ toolName: "senior_sql" }, { toolName: "senior_sql" }, { toolName: "incarca_skill" }] }), "A citit: date din Senior, un skill din bibliotecă");
  assertEquals(stepNote({ toolCalls: [] }), "Argus scrie răspunsul…");
});
