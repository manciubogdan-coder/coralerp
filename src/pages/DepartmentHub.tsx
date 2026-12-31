import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useCollaborationAlerts } from '@/contexts/CollaborationAlertsContext';
import { useEvidentaAndradaAccess } from '@/hooks/use-evidenta-andrada-access';
import { useTractionTrackerAccess } from '@/hooks/use-traction-tracker-access';
import { DEPARTMENTS } from '@/lib/departments';
import { ArrowUpRight, Search, X, ShieldAlert, MessageSquare, ListTodo, Bell, ClipboardList, Target, BarChart3, Sparkles, type LucideIcon } from 'lucide-react';
import argusLogo from '@/assets/argus-logo.png';
import { findHomeReports } from '@/lib/homeReportSearch';
import { searchScore } from '@/lib/reportSearch';

interface HomeTile { label: string; rootPath: string; icon: LucideIcon; subtitle: string; }

const GROUPS = [
  { title: 'Aprovizionare', caption: 'Intrări & stocuri', tone: 'supply', paths: ['/achizitii', '/depozit-mp', '/depozit-ambalaje', '/etichete'] },
  { title: 'Fabrică', caption: 'Producție & echipamente', tone: 'factory', paths: ['/productie', '/operator', '/mentenanta', '/evidenta-andrada'] },
  { title: 'Livrare & calitate', caption: 'Clienți & trasabilitate', tone: 'delivery', paths: ['/picking', '/vanzari', '/calitate', '/evidenta-documente'] },
  { title: 'Management', caption: 'Coordonare & obiective', tone: 'management', paths: ['/administrativ', '/traction-tracker'] },
];

const SUBTITLES: Record<string, string> = {
  '/achizitii': 'Comenzi · Planificare', '/depozit-mp': 'Stoc · Recepții · Transferuri',
  '/depozit-ambalaje': 'Stoc · Consum', '/etichete': 'Stoc · Loturi', '/productie': 'Planificare · Producție',
  '/operator': 'Comenzi · Linii', '/mentenanta': 'Utilaje · Intervenții', '/picking': 'Pregătire · Expediții',
  '/vanzari': 'Clienți · Comenzi', '/calitate': 'Recepții · Calitate', '/administrativ': 'Configurări · Utilizatori',
  '/evidenta-documente': 'Documente · Furnizori',
};

const LANES = [
  { top: '28%', delay: '0s', duration: '6.5s' },
  { top: '52%', delay: '2.1s', duration: '7.4s' },
  { top: '76%', delay: '3.6s', duration: '5.8s' },
];

// Decorative hall silhouette drawn on the hero's floor band — no live data.
const HALL_BLOCKS = [
  { id: 'a', left: '10%', top: '30%', width: '11%', height: '16%' },
  { id: 'b', left: '24%', top: '36%', width: '13%', height: '19%', tone: 'hot' },
  { id: 'c', left: '39%', top: '42%', width: '9%', height: '22%' },
  { id: 'd', left: '50%', top: '48%', width: '14%', height: '26%', tone: 'cool' },
  { id: 'e', left: '63%', top: '55%', width: '11%', height: '29%' },
  { id: 'f', left: '75%', top: '62%', width: '14%', height: '34%', tone: 'hot' },
];

