// Argus dashboard: the formula-built morning brief and one chart section per department, each linking to its full reports.
import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight, Calculator, Loader2, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { argusFetch, argusEdgeFetch, ARGUS_URL } from "@/lib/argusApi";
import { REPORTS, type ReportTheme } from "@/lib/reportsCatalog";
import { periodLabel, reportPeriodNote } from "@/lib/argusDashboardPeriod";
import CeoCommercialData from "@/components/CeoCommercialData";

const readCommercial = (payload: Record<string, unknown>) => argusEdgeFetch(ARGUS_URL.replace(/\/argus$/, "/erp-mirror"), { method: "POST", body: payload });

const fmt = (n: unknown, d = 0) => (Number(n) || 0).toLocaleString("ro-RO", { maximumFractionDigits: d });
const shift = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ro = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("ro-RO", { day: "2-digit", month: "short" });
const PRIMARY = "hsl(var(--primary))", BAD = "hsl(var(--destructive))", SOFT = "hsl(var(--muted-foreground) / 0.45)", WARN = "hsl(38 92% 50%)";
const SERIES = [PRIMARY, WARN, BAD, SOFT, "hsl(var(--foreground) / 0.7)"];
const tip = { contentStyle: { background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, color: "hsl(var(--popover-foreground))", fontSize: 12 }, cursor: { fill: "hsl(var(--muted) / 0.4)" } };
const tick = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };

type Tone = "bine" | "atentie" | "rau" | "info";
const TONE: Record<Tone, { dot: string; label: string }> = {
  rau: { dot: "bg-destructive", label: "Problemă" }, atentie: { dot: "bg-amber-500", label: "De urmărit" },
  bine: { dot: "bg-emerald-500", label: "În regulă" }, info: { dot: "bg-muted-foreground/50", label: "Informativ" },
};

const reportLink = (id?: string) => id && REPORTS.some((r) => r.id === id) ? `/rapoarte?raport=${id}` : null;

