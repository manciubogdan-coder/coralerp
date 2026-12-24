// Morning brief of the Argus dashboard: plain sentences computed by fixed rules from the overview figures.
// Pure rules, never an AI call — the same figures always give the same text.
export type BriefTone = "bine" | "atentie" | "rau" | "info";
export interface BriefPoint { zona: string; ton: BriefTone; text: string; raport?: string }
export interface BriefBaseline { zile: number; cantitate: number; rebut_kg: number; productivitate: number }

export const BRIEF_RULES = {
  prodWarnPct: 10, prodBadPct: 25,        // pieces vs the average worked day
  speedWarnPct: 5, speedBadPct: 15,       // pieces per person-hour vs the previous days
  normWarnPct: 85, normBadPct: 70, minLineHours: 1,
  rebutPct: 25,                           // scrap kg vs the average worked day
  qualityPct: 5,                          // reception loss sent to the supplier from 5%
  mistakesBad: 10,
  oldStockDays: 7,
};

const f = (n: unknown, d = 0) => (Number(n) || 0).toLocaleString("ro-RO", { maximumFractionDigits: d });
const pctOf = (cur: number, base: number) => ((cur - base) / base) * 100;
const side = (p: number) => `${f(Math.abs(p), 0)}% ${p >= 0 ? "peste" : "sub"}`;

/** Average worked day of the days before, from a light overview of that period. */
export function briefBaseline(prev: any): BriefBaseline {
  const p = prev?.productie ?? {};
  return {
    zile: (p.zilnic ?? []).filter((z: any) => Number(z.cantitate) > 0).length,
    cantitate: Number(p.cantitate_produsa) || 0, rebut_kg: Number(p.rebut_kg) || 0,
    productivitate: Number(p.productivitate_buc_ora_om) || 0,
  };
}

