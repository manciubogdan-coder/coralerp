import { assertEquals } from "jsr:@std/assert";
import { existingOrdersSql, planVanished } from "./vanished.ts";

const row = (id: string, n: string, q: number, produs = 'P') => ({ id, numar_comanda: n, magazin: 'LIDL IERNUT', produs_id: produs, data_productie: '2026-12-29', cantitate: q, status: 'assigned', linie_id: 'L1' });
const opts = { cancelUnlinked: false, maxRows: 40 };

Deno.test("deleted order gives its quantities back to the order it replaced", () => {
  // 111134 was deleted in Senior after replacing 111030; its own extra line (100) has nothing to return to.
  const rows = [row('g1', '111134', 1152, 'RUCOLA'), row('g2', '111134', 100, 'SPANAC'), row('k', '111132', 50)];
  const plan = planVanished(rows, new Set(['111132', '111030']), [{ old_id: 'o1', new_id: 'g1', old_numar: '111030' }], opts);
  assertEquals([...plan.vanished], ['111134']);
  assertEquals(plan.restore.map(r => [r.ghost.id, r.oldId, r.oldNumar]), [['g1', 'o1', '111030']]);
  assertEquals(plan.cancel.map(r => r.id), ['g2']);
});

Deno.test("orders still in Senior are never touched", () => {
  const plan = planVanished([row('a', '111029', 200), row('b', '111131', 30)], new Set(['111029', '111131']), [], opts);
  assertEquals([plan.vanished.size, plan.restore.length, plan.cancel.length], [0, 0, 0]);
});

Deno.test("deleted order that replaced nothing waits for the owner's rule", () => {
  const rows = [row('h', '111095', 7)];
  assertEquals(planVanished(rows, new Set(), [], opts).held, ['111095']);
  assertEquals(planVanished(rows, new Set(), [], { ...opts, cancelUnlinked: true }).cancel.map(r => r.id), ['h']);
});

Deno.test("replaced order also deleted in Senior is not brought back", () => {
  const plan = planVanished([row('g', '111171', 3)], new Set(), [{ old_id: 'o', new_id: 'g', old_numar: '111155' }], opts);
  assertEquals([plan.restore.length, plan.held], [0, ['111171']]);
});

Deno.test("most of the day missing means a bad read: nothing changes", () => {
  const rows = Array.from({ length: 12 }, (_, i) => row(`r${i}`, String(111000 + i), 5));
  const plan = planVanished(rows, new Set(['111000']), [], { ...opts, cancelUnlinked: true });
  assertEquals([plan.suspicious, plan.cancel.length, plan.restore.length], [true, 0, 0]);
});

Deno.test("a document is never split by the per-run limit", () => {
  const rows = [row('a', '1', 5), row('b', '1', 5), row('c', '2', 5), row('d', '2', 5), row('k1', '3', 5), row('k2', '4', 5), row('k3', '5', 5)];
  const plan = planVanished(rows, new Set(['3', '4', '5']), [], { cancelUnlinked: true, maxRows: 3 });
  assertEquals([plan.cancel.map(r => r.id), plan.held], [['a', 'b'], ['2']]);
});

Deno.test("existence query only takes safe numbers", () => {
  const sql = existingOrdersSql(["111133", "1'; DROP"], ['2026-12-29'])!;
  assertEquals(sql.includes("N'111133'"), true);
  assertEquals(sql.includes('DROP'), false);
  assertEquals(sql.includes("h.Data >= '2026-11-29'"), true);
  assertEquals(existingOrdersSql([], ['2026-12-29']), null);
});
