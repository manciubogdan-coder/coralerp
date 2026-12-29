const norm = (s: string) =>
  (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

const AROMATE_KEYS = [
  "menta", "busuioc", "patrunjel", "marar", "cimbru", "cimbrisor", "rozmarin", "oregano",
  "leustean", "tarhon", "coriandru", "arpagic", "ceapaverde", "salvie", "melisa", "roinita",
  "lavanda", "sovarv", "aromat", "chivas",
];

const LEGUME_FRUCTE_KEYS = [
  "rosii", "rosie", "tomat", "cherry", "castravet", "ardei", "morcov", "ceapa", "usturoi", "dovlecel",
  "vinete", "ridich", "sfecl", "varza", "conopida", "broccoli", "telina", "praz", "cartof", "porumb",
  "mazare", "fasole", "ciuperc", "avocado", "lamai", "lime", "mere", "pere", "capsun", "afine",
  "zmeur", "mure", "strugur", "portocal", "banan", "ananas", "mango", "kiwi", "rodie", "pepene",
  "cirese", "visine", "caise", "piersic", "prune", "fruct", "legum", "ghimbir", "fenicul", "napi",
];

export const FORECAST_GROUP_ORDER = ["Salate", "Aromate", "Legume și fructe"];

export const forecastGroupOf = (name: string): string => {
  const n = norm(name);
  if (AROMATE_KEYS.some((k) => n.includes(k))) return "Aromate";
  if (LEGUME_FRUCTE_KEYS.some((k) => n.includes(k))) return "Legume și fructe";
  return "Salate";
};

/** Comanda sugerată: consumul zilei următoare + tampon − stoc final, fără adaos PT. */
export const suggestedOrderFor = (finalStock: number, consum: number[], i: number, buffer = 0): number =>
  Math.max((consum[i + 1] || 0) + (buffer || 0) - (finalStock || 0), 0);

/**
 * Comenzi sugerate succesive când stocul proiectat poate merge pe minus (ambalaje/etichete):
 * fiecare perioadă comandă doar ce lipsește după comenzile sugerate în perioadele anterioare,
 * ca totalul să fie necesarul real, nu deficitul numărat de mai multe ori.
 */
export const orderWithMinimum = (needed: number, minimum = 0): number => {
  const need = Math.max(Number(needed) || 0, 0);
  return need > 0 ? Math.max(need, Math.max(Number(minimum) || 0, 0)) : 0;
};

export const sequentialOrderPlan = (closings: (number | null)[], targets: number[], minimumOrders: number[] = []): (number | null)[] => {
  let placed = 0;
  return closings.map((closing, k) => {
    if (closing == null) return null;
    const q = orderWithMinimum((targets[k] || 0) - (closing + placed), minimumOrders[k]);
    placed += q;
    return q;
  });
};

/** Ziua până la care trebuie plasată comanda ca să ajungă la livrare, după termenul de livrare (zile). */
export const orderByDay = (deliveryDay: string, leadTimeDays: number): string => {
  const d = new Date(`${deliveryDay}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - Math.max(0, Math.round(leadTimeDays || 0)));
  return d.toISOString().slice(0, 10);
};

/** Kg pe un palet (Bogdan, 24.11.2026): radicchio rosso 500; iceberg, indivia riccia, scarola, PDZ 400; baby leaf/salate 220; aromate 200. */
const HEAD_KEYS = ["capatan", "iceberg", "pandi", "pdz", "pzd", "indivi", "scarola", "varz"];
export const palletKgFor = (name: string): number | null => {
  const n = norm(name);
  if (n.includes("radic")) return 500;
  if (HEAD_KEYS.some((k) => n.includes(k))) return 400;
  const g = forecastGroupOf(name);
  if (g === "Aromate") return 200;
  if (g === "Salate") return 220;
  return null;
};

/** Quantity per pallet in the product's own unit; piece goods must never become kilograms. */
export const isCoastlineFarms = (supplier?: string | null): boolean =>
  /\bcoastline\s+farms\b/i.test((supplier || '').replace(/[^a-z0-9]+/gi, ' '));

export interface PalletSupplierRow {
  defaultSupplierName?: string | null;
  orderLines?: { supplier: string; supplierId?: string | null; status: string; day: string; qty?: number; orderDate?: string | null }[];
}
/** Same last-supplier selection as the transport proposal; no country-wide overrides. */
export const palletSupplierFor = (row: PalletSupplierRow): string | null =>
  [...(row.orderLines || [])].filter(l => l.supplierId && !['cancelled', 'canceled'].includes(l.status))
    .sort((a, b) => (b.orderDate || b.day).localeCompare(a.orderDate || a.day))[0]?.supplier || row.defaultSupplierName || null;

export const palletQuantityFor = (name: string, unit = 'kg', supplier?: string | null): number | null => {
  const u = norm(unit || 'kg');
  if (u === 'kg') return isCoastlineFarms(supplier) ? 300 : palletKgFor(name);
  const n = norm(name);
  return ['buc', 'bucati', 'pcs'].includes(u) && n.includes('spanac') && n.includes('bio') ? 1000 : null;
};

export const palletsFor = (name: string, qty: number, unit = 'kg', supplier?: string | null): number | null => {
  const per = palletQuantityFor(name, unit, supplier);
  return per && qty > 0 ? qty / per : null;
};

export interface PalletClass {
  perPalletKg: number;
  kg: number;
  pallets: number;
}

export interface PalletSummary {
  kg: number;
  pieces: number;
  byPieces: { perPalletPieces: number; pieces: number; pallets: number }[];
  pallets: number;
  wholePallets: number;
  byClass: PalletClass[];
}

/** Totalizarea paleților unei comenzi: kg, paleți exacti și paleți întregi de încărcat. */
export const summarizePallets = (rows: { name: string; unit?: string; qty: number; supplier?: string | null }[]): PalletSummary => {
  const byClass = new Map<number, number>();
  let kg = 0;
  let pieces = 0;
  const pieceClasses = new Map<number, number>();
  let wholePallets = 0;
  for (const r of rows) {
    const per = palletQuantityFor(r.name, r.unit, r.supplier);
    const qty = Math.max(Number(r.qty) || 0, 0);
    if (!per || qty <= 0) continue;
    wholePallets += Math.ceil(qty / per);
    if (norm(r.unit || 'kg') === 'kg') {
      kg += qty;
      byClass.set(per, (byClass.get(per) || 0) + qty);
    } else {
      pieces += qty;
      pieceClasses.set(per, (pieceClasses.get(per) || 0) + qty);
    }
  }
  const classes = [...byClass.entries()]
    .map(([perPalletKg, k]) => ({ perPalletKg, kg: k, pallets: k / perPalletKg }))
    .sort((a, b) => b.perPalletKg - a.perPalletKg);
  return {
    kg,
    pieces,
    byPieces: [...pieceClasses].map(([perPalletPieces, pieces]) => ({ perPalletPieces, pieces, pallets: pieces / perPalletPieces })),
    pallets: classes.reduce((s, c) => s + c.pallets, 0) + [...pieceClasses].reduce((s, [per, qty]) => s + qty / per, 0),
    wholePallets,
    byClass: classes,
  };
};


// Ambalaje/etichete: grupă după tipul din denumire (Folie, Caserole, Cutii...).
export const PACK_TYPES: [string, string[]][] = [
  ["Folie", ["folie", "ribon", "banda"]], ["Caserole", ["caserol", "barcut"]], ["Capace", ["capac"]],
  ["Cutii", ["cuti", "carton"]], ["Pungi", ["pung"]], ["Etichete", ["etichet"]],
  ["Paleți și lădițe", ["palet", "euro", "ladit", "coltar"]], ["Tacâmuri", ["furculit", "lingurit", "tacam"]],
];
export const packGroupOf = (name: string) => {
  const n = (name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  const hit = PACK_TYPES.find(([, keys]) => keys.some((k) => n.startsWith(k)))
    || PACK_TYPES.find(([, keys]) => keys.some((k) => n.includes(k)));
  if (hit) return hit[0];
  const w = (name || "").trim().split(/\s+/)[0] || "Altele";
  return w.length > 2 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : "Altele";
};
