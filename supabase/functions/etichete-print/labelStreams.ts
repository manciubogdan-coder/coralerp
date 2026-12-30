import { labelSnapshot } from '../_shared/labelPrintRules.ts';

export type RecipeLabel = { id: string; name: string };

/** Recipe components are separate print jobs, never one concatenated label. */
export function recipeLabels(rows: { id: unknown; name: string }[]): RecipeLabel[] {
  const labels = new Map<string, RecipeLabel>();
  for (const row of rows) {
    if (!/ETICHET/i.test(row.name || '')) continue;
    const id = String(row.id);
    labels.set(id, { id, name: row.name.trim() });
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