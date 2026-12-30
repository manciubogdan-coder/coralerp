export const CRM_STAGES = ['lead','discovery','samples','negotiation','active'] as const;
export function canAccessCrm(approved: boolean, roles: string[]): boolean {
  return approved && roles.some(role => role === 'admin' || role === 'picking_vanzari');
}
/** Read-only price calculator actions open to the sales team (Vânzări hub); everything else in Argus stays admin-only. */
export const SALES_PRICING_ACTIONS = new Set(["price_options", "price_list", "price_history", "partner_mirror_sales", "future_scan"]);
export function canUsePricing(approved: boolean, roles: string[]): boolean {
  return canAccessCrm(approved, roles);
}
export function isInactive(lastOrder: string | null, frequency: number, now = new Date()): boolean {
  if (!lastOrder) return false;
  return Math.floor((Date.parse(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)) - Date.parse(lastOrder.slice(0,10))) / 86400000) > frequency;
}
export function alertVisible(alert: {status:string;snoozed_until?:string|null}, now = new Date()): boolean {
  return alert.status !== 'resolved' && (alert.status !== 'snoozed' || !alert.snoozed_until || Date.parse(alert.snoozed_until) <= now.getTime());
}

export function orderFrequency(dates:string[],fallback:number):number {const unique=[...new Set(dates.map(d=>d.slice(0,10)))].sort();return unique.length>1?(Date.parse(unique[unique.length-1])-Date.parse(unique[0]))/86400000/(unique.length-1):fallback;}

/** Purchasing radar reads open to the Achiziții team; changing the radar rules stays admin-only. */
export const PURCHASING_RADAR_ACTIONS = new Set(["order_commanded", "radar_settings", "radar_snapshot", "supplier_prices", "supplier_price_audit", "truck_origins", "truck_origins_save", "order_decisions", "order_decisions_save", "truck_loads", "truck_loads_save", "product_order", "product_order_save"]);
export function canUsePurchasingRadar(approved: boolean, roles: string[]): boolean {
  return approved && roles.some(role => role === 'admin' || role === 'achizitii');
}
