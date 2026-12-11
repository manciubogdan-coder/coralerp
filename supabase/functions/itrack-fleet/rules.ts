export const WAREHOUSE_ROLES = { 'materii-prime': 'depozit_mp', ambalaje: 'depozit_ambalaje', etichete: 'etichete' } as const;
export function canReadFleet(approved: boolean, roles: string[], type: keyof typeof WAREHOUSE_ROLES) {
  return approved && (roles.includes('admin') || roles.includes(WAREHOUSE_ROLES[type]));
}
export function gpsTime(value: string): number {
  if (/Z$|[+-]\d\d:\d\d$/.test(value)) return Date.parse(value);
  const base = Date.parse(`${value}Z`);
  if (!Number.isFinite(base)) return NaN;
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(base));
  return base - (Date.parse(local.replace(' ', 'T') + 'Z') - base);
}
export function freshGps(value: string, now = Date.now()) {
  const age = now - gpsTime(value);
  return Number.isFinite(age) && age >= -300_000 && age <= 120 * 60_000;
}
