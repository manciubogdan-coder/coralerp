// The buyer's own product order of the daily projection, one list per warehouse. Server-only table.
const TYPES = new Set(['materii-prime', 'ambalaje', 'etichete']);
const type = (body: any) => { const t = String(body?.inventory_type ?? ''); if (!TYPES.has(t)) throw new Error('Depozit necunoscut.'); return t; };

export async function readProductOrder(cloud: any, body: any) {
  const { data, error } = await cloud.from('achizitii_ordine_produse').select('product_order').eq('inventory_type', type(body)).maybeSingle();
  if (error) throw error;
  return { order: Array.isArray(data?.product_order) ? data.product_order.filter((v: unknown) => typeof v === 'string') : [] };
}

export async function saveProductOrder(cloud: any, body: any, who: string) {
  const inventory_type = type(body);
  if (!Array.isArray(body?.order) || body.order.length > 3000) throw new Error('Ordine invalidă.');
  const order = [...new Set(body.order.map((v: unknown) => (typeof v === 'string' ? v.trim() : '')).filter((v: string) => v && v.length <= 200))];
  const { error } = await cloud.from('achizitii_ordine_produse')
    .upsert({ inventory_type, product_order: order, updated_by: who.slice(0, 200), updated_at: new Date().toISOString() });
  if (error) throw error;
  return { order };
}
