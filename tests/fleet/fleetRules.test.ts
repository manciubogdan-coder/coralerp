import { describe, expect, it } from 'vitest';
import { canReadFleet, freshGps, gpsTime, truckTrip } from '../../supabase/functions/itrack-fleet/rules';
describe('warehouse fleet access', () => {
  for (const [type, role] of [['materii-prime','depozit_mp'], ['ambalaje','depozit_ambalaje'], ['etichete','etichete']] as const) {
    it(`allows only approved ${type} staff or admin`, () => {
      expect(canReadFleet(true, [role], type)).toBe(true);
      expect(canReadFleet(true, ['admin'], type)).toBe(true);
      expect(canReadFleet(false, [role], type)).toBe(false);
      expect(canReadFleet(true, ['operator'], type)).toBe(false);
    });
  }
  it('does not calculate arrivals from outdated GPS', () => {
    const now = Date.parse('2026-12-11T05:20:00Z');
    expect(freshGps('2026-12-11T07:18:00', now)).toBe(true);
    expect(freshGps('2026-09-01T13:42:59', now)).toBe(false);
  });
  it('a truck with 1100 km left does not arrive in the 12 hours a car would need', () => {
    const trip = truckTrip(1100, 12 * 60);
    expect(trip.drivingMinutes).toBe(943);
    expect(trip.breakMinutes).toBe(90);
    expect(trip.restMinutes).toBe(660);
    expect(trip.minutes).toBe(1693);
  });
  it('a short trip has no break and keeps the slower road time', () => {
    expect(truckTrip(70, 90)).toEqual({ drivingMinutes: 90, breakMinutes: 0, restMinutes: 0, minutes: 90 });
    expect(truckTrip(315, 200).breakMinutes).toBe(0);
    expect(truckTrip(350, 200).breakMinutes).toBe(45);
  });
  it('converts Romanian winter and summer GPS time', () => {
    expect(gpsTime('2026-12-11T07:18:00')).toBe(Date.parse('2026-12-11T05:18:00Z'));
    expect(gpsTime('2026-07-11T07:18:00')).toBe(Date.parse('2026-07-11T04:18:00Z'));
  });
});
