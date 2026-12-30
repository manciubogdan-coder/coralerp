// Pure rules of the Argus skill library (procedures loaded on demand instead of one long prompt).
export type SkillStatus = "draft" | "active" | "off";
export type SkillSource = "manual" | "conversation" | "online" | "chat";
export type Skill = { id: string; slug: string; name: string; description: string; body: string; status: SkillStatus; source: SkillSource; uses?: number; improves?: string | null };
export type SkillDraft = { name: string; description: string; body: string };
export type SkillProposal = SkillDraft & { improves: string | null; sources: string[] };

export const SKILL_LIMITS = { name: 80, description: 300, body: 6000, index: 60, perThread: 2, online: 5 };

const plain = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function skillSlug(name: string) {
  return plain(name).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

/** A skill must say what it is, when to use it and how; returns the trimmed draft or the reason it is refused. */
export function cleanSkill(input: any): { skill: SkillDraft } | { error: string } {
  const name = String(input?.name ?? input?.nume ?? "").replace(/\s+/g, " ").trim();
  const description = String(input?.description ?? input?.cand ?? "").replace(/\s+/g, " ").trim();
  const body = String(input?.body ?? input?.pasi ?? "").trim();
  if (name.length < 3 || !skillSlug(name)) return { error: "Skill-ul are nevoie de un nume de cel puțin 3 caractere." };
  if (name.length > SKILL_LIMITS.name) return { error: `Numele poate avea cel mult ${SKILL_LIMITS.name} de caractere.` };
  if (description.length < 10) return { error: "Scrie când se folosește skill-ul (cel puțin 10 caractere)." };
  if (description.length > SKILL_LIMITS.description) return { error: `„Când se folosește” poate avea cel mult ${SKILL_LIMITS.description} de caractere.` };
  if (body.length < 30) return { error: "Pașii skill-ului sunt prea scurți (cel puțin 30 de caractere)." };
  if (body.length > SKILL_LIMITS.body) return { error: `Pașii pot avea cel mult ${SKILL_LIMITS.body} de caractere.` };
  return { skill: { name, description, body } };
}

/** Short table of contents sent with every question; only active skills, most used first. */
export function skillIndex(skills: Skill[], max = SKILL_LIMITS.index) {
  const active = skills.filter((s) => s.status === "active" && !s.improves)
    .sort((a, b) => (b.uses ?? 0) - (a.uses ?? 0) || a.name.localeCompare(b.name, "ro"));
  if (!active.length) return "(biblioteca de skill-uri este încă goală)";
  const lines = active.slice(0, max).map((s) => `- ${s.slug}: ${s.name} — ${s.description}`);
  if (active.length > max) lines.push(`(+${active.length - max} alte skill-uri; caută-le cu cauta_skill)`);
  return lines.join("\n");
}

/** Active skills matching every word of the query, best first (name and "when" weigh more than the steps). */
export function matchSkills(skills: Skill[], query: string, max = 8) {
  const words = plain(query).split(/\s+/).filter((w) => w.length > 2);
  const active = skills.filter((s) => s.status === "active" && !s.improves);
  if (!words.length) return active.slice(0, max);
  return active.map((s) => {
    const head = plain(`${s.slug} ${s.name} ${s.description}`), body = plain(s.body);
    const score = words.reduce((n, w) => n + (head.includes(w) ? 3 : body.includes(w) ? 1 : 0), 0);
    return { s, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || (b.s.uses ?? 0) - (a.s.uses ?? 0)).slice(0, max).map((x) => x.s);
}

const isUrl = (u: unknown) => typeof u === "string" && /^https?:\/\/[^\s]+\.[^\s]+$/i.test(u.trim());

/**
 * Reads the model's JSON list of proposed skills. Invalid ones are dropped; with `requireSources`
 * (ideas from the internet) a proposal without a real link is dropped too. `improves` is kept only
 * when it names an existing active skill.
 */
export function parseSkillProposals(text: string, existing: Skill[], o: { max: number; requireSources?: boolean }): SkillProposal[] {
  const from = text.indexOf("["), to = text.lastIndexOf("]");
  if (from < 0 || to <= from) return [];
  let list: unknown;
  try { list = JSON.parse(text.slice(from, to + 1)); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const bySlug = new Map(existing.filter((s) => s.status === "active" && !s.improves).map((s) => [s.slug, s]));
  const out: SkillProposal[] = [];
  for (const raw of list) {
    const r = cleanSkill(raw);
    if ("error" in r) continue;
    const sources = (Array.isArray((raw as any)?.surse) ? (raw as any).surse : []).filter(isUrl).map((u: string) => u.trim()).slice(0, 6);
    if (o.requireSources && !sources.length) continue;
    const target = bySlug.get(String((raw as any)?.imbunatateste ?? "").trim());
    const same = bySlug.get(skillSlug(r.skill.name));
    const improves = target ?? same ?? null;
    if (improves && plain(improves.body).trim() === plain(r.skill.body).trim()) continue;
    if (out.some((p) => skillSlug(p.name) === skillSlug(r.skill.name))) continue;
    out.push({ ...r.skill, improves: improves?.id ?? null, sources });
    if (out.length >= o.max) break;
  }
  return out;
}

/** Slug that is free among the existing ones (name, name-2, name-3 …). */
export function freeSlug(name: string, taken: string[]) {
  const base = skillSlug(name) || "skill";
  if (!taken.includes(base)) return base;
  for (let i = 2; ; i++) if (!taken.includes(`${base}-${i}`)) return `${base}-${i}`;
}
