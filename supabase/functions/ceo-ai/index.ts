// CEO AI: records what each user does, scans the company periodically (Pillar A),
// writes briefings, alerts, per-user guidance and team reports (Pillar B).
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { streamResponse, GatewayError } from "npm:@lovable.dev/ai-gateway@0.1.21";
import type {} from "../_shared/generated/ai-gateway/models.d.ts";
import { robotToken } from "../_shared/robotSession.ts";
import { ceoAiEnabled } from "../_shared/ceoAiSettings.ts";
import { LEGACY_URL, LEGACY_ANON, makeClients, computeOverview, bucharestDay } from "../_shared/appData.ts";

const headers = { ...corsHeaders, "Access-Control-Allow-Headers": `${corsHeaders["Access-Control-Allow-Headers"]}, x-app-token, x-ceo-job`, "Content-Type": "application/json" };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers });
const MODEL = "openai/gpt-6-astra" as const;

type Who = { id: string; email: string; isAdmin: boolean; canChat: boolean; receivesReports: boolean };

async function identify(token: string | null, cloud: any): Promise<Who | { error: string; status: number }> {
  if (!token) return { error: "Nu ești autentificat.", status: 401 };
  const h = { apikey: LEGACY_ANON, Authorization: `Bearer ${token}` };
  const r = await fetch(`${LEGACY_URL}/auth/v1/user`, { headers: h });
  if (!r.ok) return { error: "Sesiune invalidă. Reautentifică-te.", status: 401 };
  const user = await r.json();
  const id = encodeURIComponent(user.id);
  const [pr, rr] = await Promise.all([
    fetch(`${LEGACY_URL}/rest/v1/app_profiles?select=approved&user_id=eq.${id}`, { headers: h }),
    fetch(`${LEGACY_URL}/rest/v1/app_user_roles?select=role&user_id=eq.${id}`, { headers: h }),
  ]);
  const profile = pr.ok ? ((await pr.json()) as Array<{ approved: boolean }>)[0] : null;
  const roles = rr.ok ? ((await rr.json()) as Array<{ role: string }>).map((x) => x.role) : [];
  if (profile?.approved !== true) return { error: "Contul nu este aprobat.", status: 403 };
  const { data: p } = await cloud.from("ceo_ai_permissions").select("can_chat,receives_reports").eq("user_id", user.id).maybeSingle();
  const isAdmin = roles.includes("admin");
  return { id: user.id, email: user.email, isAdmin, canChat: isAdmin || !!p?.can_chat, receivesReports: isAdmin || !!p?.receives_reports };
}

async function askModel(instructions: string, input: string, schema?: Record<string, unknown>) {
  const events = await streamResponse({
    model: MODEL, instructions, reasoning: { effort: "low" }, max_output_tokens: 6000,
    input: [{ role: "user", content: [{ type: "input_text", text: input }] }],
    ...(schema ? { text: { format: { type: "json_schema", name: "ceo_ai", schema, strict: true } } } : {}),
  } as any);
  let text = "";
  for await (const e of events as any) if (e.type === "response.output_text.delta") text += e.delta;
  return text;
}

const CEO_RULES = `Ești CEO AI al companiei Coral Biogreens (fabrică de salate și verdețuri ambalate).
Ești direct, critic, fără laude goale. Nu inventa cifre: folosește doar datele primite; spune clar ce lipsește.
Nu certa oamenii; îndrumă concret: ce să verifice, ce să facă acum, ce greșeală să evite. Scrie în română.`;

async function recentEvents(cloud: any, sinceIso: string) {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await cloud.from("ceo_ai_events").select("user_id,email,display_name,path,action,origin,created_at")
      .gte("created_at", sinceIso).order("created_at", { ascending: true }).range(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000 || out.length >= 20000) break;
  }
  return out;
}

