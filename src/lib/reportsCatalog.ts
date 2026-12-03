// Catalogul central al rapoartelor din aplicație (doar descriere + navigare;
// rapoartele însele rămân în huburile lor). Când adaugi/muți un raport,
// actualizează și intrarea de aici.
import type { DepartmentRole } from "@/lib/departments";

export type ReportTheme =
  | "stoc"
  | "aprovizionare"
  | "productie"
  | "calitate"
  | "vanzari"
  | "conducere"
  | "sistem";

export const REPORT_THEMES: { id: ReportTheme; label: string; intro: string }[] = [
  { id: "stoc", label: "Stoc și depozite", intro: "Ce avem, ce a intrat, ce a ieșit și din ce loturi." },
  { id: "aprovizionare", label: "Aprovizionare și furnizori", intro: "Ce trebuie comandat, ce vine și dacă am cumpărat bine." },
  { id: "productie", label: "Producție și performanță", intro: "Cât s-a produs, cât de repede și unde s-a pierdut timp." },
  { id: "calitate", label: "Calitate și recepții", intro: "Cum a sosit marfa și cum se comportă furnizorii." },
  { id: "vanzari", label: "Vânzări, clienți și retururi", intro: "Cine cumpără, ce cerere vine și ce se întoarce." },
  { id: "conducere", label: "Conducere și financiar", intro: "Profit, prețuri, obiective și imaginea de ansamblu." },
  { id: "sistem", label: "Sistem și audit", intro: "Cine ce a făcut în aplicație și dacă datele Senior sunt la zi." },
];

export interface ReportAccess {
  /** Oricare dintre aceste departamente dă acces (adminii au mereu). */
  departments?: DepartmentRole[];
  adminOnly?: boolean;
  /** Acces dat prin bifă separată (Evidență Andrada, Traction). */
  special?: "evidenta_andrada" | "traction";
}

export interface ReportLocation {
  /** Unde dai clic după ce se deschide pagina, ex. ["Rapoarte", "Viteză vs normă"]. */
  steps: string[];
  path: string;
  access: ReportAccess;
  hubLabel: string;
}

export interface ReportEntry {
  id: string;
  name: string;
  theme: ReportTheme;
  question: string;
  shows: string;
  whenToUse: string;
  locations: ReportLocation[];
  tags?: string[];
}

const DEP = (...d: DepartmentRole[]): ReportAccess => ({ departments: d });
const ADMIN: ReportAccess = { adminOnly: true };

const depots = (steps: string[]): ReportLocation[] => [
  { hubLabel: "Depozit Materii Prime", path: "/depozit-mp", steps, access: DEP("depozit_mp") },
  { hubLabel: "Depozit Ambalaje", path: "/depozit-ambalaje", steps, access: DEP("depozit_ambalaje") },
  { hubLabel: "Etichete", path: "/etichete", steps, access: DEP("etichete") },
];