export function morningBrief(d: any, base: BriefBaseline, extra: any = {}, period?: { from: string; to: string; today: string }): BriefPoint[] {
  const R = BRIEF_RULES, out: BriefPoint[] = [];
  const multi = !!period && period.from !== period.to;
  const add = (zona: string, ton: BriefTone, text: string, raport?: string) => out.push({ zona, ton, text: period ? text.replace(/Ieri/g, "În perioada aleasă").replace(/ieri/g, "în perioada aleasă").replace(/producția de în perioada aleasă/g, "producția din perioada aleasă") : text, raport });
  const p = d.productie ?? {};
  const workedDays = multi ? Math.max(1, (p.zilnic ?? []).filter((z: any) => Number(z.cantitate) > 0).length) : 1;

  // ----- production -----
  const q = Number(p.cantitate_produsa) || 0;
  if (!q) add("Producție", "info", "Ieri nu s-a înregistrat producție.", "rapoarte-productie");
  else if (base.zile && base.cantitate > 0) {
    const avg = base.cantitate / base.zile, pc = pctOf(q / workedDays, avg);
    add("Producție", pc <= -R.prodBadPct ? "rau" : pc <= -R.prodWarnPct ? "atentie" : pc >= R.prodWarnPct ? "bine" : "info",
      `S-au produs ${f(q)} buc${multi ? ` în ${workedDays} zile lucrate (${f(q / workedDays)} buc/zi)` : ""}, cu ${side(pc)} media ultimelor ${base.zile} zile lucrate (${f(avg)} buc/zi).`, "rapoarte-productie");
  } else add("Producție", "info", `S-au produs ${f(q)} buc; nu există zile lucrate în săptămâna dinainte pentru comparație.`, "rapoarte-productie");
  const sp = Number(p.productivitate_buc_ora_om) || 0;
  if (sp && base.productivitate) {
    const pc = pctOf(sp, base.productivitate);
    add("Producție", pc <= -R.speedBadPct ? "rau" : pc <= -R.speedWarnPct ? "atentie" : pc >= R.speedWarnPct ? "bine" : "info",
      `Productivitate ${f(sp, 1)} buc/oră-om, cu ${side(pc)} cele 7 zile dinainte (${f(base.productivitate, 1)}).`, "viteza-norma");
  }
  const normed = (p.pe_linie ?? []).filter((l: any) => Number(l.norma_ora) > 0 && Number(l.ore_lucrate ?? l.ore) >= R.minLineHours && l.procent_norma != null);
  const slow = normed.filter((l: any) => l.procent_norma < R.normWarnPct).sort((a: any, b: any) => a.procent_norma - b.procent_norma);
  if (slow.length) add("Producție", slow[0].procent_norma < R.normBadPct ? "rau" : "atentie",
    `${slow.length} ${slow.length === 1 ? "linie" : "linii"} sub ${R.normWarnPct}% din normă: ${slow.slice(0, 4).map((l: any) => `${l.linie} (${f(l.procent_norma)}%)`).join(", ")}.`, "viteza-norma");
  else if (normed.length) add("Producție", "bine", normed.length === 1 ? `Singura linie cu normă care a lucrat (${normed[0].linie}) a fost la ${f(normed[0].procent_norma)}% din normă.` : `Toate cele ${normed.length} linii cu normă au lucrat la cel puțin ${R.normWarnPct}% din normă.`, "viteza-norma");

  // ----- scrap -----
  const kg = Number(p.rebut_kg) || 0, top = d.rebut?.pe_motiv?.[0];
  if (q || kg) {
    const why = top ? ` Motiv principal: ${top.motiv} (${f(top.kg, 1)} kg).` : "";
    if (!kg) add("Rebut", "info", "Nu s-a înregistrat rebut la producția de ieri.", "rapoarte-productie");
    else if (base.zile && base.rebut_kg > 0) {
      const pc = pctOf(kg / workedDays, base.rebut_kg / base.zile);
      add("Rebut", pc >= R.rebutPct ? "rau" : pc <= -R.rebutPct ? "bine" : "info", `Rebut ${f(kg, 1)} kg${multi ? ` (${f(kg / workedDays, 1)} kg/zi lucrată)` : ""}, cu ${side(pc)} media zilelor dinainte.${why}`, "rapoarte-productie");
    } else add("Rebut", "info", `Rebut ${f(kg, 1)} kg.${why}`, "rapoarte-productie");
  }

  // ----- reception quality -----
  const c = d.calitate ?? {};
  if (!c.receptii_verificate) add("Calitate recepție", "info", "Nicio recepție verificată la calitate ieri.", "receptii");
  else {
    const over = (c.probleme ?? []).filter((x: any) => Number(x.pierdere_procent) >= R.qualityPct).length;
    const sup = c.pe_furnizor?.[0];
    add("Calitate recepție", c.receptii_cu_probleme ? "atentie" : "bine",
      c.receptii_cu_probleme
        ? `Pierdere calitativă ${f(c.kg_pierdere_calitativa, 1)} kg în ${c.receptii_cu_probleme} din ${c.receptii_verificate} recepții verificate${sup ? `; cel mai mult de la ${sup.furnizor} (${f(sup.kg_pierdute, 1)} kg)` : ""}.`
        : `${c.receptii_verificate} recepții verificate, fără probleme de calitate.`, "raport-furnizori");
    if (over) add("Calitate recepție", "rau", `${over} ${over === 1 ? "recepție" : "recepții"} de la ${R.qualityPct}% pierdere în sus — se transmit furnizorului.`, "receptii");
  }

  // ----- warehouses -----
  const dep = d.depozite ?? {};
  const rec = ["materii_prime", "ambalaje", "etichete"].reduce((a, k) => a + (Number(dep[k]?.receptii) || 0), 0);
  const corr = Number(d.anomalii?.corectii_stoc) || 0;
  add("Depozite", corr ? "atentie" : "info", `${rec} recepții și ${dep.transferuri?.numar ?? 0} bonuri de transfer${corr ? `; ${corr} corecții de stoc` : ""}.`, "receptii");
  const destroyed = (dep.transferuri?.pe_destinatie ?? []).filter((x: any) => /distrug/i.test(x.destinatie)).reduce((a: number, x: any) => a + Number(x.cantitate || 0), 0);
  if (destroyed > 0) add("Depozite", "atentie", `${f(destroyed, 1)} (cantitate de pe bonuri) trimise la distrugere.`, "consumuri");
  const old = extra?.stoc_mp;
  if (old?.error) add("Acum · Stoc", "info", `Vechimea stocului nu a putut fi citită: ${old.error}`);
  else if (old && old.kg_peste_7 > 0) add("Acum · Stoc", "atentie", `${f(old.kg_peste_7)} kg de materie primă mai vechi de ${R.oldStockDays} zile sunt acum în stoc.`, "stoc-calitate");

  // ----- mistakes -----
  const a = d.anomalii ?? {};
  const mistakes = (Number(a.redeschideri_comenzi) || 0) + (Number(a.stergeri) || 0) + (Number(a.modificari_receptii_dupa_salvare) || 0);
  if (mistakes) add("Disciplină", mistakes >= R.mistakesBad ? "rau" : "atentie",
    `${a.redeschideri_comenzi} redeschideri de comenzi, ${a.stergeri} ștergeri și ${a.modificari_receptii_dupa_salvare} recepții modificate după salvare${a.pe_persoana?.[0] ? `; cele mai multe la ${a.pe_persoana[0].persoana} (${a.pe_persoana[0].total})` : ""}.`);
  else add("Disciplină", "bine", "Nicio redeschidere, ștergere sau recepție modificată după salvare.");
  if (a.sesiuni_suspecte?.length) add("Disciplină", "atentie", `${a.sesiuni_suspecte.length} sesiuni suspecte (lăsate deschise sau sub 3 minute).`, "viteza-norma");

  // ----- people -----
  const o = d.oameni ?? {};
  add("Oameni", "info", `${o.utilizatori_activi ?? 0} oameni au lucrat în aplicație (${f(o.ore_totale, 1)} ore); ${o.inactivi?.length ?? 0} conturi aprobate fără activitate.`);

  // ----- maintenance and tasks -----
  const m = extra?.mentenanta;
  if (m?.error) add("Mentenanță", "info", `Defecțiunile nu au putut fi citite: ${m.error}`);
  else if (m) {
    if (m.defectiuni) add("Mentenanță", m.ore_oprire > 0 ? "atentie" : "info", `${m.defectiuni} ${m.defectiuni === 1 ? "defecțiune raportată" : "defecțiuni raportate"}, ${f(m.ore_oprire, 1)} ore de oprire${m.pe_linie?.[0] ? ` (cel mai mult pe ${m.pe_linie[0].linie})` : ""}.`);
    else add("Mentenanță", "bine", "Nicio defecțiune raportată ieri.");
    if (m.nerezolvate) add("Acum · Mentenanță", "atentie", m.nerezolvate === 1 ? "1 defecțiune este încă nerezolvată." : `${m.nerezolvate} defecțiuni sunt încă nerezolvate.`);
  }
  const t = extra?.taskuri;
  if (t?.error) add("Acum · Taskuri", "info", `Taskurile nu au putut fi citite: ${t.error}`);
  else if (t) {
    add("Taskuri", "info", `${t.finalizate_in_perioada ?? 0} taskuri finalizate în perioada aleasă.`);
    add("Acum · Taskuri", t.intarziate ? "atentie" : "bine", t.intarziate
    ? `${t.intarziate} taskuri întârziate din ${t.deschise} deschise${t.pe_departament?.[0]?.intarziate ? `; cele mai multe la ${t.pe_departament[0].departament}` : ""}.`
    : `${t.deschise} taskuri deschise, niciunul întârziat.`);
  }
  return out;
}
