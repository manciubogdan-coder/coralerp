import { argusEdgeFetch } from "@/lib/argusApi";
import { normalizePath } from "@/lib/activityTracking";

export const CEO_AI_URL = "https://yeniohmlmxhjzywqlidx.supabase.co/functions/v1/ceo-ai";

export interface CeoAlert {
  id: string;
  kind: "briefing" | "debriefing" | "alerta" | "indrumare" | "raport_echipa";
  severity: "info" | "atentie" | "critic";
  target_user_id: string | null;
  title: string;
  body: string;
  status: "nou" | "citit" | "urmat" | "ignorat";
  created_at: string;
}

export interface CeoMe {
  enabled: boolean;
  isAdmin: boolean;
  canChat: boolean;
  receivesReports: boolean;
  mine: CeoAlert[];
  general: CeoAlert[];
}

export const ceoAi = <T = any>(action: string, body: Record<string, unknown> = {}) =>
  argusEdgeFetch<T>(CEO_AI_URL, { method: "POST", body: { action, ...body } });

export const KIND_LABEL: Record<CeoAlert["kind"], string> = {
  briefing: "Briefing dimineață",
  debriefing: "Debriefing seară",
  alerta: "Alertă",
  indrumare: "Îndrumare pentru tine",
  raport_echipa: "Raport echipă",
};

/** Short, value-free description of a click: the button/link/tab text only, never typed values. */
export function describeClick(target: EventTarget | null): string | null {
  const el = (target as HTMLElement | null)?.closest?.('button,a,[role="tab"],[role="menuitem"],[role="option"]') as HTMLElement | null;
  if (!el || el.closest("[data-ceo-ignore]")) return null;
  const text = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 80) return null;
  return `Clic: ${text}`;
}

type Pending = { path: string; action: string; display_name: string | null };
let queue: Pending[] = [];
let timer: number | null = null;

export function trackCeoEvent(pathname: string, action: string, displayName: string | null) {
  queue.push({ path: normalizePath(pathname), action, display_name: displayName });
  if (queue.length >= 40) void flushCeoEvents();
  else if (timer === null) timer = window.setTimeout(() => void flushCeoEvents(), 20000);
}

export async function flushCeoEvents() {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  const batch = queue.splice(0, 50);
  if (!batch.length) return;
  try { await ceoAi("track", { events: batch }); } catch { /* tracking must never block the app */ }
}
