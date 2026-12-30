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

/** Truck arrival, not the car time the road router returns: a loaded truck averages TRUCK_KMH at most,
 *  and one driver follows EU driving rules (45 min break after 4.5 h, daily rest after 9 h at the wheel).
 *  Hours already driven today are unknown, so the estimate assumes a rested driver. */
export const TRUCK_KMH = 70, BREAK_AFTER_MIN = 270, BREAK_MIN = 45, DAILY_DRIVING_MIN = 540, DAILY_REST_MIN = 660;
export function truckTrip(km: number, carMinutes: number) {
  const driving = Math.ceil(Math.max(carMinutes, km / TRUCK_KMH * 60));
  let left = driving, breaks = 0, rest = 0;
  while (left > 0) {
    const shift = Math.min(left, DAILY_DRIVING_MIN);
    breaks += Math.floor((shift - 1) / BREAK_AFTER_MIN) * BREAK_MIN;
    left -= shift;
    if (left > 0) rest += DAILY_REST_MIN;
  }
  return { drivingMinutes: driving, breakMinutes: breaks, restMinutes: rest, minutes: driving + breaks + rest };
}
