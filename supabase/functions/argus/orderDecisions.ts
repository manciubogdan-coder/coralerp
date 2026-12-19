// Snapshot of each supplier order at launch (suggested vs ordered, stock, expected consumption). Append-only, server-only table.
const TYPES = new Set(['materii-prime', 'ambalaje', 'etichete']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const bucharestDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());

export async function saveOrderDecisions(cloud: any, body: any, who: string) {
  const type = String(body?.inventory_type ?? '');
  if (!TYPES.has(type)) throw new Error('Depozit necunoscut.');
  const source = body?.source === 'camion' ? 'camion' : 'forecast';
  const raw = Array.isArray(body?.decisions) ? body.decisions.slice(0, 500) : [];
  const order_day = bucharestDay();
  const rows = raw.map((d: any) => {
    const ordered = num(d?.ordered_qty), delivery = String(d?.delivery_date ?? '');
    const product = String(d?.product_id ?? '').slice(0, 64), name = String(d?.product_name ?? '').trim().slice(0, 200);
    if (!product || !name || !DAY.test(delivery) || ordered === null || ordered <= 0) return null;
    const expected = (Array.isArray(d?.expected) ? d.expected.slice(0, 90) : [])
      .map((e: any) => ({ day: String(e?.day ?? ''), qty: num(e?.qty) }))
      .filter((e: any) => DAY.test(e.day) && e.qty !== null && e.qty >= 0);
    const suggested = num(d?.suggested_qty);
    return {
      inventory_type: type, product_id: product, product_name: name, unit: String(d?.unit || 'kg').slice(0, 20),
      supplier_name: d?.supplier_name ? String(d.supplier_name).slice(0, 200) : null, delivery_date: delivery, order_day,
      suggested_qty: suggested !== null && suggested >= 0 ? suggested : null, ordered_qty: ordered,
      stock_now: num(d?.stock_now), expected, source, created_by: who.slice(0, 200),
    };
  }).filter(Boolean);
  if (!rows.length) return { saved: 0 };
  const { error } = await cloud.from('achizitii_decizii_comanda').insert(rows);
  if (error) throw error;
  return { saved: rows.length };
}

export async function listOrderDecisions(cloud: any, body: any) {
  const type = String(body?.inventory_type ?? ''), from = String(body?.from ?? ''), to = String(body?.to ?? '');
  if (!TYPES.has(type)) throw new Error('Depozit necunoscut.');
  if (!DAY.test(from) || !DAY.test(to) || from > to) throw new Error('Perioadă invalidă.');
  const decisions: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await cloud.from('achizitii_decizii_comanda')
      .select('id, product_id, product_name, unit, supplier_name, delivery_date, order_day, suggested_qty, ordered_qty, stock_now, expected, source, created_by, created_at')
      .eq('inventory_type', type).gte('delivery_date', from).lte('delivery_date', to)
      .order('delivery_date').order('id').range(offset, offset + 999);
    if (error) throw error;
    decisions.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return { decisions };
}