/** Yesterday in sentences, computed on the server by fixed rules — no AI credits. */
export function MorningBrief({ from, to }: { from: string; to: string }) {
  const q = useQuery({ queryKey: ["argus-brief", from, to], queryFn: () => argusFetch<{ zi: string; puncte: Array<{ zona: string; ton: Tone; text: string; raport?: string }> }>("summary", { from, to }), staleTime: 5 * 60_000 });
  const points = q.data?.puncte ?? [];
  const zones = [...new Set(points.map((p) => p.zona))];
  const count = (t: Tone) => points.filter((p) => p.ton === t).length;
  return (
    <Card className="border-primary/30">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Calculator className="h-5 w-5 text-primary" /> {from === to ? "Sinteza zilei" : "Sinteza perioadei"} — {periodLabel(from, to)}
          <span className="text-xs font-normal text-muted-foreground">calculată din formule, fără credite AI</span>
        </CardTitle>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {points.length > 0 && (["rau", "atentie", "bine"] as Tone[]).map((t) => (
            <span key={t} className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${TONE[t].dot}`} />{count(t)} {TONE[t].label.toLowerCase()}</span>
          ))}
          <Button variant="ghost" size="sm" onClick={() => q.refetch()} disabled={q.isFetching} aria-label="Recalculează sinteza"><RefreshCw className={`h-4 w-4 ${q.isFetching ? "animate-spin" : ""}`} /></Button>
        </div>
      </CardHeader>
      <CardContent className="text-sm">
        <p className="mb-3 text-xs text-muted-foreground">Rezultate pentru intervalul de mai sus; comparația folosește media zilelor lucrate din cele 7 zile dinaintea începutului. La mai multe zile se compară mediile pe zi lucrată, nu totalul săptămânii cu o singură zi. Secțiunile „Acum” descriu situația la citire, nu trecutul.</p>
        {q.isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Se calculează cifrele perioadei…</div>
        ) : q.error ? (
          <p className="text-destructive">Sinteza nu a putut fi calculată: {(q.error as Error).message}</p>
        ) : (
          <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
            {zones.map((z) => (
              <div key={z}>
                <div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{z}</div>
                <ul className="space-y-1">
                  {points.filter((p) => p.zona === z).map((p, i) => {
                    const to = reportLink(p.raport);
                    return (
                      <li key={i} className="flex gap-2">
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE[p.ton].dot}`} title={TONE[p.ton].label} />
                        <span>{p.text}{to && <Link to={to} className="ml-1 whitespace-nowrap text-xs text-primary underline-offset-2 hover:underline">raport<ArrowUpRight className="inline h-3 w-3" /></Link>}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Chart({ title, note, empty, children }: { title: string; note?: string; empty?: boolean; children: React.ReactElement }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardHeader>
      <CardContent className="h-60">
        {empty ? <p className="text-sm text-muted-foreground">Nu există date în perioada aleasă.</p> : <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>}
      </CardContent>
    </Card>
  );
}

/** Horizontal bars: one row per name. ResponsiveContainer hands the size in through the remaining props. */
function Rows({ data, name, value, unit = "", color, ...size }: { data: any[]; name: string; value: string; unit?: string; color?: (r: any) => string; width?: number; height?: number }) {
  return (
    <BarChart {...size} data={data} layout="vertical" margin={{ left: 4, right: 16 }}>
      <XAxis type="number" tick={tick} />
      <YAxis type="category" dataKey={name} width={120} interval={0} tick={tick} tickFormatter={(v) => String(v).slice(0, 18)} />
      <Tooltip {...tip} formatter={(v: any) => `${fmt(v, 1)}${unit}`} />
      <Bar dataKey={value} radius={[0, 4, 4, 0]} fill={PRIMARY}>{color && data.map((r, i) => <Cell key={i} fill={color(r)} />)}</Bar>
    </BarChart>
  );
}

function Days({ data, keys, unit = "", ...size }: { data: any[]; keys: Array<[string, string, string]>; unit?: string; width?: number; height?: number }) {
  return (
    <BarChart {...size} data={data}>
      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
      <XAxis dataKey="zi" tick={tick} />
      <YAxis tick={tick} width={48} />
      <Tooltip {...tip} formatter={(v: any) => `${fmt(v, 1)}${unit}`} />
      {keys.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
      {keys.map(([k, label, fill]) => <Bar key={k} dataKey={k} name={label} fill={fill} radius={[4, 4, 0, 0]} />)}
    </BarChart>
  );
}

function Section({ title, themes, note, children }: { title: string; themes: ReportTheme[]; note?: string; children?: React.ReactNode }) {
  const reports = REPORTS.filter((r) => themes.includes(r.theme));
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b pb-1">
        <h2 className="text-lg font-semibold">{title}</h2>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
      {children && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{children}</div>}
      {reports.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">Rapoarte complete:</span>
          {reports.map((r) => (
            <Link key={r.id} to={`/rapoarte?raport=${r.id}`} title={`${r.question} ${reportPeriodNote(r.id)}`} className="rounded-full border px-2.5 py-1 transition-colors hover:border-primary hover:text-primary">{r.name}</Link>
          ))}
        </div>
      )}
      {reports.length > 0 && <p className="text-xs text-muted-foreground">Rapoartele complete au propriile filtre: perioada din tablou nu se transmite automat. Cele „acum” arată starea curentă, iar forecasturile se referă la viitor; perioada este explicată la deschiderea fiecăruia.</p>}
    </section>
  );
}

const PartError = ({ what, error }: { what: string; error: string }) => (
  <Card><CardContent className="p-4 text-sm text-destructive">{what} nu au putut fi citite: {error}</CardContent></Card>
);

export function DepartmentSections({ d, from, to }: { d: any; from: string; to: string }) {
  const extras = useQuery({ queryKey: ["argus-dashboard-extras", from, to], queryFn: () => argusFetch<any>("dashboard_extras", { from, to }) });
  const x = extras.data;
  const p = d.productie, prev = d.perioada_anterioara;

  // Same number of days side by side: day i of this period next to day i of the one before.
  const n = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5) + 1;
  const cur = new Map<string, number>(p.zilnic.map((z: any) => [z.zi, z.cantitate]));
  const old = new Map<string, number>((prev?.productie?.zilnic ?? []).map((z: any) => [z.zi, z.cantitate]));
  const scrap = new Map<string, number>((d.rebut?.zilnic ?? []).map((z: any) => [z.zi, z.kg]));
  const out = new Map<string, number>((d.depozite.transferuri.zilnic ?? []).map((z: any) => [z.zi, z.cantitate]));
  const days = Array.from({ length: n }, (_, i) => {
    const day = shift(from, i);
    return { zi: ro(day), cantitate: cur.get(day) ?? 0, anterior: prev ? old.get(shift(prev.de_la, i)) ?? 0 : undefined, rebut: scrap.get(day) ?? 0, iesiri: out.get(day) ?? 0 };
  });
  const norm = p.pe_linie.filter((l: any) => l.procent_norma != null);
  const status = Object.entries(p.comenzi.pe_status).map(([name, value]) => ({ name, value }));
  const depots = [["Materii prime", d.depozite.materii_prime], ["Ambalaje", d.depozite.ambalaje], ["Etichete", d.depozite.etichete]].map(([depozit, s]: any) => ({ depozit, receptii: s.receptii, corectii: s.corectii }));
  const mistakes = d.anomalii.pe_persoana.slice(0, 8);
  const wait = extras.isLoading ? <Card><CardContent className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Se citesc datele…</CardContent></Card> : null;
  const extrasError = extras.error ? <PartError what="Datele" error={(extras.error as Error).message} /> : null;

  return (
    <div className="space-y-8">
      <p className="text-sm font-medium">Grafice și rezultate · {periodLabel(from, to)}. Comparație: {prev ? periodLabel(prev.de_la, prev.pana_la) : "fără perioadă anterioară"}.</p>
      <Section title="Producție și performanță" themes={["productie"]}>
        <Chart title="Bucăți produse pe zile" note="Față de aceeași zi din perioada anterioară">
          <Days data={days} keys={[["cantitate", "Perioada aleasă", PRIMARY], ...(prev ? [["anterior", "Perioada anterioară", SOFT] as [string, string, string]] : [])]} unit=" buc" />
        </Chart>
        <Chart title="Viteză față de normă, pe linii (%)" note="Bucăți ÷ ore lucrate (sesiunile suprapuse se numără o dată, fără cele de peste 12 ore) ÷ norma liniei. Roșu sub 70%, galben sub 85%." empty={!norm.length}>
          <BarChart data={norm} layout="vertical" margin={{ left: 4, right: 16 }}>
            <XAxis type="number" tick={tick} unit="%" />
            <YAxis type="category" dataKey="linie" width={120} interval={0} tick={tick} tickFormatter={(v) => String(v).slice(0, 18)} />
            <Tooltip {...tip} formatter={(v: any, _k: any, e: any) => [`${fmt(v)}% (norma ${fmt(e.payload.norma_ora)} buc/oră, ${fmt(e.payload.ore_lucrate, 1)} ore lucrate)`, "Din normă"]} />
            <ReferenceLine x={100} stroke="hsl(var(--foreground))" strokeDasharray="4 4" />
            <Bar dataKey="procent_norma" radius={[0, 4, 4, 0]}>{norm.map((l: any, i: number) => <Cell key={i} fill={l.procent_norma < 70 ? BAD : l.procent_norma < 85 ? WARN : PRIMARY} />)}</Bar>
          </BarChart>
        </Chart>
        <Chart title="Rebut pe zile (kg)" empty={!d.rebut?.zilnic?.length}><Days data={days} keys={[["rebut", "Rebut", BAD]]} unit=" kg" /></Chart>
        <Chart title="Rebut pe motive (kg)" empty={!d.rebut?.pe_motiv?.length}><Rows data={(d.rebut?.pe_motiv ?? []).slice(0, 8)} name="motiv" value="kg" unit=" kg" color={() => BAD} /></Chart>
        <Chart title="Bucăți pe linii" empty={!p.pe_linie.length}><Rows data={p.pe_linie.slice(0, 10)} name="linie" value="cantitate" unit=" buc" /></Chart>
        <Chart title="Comenzile intrate, pe stare" empty={!status.length}>
          <PieChart>
            <Pie data={status} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2}>{status.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}</Pie>
            <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} />
          </PieChart>
        </Chart>
      </Section>

      <Section title="Calitate și recepții" themes={["calitate"]}>
        <Chart title="Pierdere calitativă pe furnizori (kg)" empty={!d.calitate?.pe_furnizor?.length}><Rows data={(d.calitate?.pe_furnizor ?? []).slice(0, 8)} name="furnizor" value="kg_pierdute" unit=" kg" color={(r) => r.procent >= 5 ? BAD : WARN} /></Chart>
        <Chart title="Defecte găsite la recepție (număr de recepții)" empty={!d.calitate?.pe_defect?.length}><Rows data={(d.calitate?.pe_defect ?? []).slice(0, 8)} name="defect" value="receptii" /></Chart>
        <Chart title="Recepții și corecții pe depozite">
          <BarChart data={depots}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" /><XAxis dataKey="depozit" tick={tick} /><YAxis tick={tick} width={36} allowDecimals={false} />
            <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="receptii" name="Recepții" fill={PRIMARY} radius={[4, 4, 0, 0]} /><Bar dataKey="corectii" name="Corecții de stoc" fill={BAD} radius={[4, 4, 0, 0]} />
          </BarChart>
        </Chart>
        {wait ?? extrasError ?? (x?.stoc_mp?.error ? <PartError what="Stocurile" error={x.stoc_mp.error} /> : (
        <Chart title="Vechimea stocului de materii prime, acum (kg)" note={`Acum, la citire — nu stocul din perioada aleasă. Zile de la recepție. ${fmt(x?.stoc_mp?.kg_peste_7)} kg mai vechi de 7 zile${x?.stoc_mp?.loturi_alte_unitati ? `; ${x.stoc_mp.loturi_alte_unitati} loturi în alte unități nu sunt numărate` : ""}.`}>
            <BarChart data={x.stoc_mp.pe_vechime}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" /><XAxis dataKey="interval" tick={tick} /><YAxis tick={tick} width={48} />
              <Tooltip {...tip} formatter={(v: any, _k: any, e: any) => [`${fmt(v)} kg în ${e.payload.loturi} loturi`, "Stoc"]} />
              <Bar dataKey="kg" radius={[4, 4, 0, 0]}>{x.stoc_mp.pe_vechime.map((_: any, i: number) => <Cell key={i} fill={[PRIMARY, PRIMARY, WARN, BAD][i]} />)}</Bar>
            </BarChart>
          </Chart>
        ))}
        {x?.stoc_mp?.produse_vechi?.length > 0 && <Chart title="Produse cu stoc mai vechi de 7 zile (kg)" note="Acum, la citire; nu situația istorică."><Rows data={x.stoc_mp.produse_vechi.slice(0, 8)} name="produs" value="kg" unit=" kg" color={(r) => r.zile > 14 ? BAD : WARN} /></Chart>}
      </Section>

      <Section title="Aprovizionare, stoc și furnizori" themes={["aprovizionare"]} note="Acoperirea în zile și prețurile furnizorilor se văd în rapoartele de mai jos.">
        <Chart title="Ieșiri din depozitul de materii prime, pe destinații" note="Cantități de pe bonurile de transfer, inclusiv distrugere" empty={!d.depozite.transferuri.pe_destinatie?.length}>
          <Rows data={(d.depozite.transferuri.pe_destinatie ?? []).slice(0, 8)} name="destinatie" value="cantitate" color={(r) => /distrug/i.test(r.destinatie) ? BAD : PRIMARY} />
        </Chart>
        <Chart title="Ieșiri din depozit pe zile" empty={!d.depozite.transferuri.zilnic?.length}><Days data={days} keys={[["iesiri", "Ieșiri", PRIMARY]]} /></Chart>
        <Chart title="Furnizori după numărul de recepții (materii prime)" empty={!d.depozite.materii_prime.top_furnizori.length}><Rows data={d.depozite.materii_prime.top_furnizori} name="furnizor" value="receptii" /></Chart>
      </Section>

      <Section title="Oameni și disciplină" themes={[]}>
        <Chart title="Timp în aplicație pe departamente (ore)" empty={!d.oameni.pe_hub.length}><Rows data={d.oameni.pe_hub.slice(0, 10)} name="hub" value="ore" unit=" h" /></Chart>
        <Chart title="Cei mai activi oameni (ore)" empty={!d.oameni.activi.length}><Rows data={d.oameni.activi.slice(0, 8)} name="nume" value="ore" unit=" h" /></Chart>
        <Chart title="Modificări și corecturi pe persoană" empty={!mistakes.length}>
          <BarChart data={mistakes} layout="vertical" margin={{ left: 4, right: 16 }}>
            <XAxis type="number" tick={tick} allowDecimals={false} /><YAxis type="category" dataKey="persoana" width={120} interval={0} tick={tick} tickFormatter={(v) => String(v).slice(0, 18)} />
            <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="redeschideri_comenzi" name="Redeschideri" stackId="a" fill={BAD} /><Bar dataKey="stergeri" name="Ștergeri" stackId="a" fill={WARN} />
            <Bar dataKey="modificari_receptii" name="Modif. recepții" stackId="a" fill={PRIMARY} /><Bar dataKey="modificari_comenzi" name="Modif. comenzi" stackId="a" fill={SOFT} />
          </BarChart>
        </Chart>
      </Section>

      <Section title="Mentenanță și taskuri" themes={[]}>
        {wait ?? extrasError ?? (<>
          {x.mentenanta.error ? <PartError what="Defecțiunile" error={x.mentenanta.error} /> : (
            <Chart title="Ore de oprire pe linii" note={`${x.mentenanta.defectiuni} defecțiuni în perioadă, ${fmt(x.mentenanta.ore_oprire, 1)} ore de oprire; ${x.mentenanta.nerezolvate} nerezolvate acum.`} empty={!x.mentenanta.pe_linie.length}>
              <Rows data={x.mentenanta.pe_linie.slice(0, 8)} name="linie" value="ore" unit=" h" color={() => BAD} />
            </Chart>
          )}
          {x.taskuri.error ? <PartError what="Taskurile" error={x.taskuri.error} /> : (
            <Chart title="Taskuri deschise pe departamente · Acum" note={`${x.taskuri.deschise} deschise, ${x.taskuri.intarziate} întârziate acum, la citire; separat: ${x.taskuri.finalizate_in_perioada} finalizate în perioada ${periodLabel(from, to)}.`} empty={!x.taskuri.pe_departament.length}>
              <BarChart data={x.taskuri.pe_departament.slice(0, 8).map((t: any) => ({ ...t, la_timp: t.deschise - t.intarziate }))} layout="vertical" margin={{ left: 4, right: 16 }}>
                <XAxis type="number" tick={tick} allowDecimals={false} /><YAxis type="category" dataKey="departament" width={120} interval={0} tick={tick} tickFormatter={(v) => String(v).slice(0, 18)} />
                <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="intarziate" name="Întârziate" stackId="a" fill={BAD} /><Bar dataKey="la_timp" name="În termen" stackId="a" fill={PRIMARY} />
              </BarChart>
            </Chart>
          )}
        </>)}
      </Section>

      <Section title="Vânzări, retururi și financiar" themes={["vanzari", "conducere"]} note={`Activitate comercială · ${periodLabel(from, to)}. Retururile și profitul contabil au rapoarte distincte.`} />
      <Card><CardContent className="p-4 space-y-3">
        <p className="text-sm"><strong>Financiar pentru aceeași perioadă.</strong> Mai jos vezi facturile și comenzile din Senior. Sumele facturate nu sunt profit și nici încasări/plăți; nu scădem achizițiile din facturarea către clienți ca să inventăm un profit săptămânal. Profitul contabil din Panou CEO rămâne pe luni contabile întregi.</p>
        <CeoCommercialData key={`${from}-${to}`} start={from} end={to} refresh={0} call={readCommercial} />
      </CardContent></Card>
    </div>
  );
}
