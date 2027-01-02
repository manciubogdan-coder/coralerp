import { pickVersions, type RecipeRow } from './recipeCaseRules.ts';

export type RecipeBox = { code: string; product: string; boxes: string[]; version: number; productId?: string; units?: string | null };
type BoxCarton = { denumire: string; enabled: boolean; components: { nume: string; produs_id: string }[] };

/** This registry's primary key is produs_id, not id; always read to an empty page. */
export async function readCartonBoxDefinitions(sb: { from: (table: string) => any }): Promise<BoxCarton[]> {
  const rows: BoxCarton[] = [];
  while (true) {
    const { data, error } = await sb.from('productie_baxuri_mixte').select('denumire,enabled,components')
      .order('produs_id').range(rows.length, rows.length + 999);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
  }
}
const key = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  .replace(/(\d)\s*(?:GR|G)\b/g, '$1 G').replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Only the selected active recipe's own positive box components; no catalogue guesses. */
export function recipeBoxes(rows: RecipeRow[]): RecipeBox[] {
  return [...pickVersions(rows).values()].map(list => ({
    code: String(list[0].pcode ?? '').trim(), product: String(list[0].pname ?? '').trim(), version: Number(list[0].vid),
    boxes: [...new Set(list.filter(r => Number(r.q) > 0 && r.name).map(r => String(r.name).trim()))].sort(),
    units: recipeCaseUnits(list),
  }));
}

/** Recipe yield / actual outer boxes, including fractional box quantities in per-piece recipes.
 * Lids are not extra boxes. Ambiguous ratios or kilo recipes stay unknown. */
function recipeCaseUnits(list: RecipeRow[]): string | null {
  if (/\bKG\b/i.test(list[0].pname) && !/\d\s*KG\b/i.test(list[0].pname)) return null;
  const ratios = list.filter(r => Number(r.q) > 0 && /CUTI|CARTON|LAZI|NAVET|POLISTIREN/i.test(r.name ?? '')
    && !/CAPAC|PALET/i.test(r.name ?? '') && String(r.um).trim().toUpperCase() === 'BUC')
    .map(r => Number(r.vq) / Number(r.q));
  if (!ratios.length || ratios.some(n => !Number.isFinite(n) || n < 1 || Math.abs(n - Math.round(n)) > 0.001)) return null;
  const values = new Set(ratios.map(Math.round));
  return values.size === 1 ? String([...values][0]) : null;
}

/** Only explicitly configured commercial carton components inherit their parent's box. */
export function bindCartonBoxes(boxes: RecipeBox[], cartons: BoxCarton[]): RecipeBox[] {
  const out = [...boxes];
  for (const carton of cartons.filter(c => c.enabled)) {
    const parents = boxes.filter(row => key(row.product) === key(carton.denumire));
    if (parents.length !== 1 || !parents[0].boxes.length) continue;
    for (const component of carton.components) {
      if (boxes.some(row => key(row.product) === key(component.nume) && row.boxes.length)) continue;
      out.push({ ...parents[0], units: null, code: '', product: component.nume, productId: component.produs_id });
    }
  }
  return out;
}

function matchingRecipes(product: string, boxes: RecipeBox[], code?: string | null, productId?: string) {
  const bound = productId ? boxes.filter(row => row.productId === productId) : [];
  const exact = boxes.filter(row => key(row.product) === key(product) && (!code || row.code === code));
  return bound.length ? bound : exact.length ? exact : code ? boxes.filter(row => row.code === code) : [];
}

export function findRecipeUnits(product: string, boxes: RecipeBox[], code?: string | null, productId?: string): string | null {
  const matched = matchingRecipes(product, boxes, code, productId);
  const values = new Set(matched.map(row => row.units ?? null));
  return values.size === 1 ? [...values][0] : null;
}

export function findRecipeBox(product: string, boxes: RecipeBox[], code?: string | null, productId?: string): string | null {
  const matched = matchingRecipes(product, boxes, code, productId);
  if (!matched.length) return null;
  const values = [...new Set(matched.map(row => row.boxes.join(' + ')))];
  return values.length === 1 && values[0] ? values[0] : null;
}