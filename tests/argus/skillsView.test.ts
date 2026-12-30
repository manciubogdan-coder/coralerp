import { expect, test } from "bun:test";
import { visibleSkills, type SkillRow } from "../../src/lib/argus/skillsView";
const row = (o: Partial<SkillRow>): SkillRow => ({ id: "x", slug: "x", name: "X", description: "", body: "", status: "active", source: "manual", sources: [], improves: null, previous_body: null, version: 1, uses: 0, last_used_at: null, ...o });
const rows = [row({ id: "a", name: "Marjă pe client", uses: 2 }), row({ id: "b", name: "Audit furnizori", status: "off" }), row({ id: "c", name: "Ciornă", status: "draft" }), row({ id: "d", name: "Rebut pe linii", uses: 9 })];
test("drafts are never in the library list; active skills come first, most used on top", () => {
  expect(visibleSkills(rows, "", "toate").map((s) => s.id)).toEqual(["d", "a", "b"]);
});
test("state filter and accent-free search", () => {
  expect(visibleSkills(rows, "", "oprite").map((s) => s.id)).toEqual(["b"]);
  expect(visibleSkills(rows, "", "active").map((s) => s.id)).toEqual(["d", "a"]);
  expect(visibleSkills(rows, "marja", "toate").map((s) => s.id)).toEqual(["a"]);
});
