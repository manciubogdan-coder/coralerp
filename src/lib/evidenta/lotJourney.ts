// Evidența pe lot: pornește de la NIR (recepție) și urmărește fiecare zi în care lotul a intrat în producție.
// Funcții pure (fără React / Supabase) ca regulile să poată fi testate.

export const lotMaterialKey = (name: string | null | undefined) =>
  (name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

export interface JourneyReception {
  id: string;
  entryNumber: number | null;
  receiptDay: string; // yyyy-MM-dd (București)
  product: string;
  lot: string;
  supplier: string | null;
  producer: string | null;
  nirKg: number;
  remainingKg: number | null;
  qualityPct: number | null;
  creditKg: number | null;
  inventoryIds: string[];
}

export interface JourneyTransfer {
  inventoryId: string;
  material: string; // lotMaterialKey
  day: string;
  kg: number;
  line: string | null;
}

export interface JourneySession {
  id: string;
  day: string;
  productId: string | null;
  productName: string;
  pieces: number;
  start: string | null; // ISO
  end: string | null; // ISO
}

/** Ingredientele rețetei unui produs finit: material + grame pe bucată. */
export type RecipeMap = Map<string, { material: string; grams: number }[]>;

export interface DayOverride {
  id?: string;
  rebut?: number | null;
  kgFinal?: number | null;
  nrPers?: number | null;
  oraStart?: string | null;
  oraStop?: string | null;
  observatii?: string | null;
  schimb?: string | null;
}

export interface JourneyProduct {
  name: string;
  /** Grame din materialul lotului într-o bucată (din rețetă). */
  grams: number;
  /** Gramajul pungii/caserolei (din numele produsului), ca în Excelul Andradei. */
  packGrams: number | null;
  pieces: number;
  /** Grame folosite la kg finit pe bucată: gramajul pungii la mono, altfel partea din rețetă. */
  gramsUsed?: number;
  /** Kg produs finit atribuit lotului din acest produs. */
  kgFinal?: number;
  /** Kg rebut atribuit lotului din sesiunile acestui produs. */
  rebutKg?: number;
  mono?: boolean;
}

/** Coloanele de bucăți din Excelul Andradei (gramajul produsului finit). */
export const LOT_PACK_GRAMS = [15, 30, 70, 100, 125, 200, 250, 300, 400, 500, 600, 1000] as const;
/** Cheia pentru produsele cu alt gramaj decât coloanele de mai sus. */
export const OTHER_PACK = -1;

/** Gramajul produsului finit din nume („Busuioc 30 g", „BUSUIOC 30", „CORIANDRU KG", „1000 g VRAC"); altfel rezerva (gramajul din rețetă). */
export function packageGrams(name: string | null | undefined, fallback?: number | null): number | null {
  const s = (name || "").toLowerCase().replace(/(\d),(\d)/g, "$1.$2");
  let m = s.match(/(\d+(?:\.\d+)?)\s*(kg|gr|g)\b/);
  if (m) return Math.round(m[2] === "kg" ? Number(m[1]) * 1000 : Number(m[1]));
  if (/\bkg\b/.test(s)) return 1000;
  m = s.match(/\b(\d{2,4})\b/);
  if (m) return Number(m[1]);
  return fallback && fallback > 0 ? Math.round(fallback) : null;
}

export const packBucket = (g: number | null) =>
  g != null && (LOT_PACK_GRAMS as readonly number[]).includes(g) ? g : OTHER_PACK;

export interface JourneyDay {
  day: string;
  ageDays: number;
  lines: string[];
  mpKg: number;
  /** Partea lotului din tot materialul de acest fel dat în producție în ziua respectivă (1 = singurul lot). */
  share: number;
  /** Kg din acest material dați în producție în zi, toate loturile. */
  dayTotalKg?: number;
  products: JourneyProduct[];
  /** Bucăți pe gramajul produsului finit (LOT_PACK_GRAMS sau OTHER_PACK). */
  piecesByGrams: Record<number, number>;
  autoRebut: number;
  autoKgFinal: number;
  autoStart: string | null;
  autoStop: string | null;
  rebut: number;
  kgFinal: number;
  pusInCaserole: number;
  difCantar: number;
  pctNc: number | null;
  pctCantar: number | null;
  remainingAfter: number;
  override: DayOverride | null;
  hasProduction: boolean;
}

export interface LotJourney {
  reception: JourneyReception;
  days: JourneyDay[];
  totals: {
    mpKg: number;
    rebut: number;
    kgFinal: number;
    pusInCaserole: number;
    difCantar: number;
    pctNc: number | null;
    pctCantar: number | null;
    piecesByGrams: Record<number, number>;
    firstAgeDays: number | null;
    lastAgeDays: number | null;
  };
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

export const dayDiff = (from: string, to: string) => {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
};

export const overrideKey = (receptionId: string, day: string) => `${receptionId}|${day}`;

const has = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function buildLotJourneys(input: {
  receptions: JourneyReception[];
  /** Toate transferurile în producție din interval (toate loturile), ca partea fiecărui lot să fie corectă. */
  transfers: JourneyTransfer[];
  sessions: JourneySession[];
  recipes: RecipeMap;
  rebutBySession: Map<string, number>;
  overrides: Map<string, DayOverride>;
}): LotJourney[] {
  const { receptions, transfers, sessions, recipes, rebutBySession, overrides } = input;

  // Total material dat în producție pe zi (toate loturile).
  const dayTotal = new Map<string, number>();
  const byInventory = new Map<string, JourneyTransfer[]>();
  for (const t of transfers) {
    const k = `${t.material}|${t.day}`;
    dayTotal.set(k, (dayTotal.get(k) || 0) + t.kg);
    const list = byInventory.get(t.inventoryId);
    if (list) list.push(t); else byInventory.set(t.inventoryId, [t]);
  }

  // Ce s-a produs din fiecare material, pe zi.
  type Use = { session: JourneySession; grams: number; ingredientShare: number; packGrams: number | null; mono: boolean };
  const uses = new Map<string, Use[]>();
  for (const s of sessions) {
    const recipe = (s.productId && recipes.get(s.productId)) || [];
    const totalGrams = recipe.reduce((a, i) => a + i.grams, 0);
    for (const ing of recipe) {
      if (!(ing.grams > 0)) continue;
      const k = `${ing.material}|${s.day}`;
      const u = {
        session: s, grams: ing.grams, ingredientShare: totalGrams > 0 ? ing.grams / totalGrams : 1,
        packGrams: packageGrams(s.productName, totalGrams), mono: recipe.filter((i) => i.grams > 0).length === 1,
      };
      const list = uses.get(k);
      if (list) list.push(u); else uses.set(k, [u]);
    }
  }

  return receptions.map((rec) => {
    const material = lotMaterialKey(rec.product);
    const perDay = new Map<string, { kg: number; lines: Set<string> }>();
    for (const id of rec.inventoryIds) {
      for (const t of byInventory.get(id) || []) {
        if (t.day < rec.receiptDay) continue;
        const d = perDay.get(t.day) || { kg: 0, lines: new Set<string>() };
        d.kg += t.kg;
        if (t.line) d.lines.add(t.line);
        perDay.set(t.day, d);
      }
    }

    let used = 0;
    const days: JourneyDay[] = [...perDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, d]) => {
        const total = dayTotal.get(`${material}|${day}`) || d.kg;
        const share = total > 0 ? Math.min(1, d.kg / total) : 1;
        const products = new Map<string, JourneyProduct>();
        let autoRebut = 0;
        let autoKgFinal = 0;
        let autoStart: string | null = null;
        let autoStop: string | null = null;
        const seenRebut = new Set<string>();
        for (const u of uses.get(`${material}|${day}`) || []) {
          const s = u.session;
          const pieces = s.pieces * share;
          const pk = `${s.productName}|${u.grams}`;
          const gramsUsed = u.mono && u.packGrams ? u.packGrams : u.grams;
          const p = products.get(pk) || { name: s.productName, grams: u.grams, packGrams: u.packGrams, pieces: 0, gramsUsed, kgFinal: 0, rebutKg: 0, mono: u.mono };
          p.pieces += pieces;
          products.set(pk, p);
          // Produs dintr-un singur ingredient: bucăți × gramajul pungii (ca în Excel); mix: doar partea acestui material din rețetă.
          const kg = (pieces * gramsUsed) / 1000;
          p.kgFinal = (p.kgFinal || 0) + kg;
          autoKgFinal += kg;
          if (!seenRebut.has(s.id)) {
            seenRebut.add(s.id);
            const rb = (rebutBySession.get(s.id) || 0) * u.ingredientShare * share;
            p.rebutKg = (p.rebutKg || 0) + rb;
            autoRebut += rb;
          }
          if (s.start && (!autoStart || s.start < autoStart)) autoStart = s.start;
          const end = s.end || s.start;
          if (end && (!autoStop || end > autoStop)) autoStop = end;
        }
        const ov = overrides.get(overrideKey(rec.id, day)) || null;
        const rebut = has(ov?.rebut) ? ov!.rebut! : r2(autoRebut);
        const kgFinal = has(ov?.kgFinal) ? ov!.kgFinal! : r2(autoKgFinal);
        const mpKg = r2(d.kg);
        const pus = r2(mpKg - rebut);
        const dif = r2(pus - kgFinal);
        used += mpKg;
        const piecesByGrams: Record<number, number> = {};
        for (const p of products.values()) {
          const b = packBucket(p.packGrams);
          piecesByGrams[b] = (piecesByGrams[b] || 0) + p.pieces;
        }
        return {
          day,
          ageDays: dayDiff(rec.receiptDay, day),
          lines: [...d.lines],
          mpKg,
          share: r4(share),
          dayTotalKg: r2(total),
          products: [...products.values()].sort((a, b) => (a.packGrams ?? 0) - (b.packGrams ?? 0) || a.name.localeCompare(b.name)),
          piecesByGrams,
          autoRebut: r2(autoRebut),
          autoKgFinal: r2(autoKgFinal),
          autoStart,
          autoStop,
          rebut,
          kgFinal,
          pusInCaserole: pus,
          difCantar: dif,
          pctNc: mpKg > 0 ? r4(rebut / mpKg) : null,
          pctCantar: pus > 0 ? r4(dif / pus) : null,
          remainingAfter: r2(rec.nirKg - used),
          override: ov,
          hasProduction: products.size > 0,
        };
      });

    return { reception: rec, days, totals: journeyTotals(days) };
  });
}

