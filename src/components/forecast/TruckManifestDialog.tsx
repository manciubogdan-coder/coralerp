import { useEffect, useMemo, useState } from 'react';
import { Download, Truck } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useTruckOrigins } from '@/hooks/useTruckOrigins';
import { useTruckLoads } from '@/hooks/useTruckLoads';
import { groupManifest, type ManifestLine } from '@/lib/achizitii/truckOrigins';
import { manifestWithTrucks, planKey } from '@/lib/achizitii/truckLoads';
import PdfLanguageMenu from './PdfLanguageMenu';
import TruckOriginSettings from './TruckOriginSettings';
import TruckLoadBoard from './TruckLoadBoard';
import { prepareTruckManifestPdf } from '@/lib/achizitii/truckManifestPdf';
import { deliverFile } from '@/lib/fileDownload';
const n = (v: number) => v.toLocaleString('ro-RO', { maximumFractionDigits: 2 });

/** The goods of one arrival day, per country, placed on trucks; the PDF prints the same trucks. */
export default function TruckManifestDialog({ open, onOpenChange, day, lines }: { open: boolean; onOpenChange: (open: boolean) => void; day: string; lines: ManifestLine[] }) {
  const { origins, loading, error, reload } = useTruckOrigins();
  const loads = useTruckLoads(day, day);
  const [country, setCountry] = useState('all');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [prepared, setPrepared] = useState<{ blob: Blob; filename: string } | null>(null);
  const groups = useMemo(() => groupManifest(lines, origins), [lines, origins]);
  const shown = groups.filter((g) => country === 'all' || g.country === country);
  useEffect(() => { setPrepared(null); }, [lines, origins, day, loads.plans]);
  useEffect(() => { if (country !== 'all' && !groups.some((g) => g.country === country)) setCountry('all'); }, [groups, country]);
  const waiting = loading || loads.loading;
  const problem = error || loads.error;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90dvh] flex flex-col">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Truck className="h-5 w-5" />Camioane · sosire {day.split('-').reverse().join('.')}</DialogTitle></DialogHeader>
        <div className="flex flex-wrap gap-2">
          <Select value={country} onValueChange={(v) => { setCountry(v); setPrepared(null); }}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Toate țările</SelectItem>{groups.map((g) => <SelectItem key={g.country} value={g.country}>{g.country}</SelectItem>)}</SelectContent>
          </Select>
          <TruckOriginSettings />
          <PdfLanguageMenu label="Export PDF" busy={busy} disabled={waiting || !!problem || !shown.length} onSelect={async (language) => {
            setBusy(true); setFailure(''); setPrepared(null);
            try { setPrepared(await prepareTruckManifestPdf(shown.map((g) => manifestWithTrucks(g, loads.plans.get(planKey(g.country, day)))), day, language)); }
            catch (e) { setFailure(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
          }} />
        </div>
        {waiting ? <p>Se încarcă camioanele…</p> : problem ? (
          <div className="text-destructive">{problem.message}<Button variant="outline" className="ml-2" onClick={() => { void reload(); void loads.reload(); }}>Reîncearcă</Button></div>
        ) : (
          <div className="min-h-0 overflow-y-auto space-y-6">
            {shown.map((g) => (
              <section key={g.country} className="space-y-2">
                <div className="flex items-baseline justify-between border-b pb-2 gap-2"><h3 className="text-lg font-semibold">{g.country}</h3><strong className="tabular-nums">{n(g.pallets)} paleți</strong></div>
                <TruckLoadBoard lines={g.lines} plan={loads.plans.get(planKey(g.country, day))}
                  onSave={(plan) => loads.save.mutate({ country: g.country, day, plan })}
                  error={loads.save.error ? (loads.save.error as Error).message : null} />
                {g.unknown > 0 && <p className="text-sm text-destructive">{g.unknown} articole fără normă nu sunt incluse în totalul paleților.</p>}
              </section>))}
            {!shown.length && <p className="text-muted-foreground">Nu există marfă pentru camion în ziua aleasă.</p>}
          </div>)}
        {failure && <p className="text-destructive text-sm">{failure}</p>}
        {prepared && <Button onClick={() => void deliverFile(prepared.blob, prepared.filename)}><Download className="h-4 w-4 mr-2" />Descarcă PDF</Button>}
      </DialogContent>
    </Dialog>
  );
}