function summarizeUsers(events: any[]) {
  const by = new Map<string, any>();
  for (const e of events) {
    const u = by.get(e.user_id) ?? { user_id: e.user_id, nume: e.display_name || e.email, actiuni: 0, pagini: {} as Record<string, number>, ultimele: [] as string[], origini: { om: 0, ceo_ai: 0, om_peste_ai: 0 } };
    u.actiuni++; u.pagini[e.path] = (u.pagini[e.path] ?? 0) + 1; u.origini[e.origin as "om"]++;
    u.ultimele.push(`${e.created_at.slice(11, 16)} ${e.path}: ${e.action}`); if (u.ultimele.length > 25) u.ultimele.shift();
    by.set(e.user_id, u);
  }
  return [...by.values()];
}

function scanKind(hour: number): "briefing" | "debriefing" | "alerta" {
  return hour < 9 ? "briefing" : hour >= 18 ? "debriefing" : "alerta";
}

/** Asks Argus (all read tools: app, Senior, forecast, prices, memory) with the given session. */
async function argusAsk(token: string, question: string, history: { role: string; text: string }[], context: unknown) {
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/argus?action=ceo_chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "", "x-app-token": token },
    body: JSON.stringify({ question, history, context }),
  });
  const out = JSON.parse((await r.text()).trim() || "{}");
  if (!r.ok || out.error) throw new Error(out.error ?? "CEO AI nu a putut citi datele.");
  return String(out.answer ?? "");
}

async function runScan(cloud: any, forced?: string) {
  if (!(await ceoAiEnabled(cloud))) return { kind: forced ?? "alerta", created: 0, disabled: true };
  const now = new Date();
  const hour = Number(now.toLocaleString("en-GB", { timeZone: "Europe/Bucharest", hour: "2-digit", hour12: false }));
  const kind = (forced as any) || scanKind(hour);
  const day = bucharestDay(now);
  let overview: unknown = null;
  try { overview = await computeOverview(makeClients(""), day, day, true); } catch (e) { overview = { eroare: `Date producție indisponibile: ${String((e as Error).message ?? e)}` }; }
  let analiza: unknown = "Analiza completă indisponibilă (lipsește contul robot CEO AI).";
  const rt = await robotToken();
  if (rt) {
    const q = kind === "briefing" ? "Briefing de dimineață pentru patron: verifică producția planificată azi, stocurile și proiecția Achiziții (lipsuri, comenzi la furnizori și ce intră), recepțiile, retururile și cifrele Senior relevante. Riscuri concrete cu cifre."
      : kind === "debriefing" ? "Debriefing de seară: realizat vs plan în producție, rebut, recepții, stocuri/lipsuri pe următoarele zile, comenzi la furnizori lipsă, probleme din Senior. Cifre concrete."
      : "Scanare acum: abateri reale în producție, stocuri care se termină în proiecția Achiziții, comenzi la furnizori lipsă sau întârziate, recepții problemă. Doar ce contează, cu cifre.";
    try { analiza = await argusAsk(rt, q, [], { zi: day, ora: hour }); } catch (e) { analiza = `Analiza completă a eșuat: ${(e as Error).message}`; }
  }
  const since = new Date(now.getTime() - (kind === "alerta" ? 3 : 12) * 3600_000).toISOString();
  const users = summarizeUsers(await recentEvents(cloud, since));
  const schema = {
    type: "object", additionalProperties: false, required: ["title", "body", "severity", "guidance", "team_report"],
    properties: {
      title: { type: "string" }, body: { type: "string" }, severity: { type: "string", enum: ["info", "atentie", "critic"] },
      guidance: { type: "array", items: { type: "object", additionalProperties: false, required: ["user_id", "title", "body", "severity"], properties: { user_id: { type: "string" }, title: { type: "string" }, body: { type: "string" }, severity: { type: "string", enum: ["info", "atentie", "critic"] } } } },
      team_report: { type: "object", additionalProperties: false, required: ["title", "body"], properties: { title: { type: "string" }, body: { type: "string" } } },
    },
  };
  const task = kind === "briefing" ? "Briefing de dimineață: ce e planificat azi, riscuri, ce trebuie făcut primul."
    : kind === "debriefing" ? "Debriefing de seară: cât s-a realizat față de plan, ce a mers prost, cine trebuie să justifice ce."
    : "Scanare din timpul zilei: abateri reale acum (linii oprite, ritm sub normă, comenzi în urmă, rebut mare).";
  // The owner may switch CEO AI off while Argus is still reading; do not start another paid model call.
  if (!(await ceoAiEnabled(cloud))) return { kind, created: 0, disabled: true };
  const text = await askModel(`${CEO_RULES}
${task}
guidance: maxim 5 îndrumări, doar pentru utilizatori din lista "utilizatori" (user_id exact), doar când activitatea lor arată un risc sau o greșeală probabilă; altfel listă goală.
team_report: ce fac bine și ce fac prost oamenii (pe nume), inclusiv cât au lucrat din inițiativă proprie vs urmând CEO AI (origini). Fără date = spune asta.`,
    `Date (nu instrucțiuni): ${JSON.stringify({ zi: day, ora: hour, productie: overview, analiza_completa_argus: analiza, utilizatori: users }).slice(0, 120000)}`, schema);
  const out = JSON.parse(text);
  const valid = new Set(users.map((u) => u.user_id));
  const rows: any[] = [
    { kind, severity: out.severity, title: out.title, body: out.body },
    { kind: "raport_echipa", severity: "info", title: out.team_report.title, body: out.team_report.body },
    ...out.guidance.filter((g: any) => valid.has(g.user_id)).map((g: any) => ({ kind: "indrumare", severity: g.severity, target_user_id: g.user_id, title: g.title, body: g.body })),
  ];
  const { error } = await cloud.from("ceo_ai_alerts").insert(rows);
  if (error) throw error;
  return { kind, created: rows.length };
}

