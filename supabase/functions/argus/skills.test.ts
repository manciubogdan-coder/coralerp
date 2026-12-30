import { assertEquals } from "jsr:@std/assert@1";
import { handleSkills, learnFromConversations, onlineIdeas, skillAccess, skillTools, type SkillAi } from "./skills.ts";
import { agentTools } from "./agents.ts";

/** Minimal in-memory stand-in for the Cloud client: only what the skill library uses. */
function fakeCloud(tables: Record<string, any[]>) {
  const from = (name: string) => {
    const rows = () => (tables[name] ??= []);
    const filters: ((r: any) => boolean)[] = [];
    let op: "select" | "update" | "delete" = "select", patch: any = null, range: [number, number] | null = null;
    const hit = () => rows().filter((r) => filters.every((f) => f(r)));
    const run = () => {
      if (op === "update") { hit().forEach((r) => Object.assign(r, patch)); return { data: null, error: null }; }
      if (op === "delete") { const gone = new Set(hit()); tables[name] = rows().filter((r) => !gone.has(r)); return { data: null, error: null }; }
      const all = hit();
      return { data: range ? all.slice(range[0], range[1] + 1) : all, error: null };
    };
    const q: any = {
      select: () => q, order: () => q,
      range: (a: number, b: number) => { range = [a, b]; return q; },
      eq: (k: string, v: any) => { filters.push((r) => r[k] === v); return q; },
      lt: (k: string, v: any) => { filters.push((r) => r[k] < v); return q; },
      is: (k: string, v: any) => { filters.push((r) => (r[k] ?? null) === v); return q; },
      update: (p: any) => { op = "update"; patch = p; return q; },
      delete: () => { op = "delete"; return q; },
      insert: (r: any) => { for (const x of [r].flat()) rows().push({ id: crypto.randomUUID(), version: 1, uses: 0, improves: null, previous_body: null, sources: [], ...x }); return Promise.resolve({ error: null }); },
      upsert: (r: any) => { const key = name === "argus_skill_sources" ? "thread_id" : "job"; tables[name] = [...rows().filter((x) => x[key] !== r[key]), r]; return Promise.resolve({ error: null }); },
      maybeSingle: () => Promise.resolve({ data: hit()[0] ?? null, error: null }),
      then: (ok: any, bad: any) => Promise.resolve(run()).then(ok, bad),
    };
    return q;
  };
  return { cloud: { from, rpc: (_n: string, a: any) => { const s = (tables.argus_skills ?? []).find((x) => x.id === a.p_id); if (s) s.uses++; return Promise.resolve({ error: null }); } } };
}

const old = "2026-12-01T10:00:00.000Z";
const turn = (role: string, text: string) => ({ message: { role, parts: [{ type: "text", text }] } });
const talk = (thread_id: string) => Array.from({ length: 6 }, (_, i) => ({ thread_id, ...turn(i % 2 ? "assistant" : "user", `Mesaj ${i} despre marja pe client, cu multe detalii despre cum se calculează prețul din facturi și costul din fișa de preț. `.repeat(3)) }));
const proposal = (o: object = {}) => JSON.stringify([{ nume: "Marjă pe client", cand: "când se cere profitabilitatea unui client", pasi: "1. Ia prețul din facturile Senior. 2. Ia costul din calculeaza_pret. 3. Arată marja pe produs.", imbunatateste: null, ...o }]);
const ai = (answer: string, calls: string[] = []): SkillAi => ({ distill: (p) => { calls.push(p); return Promise.resolve(answer); }, research: (p) => { calls.push(p); return Promise.resolve(answer); } });
const world = (settings: object = {}) => ({
  argus_threads: [{ id: "t1", title: "Marjă Lidl", user_id: "u", updated_at: old, mode: "general" }, { id: "t2", title: "Viitor", user_id: "u", updated_at: old, mode: "future" }, { id: "t3", title: "Scurtă", user_id: "u", updated_at: old, mode: "general" }],
  argus_messages: [...talk("t1"), ...talk("t2"), { thread_id: "t3", ...turn("user", "salut") }],
  argus_skill_sources: [] as any[], argus_skills: [] as any[], argus_job_state: [] as any[],
  argus_skill_settings: [{ id: true, auto_learn: true, auto_activate: true, auto_online: true, last_online_at: null, ...settings }],
});

Deno.test("learning reads each conversation once and never strategy conversations", async () => {
  const t = world(), calls: string[] = [];
  const r = await learnFromConversations(fakeCloud(t), ai(proposal(), calls));
  assertEquals([r.processed, r.created, r.remaining], [2, 1, 0]);
  assertEquals(calls.length, 1); // the short conversation costs no model call, the future one is skipped
  assertEquals(t.argus_skills.map((s) => [s.slug, s.status, s.source]), [["marja-pe-client", "active", "conversation"]]);
  assertEquals(t.argus_skill_sources.map((s) => s.thread_id).sort(), ["t1", "t3"]);
  const again = await learnFromConversations(fakeCloud(t), ai(proposal(), calls));
  assertEquals([again.processed, calls.length], [0, 1]);
});

