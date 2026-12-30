// What the Skills page lists: drafts wait in their own "to approve" section, the library shows the rest.
export type SkillRow = {
  id: string; slug: string; name: string; description: string; body: string; status: "draft" | "active" | "off";
  source: string; sources: string[]; improves: string | null; previous_body: string | null; version: number; uses: number; last_used_at: string | null;
};

const LABELS: Record<string, string> = { manual: "Scris de tine", conversation: "Învățat din conversații", online: "Idee de pe internet", chat: "Compus în conversație" };
export const skillSourceLabel = (source: string) => LABELS[source] ?? source;

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function visibleSkills(skills: SkillRow[], search: string, state: string) {
  const words = plain(search).split(/\s+/).filter(Boolean);
  return skills.filter((s) => s.status !== "draft")
    .filter((s) => state === "active" ? s.status === "active" : state === "oprite" ? s.status === "off" : true)
    .filter((s) => { const text = plain(`${s.name} ${s.description} ${s.body}`); return words.every((w) => text.includes(w)); })
    .sort((a, b) => Number(b.status === "active") - Number(a.status === "active") || b.uses - a.uses || a.name.localeCompare(b.name, "ro"));
}
