import { pickVersions, type RecipeRow } from './recipeCaseRules.ts';

export type RecipeBox = { code: string; product: string; boxes: string[]; version: number; productId?: string };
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
  }));
}

/** Only explicitly configured commercial carton components inherit their parent's box. */
export function bindCartonBoxes(boxes: RecipeBox[], cartons: BoxCarton[]): RecipeBox[] {
  const out = [...boxes];
  for (const carton of cartons.filter(c => c.enabled)) {
    const parents = boxes.filter(row => key(row.product) === key(carton.denumire));
    if (parents.length !== 1 || !parents[0].boxes.length) continue;
    for (const component of carton.components) {
      if (boxes.some(row => key(row.product) === key(component.nume) && row.boxes.length)) continue;
      out.push({ ...parents[0], code: '', product: component.nume, productId: component.produs_id });
    }
  }
  return out;
}

export function findRecipeBox(product: string, boxes: RecipeBox[], code?: string | null, productId?: string): string | null {
  const bound = productId ? boxes.filter(row => row.productId === productId) : [];
  const matched = bound.length ? bound : code ? boxes.filter(row => row.code === code) : boxes.filter(row => key(row.product) === key(product));
  if (!matched.length) return null;
  const values = [...new Set(matched.map(row => row.boxes.join(' + ')))];
  return values.length === 1 && values[0] ? values[0] : null;
}