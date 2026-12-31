// Catalogul Centrului de rapoarte: explicațiile și accesul fiecărui raport.
// Componentele reale se încarcă din src/components/reports/reportViews.tsx (aceeași cheie `id`).
import type { DepartmentRole } from "@/lib/departments";
import { searchScore } from './reportSearch';

export type ReportTheme = "productie" | "aprovizionare" | "calitate" | "vanzari" | "conducere";

export const REPORT_THEMES: { id: ReportTheme; label: string }[] = [
  { id: "productie", label: "Producție și performanță" },
  { id: "aprovizionare", label: "Aprovizionare, stoc și furnizori" },
  { id: "calitate", label: "Calitate și recepții" },
  { id: "vanzari", label: "Vânzări și retururi" },
  { id: "conducere", label: "Conducere și financiar" },
];

export interface ReportAccess {
  departments?: DepartmentRole[];
  adminOnly?: boolean;
  special?: "evidenta_andrada";
}

export interface ReportEntry {
  id: string;
  name: string;
  /** Direct destination when the report lives in a dedicated hub tab. */
  path?: string;
  theme: ReportTheme;
  question: string;
  shows: string;
  howToRead: string[];
  source: string;
  /** Raportul are nevoie de alegerea depozitului (MP / ambalaje / etichete). */
  depot?: boolean;
  access: ReportAccess;
  tags?: string[];
}

const DEP = (...d: DepartmentRole[]): ReportAccess => ({ departments: d });

