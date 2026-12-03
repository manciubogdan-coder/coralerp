import { useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2, ScanEye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ARGUS_URL, argusRequest } from '@/lib/argusApi';
import { parseQualityVision, qualityDiscrepancy, type QualityVisionResult } from '../../../supabase/functions/_shared/qualityVisionRules';

type Props = {
  receiptId: string;
  paths: string[];
  supplier: string;
  manufacturer: string;
  quantity: number;
  unit: string;
  manual: string;
  result: QualityVisionResult | null;
  onResult: (result: QualityVisionResult, paths: string[]) => void;
  onManualChange: (value: string) => void;
  onApply: (result: QualityVisionResult) => Promise<void>;
  catalogue: string[];
};

export function QualityDiscrepancyNotice({ manual, result }: { manual: string; result: QualityVisionResult | null }) {
  if (!result || !qualityDiscrepancy(manual, result)) return null;
  return <p className="mt-1 flex items-start gap-1 text-xs text-destructive" role="alert">
    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
    {manual}% introdus · AI {result.low}–{result.high}%. Verifică eșantionul prin sortare și cântărire.
  </p>;
}

export function QualityVisionPanel(props: Props) {
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [applied, setApplied] = useState(false);
  const [cached, setCached] = useState(false);
  const latestPaths = useRef(props.paths.join('|'));
  latestPaths.current = props.paths.join('|');

  const analyze = async () => {
    if (loading || !props.paths.length) return;
    const paths = props.paths.slice(-6);
    const signature = props.paths.join('|');
    setLoading(true); setError(''); setApplied(false); setStatus('Citesc fișa recepției…');
    try {
      const response = await argusRequest(`${ARGUS_URL}?action=quality_vision`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ receiptId: props.receiptId, photoPaths: paths }),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(failure.error || 'Analiza nu poate fi pornită.');
      }
      if (!response.body) throw new Error('Analiza nu a returnat un rezultat.');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let received = false;
      const process = (line: string) => {
        if (!line.trim()) return;
        const event = JSON.parse(line);
        if (event.type === 'error') throw new Error(event.message);
        if (event.type === 'progress') setStatus(event.message);
        if (event.type === 'result' && event.receiptId === props.receiptId) {
          if (latestPaths.current !== signature) throw new Error('Fotografiile s-au schimbat. Reanalizează înainte de aplicare.');
          props.onResult(parseQualityVision(event.result, props.catalogue), paths);
          setCached(event.cached === true);
          received = true;
        }
      };
      try {
        while (true) {
          const { done, value } = await reader.read();
          buffer += decoder.decode(value, { stream: !done });
          const lines = buffer.split('\n'); buffer = lines.pop() ?? '';
          lines.forEach(process);
          if (done) { process(buffer); break; }
        }
      } finally { reader.releaseLock(); }
      if (!received) throw new Error('Analiza s-a întrerupt. Procentul introdus a rămas neschimbat.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Analiza nu a putut fi finalizată.'); }
    finally { setLoading(false); setStatus(''); }
  };

  const apply = async () => {
    const result = props.result;
    if (!result?.estimable || result.estimate === null) return;
    setApplying(true); setError('');
    try { await props.onApply(result); setApplied(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'Recomandarea nu a fost salvată.'); }
    finally { setApplying(false); }
  };
  const r = props.result;
  return <section className="space-y-3 border-t pt-4" aria-label="Analiză AI de calitate">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 font-semibold"><ScanEye className="h-4 w-4 text-primary" />Calitate · a doua opinie</h3>
        <p className="mt-1 break-words text-xs text-muted-foreground">{props.supplier} · {props.manufacturer || 'Producător nespecificat'} · {props.quantity.toLocaleString('ro-RO')} {props.unit}</p>
      </div>
      <Button variant="outline" onClick={analyze} disabled={loading || applying || !props.paths.length}>
        {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ScanEye className="mr-2 h-4 w-4" />}
        {loading ? 'Analizez…' : r ? 'Verifică rezultatul salvat' : 'Analizează calitatea cu AI'}
      </Button>
    </div>
    {props.paths.length > 6 && <p className="text-xs text-muted-foreground">Se analizează ultimele 6 fotografii din {props.paths.length}.</p>}
    {status && <p className="text-sm text-muted-foreground" role="status">{status}</p>}
    {error && <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertDescription>{error}</AlertDescription></Alert>}
    {r && <div className="space-y-3 rounded-md border bg-muted/30 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div><span className="text-xs text-muted-foreground">Pierdere calitativă la sortare · estimare AI</span><p className="text-2xl font-semibold">{r.estimable ? `≈ ${r.estimate}%` : 'Defecte evaluate · procent neestimabil'}</p>{r.estimable && <p className="text-xs text-muted-foreground">Interval orientativ: {r.low}–{r.high}%</p>}</div>
        <span className="text-xs text-muted-foreground">Încredere {r.confidence === 'high' ? 'ridicată' : r.confidence === 'medium' ? 'medie' : 'scăzută'}</span>
      </div>
      {cached && <p className="text-xs text-primary" role="status">Rezultat salvat · fără un nou apel AI</p>}
      <p className="text-sm">{r.explanation}</p>
      {!!r.defects.length && <p className="text-sm"><span className="font-medium">Defecte: </span>{r.defects.join(' · ')}</p>}
      {r.normalRemoval && <p className="text-xs text-muted-foreground"><span className="font-medium">Pierdere tehnologică exclusă: </span>{r.normalRemoval}</p>}
      <p className="text-xs text-muted-foreground">{r.sampleWarning || 'Estimare vizuală, nu pierdere măsurată în kg pentru întregul lot. Confirmă prin sortarea și cântărirea unui eșantion reprezentativ.'}</p>
      <div className="space-y-3 border-t pt-3">
        <p className="text-xs font-medium text-muted-foreground">Constatarea echipei de recepție · separată de analiza AI</p>
        <div className="flex flex-wrap items-end gap-3">
        <div className="w-48"><Label htmlFor={`quality-pct-${props.receiptId}`} className="text-xs">Procent introdus de echipă (%)</Label>
          <Input id={`quality-pct-${props.receiptId}`} type="number" min="0" max="100" step="0.1" value={props.manual} onChange={e => { const value = e.target.value; if (value === '' || (Number(value) >= 0 && Number(value) <= 100)) props.onManualChange(value); }} />
        </div>
        {r.estimable && <Button onClick={apply} disabled={loading || applying}>
          {applying ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
          {applying ? 'Salvez…' : `Aplică ${r.estimate}% și defectele`}
        </Button>}
        {applied && <span className="text-sm text-primary" role="status">Recomandare salvată</span>}
        </div>
      </div>
      <QualityDiscrepancyNotice manual={props.manual} result={r} />
    </div>}
  </section>;
}