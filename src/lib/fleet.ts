import { argusEdgeFetch } from '@/lib/argusApi';
export type FleetVehicle = { plate: string; lat: number | null; lon: number | null; speed: number; status: string; updatedAt: string; fresh: boolean };
export type FleetResult = { vehicles: FleetVehicle[]; fetchedAt: string; destination: { lat: number; lon: number } | null };
export type FleetRoute = { km: number; minutes: number; drivingMinutes: number; breakMinutes: number; restMinutes: number; coordinates: [number, number][] };
const URL = 'https://yeniohmlmxhjzywqlidx.supabase.co/functions/v1/itrack-fleet';
export function readFleet(inventoryType: string) { return argusEdgeFetch<FleetResult>(URL, { method: 'POST', body: { action: 'fleet', inventoryType } }); }
export function readFleetRoute(inventoryType: string, plate: string) { return argusEdgeFetch<{ route: FleetRoute | null; reason?: string }>(URL, { method: 'POST', body: { action: 'route', inventoryType, plate } }); }
