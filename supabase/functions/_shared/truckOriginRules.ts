export interface TransportOrigin { supplier_id: string; country: string }
export function cleanTransportOrigin(value: unknown): TransportOrigin {
  const v = value as Partial<TransportOrigin> | null;
  if (!v || typeof v.supplier_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.supplier_id)) throw new Error('Alege furnizorul.');
  if (typeof v.country !== 'string' || !v.country.trim() || v.country.trim().length > 60 || /[\x00-\x1f]/.test(v.country)) throw new Error('Introdu o țară validă (maximum 60 de caractere).');
  const text = v.country.trim().replace(/\s+/g, ' ');
  const aliases: Record<string, string> = { it: 'Italia', italy: 'Italia', italia: 'Italia', israel: 'Israel', il: 'Israel', romania: 'România', 'românia': 'România', ro: 'România', spain: 'Spania', spania: 'Spania', es: 'Spania' };
  return { supplier_id: v.supplier_id, country: aliases[text.toLowerCase()] || text };
}
export function supplierCountry(id: string | null | undefined, name: string | null | undefined, origins: TransportOrigin[]): string {
  const saved = origins.find(o => o.supplier_id === id);
  if (saved) return saved.country;
  if (!id && (!name || /necunoscut|fără furnizor/i.test(name))) return 'Neatribuit';
  return /(?:^|[^a-z0-9])flc(?:$|[^a-z0-9])/i.test(name || '') ? 'Israel' : 'Italia';
}