export const REPORTS: ReportEntry[] = [
  // ---------- STOC ----------
  {
    id: "stoc-curent", name: "Stoc curent", theme: "stoc",
    question: "Ce avem acum în depozit?",
    shows: "Stocul pe produs, cu loturi, inclusiv produsele ajunse la zero. Filtre după perioada recepției (azi / săptămână / lună).",
    whenToUse: "Înainte de o comandă sau când cineva întreabă „mai avem X?”.",
    locations: [
      ...depots(["Stoc Curent"]),
      { hubLabel: "Achiziții", path: "/achizitii", steps: ["Stocuri", "alegi depozitul", "Stoc"], access: DEP("achizitii") },
    ],
  },
  {
    id: "stoc-inceput-zi", name: "Stoc la început de zi", theme: "stoc",
    question: "Cu ce stoc am pornit dimineața?",
    shows: "Fotografia stocului făcută automat în fiecare dimineață, grupată pe produs.",
    whenToUse: "Pentru a compara ziua de azi cu ce era la start sau pentru inventar.",
    locations: [
      ...depots(["Stoc Început Zi"]),
      { hubLabel: "Calitate", path: "/calitate", steps: ["alegi depozitul", "Stoc Început Zi"], access: DEP("calitate") },
      { hubLabel: "Vânzări", path: "/vanzari", steps: ["Stoc Marfă Început Zi"], access: DEP("picking_vanzari") },
    ],
  },
  {
    id: "transferuri", name: "Istoric transferuri", theme: "stoc",
    question: "Ce marfă a plecat din depozit și unde?",
    shows: "Bonurile de transfer (spre producție, picking etc.), pe lot și produs, cu linia de destinație.",
    whenToUse: "Când nu se leagă stocul sau vrei să vezi ce a primit o linie.",
    locations: depots(["Istoric Transferuri"]),
  },
  {
    id: "consum-loturi", name: "Consum zilnic pe loturi", theme: "stoc",
    question: "Din ce loturi s-a consumat azi (sau într-o zi)?",
    shows: "Cantitățile consumate pe fiecare lot, pe zile.",
    whenToUse: "Trasabilitate: o reclamație la un produs → ce lot de materie primă a intrat.",
    locations: [
      ...depots(["Consum Zilnic pe Loturi"]),
      { hubLabel: "Calitate", path: "/calitate", steps: ["alegi depozitul", "Consum pe Loturi"], access: DEP("calitate") },
    ],
    tags: ["trasabilitate"],
  },
  {
    id: "evidenta-lot", name: "Evidență pe lot (din NIR)", theme: "stoc",
    question: "Ce s-a întâmplat cu fiecare lot de la recepție până în produs finit?",
    shows: "Pentru fiecare NIR: intrare, transfer în producție, bucăți produse, rebut, diferență de cântar și timp de lucru. Poți vedea după data intrării sau după ziua în care s-a lucrat.",
    whenToUse: "Când vrei randamentul real al unui lot sau ce s-a lucrat într-o zi.",
    locations: [{ hubLabel: "Evidență Andrada", path: "/evidenta-andrada", steps: ["Materii Prime", "Pe lot (din NIR)"], access: { special: "evidenta_andrada" } }],
    tags: ["randament", "rebut"],
  },
  {
    id: "stoc-productie", name: "Stoc în producție și istoric operații", theme: "stoc",
    question: "Ce materiale sunt acum în producție și cum s-au mișcat?",
    shows: "Stocul transferat în producție, pe produs și lot, plus istoricul consumurilor și retururilor.",
    whenToUse: "Când liniile spun că nu au marfă, deși depozitul a dat.",
    locations: [{ hubLabel: "Producție", path: "/productie", steps: ["Stoc Transferat"], access: DEP("productie") }],
  },
  {
    id: "restocari", name: "Marfă restocată", theme: "stoc",
    question: "Ce produs finit a rămas și s-a pus înapoi în stoc?",
    shows: "Marfa finită restocată, pe zile și produse, cu ce s-a alocat din ea.",
    whenToUse: "Dimineața, înainte de a porni producția, ca să nu faci din nou ce există deja.",
    locations: [
      { hubLabel: "Producție", path: "/productie", steps: ["Restocări"], access: DEP("productie") },
      { hubLabel: "Picking", path: "/picking", steps: ["Marfă Restocată"], access: DEP("picking_vanzari") },
      { hubLabel: "Calitate", path: "/calitate", steps: ["alegi depozitul", "Restocări"], access: DEP("calitate") },
      { hubLabel: "Vânzări", path: "/vanzari", steps: ["Restocări Marfă"], access: DEP("picking_vanzari") },
    ],
  },
  {
    id: "analytics-stoc", name: "Tendințe de consum și top produse", theme: "stoc",
    question: "Cum evoluează consumul și ce produse îl domină?",
    shows: "Consumul pe ultimele 30 de zile, top 10 produse și activitatea zilnică a stocului.",
    whenToUse: "Pentru o privire rapidă de tendință, nu pentru cifre exacte pe lot.",
    locations: [{ hubLabel: "Administrativ", path: "/administrativ/analytics", steps: ["Tendințe Consum / Top Produse / Activitate Zilnică"], access: DEP("administrativ") }],
  },
  // ---------- APROVIZIONARE ----------
  {
    id: "forecast-comenzi", name: "Forecast din comenzile clienților", theme: "aprovizionare",
    question: "Ce materii prime, ambalaje și etichete îmi trebuie pentru comenzile care vin?",
    shows: "Proiecția zi cu zi și pe săptămâni: stoc, consum, comenzi la furnizori și ce lipsește; camioanele pe zile cu paleți comandați/propuși.",
    whenToUse: "Zilnic, la planificarea comenzilor către furnizori.",
    locations: [{ hubLabel: "Achiziții", path: "/achizitii", steps: ["Forecast", "alegi depozitul", "Forecast din comenzi client"], access: DEP("achizitii") }],
    tags: ["camion", "paleți"],
  },
  {
    id: "de-comandat-azi", name: "De comandat azi / Comenzi viitoare", theme: "aprovizionare",
    question: "Ce trebuie comandat astăzi și ce urmează?",
    shows: "Recomandări pe baza consumului istoric (transferuri), cu lead time și cantitate minimă.",
    whenToUse: "Ca a doua opinie lângă forecastul din comenzi.",
    locations: [{ hubLabel: "Achiziții", path: "/achizitii", steps: ["Forecast", "Forecast din transferuri", "De Comandat Azi / Comenzi Viitoare"], access: DEP("achizitii") }],
  },
  {
    id: "zile-stoc", name: "Zile de stoc și consum pe zile ale săptămânii", theme: "aprovizionare",
    question: "Câte zile ne mai ajunge fiecare produs?",
    shows: "Acoperirea stocului față de consumul mediu și consumul tipic pe fiecare zi a săptămânii.",
    whenToUse: "Pentru produse critice sau înainte de sărbători.",
    locations: [{ hubLabel: "Achiziții", path: "/achizitii", steps: ["Forecast", "Zile Stoc (sau Forecast din transferuri → Consum pe zilele săptămânii)"], access: DEP("achizitii") }],
  },
  {
    id: "istoric-comenzi", name: "Istoric comenzi furnizori", theme: "aprovizionare",
    question: "Ce am comandat, când trebuia să vină și dacă a venit?",
    shows: "Toate comenzile către furnizori, cu status și dată de livrare (editabile în bloc).",
    whenToUse: "Urmărirea furnizorilor care întârzie.",
    locations: [{ hubLabel: "Achiziții", path: "/achizitii", steps: ["Forecast", "Istoric Comenzi"], access: DEP("achizitii") }],
  },
  {
    id: "marfa-de-primit", name: "Marfă de primit", theme: "aprovizionare",
    question: "Ce marfă vine și în ce zi?",
    shows: "Comenzile încă nesosite, pe zile, cu furnizor și cantitate. Doar citire.",
    whenToUse: "Depozitul, ca să știe ce recepții are de pregătit.",
    locations: depots(["Marfă de primit"]).map((l) => ({ ...l, path: `${l.path}/marfa-de-primit`, steps: [] })),
  },
  {
    id: "radar-livrari", name: "Radar livrări (tiruri)", theme: "aprovizionare",
    question: "Ce livrări riscă să nu acopere necesarul?",
    shows: "Pe fiecare zi de sosire: stoc la sosire, comandat, necesar și diferență; simulator de întârzieri.",
    whenToUse: "Când se întârzie un tir sau înainte de zile atipice.",
    locations: [
      { hubLabel: "Achiziții", path: "/achizitii/radar", steps: ["Radar"], access: DEP("achizitii") },
      { hubLabel: "Administrativ", path: "/administrativ/radar-achizitii", steps: ["Radar"], access: DEP("administrativ") },
    ],
  },
  {
    id: "audit-preturi", name: "Audit furnizori și prețuri", theme: "aprovizionare",
    question: "Am cumpărat de la cel mai ieftin? Ne-a facturat furnizorul ce am convenit?",
    shows: "Fiecare factură Senior comparată cu lista de preț valabilă în ziua ei și cu cel mai ieftin furnizor: cât am plătit în plus și cât puteam economisi. Pe ingredient, furnizor și factură.",
    whenToUse: "Lunar, la închidere, sau când un preț pare ciudat.",
    locations: [
      { hubLabel: "Achiziții", path: "/achizitii/radar", steps: ["Furnizori și prețuri"], access: DEP("achizitii") },
      { hubLabel: "Administrativ", path: "/administrativ/radar-achizitii", steps: ["Furnizori și prețuri"], access: DEP("administrativ") },
    ],
    tags: ["economii", "facturi"],
  },
  // ---------- PRODUCTIE ----------
  {
    id: "productie-acum", name: "Producția acum", theme: "productie",
    question: "Cum arată producția în acest moment?",
    shows: "Comenzi, progres, linii active și capacitate folosită.",
    whenToUse: "Pe parcursul zilei, pentru a reacționa la timp.",
    locations: [
      { hubLabel: "Producție", path: "/productie", steps: ["Dashboard"], access: DEP("productie") },
      { hubLabel: "Viziune 3D", path: "/administrativ/viziune", steps: [], access: DEP("administrativ") },
    ],
  },
  {
    id: "rapoarte-productie", name: "Rapoarte producție (linii, comenzi, centralizator)", theme: "productie",
    question: "Cât a realizat fiecare linie și fiecare comandă?",
    shows: "Producția pe linie, încărcarea capacității, pe comandă, comparativ între perioade și centralizatorul de comenzi pe magazine/zi (Excel).",
    whenToUse: "La sfârșit de zi sau săptămână.",
    locations: [{ hubLabel: "Producție", path: "/productie", steps: ["Rapoarte", "Rapoarte Producție"], access: DEP("productie") }],
  },
  {
    id: "plan-realizat", name: "Plan vs realizat", theme: "productie",
    question: "Unde nu ne-am ținut de plan?",
    shows: "Diferența dintre planificat și produs, pe linie, comandă, zi și produs.",
    whenToUse: "Când marfa nu se termină la timp — arată unde s-a rupt.",
    locations: [{ hubLabel: "Producție", path: "/productie", steps: ["Forecast", "Oglindă Plan vs Realizat"], access: DEP("productie") }],
  },
  {
    id: "viteza-norma", name: "Viteză vs normă", theme: "productie",
    question: "Ce linii, produse sau operatori lucrează sub normă?",
    shows: "Clasamentul liniilor, viteza pe zile, produse și operatori, plus sesiunile suspecte (prea lungi sau incomplete).",
    whenToUse: "Pentru discuții cu șefii de tură și corectarea normelor.",
    locations: [{ hubLabel: "Producție", path: "/productie", steps: ["Rapoarte", "Viteză vs normă"], access: DEP("productie") }],
    tags: ["operatori", "normă"],
  },
  {
    id: "capacitate", name: "Forecast capacitate și încărcare pe comenzi", theme: "productie",
    question: "Putem produce ce s-a comandat pentru zilele următoare?",
    shows: "Necesarul viitor pe linii comparat cu capacitatea lor.",
    whenToUse: "Înainte de a accepta comenzi mari sau de a planifica ture.",
    locations: [{ hubLabel: "Producție", path: "/productie", steps: ["Forecast", "Forecast Capacitate / Rapoarte pe Comenzi"], access: DEP("productie") }],
  },
  {
    id: "consumuri-productie", name: "Analiză consumuri producție", theme: "productie",
    question: "Ce și cât a consumat producția?",
    shows: "Consumul de materii prime și ambalaje pe perioade și produse.",
    whenToUse: "Pentru a verifica rețetele față de realitate.",
    locations: [
      { hubLabel: "Producție", path: "/productie", steps: ["Consumuri"], access: DEP("productie") },
      { hubLabel: "Vânzări", path: "/vanzari", steps: ["Analiză Consumuri"], access: DEP("picking_vanzari") },
    ],
  },
  {
    id: "mentenanta", name: "Raport mentenanță", theme: "productie",
    question: "Unde se strică utilajele și cât durează reparațiile?",
    shows: "Timp mediu de reparație, timp între defecțiuni, defecte pe linie, componente și reparatori.",
    whenToUse: "Lunar, pentru planul de mentenanță și piese de schimb.",
    locations: [{ hubLabel: "Mentenanță", path: "/mentenanta", steps: ["Raport"], access: DEP("mentenanta") }],
  },
  // ---------- CALITATE ----------
  {
    id: "receptii", name: "Recepții și raport de calitate", theme: "calitate",
    question: "Ce am recepționat și în ce stare?",
    shows: "Recepțiile cu defecte, pierderi, marfă lipsă și emailurile către furnizori (credite în kg).",
    whenToUse: "Zilnic, după recepții; baza reclamațiilor la furnizori.",
    locations: [
      ...depots(["Istoric Recepții"]),
      { hubLabel: "Calitate", path: "/calitate", steps: ["alegi depozitul", "Recepție"], access: DEP("calitate") },
    ],
  },
  {
    id: "prereceptie", name: "Prerecepție", theme: "calitate",
    question: "Ce marfă e pe acte dar încă nerecepționată (sau lipsă)?",
    shows: "Intrările înainte de recepția finală, inclusiv cele închise cu „Lipsă marfă”.",
    whenToUse: "Când vine camionul sau când lipsesc produse de pe acte.",
    locations: [
      ...depots(["Prerecepție"]),
      { hubLabel: "Calitate", path: "/calitate", steps: ["alegi depozitul", "Prerecepție"], access: DEP("calitate") },
    ],
  },
  {
    id: "stoc-calitate", name: "Stoc zilnic pentru calitate", theme: "calitate",
    question: "Ce loturi trebuie controlate azi (vechime, stare)?",
    shows: "Stocul zilei cu vechimea loturilor; salatele mai vechi de 3 zile ies în roșu.",
    whenToUse: "Turul zilnic de calitate în depozit.",
    locations: [
      ...depots(["Stoc Zilnic Calitate"]),
      { hubLabel: "Calitate", path: "/calitate", steps: ["alegi depozitul", "Stoc Zilnic Calitate"], access: DEP("calitate") },
    ],
  },
  {
    id: "raport-furnizori", name: "Raport furnizori (calitate)", theme: "calitate",
    question: "Care furnizori ne aduc marfă cu probleme?",
    shows: "Pierderi și defecte pe furnizor și perioadă.",
    whenToUse: "La evaluarea furnizorilor sau înaintea negocierilor.",
    locations: [{ hubLabel: "Calitate", path: "/calitate", steps: ["alegi depozitul", "Raport Furnizori"], access: DEP("calitate") }],
  },
  {
    id: "rapoarte-documente", name: "Rapoarte documente recepție", theme: "calitate",
    question: "Cât am recepționat, de la cine, într-o perioadă?",
    shows: "Totaluri de recepții pe interval și furnizor.",
    whenToUse: "Verificări cu contabilitatea.",
    locations: [{ hubLabel: "Evidență Documente", path: "/evidenta-documente", steps: ["alegi depozitul", "Rapoarte"], access: DEP("calitate") }],
  },
  // ---------- VANZARI ----------
  {
    id: "crm-rapoarte", name: "Clienți: grafice și rapoarte", theme: "vanzari",
    question: "Cum evoluează comenzile, cine sunt clienții mari și pe cine pierdem?",
    shows: "Evoluția comenzilor, top 10 clienți (kg/lei), ponderea pe segmente și rata de păstrare. Date reale Senior, separate de cele de exemplu.",
    whenToUse: "Ședințe comerciale lunare.",
    locations: [{ hubLabel: "Vânzări", path: "/vanzari", steps: ["Relații Clienți", "Grafice & rapoarte"], access: DEP("picking_vanzari") }],
  },
  {
    id: "crm-alerte", name: "Alerte clienți", theme: "vanzari",
    question: "Ce clienți au nevoie de un telefon acum?",
    shows: "Clienții care au rărit comenzile sau au ieșit din ritmul obișnuit.",
    whenToUse: "Săptămânal, de agenții de vânzări.",
    locations: [{ hubLabel: "Vânzări", path: "/vanzari", steps: ["Relații Clienți", "Panou proactiv & alerte"], access: DEP("picking_vanzari") }],
  },
  {
    id: "forecast-vanzari", name: "Forecast vânzări și necesar comenzi", theme: "vanzari",
    question: "Ce cerere urmează și ce trebuie asigurat pentru ea?",
    shows: "Prognoza vânzărilor și necesarul din comenzile primite.",
    whenToUse: "Planificare pe săptămâna următoare.",
    locations: [{ hubLabel: "Vânzări", path: "/vanzari", steps: ["Forecast Vânzări / Comenzi & Necesar"], access: DEP("picking_vanzari") }],
  },
  {
    id: "retururi", name: "Retururi clienți", theme: "vanzari",
    question: "Ce ne refuză clienții, de ce și cine a produs marfa?",
    shows: "Retururile din Senior asociate livrării: rata de retur descompusă pe motive, pe clienți, magazine, produse, cu linia și operatorul.",
    whenToUse: "Săptămânal cu calitatea și producția.",
    locations: [{ hubLabel: "Administrativ", path: "/administrativ/retururi", steps: [], access: ADMIN }],
  },
  // ---------- CONDUCERE ----------
  {
    id: "ceo", name: "Panou CEO", theme: "conducere",
    question: "Cum merge financiar firma?",
    shows: "Profit și pierdere din jurnalul Senior, venituri, cheltuieli, date comerciale (comenzi și facturi) și rapoartele salvate.",
    whenToUse: "Lunar sau oricând ai nevoie de cifra mare.",
    locations: [{ hubLabel: "Administrativ", path: "/administrativ/panou-ceo", steps: ["Panou / Date comerciale"], access: ADMIN }],
  },
  {
    id: "constructor", name: "Constructor de rapoarte", theme: "conducere",
    question: "Am o întrebare pe care nu o acoperă niciun raport.",
    shows: "Îți construiești singur un raport din datele Senior și îl salvezi.",
    whenToUse: "Pentru analize punctuale.",
    locations: [{ hubLabel: "Administrativ", path: "/administrativ/panou-ceo", steps: ["Constructor rapoarte"], access: ADMIN }],
  },
  {
    id: "argus-agenti", name: "Argus: agenți și rapoarte salvate", theme: "conducere",
    question: "Ce au găsit agenții automați și ce rapoarte am cerut lui Argus?",
    shows: "Rapoartele generate de Argus, editabile și exportabile, care se pot rula din nou cu alte date.",
    whenToUse: "Când vrei un raport în cuvintele tale — îl ceri lui Argus și îl salvezi aici.",
    locations: [
      { hubLabel: "Argus", path: "/administrativ/argus/agenti", steps: [], access: ADMIN },
      { hubLabel: "Argus chat", path: "/administrativ/argus/chat", steps: [], access: ADMIN },
    ],
  },
  {
    id: "calculator-pret", name: "Calculator preț", theme: "conducere",
    question: "Cât ne costă un produs și la ce preț merită vândut?",
    shows: "Cost materie primă, ambalaje, manoperă, regie și transport, cu marja dorită.",
    whenToUse: "Ofertă nouă sau renegociere.",
    locations: [
      { hubLabel: "Argus", path: "/administrativ/argus/calculator-pret", steps: [], access: ADMIN },
      { hubLabel: "Vânzări", path: "/vanzari", steps: ["Calculator Preț"], access: DEP("picking_vanzari") },
    ],
  },
  {
    id: "oglinda", name: "Oglindă parteneri și structură costuri", theme: "conducere",
    question: "Câștigăm sau pierdem pe un client și ce se întâmplă dacă schimbăm prețul?",
    shows: "Profitabilitatea pe client și produs, proiecții 1–12 luni, simulator de negociere și scenarii.",
    whenToUse: "Înainte de negocieri cu un client.",
    locations: [{ hubLabel: "Argus", path: "/administrativ/argus", steps: ["Tablou de bord"], access: ADMIN }],
  },
  {
    id: "traction", name: "Traction Tracker", theme: "conducere",
    question: "Suntem în grafic cu obiectivele?",
    shows: "Obiectivele strategice, indicatorii și acțiunile pe departamente.",
    whenToUse: "Ședințele de management.",
    locations: [{ hubLabel: "Traction Tracker", path: "/traction-tracker", steps: ["Dashboard"], access: { special: "traction" } }],
  },
  // ---------- SISTEM ----------
  {
    id: "audit", name: "Audit operații", theme: "sistem",
    question: "Cine a modificat ceva și când?",
    shows: "Jurnalul acțiunilor din aplicație.",
    whenToUse: "Când o cifră s-a schimbat și nu știe nimeni de ce.",
    locations: [{ hubLabel: "Administrativ", path: "/administrativ/audit", steps: [], access: ADMIN }],
  },
  {
    id: "activitate", name: "Activitate utilizatori", theme: "sistem",
    question: "Cine folosește aplicația și unde?",
    shows: "Timpul petrecut în fiecare zonă, pe utilizatori.",
    whenToUse: "Pentru a vedea ce rapoarte chiar sunt folosite.",
    locations: [{ hubLabel: "Administrativ", path: "/administrativ/activitate", steps: [], access: ADMIN }],
  },
  {
    id: "erp-oglindire", name: "Starea datelor Senior", theme: "sistem",
    question: "Sunt datele din Senior la zi?",
    shows: "Progresul și erorile copierii datelor din Senior.",
    whenToUse: "Când un raport pare că are cifre vechi.",
    locations: [{ hubLabel: "Administrativ", path: "/administrativ/erp-oglindire", steps: [], access: ADMIN }],
  },
];

export interface AccessContext {
  isAdmin: boolean;
  hasDepartment: (d: DepartmentRole) => boolean;
  evidentaAndrada: boolean;
  traction: boolean;
}

export function canOpen(access: ReportAccess, ctx: AccessContext): boolean {
  if (ctx.isAdmin) return true;
  if (access.adminOnly) return false;
  if (access.special === "evidenta_andrada") return ctx.evidentaAndrada;
  if (access.special === "traction") return ctx.traction;
  return (access.departments ?? []).some((d) => ctx.hasDepartment(d));
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function matchesSearch(r: ReportEntry, q: string): boolean {
  const n = norm(q.trim());
  if (!n) return true;
  const hay = norm([r.name, r.question, r.shows, r.whenToUse, ...(r.tags ?? []), ...r.locations.map((l) => l.hubLabel)].join(" "));
  return n.split(/\s+/).every((w) => hay.includes(w));
}
