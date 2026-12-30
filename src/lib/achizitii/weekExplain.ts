// Plain-language breakdown of every figure in „Verificare comenzi”: what it is made of and why it looks that way.
// Pure rules (no React); built only from the forecast row and its week review, never from a second read.
import { addDays } from './truckRadar';
import type { ReviewDay, WeekReview } from './weekReview';

export type CellKind = 'opening' | 'ordered' | 'received' | 'estimated' | 'order-demand' | 'actual' | 'closing'
  | 't-suggested' | 't-ordered' | 't-received' | 't-estimated' | 't-order-demand' | 't-actual' | 't-diff';
export interface ExplainLine { label: string; value: string; strong?: boolean; tone?: 'bad' | 'warn' }
export interface Explanation { title: string; lines: ExplainLine[]; notes: string[]; /** Day whose documents can be opened. */ day?: string }
interface ExplainRow { name: string; unit: string; actualConsumption?: Record<string, number>;
  orderLines?: { day: string; supplier: string; qty: number; orderDate: string | null }[];
  plannedSources?: { day: string; source: string; detail: string; quantity: number }[] }

const num = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString('ro-RO', { maximumFractionDigits: 1 });
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}`;
const dl = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('ro-RO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const short = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

export function explainCell(row: ExplainRow, review: WeekReview, kind: CellKind, day?: string): Explanation {
  const u = row.unit, q = (n: number | null | undefined) => n == null ? '—' : `${num(n)} ${u}`;
  const t = review.totals, closed = review.days.filter((d) => d.state === 'trecut');
  const partial = t.closedDays < 7 ? [`Săptămâna nu s-a încheiat: totalul adună doar cele ${t.closedDays} zile deja trecute.`] : [];
  const d = (day ? review.days.find((x) => x.day === day) : undefined) as ReviewDay;
  const title = (what: string) => `${what} — ${row.name}${d ? `, ${dl(d.day)}` : ', total săptămână'}`;
  const notYet = d && d.state === 'viitor' ? ['Ziua încă nu a trecut, deci nu există date reale pentru ea.'] : [];

  switch (kind) {
    case 'opening': return { title: title('Stoc de început'), day: d.day,
      lines: [{ label: 'Stoc în dimineața zilei', value: q(d.opening), strong: true }],
      notes: [d.opening == null ? 'Stocul acestei dimineți nu a fost păstrat, de aceea apare „—”.'
        : 'Este stocul real salvat automat de aplicație dimineața (în jurul orei 05:00), înainte de recepțiile și bonurile zilei. Nu este o cifră calculată din proiecție.',
        'Este aceeași cifră cu „Stoc final” al zilei dinainte.'] };
    case 'ordered': {
      const orders = (row.orderLines || []).filter((o) => o.day === d.day);
      const lines: ExplainLine[] = orders.map((o) => ({ label: `${o.supplier}${o.orderDate ? ` · comandat ${short(o.orderDate)}` : ''}`, value: q(o.qty) }));
      lines.push({ label: 'Total comandat pentru această zi', value: q(d.ordered), strong: true });
      if (d.launched != null) lines.push({ label: 'La lansare aplicația sugera', value: d.suggested == null ? 'nimic (adăugat de tine)' : q(d.suggested) },
        { label: 'La lansare ai comandat', value: q(d.launched) });
      if (d.state === 'trecut') lines.push({ label: 'Recepționat în această zi', value: q(d.received) },
        { label: 'Recepționat − comandat', value: `${signed((d.received || 0) - d.ordered)} ${u}`, tone: (d.received || 0) < d.ordered - 0.5 ? 'bad' : undefined });
      return { title: title('Comandat'), lines, notes: [
        orders.length ? 'Sunt comenzile către furnizori cu livrare în această zi, așa cum arată acum în Istoric comenzi. O comandă modificată ulterior apare cu cantitatea nouă.'
          : 'Nu există nicio comandă către furnizori cu livrare în această zi.',
        ...(d.launched == null && orders.length ? ['Pentru aceste comenzi nu s-a reținut sugestia din ziua lansării (au fost lansate înainte ca aplicația să o păstreze).'] : [])] };
    }
    case 'received': return { title: title('Recepționat'), day: d.day,
      lines: [{ label: 'Intrat pe recepții în această zi', value: q(d.received), strong: true }, { label: 'Comandat pentru această zi', value: q(d.ordered) },
        ...(d.received != null ? [{ label: 'Recepționat − comandat', value: `${signed(d.received - d.ordered)} ${u}`, tone: d.received < d.ordered - 0.5 ? 'bad' as const : undefined }] : [])],
      notes: [...notYet, 'Este cantitatea intrată efectiv pe recepțiile din ziua aceea, indiferent pentru ce zi fusese comandată.',
        'Marfa comandată pentru o zi și sosită în alta apare în ziua sosirii: o zi poate ieși pe minus și alta pe plus. Totalul săptămânii le împacă.'] };
    case 'estimated': {
      const refs = [4, 3, 2, 1].map((k) => addDays(d.day, -7 * k));
      return { title: title('Consum estimat'),
        lines: [...refs.map((r) => ({ label: `Consum real ${dl(r)}`, value: q(row.actualConsumption?.[r] || 0) })),
          { label: 'Media celor 4 zile = estimarea', value: q(d.estimated), strong: true }],
        notes: ['Este ce arăta proiecția în prima dimineață a perioadei pentru această zi: media consumului din aceeași zi a săptămânii, în cele 4 săptămâni dinainte.',
          'O zi fără consum intră în medie cu 0. Estimarea nu știe nimic din ce s-a aflat în timpul săptămânii (comenzi noi de la clienți, promoții, sărbători).'] };
    }
    case 'order-demand': {
      const sources = (row.plannedSources || []).filter((s) => s.day === d.day);
      return { title: title('Consum necesar din comenzi'), day: d.day,
        lines: [...sources.map((s) => ({ label: `${s.source} · ${s.detail}`, value: q(s.quantity) })),
          { label: 'Total necesar din comenzile zilei', value: q(d.orderDemand), strong: true }],
        notes: [d.state === 'viitor' ? 'Ziua este în viitor: cifra este necesarul planificat din comenzile existente acum.' : 'Cifra este necesarul comenzilor clienților din acea zi, nu cantitatea consumată efectiv.',
          'Se calculează din comenzile clienților × rețetele active, cu pierderea tehnologică (PT), după cantitatea comandată în Senior, nu după cea acceptată, și fără a reduce necesarul când stocul a fost insuficient.',
          'Avansul de producție intră doar pentru partea neacoperită de comenzile ferme, la fel ca în proiecție.',
          ...(sources.length ? [] : ['Nu există un necesar calculat din rețete pentru această zi. Produsele finite fără rețetă activă nu pot contribui la această cifră.'])] };
    }
    case 'actual': {
      const diff = (d.actual || 0) - d.estimated, other = d.outbound - (d.actual || 0) - d.destruction;
      return { title: title('Consum real'), day: d.day,
        lines: [{ label: 'Plecat spre producție și picking', value: q(d.actual), strong: true },
          { label: 'Plecat spre Distrugere (separat de consum)', value: q(d.destruction), tone: d.destruction > 0 ? 'bad' : undefined },
          ...(other > 0.5 ? [{ label: 'Alte ieșiri pe bonuri (nu sunt consum)', value: q(other) }] : []),
          { label: 'Retururi în depozit', value: q(d.returned) },
          { label: 'Estimat pentru această zi', value: q(d.estimated) },
          ...(d.actual != null ? [{ label: 'Real − estimat', value: `${signed(diff)} ${u}${d.estimated > 0 ? ` (${signed(Math.round(diff / d.estimated * 100))}%)` : ''}`, tone: diff > 0.5 ? 'bad' as const : diff < -0.5 ? 'warn' as const : undefined }] : [])],
        notes: [...notYet, ...(d.state === 'azi' ? ['Ziua este în curs: cifra este consumul înregistrat până acum.'] : []),
          'Consumul real = cantitățile scoase din depozit pe bonuri de transfer către producție și picking.',
          'Distrugerea și celelalte destinații scad stocul, dar nu intră în comparația consum real − estimat. Cantitățile pe bonuri sunt cele nete, după eventualele retururi.',
          'Pentru bonurile către Distrugere, apasă „Vezi recepțiile, bonurile și corecțiile zilei”.'] };
    }
    case 'closing': {
      const calc = d.opening == null ? null : d.opening + (d.received || 0) + d.returned - d.stockOutbound;
      return { title: title('Stoc final'), day: d.day,
        lines: [{ label: 'Stoc în dimineața zilei', value: q(d.opening) }, { label: '+ Recepționat', value: q(d.received) }, { label: '+ Retururi în depozit', value: q(d.returned) },
          { label: '− Ieșiri inițiale (înainte de retur)', value: q(d.stockOutbound) }, { label: '= Stoc calculat din documente', value: q(calc) },
          { label: 'Stoc real salvat în dimineața următoare', value: q(d.closing), strong: true },
          ...(d.unexplained != null ? [{ label: 'Diferență neexplicată de documente', value: `${signed(d.unexplained)} ${u}`, tone: Math.abs(d.unexplained) > 0.5 ? 'bad' as const : undefined }] : [])],
        notes: [...notYet, 'Cifra din tabel este stocul real din dimineața următoare, nu un calcul. Sub el pun ce ar fi trebuit să rămână după documentele zilei.',
          'Retururile sunt adăugate o singură dată: din jurnal luăm ieșirea inițială, înainte de reducerea bonului după retur.',
          '„Neexplicat” = diferența dintre cele două: corecții de stoc, inventar, bonuri operate cu altă dată sau după salvarea de dimineață. Nu dovedește singură o pierdere.'] };
    }
    case 't-suggested': {
      const n = t.need;
      const lines: ExplainLine[] = n ? [
        { label: `Consum estimat în cele ${t.closedDays} zile`, value: q(n.estimated) },
        { label: '+ Rezervă (consumul mediu pe zi din cele 7 zile dinaintea perioadei)', value: q(n.buffer) },
        { label: '− Stoc real la începutul perioadei', value: q(n.opening) },
        { label: '= Trebuia să sosească în săptămână', value: q(n.value), strong: true },
        { label: 'Comandat cu livrare în săptămână', value: q(t.ordered) },
        { label: 'Comandat − necesar', value: `${signed(t.ordered - n.value)} ${u}`, tone: t.ordered - n.value > 0.5 ? 'warn' : t.ordered - n.value < -0.5 ? 'bad' : undefined },
      ] : [];
      if (t.suggested != null) lines.push({ label: 'Sugerat reținut la lansarea comenzilor', value: q(t.suggested) });
      return { title: title('Sugerat'), lines, notes: [
        ...(n ? ['Este recalculat acum, doar din ce se știa în prima dimineață a perioadei: stocul real de atunci și consumul estimat. Nu folosește nimic aflat după.',
          n.value === 0 ? 'Stocul de la început acoperea deja consumul estimat și rezerva, deci nu era nevoie să sosească nimic.' : 'Dacă ai comandat mai mult decât atât, marfa în plus a rămas pe stoc; dacă ai comandat mai puțin, ai consumat din rezervă.',
          'Nu este cifra exactă de pe ecran din ziua în care ai comandat. Aceea se reține doar la comenzile lansate de când există această filă și apare separat, ca „la lansare”.']
          : [t.needWhy || 'Nu se poate recalcula pentru această săptămână.']),
        ...partial] };
    }
    case 't-ordered': case 't-received': return { title: title(kind === 't-ordered' ? 'Comandat' : 'Recepționat'),
      lines: [...closed.map((x) => ({ label: `${dl(x.day)} · comandat ${num(x.ordered)}`, value: `recepționat ${q(x.received)}` })),
        { label: 'Total comandat', value: q(t.ordered), strong: kind === 't-ordered' }, { label: 'Total recepționat', value: q(t.received), strong: kind === 't-received' },
        { label: 'Recepționat − comandat', value: `${signed(t.receiptDiff)} ${u}`, tone: t.receiptDiff < -0.5 ? 'bad' : t.receiptDiff > 0.5 ? 'warn' : undefined }],
      notes: ['„Comandat” adună comenzile cu livrare în zilele săptămânii; „Recepționat” adună ce a intrat efectiv în aceleași zile.',
        t.receiptDiff < -0.5 ? 'A intrat mai puțin decât s-a comandat: furnizorul a livrat mai puțin, marfa a sosit în altă săptămână sau recepția nu a fost încă operată.'
          : t.receiptDiff > 0.5 ? 'A intrat mai mult decât s-a comandat: marfă comandată pentru altă săptămână, marfă fără comandă în aplicație sau livrare peste comandă.'
          : 'Ce a intrat corespunde cu ce s-a comandat.', ...partial] };
    case 't-order-demand': return { title: title('Consum necesar din comenzi'),
      lines: [...closed.map((x) => ({ label: dl(x.day), value: q(x.orderDemand) })),
        { label: 'Total necesar din comenzile clienților', value: q(t.orderDemand), strong: true },
        { label: 'Total consum real', value: q(t.actual) },
        { label: 'Consum real − necesar din comenzi', value: `${signed(t.actual - t.orderDemand)} ${u}`, tone: t.actual < t.orderDemand - 0.5 ? 'warn' : t.actual > t.orderDemand + 0.5 ? 'bad' : undefined }],
      notes: ['Necesarul vine din comenzile clienților × rețetele active, cu PT, indiferent de stocul disponibil. Consumul real arată ce a ieșit efectiv din depozit.',
        'Baza este cantitatea comandată în Senior („Cantitate”), nu cea acceptată: așa se vede și ce a cerut clientul peste ce s-a putut produce.',
        'Dacă realul este sub necesar, comenzile puteau cere mai mult decât s-a consumat; verifică stocul și documentele zilei înainte de a trage o concluzie.', ...partial] };
    default: return { title: title(kind === 't-estimated' ? 'Consum estimat' : kind === 't-actual' ? 'Consum real' : 'Real − estimat'),
      lines: [...closed.map((x) => ({ label: `${dl(x.day)} · estimat ${num(x.estimated)} · real ${num(x.actual)}`, value: `${signed((x.actual || 0) - x.estimated)} ${u}` })),
        { label: 'Total estimat', value: q(t.estimated), strong: kind === 't-estimated' }, { label: 'Total real', value: q(t.actual), strong: kind === 't-actual' },
        ...closed.filter((x) => x.destruction > 0).map((x) => ({ label: `${dl(x.day)} · Distrugere`, value: q(x.destruction) })),
        { label: 'Total plecat spre Distrugere (separat de consum)', value: q(t.destruction), tone: t.destruction > 0 ? 'bad' as const : undefined },
        { label: 'Alte ieșiri pe bonuri (nu sunt consum)', value: q(t.otherOutbound) },
        { label: 'Total retururi în depozit', value: q(t.returned) },
        { label: 'Real − estimat', value: `${signed(t.consumptionDiff)} ${u}${t.consumptionPct != null ? ` (${signed(Math.round(t.consumptionPct))}%)` : ''}`, strong: kind === 't-diff',
          tone: t.consumptionDiff > 0.5 ? 'bad' : t.consumptionDiff < -0.5 ? 'warn' : undefined }],
      notes: ['Estimatul fiecărei zile = media aceleiași zile a săptămânii din cele 4 săptămâni dinainte. Realul = ce a plecat spre producție și picking.',
        'Distrugerea este afișată separat și scade stocul, fără să intre în consum real − estimat. Pentru bonuri, deschide explicația consumului real din ziua respectivă și apoi documentele zilei.',
        t.consumptionDiff > 0.5 ? 'S-a consumat mai mult decât se estima: stocul a scăzut mai repede, iar comenzile făcute după estimare au fost prea mici.'
          : t.consumptionDiff < -0.5 ? 'S-a consumat mai puțin decât se estima: din marfa comandată după estimare a rămas mai mult pe stoc.'
          : 'Consumul a fost cel estimat.', ...partial] };
  }
}