/** Totalurile unui lot din zilele lui de producție. */
export function journeyTotals(days: JourneyDay[]): LotJourney["totals"] {
  const sum = (f: (d: JourneyDay) => number) => r2(days.reduce((a, d) => a + f(d), 0));
  const mpKg = sum((d) => d.mpKg);
  const rebut = sum((d) => d.rebut);
  const kgFinal = sum((d) => d.kgFinal);
  const pus = r2(mpKg - rebut);
  const dif = r2(pus - kgFinal);
  const piecesByGrams: Record<number, number> = {};
  for (const d of days) for (const [g, n] of Object.entries(d.piecesByGrams)) piecesByGrams[+g] = (piecesByGrams[+g] || 0) + n;
  return {
    mpKg, rebut, kgFinal, pusInCaserole: pus, difCantar: dif,
    pctNc: mpKg > 0 ? r4(rebut / mpKg) : null,
    pctCantar: pus > 0 ? r4(dif / pus) : null,
    piecesByGrams,
    firstAgeDays: days.length ? days[0].ageDays : null,
    lastAgeDays: days.length ? days[days.length - 1].ageDays : null,
  };
}

/**
 * „Ce s-a lucrat în zilele alese": păstrează doar loturile date în producție în interval și doar zilele acelea.
 * „Rămas" rămâne calculat din tot drumul lotului de la NIR.
 */
export function limitToProductionDays(journeys: LotJourney[], startDay: string, endDay: string): LotJourney[] {
  const out: LotJourney[] = [];
  for (const j of journeys) {
    const days = j.days.filter((d) => d.day >= startDay && d.day <= endDay);
    if (days.length) out.push({ ...j, days, totals: journeyTotals(days) });
  }
  return out;
}

/** Ora (HH:mm) în București pentru un moment ISO. */
export const bucharestTime = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)) : "";