export const REPORTS: ReportEntry[] = [
  {
    id: 'retetar', name: 'Rețetar și necesar pentru magazie', theme: 'productie', access: DEP('productie'),
    question: 'Ce materii prime trebuie pregătite pentru fiecare magazin și cât s-a făcut în hală?',
    shows: 'Rețete pentru comenzile primite, totaluri pe materie primă și magazine, bife de printare, progresul din hală și suplimentul peste avans.',
    howToRead: ['Alege ziua comenzilor și magazinele însumate.', '„Printează pentru magazie” listează separat necesarul pe materie primă.', 'Suplimentul peste avans este separat de cantitatea acoperită din avans.'],
    source: 'Comenzile, rețetele și sesiunile operatorilor din aplicație.', tags: ['ingrediente', 'kg', 'printat', 'supliment', 'avans'],
  },
  {
    id: 'comanda-cumulata', name: 'Comandă cumulată · Test', theme: 'aprovizionare', access: DEP('achizitii'),
    path: '/achizitii?achizitii_tab=trial',
    question: 'Cum cumulez necesarul mai multor zile pentru camion?',
    shows: 'Plan de test pe șapte zile pentru materii prime: necesar cumulat, paleți și furnizori, comenzi existente, comparație cu proiecția și suplimentul de comandat.',
    howToRead: ['Alege prima zi, țara camionului și cumularea maximă de trei sau patru zile.', 'Poți exporta camionul zilei sau planul pe șapte zile în Excel.', 'Propunerile nu sunt comenzi; suplimentul se lansează numai explicit.'],
    source: 'Proiecția zilnică, regulile camioanelor și comenzile furnizorilor din aplicație.',
    tags: ['cumulată', 'cumulare', 'aprovizionare', 'camion', 'camioane', 'plan 7 zile', 'supliment'],
  },
  {
    id: 'proiectie-zi', name: 'Proiecție zi pe zi', theme: 'aprovizionare', depot: true, access: DEP('achizitii'),
    question: 'Ce stoc rămâne în fiecare zi și când trebuie să comand?',
    shows: 'Stoc inițial, cantități comandate și recepționate, consum, necesar din comenzile clienților și diferențe pe produs și zi.',
    howToRead: ['Alege depozitul și perioada.', 'Deschide detaliile cantităților ca să vezi din ce documente provin.'],
    source: 'Stocuri, transferuri, recepții și comenzi din aplicație.', tags: ['aprovizionare', 'forecast', 'lipsuri', 'acoperire'],
  },
  {
    id: 'verificare-comenzi', name: 'Verificare comenzi furnizori', theme: 'aprovizionare', depot: true, access: DEP('achizitii'),
    question: 'Am comandat prea mult sau prea puțin față de necesar?',
    shows: 'Comandat, recepționat, consum real și estimat, necesar din comenzile clienților și diferențe pentru șapte zile.',
    howToRead: ['Alege orice zi de început pentru intervalul de șapte zile.', 'Dă clic pe diferențe pentru documente și explicații.'],
    source: 'Comenzi furnizori, recepții și transferuri din aplicație.', tags: ['surplus', 'pierderi', 'forecast'],
  },
  {
    id: 'aviz-nir', name: 'Aviz / NIR / facturat', theme: 'calitate', depot: true, access: DEP('calitate'),
    question: 'Ce marfă de pe avize a fost recepționată și facturată?',
    shows: 'Documente de aviz, NIR și factură, legături explicite între ele și documente încă lipsă.',
    howToRead: ['Selectează depozitul și perioada.', 'Lipsa unei legături apare ca lipsă de date, nu ca document asociat prin presupunere.'],
    source: 'Documentele Senior și relațiile explicite dintre ele.', tags: ['contabilitate', 'reconciliere'],
  },
  {
    id: 'calculator-pret', name: 'Calculator preț și oglindă parteneri', theme: 'conducere', access: { adminOnly: true },
    question: 'Cât costă produsul și la ce preț îl putem vinde?',
    shows: 'Costuri de materie primă, ambalaje, etichete, manoperă și transport; marjă, profitabilitate și simulări pe parteneri.',
    howToRead: ['Verifică luna costurilor și parametrii de calcul.', 'Valorile lipsă sunt semnalate; nu trata estimările ca prețuri contractuale confirmate.'],
    source: 'Rețete, reguli de calcul și documentele Senior.', tags: ['cost', 'profit', 'pret', 'rentabilitate'],
  },
  {
    id: 'situatie-live', name: 'Situație live', theme: 'conducere', access: { adminOnly: true },
    question: 'Ce avem încă deschis, de încasat, de plătit și de livrat?',
    shows: 'Comenzi deschise, facturi de încasat și de plătit din Senior cu scadențe, stoc scriptic pe depozite și livrări rămase.',
    howToRead: ['Comenzile, stocul și soldurile sunt situația actuală.', 'Orizontul ales se aplică livrărilor; pentru restanțe mai vechi, extinde data de început.', 'Creditele sunt separate; producția terminată nu dovedește expediția.'],
    source: 'Aplicația operațională și citiri live Senior, fără apeluri AI.',
  },
  {
    id: "productie-acum", name: "Producția acum", theme: "productie", access: DEP("productie"),
    question: "Cum arată producția în acest moment?",
    shows: "Comenzile zilei, progresul, liniile active, încărcarea capacității și harta liniilor.",
    howToRead: ["Progresul arată bucăți făcute din cele planificate.", "„Monitor Capacitate” arată liniile care nu mai încap în ziua de lucru.", "Folosește-l pe parcursul zilei ca să muți oameni la timp."],
    source: "Comenzile și sesiunile operatorilor din aplicație, în timp real.",
  },
  {
    id: "rapoarte-productie", name: "Producție realizată", theme: "productie", access: DEP("productie"),
    question: "Cât a produs fiecare linie și fiecare comandă?",
    shows: "Grafice și tabele pe linie, încărcare, pe comandă, comparativ între perioade și centralizatorul comenzilor pe magazine/zi.",
    howToRead: ["Alege perioada sus.", "„Comparativ” pune două perioade una lângă alta — vezi dacă ritmul crește sau scade.", "„Centralizator comenzi” se exportă în Excel."],
    source: "Sesiunile finalizate de operatori.",
  },
  {
    id: "plan-realizat", name: "Plan vs realizat", theme: "productie", access: DEP("productie"),
    question: "Unde nu ne-am ținut de plan?",
    shows: "Diferența dintre planificat și produs, pe linie, comandă, zi și produs.",
    howToRead: ["Valorile negative = s-a produs mai puțin decât planul.", "Începe cu „Per Zi” ca să găsești ziua proastă, apoi „Per Linie” ca să vezi unde."],
    source: "Planul de producție comparat cu sesiunile operatorilor.",
  },
  {
    id: "viteza-norma", name: "Viteză vs normă", theme: "productie", access: DEP("productie"), tags: ["operatori", "normă"],
    question: "Ce linii, produse sau operatori lucrează sub normă?",
    shows: "Clasamentul liniilor, viteza pe zile, produse și operatori, plus sesiunile suspecte.",
    howToRead: ["Sub 100% = mai încet decât norma liniei.", "„Sesiuni suspecte” = sesiuni lăsate deschise sau prea scurte; verifică-le înainte să tragi concluzii despre oameni."],
    source: "Bucăți ÷ timp lucrat, comparat cu norma (buc/oră) a fiecărei linii.",
  },
  {
    id: "incarcare-comenzi", name: "Încărcare din comenzi", theme: "productie", access: DEP("productie"),
    question: "Ce volum vine pe fiecare linie din comenzile primite?",
    shows: "Necesarul comenzilor agregat pe linie, încărcarea, pe comandă și comparativ.",
    howToRead: ["Peste 100% încărcare = linia nu termină în ziua normală de lucru.", "Folosește-l înainte de a accepta comenzi mari."],
    source: "Comenzile primite din Senior, transformate în ore de linie.",
  },
  {
    id: "capacitate", name: "Forecast capacitate", theme: "productie", access: DEP("productie"),
    question: "Putem produce ce s-a comandat pentru zilele următoare?",
    shows: "Necesarul zilelor următoare comparat cu capacitatea fiecărei linii.",
    howToRead: ["Zilele roșii au nevoie de ore suplimentare sau mutarea comenzilor."],
    source: "Comenzi viitoare și capacitatea orară a liniilor.",
  },
  {
    id: "consumuri", name: "Analiză consumuri", theme: "productie", access: DEP("productie", "picking_vanzari"),
    question: "Ce și cât a consumat producția?",
    shows: "Consumul de materii prime și ambalaje pe perioade, produse și linii.",
    howToRead: ["Compară consumul real cu ce ar fi cerut rețetele — diferențele mari înseamnă pierderi sau rețete greșite."],
    source: "Transferurile către producție și consumurile înregistrate.",
  },
  {
    id: "audit-preturi", name: "Audit furnizori și prețuri", theme: "aprovizionare", access: DEP("achizitii", "administrativ"), tags: ["economii", "facturi"],
    question: "Am cumpărat de la cel mai ieftin? Ne-a facturat furnizorul ce am convenit?",
    shows: "Fiecare factură comparată cu lista valabilă în ziua ei și cu cel mai ieftin furnizor.",
    howToRead: ["Roșu = am plătit peste listă sau puteam lua mai ieftin; albastru = facturat sub listă.", "Dă clic pe cardurile de sus ca să vezi exact facturile din care vine suma."],
    source: "Facturile de achiziție din Senior și listele de preț pe furnizor.",
  },
  {
    id: "zile-stoc", name: "Zile de stoc", theme: "aprovizionare", depot: true, access: DEP("achizitii"),
    question: "Câte zile ne mai ajunge fiecare produs?",
    shows: "Acoperirea stocului actual față de consumul mediu.",
    howToRead: ["Sub lead time-ul produsului = trebuie comandat acum."],
    source: "Stocul curent și consumul mediu din transferuri.",
  },
  {
    id: "consum-saptamana", name: "Consum pe zilele săptămânii", theme: "aprovizionare", depot: true, access: DEP("achizitii"),
    question: "În ce zile consumăm cel mai mult?",
    shows: "Consumul tipic pe fiecare zi a săptămânii, pe produs.",
    howToRead: ["Ajută la alegerea zilei de livrare: marfa trebuie să vină înaintea zilei de vârf."],
    source: "Transferurile din ultimele săptămâni.",
  },
  {
    id: "evidenta-lot", name: "Randament pe lot (din NIR)", theme: "aprovizionare", access: { special: "evidenta_andrada" }, tags: ["rebut", "randament"],
    question: "Ce s-a întâmplat cu fiecare lot de la recepție până în produs finit?",
    shows: "Intrare, transfer, bucăți produse, rebut, diferență de cântar și timp de lucru, pe lot.",
    howToRead: ["Poți filtra după data intrării sau după ziua în care s-a lucrat.", "Când un lot e folosit pe mai multe comenzi, producția se împarte proporțional după kg."],
    source: "NIR-uri, bonuri de transfer și sesiunile operatorilor.",
  },
  {
    id: "receptii", name: "Recepții și calitate", theme: "calitate", depot: true, access: DEP("calitate", "depozit_mp", "depozit_ambalaje", "etichete"),
    question: "Ce am recepționat și în ce stare?",
    shows: "Recepțiile cu defecte, pierderi, marfă lipsă și emailurile către furnizori.",
    howToRead: ["Pierderile de la 5% în sus se raportează furnizorului ca credit în kg."],
    source: "Recepțiile din aplicație.",
  },
  {
    id: "raport-furnizori", name: "Calitatea pe furnizori", theme: "calitate", depot: true, access: DEP("calitate"),
    question: "Care furnizori ne aduc marfă cu probleme?",
    shows: "Pierderi și defecte pe furnizor și perioadă, cu grafice.",
    howToRead: ["Uită-te la furnizorii cu pierdere mare și volum mare — acolo e banul."],
    source: "Recepțiile cu evaluarea de calitate.",
  },
  {
    id: "receptii-totaluri", name: "Totaluri recepții", theme: "calitate", depot: true, access: DEP("calitate"),
    question: "Cât am recepționat și de la cine într-o perioadă?",
    shows: "Totaluri pe interval și furnizor.",
    howToRead: ["Util la verificări cu contabilitatea."],
    source: "Documentele de recepție.",
  },
  {
    id: "consum-loturi", name: "Consum pe loturi", theme: "calitate", depot: true, access: DEP("calitate"), tags: ["trasabilitate"],
    question: "Din ce loturi s-a consumat într-o zi?",
    shows: "Cantitățile consumate pe fiecare lot, pe zile.",
    howToRead: ["La o reclamație: găsești ziua producției și vezi ce loturi au intrat."],
    source: "Bonurile de transfer pe lot.",
  },
  {
    id: "stoc-calitate", name: "Vechimea stocului", theme: "calitate", depot: true, access: DEP("calitate"),
    question: "Ce loturi trebuie controlate azi?",
    shows: "Stocul zilei cu vechimea loturilor; salatele mai vechi de 3 zile ies în roșu.",
    howToRead: ["Roșu = de folosit primul sau de verificat."],
    source: "Stocul curent pe loturi și data recepției.",
  },
  {
    id: "retururi", name: "Retururi clienți", theme: "vanzari", access: { adminOnly: true },
    question: "Ce ne refuză clienții, de ce și cine a produs marfa?",
    shows: "Rata de retur descompusă pe motive, pe clienți, magazine, produse, cu linia și operatorul.",
    howToRead: ["Rata = retur ÷ livrat în aceeași perioadă (returul vine a doua zi).", "Motivele sunt deduse din textul scris în Senior."],
    source: "Avizele cu minus din Senior, citite live.",
  },
  {
    id: "forecast-vanzari", name: "Forecast vânzări", theme: "vanzari", access: DEP("picking_vanzari"),
    question: "Ce cerere urmează?",
    shows: "Prognoza vânzărilor pe produse și zile.",
    howToRead: ["Compară cu capacitatea de producție înainte de a promite cantități."],
    source: "Istoricul comenzilor.",
  },
  {
    id: "ceo", name: "Panou CEO", theme: "conducere", access: { adminOnly: true },
    question: "Cum merge financiar firma?",
    shows: "Profit și pierdere, venituri, cheltuieli, date comerciale și rapoartele salvate.",
    howToRead: ["Cifrele contabile sunt pe luni întregi.", "„Date comerciale” = valorile documentelor, nu venit contabil net."],
    source: "Jurnalul contabil Senior, citit live.",
  },
  {
    id: "analytics-stoc", name: "Tendințe de consum", theme: "conducere", access: DEP("administrativ"),
    question: "Cum evoluează consumul și ce produse îl domină?",
    shows: "Consumul pe 30 de zile, top 10 produse și activitatea zilnică a stocului.",
    howToRead: ["E o privire de tendință, nu cifre exacte pe lot."],
    source: "Mișcările de stoc din aplicație.",
  },
];

export interface AccessContext {
  isAdmin: boolean;
  hasDepartment: (d: DepartmentRole) => boolean;
  evidentaAndrada: boolean;
}

export function canOpen(access: ReportAccess, ctx: AccessContext): boolean {
  if (ctx.isAdmin) return true;
  if (access.adminOnly) return false;
  if (access.special === "evidenta_andrada") return ctx.evidentaAndrada;
  return (access.departments ?? []).some((d) => ctx.hasDepartment(d));
}

export function matchesSearch(r: ReportEntry, q: string): boolean {
  return searchScore([r.name, r.question, r.shows, ...r.howToRead, r.source, ...(r.tags ?? [])], q) > 0;
}
