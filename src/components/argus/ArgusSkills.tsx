import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, Globe, GraduationCap, Loader2, Pencil, Plus, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { argusFetch } from "@/lib/argusApi";
import { skillSourceLabel, visibleSkills, type SkillRow } from "@/lib/argus/skillsView";

type Settings = { auto_learn: boolean; auto_activate: boolean; auto_online: boolean; last_online_at: string | null };
type Library = { skills: SkillRow[]; settings: Settings; to_learn: number; online: { running: boolean; error: string | null; finished_at: string | null } };
type Draft = { id: string | null; name: string; description: string; body: string; status: "draft" | "active" | "off"; row?: SkillRow };
type LearnResult = { processed: number; created: number; improved: number; drafts: number; remaining: number; stop: boolean };

const KEY = ["argus-skills"];
const fail = (title: string) => (e: unknown) => toast({ variant: "destructive", title, description: (e as Error).message });

function SkillEditor({ draft, target, onClose }: { draft: Draft; target?: SkillRow; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(draft);
  const [ask, setAsk] = useState("");
  const [questions, setQuestions] = useState<string[]>([]);
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });
  const compose = useMutation({
    mutationFn: () => argusFetch<{ name: string; description: string; body: string; questions: string[] }>("skills_compose", {}, {
      request: ask.trim(), draft: form.body.trim() ? { name: form.name, description: form.description, body: form.body } : null,
    }),
    onSuccess: (r) => { setForm((f) => ({ ...f, name: r.name, description: r.description, body: r.body })); setQuestions(r.questions ?? []); setAsk(""); },
    onError: fail("Argus nu a putut scrie ciorna"),
  });
  const save = useMutation({
    mutationFn: () => argusFetch("skills_save", {}, { id: form.id, name: form.name, description: form.description, body: form.body, status: form.status === "draft" && !form.row?.improves ? "active" : form.status }),
    onSuccess: () => { toast({ title: form.row?.improves ? "Propunerea a fost salvată" : "Skill salvat", description: form.row?.improves ? "Rămâne de aprobat." : "Argus îl folosește de la următoarea întrebare." }); refresh(); onClose(); },
    onError: fail("Skill-ul nu a fost salvat"),
  });
  const restore = useMutation({
    mutationFn: () => argusFetch("skills_restore", {}, { id: form.id }),
    onSuccess: () => { toast({ title: "Am readus versiunea anterioară" }); refresh(); onClose(); },
    onError: fail("Versiunea anterioară nu a fost readusă"),
  });
  const busy = compose.isPending || save.isPending || restore.isPending;
  const links = (form.row?.sources ?? []).filter((s) => /^https?:\/\//.test(s));
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1rem)] max-w-2xl flex-col gap-0 p-0">
        <DialogHeader className="border-b p-4">
          <DialogTitle>{form.row?.improves ? `Îmbunătățire pentru „${target?.name ?? "skill"}”` : form.id ? "Editează skill-ul" : "Skill nou"}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
            <Label htmlFor="skill-ask" className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" /> Compune cu Argus</Label>
            <Textarea id="skill-ask" rows={2} value={ask} onChange={(e) => setAsk(e.target.value)} disabled={busy}
              placeholder={form.body.trim() ? "Spune-i ce să schimbe: ex. „adaugă și comparația cu luna trecută”" : "Spune-i ce vrei să știe să facă: ex. „când cer marja pe un client, să ia prețul din facturi și costul din fișa de preț”"} />
            <Button size="sm" onClick={() => compose.mutate()} disabled={busy || ask.trim().length < 5}>
              {compose.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}{form.body.trim() ? "Rescrie ciorna" : "Scrie ciorna"}
            </Button>
            {compose.isPending && <p className="text-xs text-muted-foreground">Argus scrie pașii; poate dura până la un minut.</p>}
            {questions.length > 0 && (
              <div className="text-sm">
                <div className="font-medium">Argus mai are nevoie să știe:</div>
                <ul className="list-disc pl-5 text-muted-foreground">{questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="skill-name">Nume</Label>
            <Input id="skill-name" value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={busy} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="skill-when">Când se folosește</Label>
            <Textarea id="skill-when" rows={2} maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} disabled={busy} />
          </div>
          {target && (
            <details className="rounded-lg border p-3 text-sm">
              <summary className="cursor-pointer font-medium">Pașii de acum ai skill-ului</summary>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-muted-foreground">{target.body}</pre>
            </details>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="skill-body">{target ? "Pașii propuși" : "Pașii"}</Label>
            <Textarea id="skill-body" rows={12} maxLength={6000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} disabled={busy} />
          </div>
          {links.length > 0 && (
            <div className="text-sm">
              <div className="font-medium">Surse de pe internet</div>
              <ul className="space-y-0.5">{links.map((u) => <li key={u} className="truncate"><a className="text-primary underline" href={u} target="_blank" rel="noreferrer noopener">{u}</a></li>)}</ul>
            </div>
          )}
          {form.row?.previous_body && !form.row.improves && (
            <details className="rounded-lg border p-3 text-sm">
              <summary className="cursor-pointer font-medium">Versiunea anterioară</summary>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-muted-foreground">{form.row.previous_body}</pre>
              <Button size="sm" variant="outline" className="mt-2" onClick={() => restore.mutate()} disabled={busy}><RotateCcw className="mr-2 h-4 w-4" />Revino la ea</Button>
            </details>
          )}
        </div>
        <DialogFooter className="gap-2 border-t p-4">
          <Button variant="outline" onClick={onClose} disabled={busy}>Renunță</Button>
          <Button onClick={() => save.mutate()} disabled={busy || !form.name.trim() || !form.description.trim() || !form.body.trim()}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{form.status === "draft" && !form.row?.improves ? "Salvează și aprobă" : "Salvează"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function ArgusSkills() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const search = params.get("skill_cauta") ?? "";
  const state = params.get("skill_stare") ?? "toate";
  const setParam = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const lib = useQuery({ queryKey: KEY, queryFn: () => argusFetch<Library>("skills_list"), refetchInterval: (q) => (q.state.data?.online.running ? 5000 : false) });
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });
  const [editing, setEditing] = useState<Draft | null>(null);
  const [topic, setTopic] = useState("");
  const [learn, setLearn] = useState<{ left: number; found: number } | null>(null);
  const stopLearn = useRef(false);

  const skills = lib.data?.skills ?? [];
  const byId = useMemo(() => new Map(skills.map((s) => [s.id, s])), [skills]);
  const drafts = skills.filter((s) => s.status === "draft");
  const shown = visibleSkills(skills, search, state);

  const setStatus = useMutation({
    mutationFn: (v: { id: string; status: "active" | "off" }) => argusFetch("skills_status", {}, v),
    onSuccess: refresh, onError: fail("Starea nu a fost schimbată"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => argusFetch("skills_delete", {}, { id }),
    onSuccess: refresh, onError: fail("Skill-ul nu a fost șters"),
  });
  const saveSettings = useMutation({
    mutationFn: (s: Settings) => argusFetch("skills_settings", {}, { auto_learn: s.auto_learn, auto_activate: s.auto_activate, auto_online: s.auto_online }),
    onSuccess: refresh, onError: fail("Setarea nu a fost salvată"),
  });
  const online = useMutation({
    mutationFn: () => argusFetch<{ started: boolean }>("skills_online", {}, { topic: topic.trim() }),
    onSuccess: () => { toast({ title: "Argus caută idei pe internet", description: "Durează câteva minute; ideile apar la „De aprobat”." }); setTopic(""); refresh(); },
    onError: fail("Căutarea nu a pornit"),
  });
  const runLearn = async () => {
    stopLearn.current = false;
    let found = 0;
    setLearn({ left: lib.data?.to_learn ?? 0, found: 0 });
    try {
      for (;;) {
        const r = await argusFetch<LearnResult>("skills_learn", {}, {});
        found += r.created + r.improved + r.drafts;
        setLearn({ left: r.remaining, found });
        if (!r.remaining || r.stop || stopLearn.current) break;
      }
      toast({ title: "Am terminat de citit conversațiile", description: found ? `${found} skill-uri noi sau îmbunătățite.` : "Nu am găsit proceduri noi de păstrat." });
    } catch (e) { fail("Învățarea s-a oprit")(e); }
    finally { setLearn(null); refresh(); }
  };

  const settings = lib.data?.settings;
  const edit = (s: SkillRow) => setEditing({ id: s.id, name: s.name, description: s.description, body: s.body, status: s.status, row: s });
  if (lib.isLoading) return <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (lib.error) return <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{(lib.error as Error).message}</div>;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 max-w-2xl">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><BookOpen className="h-5 w-5 text-primary" /> Skill-urile lui Argus</h2>
            <p className="mt-1 text-sm text-muted-foreground">Proceduri pe care Argus le caută singur și le urmează când întrebarea se potrivește. Le învață din conversațiile tuturor, din idei de pe internet sau le compui tu cu el.</p>
          </div>
          <Button onClick={() => setEditing({ id: null, name: "", description: "", body: "", status: "active" })}><Plus className="mr-2 h-4 w-4" />Skill nou</Button>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div className="rounded-lg border p-3">
            <div className="flex items-center gap-2 text-sm font-medium"><GraduationCap className="h-4 w-4 text-primary" /> Din conversații</div>
            <p className="mt-1 text-xs text-muted-foreground">{lib.data!.to_learn ? `${lib.data!.to_learn} conversații necitite încă.` : "Toate conversațiile au fost citite."}</p>
            {learn ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" /> Citesc… {learn.left} rămase · {learn.found} skill-uri găsite
                <Button size="sm" variant="outline" onClick={() => { stopLearn.current = true; }}>Oprește</Button>
              </div>
            ) : (
              <Button size="sm" variant="secondary" className="mt-2" onClick={runLearn} disabled={!lib.data!.to_learn}>Învață acum din conversații</Button>
            )}
          </div>
          <div className="rounded-lg border p-3">
            <div className="flex items-center gap-2 text-sm font-medium"><Globe className="h-4 w-4 text-primary" /> Idei de pe internet</div>
            <p className="mt-1 text-xs text-muted-foreground">Ideile găsite nu se aplică singure: le citești și le aprobi tu.</p>
            {lib.data!.online.running ? (
              <div className="mt-2 flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Argus caută pe internet…</div>
            ) : (
              <div className="mt-2 flex gap-2">
                <Input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} placeholder="Subiect (opțional), ex. negocierea cu furnizorii" aria-label="Subiectul căutării" />
                <Button size="sm" variant="secondary" className="shrink-0" onClick={() => online.mutate()} disabled={online.isPending}>Caută idei</Button>
              </div>
            )}
            {!lib.data!.online.running && lib.data!.online.error && <p className="mt-2 text-xs text-destructive">Ultima căutare: {lib.data!.online.error}</p>}
          </div>
        </div>
        {settings && (
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            {([
              ["auto_learn", "Învață singur în fiecare noapte", "Citește conversațiile noi ale tuturor."],
              ["auto_activate", "Skill-urile din conversații intră direct active", "Oprit: așteaptă aprobarea ta."],
              ["auto_online", "Caută singur idei online, săptămânal", "Ideile rămân de aprobat."],
            ] as const).map(([k, title, hint]) => (
              <label key={k} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                <span><span className="font-medium">{title}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
                <Switch checked={settings[k]} disabled={saveSettings.isPending} onCheckedChange={(v) => saveSettings.mutate({ ...settings, [k]: v })} aria-label={title} />
              </label>
            ))}
          </div>
        )}
      </div>

      {drafts.length > 0 && (
        <section className="space-y-2" aria-label="De aprobat">
          <h3 className="text-sm font-semibold">De aprobat ({drafts.length})</h3>
          {drafts.map((s) => {
            const target = s.improves ? byId.get(s.improves) : undefined;
            return (
              <div key={s.id} className="rounded-lg border border-primary/40 bg-card p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{s.name}</span>
                  <Badge variant="secondary">{skillSourceLabel(s.source)}</Badge>
                  {target && <Badge variant="outline">Îmbunătățire pentru „{target.name}”</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setStatus.mutate({ id: s.id, status: "active" })} disabled={setStatus.isPending}><Check className="mr-1 h-4 w-4" />Aprobă</Button>
                  <Button size="sm" variant="outline" onClick={() => edit(s)}><Pencil className="mr-1 h-4 w-4" />Citește și editează</Button>
                  <Button size="sm" variant="ghost" onClick={() => remove.mutate(s.id)} disabled={remove.isPending}><X className="mr-1 h-4 w-4" />Respinge</Button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      <section className="space-y-2" aria-label="Biblioteca">
        <div className="flex flex-wrap items-center gap-2">
          <Input className="max-w-xs" value={search} onChange={(e) => setParam("skill_cauta", e.target.value)} placeholder="Caută un skill…" aria-label="Caută un skill" />
          {[["toate", "Toate"], ["active", "Active"], ["oprite", "Oprite"]].map(([v, l]) => (
            <Button key={v} size="sm" variant={state === v ? "default" : "outline"} onClick={() => setParam("skill_stare", v === "toate" ? "" : v)}>{l}</Button>
          ))}
          <span className="text-sm text-muted-foreground">{shown.length === 1 ? "1 skill" : `${shown.length} skill-uri`}</span>
        </div>
        {shown.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            {skills.some((s) => s.status !== "draft") ? "Niciun skill nu se potrivește căutării." : "Biblioteca este goală. Apasă „Învață acum din conversații” sau compune primul skill."}
          </div>
        ) : shown.map((s) => (
          <div key={s.id} className="rounded-lg border bg-card p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{s.name}</span>
                  <Badge variant="secondary">{skillSourceLabel(s.source)}</Badge>
                  {s.version > 1 && <Badge variant="outline">versiunea {s.version}</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>
                <p className="mt-1 text-xs text-muted-foreground">{s.uses ? `Folosit de ${s.uses} ori` : "Nefolosit încă"}{s.last_used_at ? ` · ultima dată ${new Date(s.last_used_at).toLocaleDateString("ro-RO")}` : ""}</p>
              </div>
              <Switch checked={s.status === "active"} disabled={setStatus.isPending} onCheckedChange={(v) => setStatus.mutate({ id: s.id, status: v ? "active" : "off" })} aria-label={`Skill activ: ${s.name}`} />
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => edit(s)}><Pencil className="mr-1 h-4 w-4" />Deschide</Button>
              <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(`Ștergi skill-ul „${s.name}”?`)) remove.mutate(s.id); }} disabled={remove.isPending}><Trash2 className="mr-1 h-4 w-4" />Șterge</Button>
            </div>
          </div>
        ))}
      </section>
      {editing && <SkillEditor draft={editing} target={editing.row?.improves ? byId.get(editing.row.improves) : undefined} onClose={() => setEditing(null)} />}
    </div>
  );
}
