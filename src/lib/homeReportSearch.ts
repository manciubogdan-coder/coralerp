import { REPORTS, canOpen, type AccessContext, type ReportAccess } from './reportsCatalog';
import { searchScore } from './reportSearch';

export interface SearchableReport {
  id: string;
  name: string;
  path: string;
  question: string;
  shows: string;
  details: string[];
  access: ReportAccess;
}

// Keep report meanings and access in the same catalogue used by the report centre.
export const HOME_REPORTS: SearchableReport[] = [
  ...REPORTS.map(r => ({
    id: r.id, name: r.name, path: r.path ?? `/rapoarte?raport=${encodeURIComponent(r.id)}`,
    question: r.question, shows: r.shows, details: [...r.howToRead, r.source, ...(r.tags ?? [])], access: r.access,
  })),
  {
    id: 'cash-flow', name: 'Cash flow', path: '/administrativ/cash-flow', access: { adminOnly: true },
    question: 'Ce bani intră și ce bani ies pe săptămâni?',
    shows: 'Facturi clienți de încasat și facturi furnizori de plătit, plăți fixe, plan de plăți și solduri în bănci pentru Coral și LRD.',
    details: ['Scadențe, datorii, conturi bancare, extrase, lichiditate, IBAN.'],
  },
  {
    id: 'radar-achizitii', name: 'Radar achiziții', path: '/achizitii/radar', access: { departments: ['achizitii'] },
    question: 'Când trebuie comandată marfa și ce vine cu camionul?',
    shows: 'Camioane, paleți, necesar și cantități comandate, termene și întârzieri pentru materii prime, ambalaje și etichete.',
    details: ['Aprovizionare, furnizori, sosiri, transport.'],
  },
];

export function findHomeReports(query: string, ctx: AccessContext) {
  if (!query.trim()) return [];
  return HOME_REPORTS.filter(r => canOpen(r.access, ctx))
    .map(report => ({ ...report, score: searchScore([report.name, report.question, report.shows, ...report.details], query) }))
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'ro'));
}