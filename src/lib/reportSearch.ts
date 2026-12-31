// Deterministic report discovery: no AI calls or searches through business rows.
export const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const STOP = new Set('a ai al ale am ar are as ati au avem ca care cat cate cati ce cel cele cine cu cum da de din doresc dupa e este fie gasc gasesc in imi la lucreaza ma mai mari mare mi mult multe ne pe pentru pot prea putin s sa se si sunt un una unde unei unui vreau vad vezi vs raport rapoarte raporturi informatia informatii'.split(' '));
const GROUPS = [
  'plata plati platit platite platim achitat achitate achitam datorii datorie',
  'incasare incasari incasat incasate incasam',
  'furnizor furnizori furnizorii furnizorilor furnizorul',
  'client clienti clientii clientilor clientul',
  'magazin magazine magazinele magazinelor',
  'produs produse produsele produselor',
  'consum consumul consumuri consumat consumate consumam',
  'productie productia produs fabricat fabricate realizat realizate facut facute',
  'pierdere pierderi pierderile pierdut pierdute rebut rebuturi',
  'retur retururi returnat returnate refuz refuzuri refuzat refuzate',
  'stoc stocuri stocul stocurile disponibil disponibilitate',
  'pret preturi pretul preturile preturilor cost costa scump scumpe ieftin ieftine',
  'norma norme normele lent incet lenta viteza ritm rapid',
  'prognoza forecast estimare estimat estimari',
  'receptie receptii receptionat receptionate primit primite',
  'factura facturi facturile facturilor facturat facturate',
  'venit venituri venituri incasari',
  'cheltuiala cheltuieli cheltuielile',
  'trasabilitate lot loturi loturile loturilor',
];
const related = new Map<string, string[]>();
for (const group of GROUPS) {
  const words = group.split(' ');
  for (const word of words) related.set(word, [...new Set([...(related.get(word) ?? []), ...words])]);
}

function closeWord(a: string, b: string): boolean {
  if (a === b) return true;
  // Romanian inflections; avoid matching tiny fragments in unrelated words.
  if (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 4) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, errors = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++errors > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return errors + (a.length - i) + (b.length - j) <= 1;
}

const wordsOf = (value: string) => normalizeSearch(value).match(/[a-z0-9]+/g) ?? [];
export function searchScore(fields: string[], query: string): number {
  const raw = wordsOf(query);
  const terms = [...new Set(raw.filter(w => !STOP.has(w)))];
  if (!raw.length) return 1;
  if (!terms.length) return raw.some(w => ['raport', 'rapoarte', 'raporturi'].includes(w)) ? 1 : 0;
  const words = fields.map(wordsOf);
  let score = 0;
  for (const term of terms) {
    const aliases = related.get(term) ?? [term];
    let best = 0;
    words.forEach((field, index) => {
      const weight = index === 0 ? 12 : index === 1 ? 10 : index === 2 ? 8 : 3;
      for (const word of field) {
        if (word === term) best = Math.max(best, weight);
        else if (aliases.includes(word)) best = Math.max(best, weight * 0.7);
        else if (aliases.some(alias => closeWord(alias, word))) best = Math.max(best, 2);
      }
    });
    if (!best) return 0; // Do not invent an answer when a meaningful term is unsupported.
    score += best;
  }
  if (normalizeSearch(fields[0]).includes(normalizeSearch(query.trim()))) score += 20;
  return score;
}