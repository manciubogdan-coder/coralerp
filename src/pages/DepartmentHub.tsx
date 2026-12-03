import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useCollaborationAlerts } from '@/contexts/CollaborationAlertsContext';
import { useEvidentaAndradaAccess } from '@/hooks/use-evidenta-andrada-access';
import { useTractionTrackerAccess } from '@/hooks/use-traction-tracker-access';
import { DEPARTMENTS } from '@/lib/departments';
import { ArrowUpRight, ArrowRight, Search, X, ShieldAlert, MessageSquare, ListTodo, Bell, ClipboardList, Target, BarChart3, Box, Sparkles, type LucideIcon } from 'lucide-react';
import argusLogo from '@/assets/argus-logo.png';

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

const DepartmentHub: React.FC = () => {
  const navigate = useNavigate();
  const { hasDepartment, profile, isAdmin } = useAuth();
  const { chatUnread, taskUnread } = useCollaborationAlerts();
  const { allowed: canSeeEvidenta } = useEvidentaAndradaAccess();
  const { allowed: canSeeTraction } = useTractionTrackerAccess();
  const [query, setQuery] = useState('');
  // Keep the existing permission sources: this is a presentation-only redesign.
  const tiles: HomeTile[] = DEPARTMENTS.filter(d => hasDepartment(d.id)).map(d => ({
    label: d.label, rootPath: d.rootPath, icon: d.icon, subtitle: SUBTITLES[d.rootPath] ?? d.short,
  }));
  if (canSeeEvidenta) tiles.push({ label: 'Evidență Andrada', rootPath: '/evidenta-andrada', icon: ClipboardList, subtitle: 'Loturi · Rebut · Cântar' });
  if (canSeeTraction) tiles.push({ label: 'Traction Tracker', rootPath: '/traction-tracker', icon: Target, subtitle: 'Obiective · Acțiuni' });
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('ro-RO');
  const matches = (tile: HomeTile) => normalize(`${tile.label} ${tile.subtitle}`).includes(normalize(query.trim()));
  const groups = GROUPS.map(group => ({ ...group, tiles: tiles.filter(tile => group.paths.includes(tile.rootPath) && matches(tile)) })).filter(group => group.tiles.length > 0);
  const collaboration = [
    { label: 'Rapoarte', subtitle: 'Analiză & rezultate', rootPath: '/rapoarte', icon: BarChart3, count: 0 },
    { label: 'Chat', subtitle: 'Conversații de echipă', rootPath: '/chat', icon: MessageSquare, count: chatUnread },
    { label: 'Taskuri', subtitle: 'Activități & termene', rootPath: '/taskuri', icon: ListTodo, count: taskUnread },
    ...(isAdmin ? [{ label: 'Reguli notificări', subtitle: 'Evenimente & destinatari', rootPath: '/administrativ/notificari-reguli', icon: Bell, count: 0 }] : []),
  ].filter(matches);
  const canSeeManagement = hasDepartment('administrativ');
  const date = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Bucharest' }).format(new Date());
  const noResults = groups.length === 0 && collaboration.length === 0;

  return (
    <div className="command-home">
      <div className="command-inner">
        <header className="command-heading">
          <div>
            <div className="command-eyebrow"><span className="command-mark" /> SPAȚIUL TĂU DE LUCRU</div>
            <h1>Coral ERP<span className="command-title-dot">.</span></h1>
            <p className="command-greeting">Bun venit{profile?.name ? `, ${profile.name}` : ''}<span className="hidden sm:inline"> — {date}</span></p>
          </div>
          <div className="command-search">
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <input aria-label="Caută un modul" placeholder="Caută un modul…" value={query} onChange={e => setQuery(e.target.value)} />
            {query && <Button variant="ghost" size="icon-xs" onClick={() => setQuery('')} aria-label="Șterge căutarea"><X /></Button>}
          </div>
        </header>

        {canSeeManagement && !query.trim() && (
          <section className="command-feature-row" aria-label="Viziune și Argus">
            <div className="command-feature-main">
              <div className="command-feature-icon"><Box className="h-6 w-6" /></div>
              <div className="min-w-0"><span className="command-eyebrow">PERSPECTIVA DE ANSAMBLU</span><h2>Fabrica, într-o altă dimensiune.</h2></div>
              <Button variant="outline" className="command-launch" onClick={() => navigate('/administrativ/viziune')}>Viziune 3D <ArrowUpRight /></Button>
            </div>
            <Button variant="ghost" className="command-argus" onClick={() => navigate('/administrativ/argus')}>
              <img src={argusLogo} alt="" className="h-10 w-10 rounded-md object-contain" />
              <span className="text-left"><span className="block text-base font-semibold">Argus</span><span className="command-muted text-xs">Inteligență de business</span></span>
              <ArrowUpRight className="ml-auto" />
            </Button>
          </section>
        )}

        <section aria-label="Departamente" className="command-workspace">
          <div className="command-section-heading"><h2>Departamentele tale</h2><span>{tiles.length.toString().padStart(2, '0')} module</span></div>
          {tiles.length === 0 && !query && <div className="command-empty"><ShieldAlert className="h-6 w-6" /><p>Nu ai încă acces la niciun departament. Un administrator îți poate atribui accesul.</p></div>}
          <div className={`command-groups ${groups.length <= 2 ? 'command-groups-compact' : ''}`}>
            {groups.map((group, index) => (
              <section key={group.tone} className={`command-group command-tone-${group.tone}`}>
                <div className="command-group-heading">
                  <span className="command-group-number">{(index + 1).toString().padStart(2, '0')}</span>
                  <div><h3>{group.title}</h3><p>{group.caption}</p></div>
                  <ArrowRight className="ml-auto h-4 w-4 command-muted" aria-hidden="true" />
                </div>
                <div className="space-y-2.5">
                  {group.tiles.map(tile => {
                    const Icon = tile.icon;
                    return <Button key={tile.rootPath} variant="ghost" className="command-tile group" onClick={() => navigate(tile.rootPath)}>
                      <span className="command-tile-icon"><Icon className="h-5 w-5" /></span>
                      <span className="min-w-0 flex-1 text-left"><span className="command-tile-title">{tile.label}</span><span className="command-tile-subtitle">{tile.subtitle}</span></span>
                      <ArrowUpRight className="command-tile-arrow" />
                    </Button>;
                  })}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="command-collaboration" aria-label="Colaborare și rapoarte">
          <div className="command-section-heading"><h2>În legătură cu echipa</h2><Sparkles className="h-4 w-4 command-muted" aria-hidden="true" /></div>
          <div className="command-collab-grid">
            {collaboration.map(tile => {
              const Icon = tile.icon;
              return <Button key={tile.rootPath} variant="ghost" className="command-collab-tile" onClick={() => navigate(tile.rootPath)}>
                <Icon className="h-5 w-5 shrink-0" />
                <span className="min-w-0 text-left"><span className="block font-semibold">{tile.label}</span><span className="command-muted block text-xs mt-1">{tile.subtitle}</span></span>
                {tile.count > 0 ? <span className="command-unread ml-auto">{tile.count > 99 ? '99+' : tile.count}</span> : <ArrowUpRight className="ml-auto command-muted" />}
              </Button>;
            })}
          </div>
        </section>
        {noResults && query && <div className="command-empty"><Search className="h-5 w-5" /><p>Niciun modul găsit pentru „{query}”.</p><Button variant="ghost" onClick={() => setQuery('')}>Resetează</Button></div>}
        <footer className="command-footer"><span>CORAL <span className="command-muted">/</span> ERP</span><span>Oameni. Procese. Perspective.</span></footer>
      </div>
    </div>
  );
};
export default DepartmentHub;
