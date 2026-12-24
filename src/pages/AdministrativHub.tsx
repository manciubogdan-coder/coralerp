import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Users,
  FileClock,
  Clock,
  Database,
  Eye,
  LineChart,
  Box,
  Truck,
  RotateCcw,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import BackToHubButton from '@/components/BackToHubButton';

interface Tile {
  label: string;
  desc: string;
  path: string;
  icon: LucideIcon;
}

const TILES: Tile[] = [
  { label: 'Cash flow', desc: 'Ce intră și ce iese din bani pe săptămâni, la Coral și LRD: facturi din Senior, plăți fixe, solduri în bănci.', path: '/administrativ/cash-flow', icon: Wallet },
  { label: 'Situație live', desc: 'Comenzi deschise, facturi de încasat și de plătit, stoc pe loturi și livrări rămase — fără analiză AI.', path: '/administrativ/situatie-live', icon: LineChart },
  { label: 'CEO AI', desc: 'Briefing, alerte, îndrumări pentru oameni, cine a făcut ce și drepturile de chat/rapoarte.', path: '/administrativ/ceo-ai', icon: Eye },
  { label: 'Retururi clienți', desc: 'Ce marfă se întoarce, de la cine, ce produse și de ce — pe perioada aleasă, din avizele Senior.', path: '/administrativ/retururi', icon: RotateCcw },
  { label: 'Radar achiziții', desc: 'Tirurile din Italia și comenzile de ambalaje/etichete: comandat vs necesar, termene și întârzieri.', path: '/administrativ/radar-achizitii', icon: Truck },
  { label: 'Viziune', desc: 'Toată compania ca o lume 3D: clic pe o clădire și intri în departament.', path: '/administrativ/viziune', icon: Box },
  { label: 'Panou CEO', desc: 'Profit, venituri, cheltuieli dintr-o privire + rapoarte proprii cu drag and drop sau cu asistentul.', path: '/administrativ/panou-ceo', icon: LineChart },
  { label: 'Argus', desc: 'Ochiul CEO-ului: vede tot ce mișcă în firmă, analizează, raportează și îți răspunde.', path: '/administrativ/argus', icon: Eye },
  { label: 'Utilizatori', desc: 'Aprobare conturi și roluri pe departamente.', path: '/administrativ/users', icon: Users },
  { label: 'Audit Operații', desc: 'Istoric acțiuni utilizatori.', path: '/administrativ/audit', icon: FileClock },
  { label: 'Activitate utilizatori', desc: 'Timp petrecut în aplicație, pe hub-uri și taburi.', path: '/administrativ/activitate', icon: Clock },
  { label: 'Oglindire Senior ERP', desc: 'Starea copierii bazei de date din Senior ERP: progres, rânduri, erori.', path: '/administrativ/erp-oglindire', icon: Database },
];

const AdministrativHub: React.FC = () => {
  const navigate = useNavigate();
  return (
    <div className="container mx-auto px-2 md:px-6 py-3 md:py-6 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Administrativ</h1>
          <p className="text-muted-foreground">Gestionare utilizatori, audit și nomenclatoare.</p>
        </div>
        <BackToHubButton />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {TILES.map((t) => {
          const Icon = t.icon;
          return (
            <Card
              key={t.path}
              onClick={() => navigate(t.path)}
              className="cursor-pointer hover:border-primary transition-colors"
            >
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-md bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <CardTitle className="text-base">{t.label}</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <CardDescription>{t.desc}</CardDescription>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
};

export default AdministrativHub;
