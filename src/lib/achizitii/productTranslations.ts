/**
 * Product names for supplier documents in Italian and English.
 * The single dictionary used by every export (order PDF, order Excel, loading manifest).
 * Display only: never use the translated name for matching, pallets, ordering or saving.
 */
export type DocumentLanguage = 'ro' | 'it' | 'en';

/** [name in Coral ERP, Italian, English] — list provided by Bogdan (16.12.2026). */
const DICTIONARY: [string, string, string][] = [
  ['BABY SPANAC VRAC', 'Spinacino', 'Baby spinach'],
  ['BABY SPANAC BIO 100 GR', 'Spinacino bio (buste da 100 g)', 'Organic baby spinach (100 g bags)'],
  ['SPANAC VRAC', 'Spinaccione (spinacio teen)', 'Large-leaf spinach (teen spinach)'],
  ['RUCOLA VRAC', 'Rucola selvatica', 'Wild rocket'],
  ["BULL'S BLOOD VRAC", "Bietola rossa da foglia (Bull's Blood)", "Bull's Blood beet leaves"],
  ['RED CHARD VRAC', 'Bietola rossa baby (Red Chard)', 'Red chard'],
  ['LATUGA BOWL VRAC', 'Lattughino verde (insalatina Bowl)', 'Green baby lettuce (Bowl)'],
  ['LATUGA ROSA VRAC', 'Lattughino rosso (insalatina rossa)', 'Red baby lettuce'],
  ['MIZUNA GREEN VRAC', 'Mizuna verde', 'Green mizuna'],
  ['MIZUNA RED VRAC', 'Mizuna rossa', 'Red mizuna'],
  ['TSATSOI VRAC', 'Tatsoi', 'Tatsoi'],
  ['ICEBERG VRAC', 'Lattuga Iceberg', 'Iceberg lettuce'],
  ['INDIVIA RICIA VRAC', 'Indivia riccia', 'Frisée (curly endive)'],
  ['SCAROLA VRAC', 'Scarola', 'Escarole'],
  ['PAN DI ZUCHERO VRAC', 'Pan di zucchero', 'Sugarloaf chicory'],
  ['RADICHIO ROSSO VRAC', 'Radicchio rosso tondo', 'Round red radicchio'],
  ['VALERIANA VRAC', 'Valeriana (songino)', "Lamb's lettuce (corn salad)"],
  ['BUSUIOC VRAC', 'Basilico', 'Basil'],
  ['CHIVAS VRAC', 'Erba cipollina', 'Chives'],
  ['CIMBRU VRAC', 'Timo', 'Thyme'],
  ['CORIANDRU VRAC', 'Coriandolo', 'Coriander (cilantro)'],
  ['MENTA VRAC', 'Menta', 'Mint'],
  ['OREGANO VRAC', 'Origano', 'Oregano'],
  ['ROZMARIN VRAC', 'Rosmarino', 'Rosemary'],
  ['SALVIE VRAC', 'Salvia', 'Sage'],
  ['TARHON VRAC', 'Dragoncello', 'Tarragon'],
];

/**
 * Names the app's own product list uses for the same goods (seen on real orders), mapped to the ERP name above.
 * Needed because these differ by more than spelling: "Spanac Mare" is the large-leaf spinach, "Spanac bio" the bagged organic one.
 */
const ALIASES: [string, string][] = [
  ['SPANAC MARE', 'SPANAC VRAC'],
  ['SPANAC BIO', 'BABY SPANAC BIO 100 GR'],
  ['BIO BABY SPANAC', 'BABY SPANAC BIO 100 GR'],
  ['BABY SPANAC BIO', 'BABY SPANAC BIO 100 GR'],
  ['TZATSOI', 'TSATSOI VRAC'],
  ['TATSOI', 'TSATSOI VRAC'],
  ['PDZ', 'PAN DI ZUCHERO VRAC'],
  ['CHIVES', 'CHIVAS VRAC'],
];

/** Case, diacritics, apostrophe variants and extra spaces do not matter. */
export const productNameKey = (name: string) => String(name ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/['’‘‛`´ʼʹ′]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

/** Second try: the app often omits "VRAC" and spells doubled letters differently (Rossa/Rosa, Blood/Blod, Riccia/Ricia). */
const looseKey = (name: string) => productNameKey(name).split(' ').filter(word => word !== 'vrac').join(' ').replace(/(.)\1+/g, '$1');

type Names = { it: string; en: string };
const exact = new Map<string, Names>();
const loose = new Map<string, Names>();
for (const [erp, it, en] of DICTIONARY) { exact.set(productNameKey(erp), { it, en }); loose.set(looseKey(erp), { it, en }); }
for (const [alias, erp] of ALIASES) { const names = exact.get(productNameKey(erp)); if (names) loose.set(looseKey(alias), names); }

/** Name to print on an exported document. Romanian and unknown products keep the original name. */
export function documentProductName(name: string, language: DocumentLanguage = 'ro'): string {
  if (language === 'ro' || !name) return name;
  const names = exact.get(productNameKey(name)) ?? loose.get(looseKey(name));
  return names ? names[language] : name;
}
