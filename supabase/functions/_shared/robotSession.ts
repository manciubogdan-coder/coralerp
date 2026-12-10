// Server-only operational session for unattended AI runs (CEO AI scans, scheduled Argus agents,
// CEO AI chat for non-admin users the owner allowed). Uses a dedicated read-only app account.
import { LEGACY_URL, LEGACY_ANON } from "./appData.ts";

let cached: { token: string; until: number } | null = null;

export async function robotToken(): Promise<string | null> {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const email = Deno.env.get("ARGUS_ROBOT_EMAIL"), password = Deno.env.get("ARGUS_ROBOT_PASSWORD");
  if (!email || !password) return null;
  const r = await fetch(`${LEGACY_URL}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: LEGACY_ANON, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  if (!r.ok) { console.error("robot sign-in failed", r.status, await r.text()); return null; }
  const s = await r.json();
  cached = { token: s.access_token, until: Date.now() + (Number(s.expires_in) || 3600) * 1000 };
  return cached.token;
}