Deno.test("with automatic activation off, learned skills wait as drafts", async () => {
  const t = world({ auto_activate: false });
  const r = await learnFromConversations(fakeCloud(t), ai(proposal()));
  assertEquals([r.created, r.drafts, t.argus_skills[0].status], [0, 1, "draft"]);
});

Deno.test("a better procedure replaces the active skill and keeps the old steps for undo", async () => {
  const t = world();
  t.argus_skills.push({ id: "s1", slug: "marja-pe-client", name: "Marjă pe client", description: "când se cere profitabilitatea unui client", body: "Pași vechi, mai puțin buni decât cei noi.", status: "active", source: "manual", version: 1, uses: 3, improves: null, sources: [] });
  const r = await learnFromConversations(fakeCloud(t), ai(proposal({ imbunatateste: "marja-pe-client" })));
  assertEquals([r.improved, t.argus_skills.length], [1, 1]);
  assertEquals([t.argus_skills[0].version, t.argus_skills[0].previous_body, t.argus_skills[0].uses], [2, "Pași vechi, mai puțin buni decât cei noi.", 3]);
});

Deno.test("ideas from the internet are always drafts, even for an existing skill, and need a link", async () => {
  const t = world();
  t.argus_skills.push({ id: "s1", slug: "marja-pe-client", name: "Marjă pe client", description: "când se cere profitabilitatea unui client", body: "Pași vechi, mai puțin buni decât cei noi.", status: "active", source: "manual", version: 1, uses: 0, improves: null, sources: [] });
  assertEquals((await onlineIdeas(fakeCloud(t), ai(proposal()), "", "x")).drafts, 0);
  const r = await onlineIdeas(fakeCloud(t), ai(proposal({ surse: ["https://example.com/marja"] })), "", "x");
  assertEquals([r.drafts, r.improved, r.created], [1, 0, 0]);
  assertEquals(t.argus_skills[0].body, "Pași vechi, mai puțin buni decât cei noi.");
  assertEquals([t.argus_skills[1].status, t.argus_skills[1].improves, t.argus_skills[1].source], ["draft", "s1", "online"]);
  // Approving the proposal replaces the steps and removes the draft.
  t.argus_skills[1].id = "11111111-1111-4111-8111-111111111111";
  const ok = await handleSkills("skills_status", new Request("http://x", { method: "POST", body: JSON.stringify({ id: t.argus_skills[1].id, status: "active" }) }), fakeCloud(t), "a@b", ai(""));
  assertEquals((ok.body as any).ok, true);
  assertEquals([t.argus_skills.length, t.argus_skills[0].version, t.argus_skills[0].body.startsWith("1. Ia prețul")], [1, 2, true]);
});

Deno.test("Argus loads only active skills and the load is counted", async () => {
  const t = world();
  t.argus_skills.push({ id: "s1", slug: "marja", name: "Marjă", description: "d", body: "pași", status: "active", uses: 0, improves: null }, { id: "s2", slug: "oprit", name: "Oprit", description: "d", body: "pași", status: "off", uses: 0, improves: null });
  const tools = skillTools(fakeCloud(t), "a@b", false);
  assertEquals(Object.keys(tools).sort(), ["cauta_skill", "incarca_skill"]); // no saving from read-only modes
  assertEquals((await tools.incarca_skill.execute({ slug: "marja" })).pasi, "pași");
  assertEquals(t.argus_skills[0].uses, 1);
  assertEquals(typeof (await tools.incarca_skill.execute({ slug: "oprit" })).eroare, "string");
});

Deno.test("a skill saved from the chat is refused when incomplete and active when valid", async () => {
  const t = world();
  const tools = skillTools(fakeCloud(t), "a@b", true);
  assertEquals(typeof (await tools.salveaza_skill.execute({ nume: "x", cand: "", pasi: "", imbunatateste: null })).eroare, "string");
  const ok = await tools.salveaza_skill.execute({ nume: "Rebut pe linii", cand: "când se cere rebutul pe linii", pasi: "1. Citește sesiunile de producție. 2. Împarte rebutul la kg.", imbunatateste: null });
  assertEquals([ok.salvat, t.argus_skills[0].status, t.argus_skills[0].source], [true, "active", "chat"]);
});

Deno.test("agents, voice and CEO AI can find and load skills but never save them", async () => {
  const t = world();
  t.argus_skills.push({ id: "s1", slug: "marja", name: "Marjă pe client", description: "când se cere marja", body: "pași", status: "active", uses: 0, improves: null }, { id: "s2", slug: "oprit", name: "Oprit", description: "d", body: "pași", status: "off", uses: 0, improves: null });
  for (const use of ["agent", "voice", "ceo"] as const) {
    const a = await skillAccess(fakeCloud(t), use);
    assertEquals(Object.keys(a.tools).sort(), ["cauta_skill", "incarca_skill"]);
    assertEquals([a.prompt.includes("marja: Marjă pe client"), a.prompt.includes("oprit:")], [true, false]); // only active skills are offered
    assertEquals((await a.tools.incarca_skill.execute({ slug: "marja" })).pasi, "pași");
  }
  assertEquals(Object.keys(agentTools({ cloud: fakeCloud(t).cloud } as any, {})).includes("salveaza_skill"), false);
  assertEquals(Object.keys(agentTools({ cloud: fakeCloud(t).cloud } as any, {})).includes("incarca_skill"), true);
});
