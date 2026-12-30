import { expect, test } from "bun:test";
import { cleanSkill, freeSlug, matchSkills, parseSkillProposals, skillIndex, skillSlug, type Skill } from "../../supabase/functions/_shared/skillRules";

const skill = (o: Partial<Skill>): Skill => ({ id: o.slug ?? "x", slug: "x", name: "X", description: "când se cere ceva anume", body: "1. Citește datele din sursa potrivită. 2. Răspunde.", status: "active", source: "manual", uses: 0, ...o });
const lib = [
  skill({ id: "a", slug: "marja-pe-client", name: "Marjă pe client", description: "când se cere profitabilitatea unui client", uses: 5 }),
  skill({ id: "b", slug: "audit-furnizori", name: "Audit furnizori", description: "când se compară prețurile furnizorilor", body: "Compară factura cu lista de prețuri valabilă în ziua facturii." }),
  skill({ id: "c", slug: "ciorna", name: "Ciornă", status: "draft" }),
  skill({ id: "d", slug: "oprit", name: "Oprit", status: "off" }),
];

test("slug ignores diacritics and punctuation", () => {
  expect(skillSlug("Marjă pe client (Lidl)")).toBe("marja-pe-client-lidl");
  expect(freeSlug("Marjă pe client", ["marja-pe-client", "marja-pe-client-2"])).toBe("marja-pe-client-3");
});

test("a skill needs a name, when to use it and real steps", () => {
  expect("error" in cleanSkill({ name: "ab", description: "când se cere ceva", body: "x".repeat(40) })).toBe(true);
  expect("error" in cleanSkill({ name: "Marjă", description: "scurt", body: "x".repeat(40) })).toBe(true);
  expect("error" in cleanSkill({ name: "Marjă", description: "când se cere ceva", body: "prea scurt" })).toBe(true);
  expect(cleanSkill({ nume: " Marjă  pe client ", cand: "când se cere profitul", pasi: "x".repeat(40) })).toEqual({ skill: { name: "Marjă pe client", description: "când se cere profitul", body: "x".repeat(40) } });
});

test("the table of contents lists only active skills, most used first", () => {
  const index = skillIndex(lib);
  expect(index.split("\n")[0]).toContain("marja-pe-client");
  expect(index).toContain("audit-furnizori");
  expect(index).not.toContain("ciorna");
  expect(index).not.toContain("oprit");
  expect(skillIndex([])).toContain("goală");
  expect(skillIndex(lib, 1)).toContain("+1 alte skill-uri");
});

test("search finds active skills by name, purpose or steps", () => {
  expect(matchSkills(lib, "profitabilitatea clientului Lidl").map((s) => s.slug)).toEqual(["marja-pe-client"]);
  expect(matchSkills(lib, "lista de prețuri").map((s) => s.slug)).toEqual(["audit-furnizori"]);
  expect(matchSkills(lib, "ciornă")).toEqual([]);
});

const proposal = (o: object) => JSON.stringify([{ nume: "Rebut pe linii", cand: "când se cere rebutul pe linii de producție", pasi: "1. Citește sesiunile. 2. Împarte rebutul la kg produse.", ...o }]);

test("ideas from the internet without a real link are dropped", () => {
  expect(parseSkillProposals(proposal({}), lib, { max: 5, requireSources: true })).toEqual([]);
  expect(parseSkillProposals(proposal({ surse: ["nu e link"] }), lib, { max: 5, requireSources: true })).toEqual([]);
  const ok = parseSkillProposals(`Iată: ${proposal({ surse: ["https://example.com/metoda"] })}`, lib, { max: 5, requireSources: true });
  expect(ok).toHaveLength(1);
  expect(ok[0].sources).toEqual(["https://example.com/metoda"]);
  expect(ok[0].improves).toBeNull();
});

test("a proposal for an existing skill improves it instead of duplicating it", () => {
  const byName = parseSkillProposals(proposal({ nume: "Marjă pe client" }), lib, { max: 2 });
  expect(byName[0].improves).toBe("a");
  const byTarget = parseSkillProposals(proposal({ imbunatateste: "audit-furnizori" }), lib, { max: 2 });
  expect(byTarget[0].improves).toBe("b");
  // A draft or switched-off skill is never the target of an improvement.
  expect(parseSkillProposals(proposal({ imbunatateste: "ciorna" }), lib, { max: 2 })[0].improves).toBeNull();
  // Identical steps are not an improvement.
  expect(parseSkillProposals(proposal({ nume: "Marjă pe client", pasi: lib[0].body }), lib, { max: 2 })).toEqual([]);
});

test("broken or oversized model output yields nothing instead of failing", () => {
  expect(parseSkillProposals("nimic util", lib, { max: 2 })).toEqual([]);
  expect(parseSkillProposals("[{]", lib, { max: 2 })).toEqual([]);
  const many = JSON.stringify(Array.from({ length: 5 }, (_, i) => ({ nume: `Skill nou ${i}`, cand: "când se cere ceva anume", pasi: "x".repeat(40) })));
  expect(parseSkillProposals(many, lib, { max: 2 })).toHaveLength(2);
});
