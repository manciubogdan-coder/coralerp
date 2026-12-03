import { canAnalyzeQuality } from './qualityVisionRules.ts';

export async function requireQualityReader(token: string | null, legacyUrl: string, publicKey: string, request = fetch) {
  if (!token) return { error: 'Autentificare necesară.', status: 401 } as const;
  const headers = { apikey: publicKey, Authorization: `Bearer ${token}` };
  const response = await request(`${legacyUrl}/auth/v1/user`, { headers });
  if (!response.ok) return { error: 'Sesiune invalidă. Reautentifică-te.', status: 401 } as const;
  const user = await response.json();
  if (typeof user?.id !== 'string' || !user.id) return { error: 'Sesiune invalidă.', status: 401 } as const;
  const id = encodeURIComponent(user.id);
  const [pr, rr] = await Promise.all([
    request(`${legacyUrl}/rest/v1/app_profiles?select=approved&user_id=eq.${id}`, { headers }),
    request(`${legacyUrl}/rest/v1/app_user_roles?select=role&user_id=eq.${id}`, { headers }),
  ]);
  const profiles = pr.ok ? await pr.json() : [];
  const roles = rr.ok ? await rr.json() : [];
  if (!canAnalyzeQuality(profiles[0]?.approved === true, roles.map((r: { role: string }) => r.role)))
    return { error: 'Analiza este rezervată echipei Calitate și administratorilor aprobați.', status: 403 } as const;
  return { user: { id: user.id as string, email: String(user.email ?? '') } } as const;
}