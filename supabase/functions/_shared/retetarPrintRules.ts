/** Rețetar print ticks: one row per production day, product and store, with the pieces on the sheet when ticked. */
export type PrintItem = { produs_id: string; magazin: string; bucati: number };
export type PrintChange = { day: string; printed: boolean; items: PrintItem[] };

const MAX_ITEMS = 3000;

export function validPrintDay(value: unknown): string {
  const day = String(value ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) throw new Error('Alege ziua de producție.');
  return day;
}

export function validPrintChange(body: any): PrintChange {
  const day = validPrintDay(body?.day);
  if (typeof body?.printed !== 'boolean') throw new Error('Alege bifat sau nebifat.');
  if (!Array.isArray(body?.items) || !body.items.length) throw new Error('Nu ai ales niciun produs.');
  if (body.items.length > MAX_ITEMS) throw new Error('Prea multe produse într-o singură bifare.');
  const seen = new Map<string, PrintItem>();
  for (const raw of body.items) {
    const produs_id = String(raw?.produs_id ?? '').trim();
    const magazin = String(raw?.magazin ?? '').replace(/\s+/g, ' ').trim();
    const bucati = Number(raw?.bucati);
    if (!/^[0-9a-f-]{36}$/i.test(produs_id)) throw new Error('Produs necunoscut.');
    if (!magazin || magazin.length > 300) throw new Error('Magazin necunoscut.');
    if (!Number.isFinite(bucati) || bucati < 0 || bucati > 10_000_000) throw new Error('Cantitate invalidă.');
    seen.set(`${produs_id}|${magazin}`, { produs_id, magazin, bucati });
  }
  return { day, printed: body.printed, items: [...seen.values()] };
}