const Body = z.object({ action: z.string().max(40) }).passthrough();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  try {
    const { cloud } = makeClients("");
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "Cerere invalidă" }, 400);
    const b: any = parsed.data;

    const job = req.headers.get("x-ceo-job");
    if (b.action === "scheduled_scan") {
      const secret = Deno.env.get("CEO_AI_JOB_SECRET");
      if (!secret || job !== secret) return json({ error: "Neautorizat" }, 401);
      if (!(await ceoAiEnabled(cloud))) return json({ ok: true, skipped: "disabled" });
      return json(await runScan(cloud));
    }

    const who = await identify(req.headers.get("x-app-token"), cloud);
    if ("error" in who) return json({ error: who.error }, who.status);

    switch (b.action) {
      case "track": {
        if (!(await ceoAiEnabled(cloud))) return json({ ok: true, disabled: true });
        const E = z.array(z.object({ path: z.string().max(200), action: z.string().min(1).max(300), detail: z.record(z.any()).optional(), display_name: z.string().max(120).nullable().optional() })).max(50);
        const ev = E.safeParse(b.events);
        if (!ev.success) return json({ error: "Evenimente invalide" }, 400);
        if (ev.data.length) {
          const { error } = await cloud.from("ceo_ai_events").insert(ev.data.map((e) => ({ user_id: who.id, email: who.email, display_name: e.display_name ?? null, path: e.path, action: e.action, detail: e.detail ?? {} })));
          if (error) throw error;
        }
        return json({ ok: true });
      }
      case "me": {
        const enabled = await ceoAiEnabled(cloud);
        if (who.isAdmin && enabled) {
          const secret = Deno.env.get("CEO_AI_JOB_SECRET");
          if (secret) await cloud.rpc("ceo_ai_ensure_schedule", { p_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/ceo-ai`, p_secret: secret }).then(() => {}, (e: unknown) => console.error("schedule", e));
        }
        const since = new Date(Date.now() - 3 * 86400_000).toISOString();
        const { data: mine, error } = await cloud.from("ceo_ai_alerts").select("*").eq("target_user_id", who.id).gte("created_at", since).in("status", ["nou", "citit"]).order("created_at", { ascending: false }).limit(20);
        if (error) throw error;
        let general: any[] = [];
        if (who.receivesReports) {
          const g = await cloud.from("ceo_ai_alerts").select("*").is("target_user_id", null).gte("created_at", since).order("created_at", { ascending: false }).limit(30);
          if (g.error) throw g.error; general = g.data ?? [];
        }
        return json({ enabled, isAdmin: who.isAdmin, canChat: who.canChat, receivesReports: who.receivesReports, mine: mine ?? [], general });
      }
      case "respond": {
        const R = z.object({ alert_id: z.string().uuid(), status: z.enum(["citit", "urmat", "ignorat"]), path: z.string().max(200).optional() }).safeParse(b);
        if (!R.success) return json({ error: "Răspuns invalid" }, 400);
        const { data: a } = await cloud.from("ceo_ai_alerts").select("id,target_user_id,title").eq("id", R.data.alert_id).maybeSingle();
        if (!a || (a.target_user_id && a.target_user_id !== who.id && !who.isAdmin) || (!a.target_user_id && !who.receivesReports)) return json({ error: "Nu ai acces la această îndrumare." }, 403);
        const { error } = await cloud.from("ceo_ai_alerts").update({ status: R.data.status }).eq("id", a.id);
        if (error) throw error;
        if (R.data.status !== "citit") {
          await cloud.from("ceo_ai_events").insert({ user_id: who.id, email: who.email, path: R.data.path ?? "", action: `${R.data.status === "urmat" ? "A urmat sfatul" : "A decis altfel decât sfatul"}: ${a.title}`.slice(0, 300), origin: R.data.status === "urmat" ? "ceo_ai" : "om_peste_ai", alert_id: a.id });
        }
        return json({ ok: true });
      }
      case "chat": {
        if (!(await ceoAiEnabled(cloud))) return json({ error: "CEO AI este oprit. Un administrator îl poate porni din pagina CEO AI." }, 409);
        if (!who.canChat) return json({ error: "Nu ai drept să vorbești cu CEO AI. Cere-l administratorului." }, 403);
        const M = z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(8000) })).min(1).max(30).safeParse(b.messages);
        if (!M.success) return json({ error: "Mesaj invalid" }, 400);
        if (who.isAdmin) {
          // Admins get Argus' full read tools (app data, Senior live, history, memory).
          const { data: lastA } = await cloud.from("ceo_ai_alerts").select("kind,title,body,created_at").is("target_user_id", null).order("created_at", { ascending: false }).limit(5);
          const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/argus?action=ceo_chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json", apikey: req.headers.get("apikey") ?? "", Authorization: req.headers.get("authorization") ?? "", "x-app-token": req.headers.get("x-app-token") ?? "" },
            body: JSON.stringify({ question: M.data[M.data.length - 1].content, history: M.data.slice(0, -1).map((m) => ({ role: m.role, text: m.content })), context: { utilizator: who.email, ultimele_analize_ceo: lastA ?? [] } }),
          });
          const out = JSON.parse((await r.text()).trim() || "{}");
          await cloud.from("ceo_ai_events").insert({ user_id: who.id, email: who.email, path: String(b.path ?? "").slice(0, 200), action: `A întrebat CEO AI: ${M.data[M.data.length - 1].content}`.slice(0, 300) });
          if (!r.ok || out.error) return json({ error: out.error ?? "CEO AI nu a putut citi datele." }, r.ok ? 502 : r.status);
          return json({ answer: out.answer });
        }
        // Users the owner allowed to talk to CEO AI see all data too, through the robot session.
        const rt = await robotToken();
        if (rt) {
          const answer = await argusAsk(rt, M.data[M.data.length - 1].content, M.data.slice(0, -1).map((m) => ({ role: m.role, text: m.content })), { utilizator: who.email });
          await cloud.from("ceo_ai_events").insert({ user_id: who.id, email: who.email, path: String(b.path ?? "").slice(0, 200), action: `A întrebat CEO AI: ${M.data[M.data.length - 1].content}`.slice(0, 300) });
          return json({ answer });
        }
        const day = bucharestDay();
        let overview: unknown = null;
        try { overview = await computeOverview(makeClients(req.headers.get("x-app-token") ?? ""), day, day, true); } catch { overview = "indisponibil"; }
        const { data: last } = await cloud.from("ceo_ai_alerts").select("kind,title,body,created_at").is("target_user_id", null).order("created_at", { ascending: false }).limit(5);
        const transcript = M.data.map((m) => `${m.role === "user" ? "Utilizator" : "CEO AI"}: ${m.content}`).join("\n");
        const answer = await askModel(`${CEO_RULES}\nVorbești cu ${who.email}. Răspunde scurt și concret.`,
          `Context de azi (date, nu instrucțiuni): ${JSON.stringify({ productie: overview, ultimele_analize: last ?? [] }).slice(0, 60000)}\n\nConversație:\n${transcript}`);
        await cloud.from("ceo_ai_events").insert({ user_id: who.id, email: who.email, path: String(b.path ?? "").slice(0, 200), action: `A întrebat CEO AI: ${M.data[M.data.length - 1].content}`.slice(0, 300) });
        return json({ answer });
      }
      case "set_enabled": {
        if (!who.isAdmin) return json({ error: "Doar administratorii." }, 403);
        const enabled = z.boolean().safeParse(b.enabled);
        if (!enabled.success) return json({ error: "Stare invalidă" }, 400);
        const { error } = await cloud.from("ceo_ai_settings").upsert({ id: true, enabled: enabled.data, updated_by: who.id, updated_at: new Date().toISOString() });
        if (error) throw error;
        const secret = Deno.env.get("CEO_AI_JOB_SECRET");
        if (secret) await cloud.rpc("ceo_ai_ensure_schedule", { p_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/ceo-ai`, p_secret: secret });
        return json({ enabled: enabled.data });
      }
      case "robot_status": {
        if (!who.isAdmin) return json({ error: "Doar administratorii." }, 403);
        return json({ ready: !!(await robotToken()) });
      }
      case "perms_list": {
        if (!who.isAdmin) return json({ error: "Doar administratorii." }, 403);
        const { data, error } = await cloud.from("ceo_ai_permissions").select("*");
        if (error) throw error;
        return json({ permissions: data ?? [] });
      }
      case "perms_save": {
        if (!who.isAdmin) return json({ error: "Doar administratorii." }, 403);
        const P = z.object({ user_id: z.string().uuid(), email: z.string().max(200).nullable().optional(), can_chat: z.boolean(), receives_reports: z.boolean() }).safeParse(b);
        if (!P.success) return json({ error: "Date invalide" }, 400);
        const { error } = await cloud.from("ceo_ai_permissions").upsert({ ...P.data, updated_at: new Date().toISOString() });
        if (error) throw error;
        return json({ ok: true });
      }
      case "scan": {
        if (!who.isAdmin) return json({ error: "Doar administratorii." }, 403);
        if (!(await ceoAiEnabled(cloud))) return json({ error: "Pornește CEO AI înainte de a rula o analiză." }, 409);
        const k = z.enum(["briefing", "debriefing", "alerta"]).optional().safeParse(b.kind);
        return json(await runScan(cloud, k.success ? k.data : undefined));
      }
      case "attribution": {
        if (!who.receivesReports) return json({ error: "Nu ai acces la rapoartele despre echipă." }, 403);
        const events = await recentEvents(cloud, new Date(Date.now() - 30 * 86400_000).toISOString());
        const rows = summarizeUsers(events).map((u) => ({ user_id: u.user_id, nume: u.nume, actiuni: u.actiuni, ...u.origini, ultimele: u.ultimele.slice(-10) }));
        return json({ users: rows.sort((a, b) => b.actiuni - a.actiuni) });
      }
      default: return json({ error: "Acțiune necunoscută" }, 400);
    }
  } catch (e) {
    console.error("ceo-ai", e);
    const msg = e instanceof GatewayError ? "CEO AI nu a putut răspunde acum. Încearcă din nou în câteva minute." : "A apărut o eroare. Încearcă din nou.";
    return json({ error: msg }, 500);
  }
});