const DepartmentHub: React.FC = () => {
  const navigate = useNavigate();
  const { hasDepartment, profile, isAdmin } = useAuth();
  const { chatUnread, taskUnread } = useCollaborationAlerts();
  const { allowed: canSeeEvidenta } = useEvidentaAndradaAccess();
  const { allowed: canSeeTraction } = useTractionTrackerAccess();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const setQuery = (value: string) => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (value) next.set('q', value); else next.delete('q');
    return next;
  }, { replace: true });
  const [clock, setClock] = useState(() => new Date());
  const searchRef = useRef<HTMLInputElement>(null);

  // Keep the existing permission sources: this is a presentation-only redesign.
  const tiles: HomeTile[] = DEPARTMENTS.filter(d => hasDepartment(d.id)).map(d => ({
    label: d.label, rootPath: d.rootPath, icon: d.icon, subtitle: SUBTITLES[d.rootPath] ?? d.short,
  }));
  if (canSeeEvidenta) tiles.push({ label: 'Evidență Andrada', rootPath: '/evidenta-andrada', icon: ClipboardList, subtitle: 'Loturi · Rebut · Cântar' });
  if (canSeeTraction) tiles.push({ label: 'Traction Tracker', rootPath: '/traction-tracker', icon: Target, subtitle: 'Obiective · Acțiuni' });

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // "/" focuses the search box, Esc clears it — a presentation-only shortcut.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (event.key === '/' && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === 'Escape' && document.activeElement === searchRef.current) {
        setQuery('');
        searchRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const matches = (tile: HomeTile) => searchScore([tile.label, tile.subtitle], query) > 0;
  const reportResults = findHomeReports(query, { isAdmin, hasDepartment, evidentaAndrada: canSeeEvidenta });
  const groups = GROUPS
    .map(group => ({ ...group, tiles: tiles.filter(tile => group.paths.includes(tile.rootPath) && matches(tile)) }))
    .filter(group => group.tiles.length > 0);

  const collaboration = [
    { label: 'Rapoarte', subtitle: 'Analiză & rezultate', rootPath: '/rapoarte', icon: BarChart3, count: 0 },
    { label: 'Chat', subtitle: 'Conversații de echipă', rootPath: '/chat', icon: MessageSquare, count: chatUnread },
    { label: 'Taskuri', subtitle: 'Activități & termene', rootPath: '/taskuri', icon: ListTodo, count: taskUnread },
    ...(isAdmin ? [{ label: 'Reguli notificări', subtitle: 'Evenimente & destinatari', rootPath: '/administrativ/notificari-reguli', icon: Bell, count: 0 }] : []),
  ].filter(matches);

  const canSeeManagement = hasDepartment('administrativ');
  const dayLabel = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Bucharest' }).format(clock);
  const timeLabel = new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Europe/Bucharest' }).format(clock);
  const noResults = groups.length === 0 && collaboration.length === 0 && reportResults.length === 0;

  const trackPointer = (event: React.MouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };

  return (
    <div className="command-home">
      <div className="command-atmosphere" aria-hidden="true">
        <span className="command-grid" />
        <span className="command-grid-floor" />
        <span className="command-scan" />
      </div>

      <div className="command-inner">
        <header className="command-heading command-reveal">
          <div className="min-w-0">
            <div className="command-eyebrow"><span className="command-mark" /> Spațiul tău de lucru</div>
            <h1>Coral ERP<span className="command-title-dot">.</span></h1>
            <p className="command-greeting">Bun venit{profile?.name ? `, ${profile.name}` : ''}</p>
            <div className="command-live">
              <span className="command-live-dot" aria-hidden="true" />
              <span>{dayLabel}</span>
              <span className="command-muted">·</span>
              <span>{timeLabel}</span>
            </div>
          </div>
          <div className="command-search">
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <input
              ref={searchRef}
              aria-label="Caută rapoarte sau module"
              placeholder="Ce vrei să afli? Caută rapoarte…"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            {query
              ? <Button variant="ghost" size="icon-xs" onClick={() => setQuery('')} aria-label="Șterge căutarea"><X /></Button>
              : <kbd className="command-kbd">/</kbd>}
          </div>
        </header>

        {query.trim() && (
          <section aria-label="Rapoarte găsite" className="mb-6 space-y-3">
            <div className="command-section-heading">
              <h2>În ce rapoarte găsești informația</h2>
              <span role="status">{reportResults.length} rapoarte găsite</span>
            </div>
            <p className="text-sm text-muted-foreground">Caută după ce vrei să afli, de exemplu „cât am de plătit”, „pierderi pe furnizori” sau „cine lucrează sub normă”. Rezultatele explică rapoartele, nu caută valori în documente.</p>
            <div className="grid gap-3 md:grid-cols-2">
              {reportResults.map(report => (
                <Link key={report.id} to={report.path} className="rounded-xl border border-border bg-card p-4 text-card-foreground transition-colors hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold">{report.name}</h3>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-sm font-medium text-primary">{report.question}</p>
                  <p className="mt-2 text-sm text-muted-foreground">{report.shows}</p>
                  <span className="mt-3 block text-xs font-medium">Deschide raportul</span>
                </Link>
              ))}
            </div>
            {reportResults.length === 0 && <p className="text-sm text-muted-foreground">Niciun raport disponibil nu corespunde acestei căutări. Încearcă „stoc”, „consum”, „facturi” sau „retururi”.</p>}
          </section>
        )}

        {canSeeManagement && !query.trim() && (
          <section className="command-hero command-reveal" aria-label="Viziune și Argus" style={{ animationDelay: '70ms' }}>
            <div className="command-hero-stage">
              <span className="command-hero-halo" aria-hidden="true" />
              <span className="command-hero-scale" aria-hidden="true">
                <span className="command-hero-scale-title">Adâncime</span>
                {['0 m', '25 m', '50 m', '75 m'].map(v => <span key={v} className="command-hero-tick"><em>{v}</em><i /></span>)}
              </span>
              <div className="command-hero-copy">
                <div className="command-eyebrow"><span className="command-mark" /> Perspectiva de ansamblu</div>
                <h2>Fabrica, într-o altă dimensiune.</h2>
                <p>Linii, comenzi, normele și depozite — totul se mișcă exact ca în hală, în timp real.</p>
              </div>
              <div className="command-hero-actions">
                <Button variant="outline" className="command-launch" onClick={() => navigate('/administrativ/viziune')}>
                  Intră în fabrică <ArrowUpRight className="ml-1 h-4 w-4" />
                </Button>
                <span className="command-hero-note">3D · TIMP REAL</span>
              </div>
              <div className="command-hero-floorband" aria-hidden="true">
                <span className="command-hero-plane">
                  <span className="command-hero-floor" />
                  {HALL_BLOCKS.map(block => (
                    <span key={block.id} className={`command-hero-block${block.tone ? ` is-${block.tone}` : ''}`} style={{ left: block.left, top: block.top, width: block.width, height: block.height }} />
                  ))}
                </span>
                {LANES.map(lane => (
                  <span key={lane.top} className="command-hero-lane" style={{ top: lane.top, animationDelay: lane.delay, animationDuration: lane.duration }} />
                ))}
              </div>
            </div>
            <Button variant="ghost" className="command-hero-argus" onClick={() => navigate('/administrativ/argus')}>
              <span className="flex items-center gap-3">
                <img src={argusLogo} alt="" className="object-contain" />
                <span className="command-argus-title">Argus</span>
              </span>
              <span className="command-muted">Inteligență de business — întrebi, el caută prin fabrică și prin Senior.</span>
              <span className="command-argus-chips" aria-hidden="true">
                {['Senior', 'Stoc', 'Costuri', 'Istoric'].map(chip => <em key={chip}>{chip}</em>)}
              </span>
              <span className="command-argus-foot">
                <span className="command-argus-wave" aria-hidden="true">
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => <i key={i} style={{ animationDelay: `${i * 0.12}s` }} />)}
                </span>
                <span>PREGĂTIT</span>
              </span>
              <ArrowUpRight className="absolute right-5 top-5 h-4 w-4 command-muted" aria-hidden="true" />
            </Button>
          </section>
        )}

        <section aria-label="Departamente" className="command-workspace command-reveal" style={{ animationDelay: '140ms' }}>
          <div className="command-section-heading">
            <h2>Departamentele tale</h2>
            <span>{tiles.length.toString().padStart(2, '0')} module</span>
          </div>
          {tiles.length === 0 && !query && (
            <div className="command-empty">
              <ShieldAlert className="h-6 w-6" />
              <p>Nu ai încă acces la niciun departament. Un administrator îți poate atribui accesul.</p>
            </div>
          )}
          <div className={`command-groups ${groups.length <= 2 ? 'command-groups-compact' : ''}`}>
            {groups.map((group, index) => (
              <section key={group.tone} className={`command-group command-tone-${group.tone}`}>
                <div className="command-group-heading">
                  <span className="command-group-number">{(index + 1).toString().padStart(2, '0')}</span>
                  <div className="min-w-0"><h3>{group.title}</h3><p>{group.caption}</p></div>
                  <span className="command-group-count">{group.tiles.length}</span>
                </div>
                <div className="space-y-2.5">
                  {group.tiles.map(tile => {
                    const Icon = tile.icon;
                    return (
                      <Button
                        key={tile.rootPath}
                        variant="ghost"
                        className="command-tile group"
                        onMouseMove={trackPointer}
                        onClick={() => navigate(tile.rootPath)}
                      >
                        <span className="command-tile-icon"><Icon className="h-5 w-5" /></span>
                        <span className="min-w-0 flex-1 text-left">
                          <span className="command-tile-title">{tile.label}</span>
                          <span className="command-tile-subtitle">{tile.subtitle}</span>
                        </span>
                        <ArrowUpRight className="command-tile-arrow" />
                      </Button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="command-collaboration command-reveal" aria-label="Colaborare și rapoarte" style={{ animationDelay: '210ms' }}>
          <div className="command-section-heading">
            <h2>În legătură cu echipa</h2>
            <Sparkles className="h-4 w-4 command-muted" aria-hidden="true" />
          </div>
          <div className="command-collab-grid">
            {collaboration.map(tile => {
              const Icon = tile.icon;
              return (
                <Button key={tile.rootPath} variant="ghost" className="command-collab-tile" onMouseMove={trackPointer} onClick={() => navigate(tile.rootPath)}>
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className="min-w-0 text-left">
                    <span className="block font-semibold">{tile.label}</span>
                    <span className="command-muted block text-xs mt-1">{tile.subtitle}</span>
                  </span>
                  {tile.count > 0
                    ? <span className="command-unread ml-auto">{tile.count > 99 ? '99+' : tile.count}</span>
                    : <ArrowUpRight className="ml-auto command-muted" />}
                </Button>
              );
            })}
          </div>
        </section>

        {noResults && query && (
          <div className="command-empty">
            <Search className="h-5 w-5" />
            <p>Niciun raport sau modul găsit pentru „{query}”.</p>
            <Button variant="ghost" onClick={() => setQuery('')}>Resetează</Button>
          </div>
        )}

        <footer className="command-footer">
          <span>CORAL <span className="command-muted">/</span> ERP</span>
          <span>Oameni. Procese. Perspective.</span>
        </footer>
      </div>
    </div>
  );
};

export default DepartmentHub;
