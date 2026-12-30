import { labelSnapshot } from '../_shared/labelPrintRules.ts';

export type LabelKind = 'produs' | 'bax';
export type RecipeLabel = { id: string; name: string; kind?: LabelKind; perUnit?: number };

/** Senior states the role: a label used once per recipe case (fewer than one per piece) is the case label. */
export function recipeLabelKind(name: string, perUnit?: number): LabelKind {
  if (perUnit !== undefined && perUnit > 0 && perUnit < 1) return 'bax';
  return /\b(BAX|BAXURI|CARTON)\b/i.test(name || '') ? 'bax' : 'produs';
}

/** A shared label article that is a case label in one recipe stays a case label in one-piece cases too. */
export function alignLabelKinds(recipes: Iterable<RecipeLabel[]>) {
  const all = [...recipes];
  const cases = new Set(all.flat().filter(l => l.kind === 'bax').map(l => l.id));
  for (const list of all) for (const label of list) if (cases.has(label.id)) label.kind = 'bax';
}

/** Recipe components are separate print jobs, never one concatenated label. */
export function recipeLabels(rows: { id: unknown; name: string; q?: number; vq?: number }[]): RecipeLabel[] {
  const labels = new Map<string, RecipeLabel>();
  for (const row of rows) {
    if (!/ETICHET/i.test(row.name || '')) continue;
    const id = String(row.id);
    const name = row.name.trim();
    const q = Number(row.q), vq = Number(row.vq);
    if (!(q > 0) || !(vq > 0)) { labels.set(id, { id, name }); continue; }
    const perUnit = q / vq;
    labels.set(id, { id, name, kind: recipeLabelKind(name, perUnit), perUnit });
  }
  return [...labels.values()].sort((a, b) => a.name.localeCompare(b.name, 'ro'));
}

/** Copy previous combined snapshots into independent streams without touching original records. */
export function splitLegacyVersions(history: any[], labels: RecipeLabel[]) {
  return history.filter(v => v.continut.eticheta_id === undefined
    && !history.some(copy => String(copy.amprenta || '').startsWith(`separate:${v.id}:`))).flatMap(version => {
    const names = String(version.continut.eticheta || '').split(' · ');
    return names.map(name => {
      const label = labels.find(l => l.name === name) || { id: `name:${name}`, name };
      return {
        comanda_id: version.comanda_id,
        amprenta: `separate:${version.id}:${label.id}`,
        continut: labelSnapshot({ ...version.continut, eticheta: label.name, eticheta_id: label.id }),
        creat_la: version.creat_la,
        tiparita_la: version.tiparita_la,
        tiparita_de: version.tiparita_de,
        cantitate_tiparita: Number(version.cantitate_tiparita || 0),
        ultima_tiparire_la: version.ultima_tiparire_la || version.tiparita_la,
      };
    });
  });
}

export function labelStream(history: any[], labelId: string) {
  return history.filter(v => v.continut.eticheta_id === labelId);
}