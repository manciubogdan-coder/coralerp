import React, { useMemo, useState } from "react";
import { format, startOfMonth } from "date-fns";
import { ro } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { AlertTriangle, CalendarIcon, CheckCircle2, ChevronDown, ChevronRight, Clock, Download, FileWarning, Info, Loader2, Scale, Search, TrendingUp, X } from "lucide-react";
import * as XLSX from "xlsx-js-style";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useAvizNirReport } from "@/hooks/evidenta/useAvizNirReport";
import {
  ageBucket, ageDays, avizMinusNir, avizValue, awaitsInvoice, filterLines, groupByAviz, groupByPartner, invoiceStatus, isDispute, kpis, lineIssues,
  moneyTotals, nirMinusInvoiced, priceDiff, priceDiffPct, priceDiffValue, priceStatus, receptionDiffValue, receptionStatus, totalsByUnit, uninvoicedValue,
  AGE_BUCKET_LABEL, AGE_LATE_DAYS, INVOICE_STATUS_LABEL, OLD_UNINVOICED_DAYS, PRICE_STATUS_LABEL, PRICE_TOLERANCE_PCT, RECEPTION_STATUS_LABEL,
  type AgeBucket, type AvizGroup, type AvizNirLine, type InvoiceStatus, type Kpi, type PriceStatus, type QuickFilter, type ReceptionStatus, type UnitTotal,
} from "@/lib/evidenta/avizNirInvoice";

const ALL = "__all__";
/** Remembers on this device that the user closed the explanation. */
const HELP_KEY = "aviz-nir-help";
const DASH = "—";
const COLUMNS = [
  "Partener", "Aviz (serie și număr)", "Data avizului", "Nr. NIR", "Data NIR", "Produs", "U.M.",
  "Cantitate aviz", "Cantitate NIR", "Cantitate facturată", "Diferență aviz − NIR", "Rest nefacturat (NIR − facturat)",
  "Status recepție", "Status facturare", "Nr. factură", "Data facturii", "Observații",
  "Vechime (zile)", "Preț aviz (lei, fără TVA)", "Preț factură (lei, fără TVA)", "Monedă preț", "Diferență preț pe U.M. (în monedă)", "Diferență preț (%)",
  "Valoare aviz (lei)", "Valoare facturată (lei)", "Valoare nefacturată (lei)", "Valoare diferență recepție (lei)", "Diferență din preț (lei)", "De verificat",
] as const;
const NUMERIC = new Set([7, 8, 9, 10, 11, 17, 18, 19, 21, 22, 23, 24, 25, 26, 27]);
const MONEY_FROM = 23;
const ISSUES_COLUMN = COLUMNS.length - 1;

const qty = (n: number | null) => (n == null ? DASH : n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 3 }));
const lei = (n: number | null) => (n == null ? DASH : n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const price = (n: number | null) => (n == null ? DASH : n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
/** Signed figure: "+" in front of what was billed above the note price. */
const signed = (n: number | null, text: (n: number | null) => string) => (n != null && n > 0 ? `+${text(n)}` : text(n));
const pct = (n: number | null) => (n == null ? DASH : `${n.toLocaleString("ro-RO", { maximumFractionDigits: 1 })}%`);
/** Red when we were billed dearer than the note, green when cheaper. */
const priceTone = (s: PriceStatus | null) => (s === "mai_scump" ? "font-semibold text-destructive" : s === "mai_ieftin" ? "font-semibold text-emerald-600 dark:text-emerald-400" : "");
const dayRo = (d: string | null) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : DASH);
const cellNumber = (n: number | null, digits = 3) => (n == null ? DASH : Number(n.toFixed(digits)));

const lineCells = (l: AvizNirLine, today: string): (string | number)[] => [
  l.partner || "Fără partener", l.documentNumber || DASH, dayRo(l.day), l.nirNumber ?? DASH, dayRo(l.nirDay), l.product, l.unit || DASH,
  cellNumber(l.avizQty), cellNumber(l.nirQty), cellNumber(l.invoicedQty), cellNumber(avizMinusNir(l)), cellNumber(nirMinusInvoiced(l)),
  RECEPTION_STATUS_LABEL[receptionStatus(l)], INVOICE_STATUS_LABEL[invoiceStatus(l)], l.invoiceNumber || DASH, dayRo(l.invoiceDay), l.note,
  ageDays(l.day, today) ?? DASH, cellNumber(l.price, 4), cellNumber(l.invoicePrice ?? null, 4), priceDiff(l) == null ? DASH : l.currency, cellNumber(priceDiff(l), 4), cellNumber(priceDiffPct(l), 2),
  cellNumber(avizValue(l), 2), cellNumber(l.invoicedValue, 2), cellNumber(uninvoicedValue(l), 2), cellNumber(receptionDiffValue(l), 2), cellNumber(priceDiffValue(l), 2),
  lineIssues(l, today).map((i) => i.text).join(" "),
];
const totalCells = (label: string, t: UnitTotal): (string | number)[] => [
  label, "", "", "", "", `${t.lines} ${t.lines === 1 ? "linie" : "linii"}${t.linesWithoutAviz ? `, ${t.linesWithoutAviz} fără cantitate pe aviz` : ""}`, t.unit,
  Number(t.aviz.toFixed(3)), Number(t.nir.toFixed(3)), cellNumber(t.invoiced), Number(t.avizMinusNir.toFixed(3)), cellNumber(t.toInvoice), "", "", "", "", "",
  "", "", "", "", "", "", "", "", "", "", "", "",
];
/** Lei totals of a set of lines: one row, whatever the units of measure. */
const moneyCells = (label: string, lines: AvizNirLine[]): (string | number)[] => {
  const m = moneyTotals(lines);
  return [label, "", "", "", "", m.unpriced ? `${m.unpriced} ${m.unpriced === 1 ? "linie" : "linii"} fără preț pe aviz, neincluse` : "", "lei", ...Array(16).fill(""), m.aviz, m.invoiced, m.uninvoiced, m.receptionDiff, Math.round((m.priceUp + m.priceDown) * 100) / 100, ""];
};

const receptionTone: Record<ReceptionStatus, string> = {
  conform: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
  diferenta: "border-amber-500/50 text-amber-600 dark:text-amber-400",
  lipsa: "border-destructive/50 text-destructive",
  fara_document: "border-muted-foreground/30 text-muted-foreground",
};
const invoiceTone = (s: InvoiceStatus) => (s === "facturat" ? receptionTone.conform : s === "suprafacturat" ? receptionTone.lipsa : receptionTone.diferenta);
const ageTone: Record<AgeBucket, string> = {
  fresh: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
  warn: "border-amber-500/50 text-amber-600 dark:text-amber-400",
  late: "border-destructive/50 text-destructive",
};

/** Age of the delivery note; coloured only while something is still to be invoiced. */
const Age: React.FC<{ days: number | null; awaiting: boolean }> = ({ days, awaiting }) => {
  if (days == null) return <>{DASH}</>;
  const text = `${days} ${days === 1 ? "zi" : "zile"}`;
  const bucket = ageBucket(days);
  return awaiting && bucket
    ? <Badge variant="outline" className={cn("whitespace-nowrap font-normal", ageTone[bucket])}>{text}</Badge>
    : <span className="whitespace-nowrap text-muted-foreground">{text}</span>;
};

const KpiCard: React.FC<{ icon: React.ReactNode; title: string; kpi: Kpi; valueLabel: string; extra?: string; tone: string; active: boolean; onClick: () => void }> = ({ icon, title, kpi, valueLabel, extra, tone, active, onClick }) => (
  <button type="button" onClick={onClick} aria-pressed={active}
    className={cn("rounded-lg border bg-card p-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", active && "ring-2 ring-primary")}>
    <div className={cn("flex items-center gap-2 text-xs font-medium", tone)}>{icon}{title}</div>
    <div className="mt-1 text-2xl font-semibold tabular-nums">{kpi.docs} <span className="text-sm font-normal text-muted-foreground">{kpi.docs === 1 ? "aviz" : "avize"} · {kpi.lines} {kpi.lines === 1 ? "linie" : "linii"}</span></div>
    <div className="text-sm tabular-nums">{valueLabel}: <strong>{lei(kpi.value)} lei</strong></div>
    <div className="text-xs text-muted-foreground">{[extra, kpi.unpriced ? `${kpi.unpriced} fără preț pe aviz` : ""].filter(Boolean).join(" · ") || "\u00A0"}</div>
  </button>
);

const AvizNirInvoiceReport: React.FC = () => {
  const [range, setRange] = useState<DateRange | undefined>({ from: startOfMonth(new Date()), to: new Date() });
  const [partner, setPartner] = useState(ALL);
  const [reception, setReception] = useState<ReceptionStatus | typeof ALL>(ALL);
  const [invoice, setInvoice] = useState<InvoiceStatus | typeof ALL>(ALL);
  const [age, setAge] = useState<AgeBucket | typeof ALL>(ALL);
  const [priceFilter, setPriceFilter] = useState<PriceStatus | typeof ALL>(ALL);
  const [quick, setQuick] = useState<QuickFilter | "">("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"avize" | "linii">("avize");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [help, setHelp] = useState(() => { try { return localStorage.getItem(HELP_KEY) !== "0"; } catch { return true; } });
  const showHelp = (on: boolean) => { setHelp(on); try { localStorage.setItem(HELP_KEY, on ? "1" : "0"); } catch { /* the choice just is not remembered */ } };

  const today = format(new Date(), "yyyy-MM-dd");
  const from = range?.from ? format(range.from, "yyyy-MM-dd") : "";
  const to = range?.to ? format(range.to, "yyyy-MM-dd") : "";
  const { data, isLoading, isFetching, error, refetch } = useAvizNirReport(from, to);
  const all = data ?? [];

  const partners = useMemo(() => [...new Set(all.map((l) => l.partner.trim() || "Fără partener"))].sort((a, b) => a.localeCompare(b, "ro")), [all]);
  const base = { partner: partner === ALL ? "" : partner, reception: reception === ALL ? "" : reception, invoice: invoice === ALL ? "" : invoice, age: age === ALL ? "" : age, price: priceFilter === ALL ? "" : priceFilter, search, today } as const;
  /** Cards count what the other filters leave, so a card never hides the other cards' figures. */
  const scoped = useMemo(() => filterLines(all, base), [all, partner, reception, invoice, age, priceFilter, search, today]);
  const shown = useMemo(() => (quick ? filterLines(scoped, { quick, today }) : scoped), [scoped, quick, today]);
  const cards = useMemo(() => kpis(scoped, today), [scoped, today]);
  const groups = useMemo(() => groupByPartner(shown), [shown]);
  const avize = useMemo(() => groupByAviz(shown, today), [shown, today]);
  const grand = useMemo(() => totalsByUnit(shown), [shown]);
  const money = useMemo(() => moneyTotals(shown), [shown]);
  const disputes = useMemo(() => shown.filter(isDispute), [shown]);

  const toggle = (key: string) => setOpen((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const allOpen = avize.length > 0 && avize.every((a) => open.has(a.key));

  const writeSheet = (title: string, lines: AvizNirLine[], file: string) => {
    const rows: (string | number)[][] = [];
    for (const g of groupByPartner(lines)) {
      g.lines.forEach((l) => rows.push(lineCells(l, today)));
      g.totals.forEach((t) => rows.push(totalCells(`Total ${g.partner}`, t)));
      rows.push(moneyCells(`Total ${g.partner}`, g.lines));
    }
    totalsByUnit(lines).forEach((t) => rows.push(totalCells("TOTAL RAPORT", t)));
    rows.push(moneyCells("TOTAL RAPORT", lines));
    const head = [
      [title],
      [`Perioada (data avizului): ${dayRo(from)} – ${dayRo(to)}`],
      [`Sursa: Senior ERP — avize de intrare, cu NIR-urile și facturile legate de fiecare linie de aviz. Valorile sunt în lei fără TVA, la prețul de pe aviz. Diferența de preț compară prețul facturii cu cel de pe aviz în moneda documentelor (fără efectul cursului). Vechime calculată la ${dayRo(today)}.`],
      [],
      [...COLUMNS],
    ];
    const ws = XLSX.utils.aoa_to_sheet([...head, ...rows]);
    ws["!cols"] = COLUMNS.map((_, i) => ({ wch: i === 0 || i === 5 ? 32 : i === 16 ? 28 : i === ISSUES_COLUMN ? 70 : 18 }));
    const bold = { font: { bold: true } };
    COLUMNS.forEach((_, c) => { const cell = ws[XLSX.utils.encode_cell({ r: head.length - 1, c })]; if (cell) cell.s = bold; });
    if (ws.A1) ws.A1.s = { font: { bold: true, sz: 14 } };
    rows.forEach((row, i) => {
      if (!String(row[0]).startsWith("Total ") && row[0] !== "TOTAL RAPORT") return;
      COLUMNS.forEach((_, c) => { const cell = ws[XLSX.utils.encode_cell({ r: head.length + i, c })]; if (cell) cell.s = bold; });
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Aviz - NIR - facturat");
    XLSX.writeFile(wb, file);
  };
  const exportExcel = () => writeSheet("Avize intrare – aviz / NIR / facturat", shown, `avize-intrare-aviz-nir-facturat-${from}_${to}.xlsx`);
  const exportDisputes = () => writeSheet("Avize intrare – diferențe de clarificat cu furnizorul", disputes, `avize-intrare-diferente-${from}_${to}.xlsx`);

  const renderCells = (cells: (string | number)[], key: string, strong = false) => (
    <TableRow key={key} className={cn("bg-muted/40 font-medium", strong && "font-semibold")}>
      {cells.map((v, i) => (
        <TableCell key={i} className={cn("py-1.5", NUMERIC.has(i) && "text-right tabular-nums")}>
          {typeof v === "number" ? (i >= MONEY_FROM ? lei(v) : qty(v)) : v}
        </TableCell>
      ))}
    </TableRow>
  );

  const statusBadges = (rs: ReceptionStatus, is: InvoiceStatus) => (
    <>
      <TableCell className="py-1.5"><Badge variant="outline" className={cn("whitespace-nowrap font-normal", receptionTone[rs])}>{RECEPTION_STATUS_LABEL[rs]}</Badge></TableCell>
      <TableCell className="py-1.5"><Badge variant="outline" className={cn("whitespace-nowrap font-normal", invoiceTone(is))}>{INVOICE_STATUS_LABEL[is]}</Badge></TableCell>
    </>
  );
  const issuesCell = (l: AvizNirLine) => {
    const issues = lineIssues(l, today);
    return (
      <TableCell className="py-1.5 min-w-[220px]">
        {issues.map((i) => <div key={i.code} className={cn("flex items-start gap-1", i.good ? "text-emerald-600 dark:text-emerald-400" : i.code === "pret_mai_mare" ? "text-destructive" : "text-amber-600 dark:text-amber-400")}><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{i.text}</div>)}
        {l.note && !issues.some((i) => i.code === "fara_nir") ? <div className="text-muted-foreground">{l.note}</div> : null}
      </TableCell>
    );
  };
  const quantityCells = (l: AvizNirLine) => {
    const rs = receptionStatus(l), is = invoiceStatus(l);
    return (
      <>
        <TableCell className="py-1.5 text-right tabular-nums">{qty(l.avizQty)}</TableCell>
        <TableCell className="py-1.5 text-right tabular-nums">{qty(l.nirQty)}</TableCell>
        <TableCell className="py-1.5 text-right tabular-nums">{qty(l.invoicedQty)}</TableCell>
        <TableCell className={cn("py-1.5 text-right tabular-nums", rs === "diferenta" && "font-semibold text-amber-600 dark:text-amber-400", rs === "lipsa" && "font-semibold text-destructive")}>{qty(avizMinusNir(l))}</TableCell>
        <TableCell className={cn("py-1.5 text-right tabular-nums", is === "suprafacturat" ? "font-semibold text-destructive" : is !== "facturat" && "font-semibold text-amber-600 dark:text-amber-400")}>{qty(nirMinusInvoiced(l))}</TableCell>
      </>
    );
  };

  /** Invoice price, then how much dearer (+) or cheaper (−) per unit than the note, in the documents' currency. */
  const priceCells = (l: AvizNirLine, split: boolean) => {
    const s = priceStatus(l), d = priceDiff(l);
    const diff = d == null ? DASH : s === "egal" ? "același preț" : `${signed(d, price)} ${l.currency}`;
    return (
      <>
        <TableCell className="py-1.5 text-right tabular-nums">{price(l.invoicePrice ?? null)}</TableCell>
        {split ? <TableCell className="py-1.5">{d == null ? DASH : l.currency}</TableCell> : null}
        <TableCell className={cn("py-1.5 text-right tabular-nums whitespace-nowrap", priceTone(s))} title={s ? PRICE_STATUS_LABEL[s] : undefined}>
          {split ? signed(d, price) : s && s !== "egal" ? `${diff} (${signed(priceDiffPct(l), pct)})` : diff}
        </TableCell>
        {split ? <TableCell className={cn("py-1.5 text-right tabular-nums", priceTone(s))}>{signed(priceDiffPct(l), pct)}</TableCell> : null}
      </>
    );
  };
  const priceNet = (m: { priceUp: number; priceDown: number }) => Math.round((m.priceUp + m.priceDown) * 100) / 100;

  const avizRow = (a: AvizGroup) => {
    const isOpen = open.has(a.key);
    return (
      <React.Fragment key={a.key}>
        <TableRow className="cursor-pointer" onClick={() => toggle(a.key)}>
          <TableCell className="py-1.5 w-8">
            <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "Ascunde" : "Arată"} produsele avizului ${a.documentNumber}`} onClick={(e) => { e.stopPropagation(); toggle(a.key); }}>
              {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          </TableCell>
          <TableCell className="py-1.5 font-medium">{a.partner}</TableCell>
          <TableCell className="py-1.5 whitespace-nowrap">{a.documentNumber || DASH}</TableCell>
          <TableCell className="py-1.5 whitespace-nowrap">{dayRo(a.day)}</TableCell>
          <TableCell className="py-1.5"><Age days={a.age} awaiting={a.awaiting} /></TableCell>
          <TableCell className="py-1.5 text-right tabular-nums">{a.lines.length}</TableCell>
          {statusBadges(a.reception, a.invoice)}
          <TableCell className="py-1.5 text-right tabular-nums">{lei(a.money.aviz)}</TableCell>
          <TableCell className="py-1.5 text-right tabular-nums">{lei(a.money.invoiced)}</TableCell>
          <TableCell className={cn("py-1.5 text-right tabular-nums", a.money.uninvoiced !== 0 && "font-semibold text-amber-600 dark:text-amber-400")}>{lei(a.money.uninvoiced)}</TableCell>
          <TableCell className={cn("py-1.5 text-right tabular-nums", a.money.receptionDiff !== 0 && "font-semibold text-amber-600 dark:text-amber-400")}>{lei(a.money.receptionDiff)}</TableCell>
          <TableCell className={cn("py-1.5 text-right tabular-nums", priceNet(a.money) > 0 ? "font-semibold text-destructive" : priceNet(a.money) < 0 && "font-semibold text-emerald-600 dark:text-emerald-400")}>{signed(priceNet(a.money), lei)}</TableCell>
          <TableCell className="py-1.5 whitespace-nowrap">
            {a.issues ? <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400"><AlertTriangle className="h-3 w-3" />{a.issues} {a.issues === 1 ? "linie" : "linii"}</span> : null}
            {a.money.unpriced ? <span className="ml-2 text-muted-foreground">{a.money.unpriced} fără preț</span> : null}
          </TableCell>
        </TableRow>
        {isOpen && (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={14} className="bg-muted/30 p-2">
              <div className="overflow-x-auto rounded border bg-background">
                <Table className="text-[12px]">
                  <TableHeader>
                    <TableRow>
                      {["Produs", "U.M.", "Cantitate aviz", "Cantitate NIR", "Cantitate facturată", "Diferență aviz − NIR", "Rest nefacturat", "Preț aviz (lei)", "Preț factură (lei)", "Diferență preț", "Nefacturat (lei)", "Status recepție", "Status facturare", "Nr. NIR", "Nr. factură", "Data facturii", "De verificat"].map((c, i) => (
                        <TableHead key={c} className={cn("text-[11px] whitespace-nowrap h-8", i >= 2 && i <= 10 && "text-right")}>{c}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {a.lines.map((l) => (
                      <TableRow key={l.key}>
                        <TableCell className="py-1.5">{l.product}</TableCell>
                        <TableCell className="py-1.5">{l.unit || DASH}</TableCell>
                        {quantityCells(l)}
                        <TableCell className="py-1.5 text-right tabular-nums">{price(l.price)}</TableCell>
                        {priceCells(l, false)}
                        <TableCell className="py-1.5 text-right tabular-nums">{lei(uninvoicedValue(l))}</TableCell>
                        {statusBadges(receptionStatus(l), invoiceStatus(l))}
                        <TableCell className="py-1.5 whitespace-nowrap">{l.nirNumber ?? DASH}</TableCell>
                        <TableCell className="py-1.5 whitespace-nowrap">{l.invoiceNumber || DASH}</TableCell>
                        <TableCell className="py-1.5 whitespace-nowrap">{dayRo(l.invoiceDay)}</TableCell>
                        {issuesCell(l)}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </TableCell>
          </TableRow>
        )}
      </React.Fragment>
    );
  };

  const empty = (span: number) => isLoading ? (
    <TableRow><TableCell colSpan={span} className="text-center py-8"><Loader2 className="h-5 w-5 animate-spin inline" /></TableCell></TableRow>
  ) : (
    <TableRow><TableCell colSpan={span} className="text-center py-8 text-muted-foreground">
      {!from || !to ? "Selectează perioada." : "Nu există avize pentru filtrele selectate."}
    </TableCell></TableRow>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
        <h2 className="text-lg font-semibold">Avize intrare – aviz / NIR / facturat</h2>
        <p className="text-sm text-muted-foreground">Detaliat pe partener și document: cantitatea de pe avizul furnizorului, cantitatea recepționată (NIR) și cantitatea facturată, citite direct din Senior.</p>
        </div>
        {!help ? <Button size="sm" variant="outline" onClick={() => showHelp(true)}><Info className="mr-2 h-4 w-4" />Cum se citește raportul</Button> : null}
      </div>

      {help ? (
      <Alert className="relative pr-10">
        <Info className="h-4 w-4" />
        <Button size="icon" variant="ghost" className="absolute right-1 top-1 h-7 w-7" aria-label="Închide explicația" onClick={() => showHelp(false)}><X className="h-4 w-4" /></Button>
        <AlertTitle>Cum se citește raportul</AlertTitle>
        <AlertDescription className="space-y-1 text-sm">
          <p>Fiecare aviz este un <strong>aviz de intrare din Senior</strong>, pentru toate gestiunile; apasă pe el ca să vezi produsele. Perioada se alege după data avizului.</p>
          <p><strong>Cantitatea NIR</strong> și <strong>cantitatea facturată</strong> sunt cele legate în Senior de acea linie de aviz (NIR-ul și factura făcute din aviz). O factură introdusă separat, fără legătură cu avizul, nu apare aici, iar avizul rămâne „{INVOICE_STATUS_LABEL.nefacturat}”.</p>
          <p><strong>Valorile în lei</strong> sunt fără TVA, la prețul de pe linia de aviz; valoarea facturată folosește prețul de pe factură. Liniile fără preț pe aviz (lăzi, paleți) nu intră în sumele în lei și sunt numărate separat.</p>
          <p><strong>Diferența de preț</strong> compară prețul de pe factură cu cel de pe aviz, în moneda documentelor (euro cu euro), ca schimbarea cursului să nu pară schimbare de preț. Roșu cu „+” = facturat mai scump decât pe aviz, verde cu „−” = mai ieftin; diferențele sub {String(PRICE_TOLERANCE_PCT).replace(".", ",")}% sunt rotunjiri și nu se semnalează. Efectul în lei este pe cantitatea facturată.</p>
          <p><strong>Vechimea</strong> este numărul de zile de la data avizului până azi și se colorează doar cât timp mai este ceva de facturat. Documentele anulate nu sunt luate în calcul. Cantitățile negative sunt retururi sau corecții.</p>
        </AlertDescription>
      </Alert>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Perioadă (data avizului)</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className={cn("justify-start text-left font-normal w-[260px]", !range && "text-muted-foreground")}>
                <CalendarIcon className="mr-2 h-4 w-4" />
                {range?.from ? (range.to
                  ? <>{format(range.from, "dd MMM yyyy", { locale: ro })} – {format(range.to, "dd MMM yyyy", { locale: ro })}</>
                  : format(range.from, "dd MMM yyyy", { locale: ro })) : <span>Selectează perioada</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0 pointer-events-auto" align="start">
              <Calendar initialFocus mode="range" defaultMonth={range?.from} selected={range} onSelect={setRange} numberOfMonths={2} className="pointer-events-auto" />
            </PopoverContent>
          </Popover>
        </div>
        <div className="space-y-1 min-w-[200px]">
          <Label className="text-xs text-muted-foreground">Partener</Label>
          <Select value={partners.includes(partner) ? partner : ALL} onValueChange={setPartner}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-[300px] overflow-y-auto">
              <SelectItem value={ALL}>Toți partenerii</SelectItem>
              {partners.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1 min-w-[190px]">
          <Label className="text-xs text-muted-foreground">Status recepție</Label>
          <Select value={reception} onValueChange={(v) => setReception(v as ReceptionStatus | typeof ALL)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Toate</SelectItem>
              {(Object.keys(RECEPTION_STATUS_LABEL) as ReceptionStatus[]).filter((s) => s !== "fara_document").map((s) => <SelectItem key={s} value={s}>{RECEPTION_STATUS_LABEL[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1 min-w-[190px]">
          <Label className="text-xs text-muted-foreground">Status facturare</Label>
          <Select value={invoice} onValueChange={(v) => setInvoice(v as InvoiceStatus | typeof ALL)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Toate</SelectItem>
              {(Object.keys(INVOICE_STATUS_LABEL) as InvoiceStatus[]).filter((s) => s !== "necunoscut").map((s) => <SelectItem key={s} value={s}>{INVOICE_STATUS_LABEL[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1 min-w-[190px]">
          <Label className="text-xs text-muted-foreground">Vechime (de facturat)</Label>
          <Select value={age} onValueChange={(v) => setAge(v as AgeBucket | typeof ALL)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Toate</SelectItem>
              {(Object.keys(AGE_BUCKET_LABEL) as AgeBucket[]).map((b) => <SelectItem key={b} value={b}>De facturat, {AGE_BUCKET_LABEL[b]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1 min-w-[190px]">
          <Label className="text-xs text-muted-foreground">Preț factură față de aviz</Label>
          <Select value={priceFilter} onValueChange={(v) => setPriceFilter(v as PriceStatus | typeof ALL)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Toate</SelectItem>
              {(Object.keys(PRICE_STATUS_LABEL) as PriceStatus[]).map((s) => <SelectItem key={s} value={s}>{PRICE_STATUS_LABEL[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1 min-w-[220px] flex-1">
          <Label htmlFor="aviz-nir-search" className="text-xs text-muted-foreground">Caută aviz, NIR, factură sau produs</Label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input id="aviz-nir-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Număr aviz, NIR, factură sau produs" className="pl-8" />
          </div>
        </div>
        <Button onClick={() => refetch()} disabled={isFetching || !from || !to}>
          {isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Reîncarcă
        </Button>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Raportul nu a putut fi încărcat</AlertTitle>
          <AlertDescription>{(error as Error).message || "Încearcă din nou."}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard icon={<CheckCircle2 className="h-4 w-4" />} title="Recepționat conform și facturat complet" tone="text-emerald-600 dark:text-emerald-400"
          kpi={cards.conform} valueLabel="Valoare avize" active={quick === "conform"} onClick={() => setQuick(quick === "conform" ? "" : "conform")} />
        <KpiCard icon={<FileWarning className="h-4 w-4" />} title="Facturat peste cantitatea recepționată" tone="text-destructive"
          kpi={cards.suprafacturat} valueLabel="Facturat în plus" active={quick === "suprafacturat"} onClick={() => setQuick(quick === "suprafacturat" ? "" : "suprafacturat")} />
        <KpiCard icon={<Clock className="h-4 w-4" />} title={`De facturat, mai vechi de ${OLD_UNINVOICED_DAYS} zile`} tone="text-amber-600 dark:text-amber-400"
          kpi={cards.vechi} valueLabel="Valoare nefacturată" extra={`din care peste ${AGE_LATE_DAYS} zile: ${cards.vechiLate.docs} ${cards.vechiLate.docs === 1 ? "aviz" : "avize"}, ${lei(cards.vechiLate.value)} lei`}
          active={quick === "vechi"} onClick={() => setQuick(quick === "vechi" ? "" : "vechi")} />
        <KpiCard icon={<Scale className="h-4 w-4" />} title="Diferențe la recepție (aviz ≠ NIR sau fără NIR)" tone="text-sky-600 dark:text-sky-400"
          kpi={cards.receptie} valueLabel="Valoare aviz − NIR" active={quick === "receptie"} onClick={() => setQuick(quick === "receptie" ? "" : "receptie")} />
        <KpiCard icon={<TrendingUp className="h-4 w-4" />} title="Facturat la alt preț decât pe aviz" tone="text-destructive"
          kpi={cards.pret} valueLabel="Plătit în plus" extra={`mai ieftin: ${cards.pretDown.lines} ${cards.pretDown.lines === 1 ? "linie" : "linii"}, ${lei(cards.pretDown.value)} lei`}
          active={quick === "pret"} onClick={() => setQuick(quick === "pret" ? "" : "pret")} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Mod de afișare">
          <Button size="sm" variant={view === "avize" ? "default" : "ghost"} aria-pressed={view === "avize"} onClick={() => setView("avize")}>Pe avize</Button>
          <Button size="sm" variant={view === "linii" ? "default" : "ghost"} aria-pressed={view === "linii"} onClick={() => setView("linii")}>Toate liniile</Button>
        </div>
        {view === "avize" && avize.length > 0 ? (
          <Button size="sm" variant="outline" onClick={() => setOpen(allOpen ? new Set() : new Set(avize.map((a) => a.key)))}>{allOpen ? "Închide toate" : "Deschide toate"}</Button>
        ) : null}
        {quick ? <Button size="sm" variant="ghost" onClick={() => setQuick("")}>Arată toate avizele</Button> : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button onClick={exportDisputes} disabled={disputes.length === 0} variant="outline" size="sm">
            <Download className="mr-2 h-4 w-4" /> Export diferențe ({disputes.length})
          </Button>
          <Button onClick={exportExcel} disabled={shown.length === 0} variant="outline" size="sm">
            <Download className="mr-2 h-4 w-4" /> Excel
          </Button>
        </div>
      </div>

      <Card className="grid gap-x-6 gap-y-1 p-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
        <div>Valoare avize: <strong className="tabular-nums">{lei(money.aviz)} lei</strong></div>
        <div>Valoare facturată: <strong className="tabular-nums">{lei(money.invoiced)} lei</strong></div>
        <div>Recepționat și nefacturat: <strong className="tabular-nums">{lei(money.uninvoiced)} lei</strong></div>
        <div>Diferență aviz − NIR: <strong className="tabular-nums">{lei(money.receptionDiff)} lei</strong></div>
        <div className="sm:col-span-2 xl:col-span-4">Diferență din preț (factură față de aviz): <strong className="tabular-nums text-destructive">{signed(money.priceUp, lei)} lei</strong> facturat mai scump · <strong className="tabular-nums text-emerald-600 dark:text-emerald-400">{lei(money.priceDown)} lei</strong> facturat mai ieftin</div>
        <div className="sm:col-span-2 xl:col-span-4">Efect net din preț: <strong className={cn("tabular-nums", priceNet(money) > 0 ? "text-destructive" : priceNet(money) < 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>{signed(priceNet(money), lei)} lei</strong> <span className="text-muted-foreground">— {priceNet(money) > 0 ? "facturat în plus" : priceNet(money) < 0 ? "facturat în minus" : "fără diferență netă"} față de prețurile avizelor, pentru liniile afișate.</span></div>
        {money.unpriced ? <div className="text-xs text-muted-foreground sm:col-span-2 xl:col-span-4">{money.unpriced} {money.unpriced === 1 ? "linie nu are" : "linii nu au"} preț pe aviz în Senior și nu intră în aceste sume.</div> : null}
      </Card>

      {view === "avize" ? (
        <Card className="p-0 overflow-x-auto">
          <Table className="text-[12px]">
            <TableHeader>
              <TableRow>
                {["", "Partener", "Aviz (serie și număr)", "Data avizului", "Vechime", "Produse", "Status recepție", "Status facturare", "Valoare aviz (lei)", "Valoare facturată (lei)", "Nefacturat (lei)", "Diferență aviz − NIR (lei)", "Diferență din preț (lei)", "De verificat"].map((c, i) => (
                  <TableHead key={i} className={cn("text-[11px] whitespace-nowrap", (i === 5 || (i >= 8 && i <= 12)) && "text-right")}>{c}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>{avize.length === 0 ? empty(14) : avize.map(avizRow)}</TableBody>
            {grand.length > 0 && (
              <TableFooter>
                {grand.map((t) => (
                  <TableRow key={t.unit} className="bg-muted/40 font-semibold">
                    <TableCell colSpan={14} className="py-1.5">
                      TOTAL {t.unit} ({t.lines} {t.lines === 1 ? "linie" : "linii"}): aviz {qty(t.aviz)} · NIR {qty(t.nir)} · facturat {qty(t.invoiced)} · diferență aviz − NIR {qty(t.avizMinusNir)} · rest nefacturat {qty(t.toInvoice)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableFooter>
            )}
          </Table>
        </Card>
      ) : (
        <Card className="p-0 overflow-x-auto">
          <Table className="text-[12px]">
            <TableHeader>
              <TableRow>
                {COLUMNS.map((c, i) => (
                  <TableHead key={c} className={cn("text-[11px] whitespace-nowrap", NUMERIC.has(i) && "text-right")}>{c}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.length === 0 ? empty(COLUMNS.length) : groups.map((g) => (
                <React.Fragment key={g.partner}>
                  {g.lines.map((l) => (
                    <TableRow key={l.key}>
                      <TableCell className="py-1.5 font-medium">{l.partner || "Fără partener"}</TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{l.documentNumber || DASH}</TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{dayRo(l.day)}</TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{l.nirNumber ?? DASH}</TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{dayRo(l.nirDay)}</TableCell>
                      <TableCell className="py-1.5">{l.product}</TableCell>
                      <TableCell className="py-1.5">{l.unit || DASH}</TableCell>
                      {quantityCells(l)}
                      {statusBadges(receptionStatus(l), invoiceStatus(l))}
                      <TableCell className="py-1.5 whitespace-nowrap">{l.invoiceNumber || DASH}</TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{dayRo(l.invoiceDay)}</TableCell>
                      <TableCell className="py-1.5">{l.note}</TableCell>
                      <TableCell className="py-1.5 text-right"><Age days={ageDays(l.day, today)} awaiting={awaitsInvoice(l)} /></TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">{price(l.price)}</TableCell>
                      {priceCells(l, true)}
                      <TableCell className="py-1.5 text-right tabular-nums">{lei(avizValue(l))}</TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">{lei(l.invoicedValue)}</TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">{lei(uninvoicedValue(l))}</TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">{lei(receptionDiffValue(l))}</TableCell>
                      <TableCell className={cn("py-1.5 text-right tabular-nums", priceTone(priceStatus(l)))}>{signed(priceDiffValue(l), lei)}</TableCell>
                      {issuesCell(l)}
                    </TableRow>
                  ))}
                  {g.totals.map((t) => renderCells(totalCells(`Total ${g.partner}`, t), `${g.partner}-${t.unit}`))}
                  {renderCells(moneyCells(`Total ${g.partner}`, g.lines), `${g.partner}-lei`)}
                </React.Fragment>
              ))}
            </TableBody>
            {grand.length > 0 && (
              <TableFooter>
                {grand.map((t) => renderCells(totalCells("TOTAL RAPORT", t), `grand-${t.unit}`, true))}
                {renderCells(moneyCells("TOTAL RAPORT", shown), "grand-lei", true)}
              </TableFooter>
            )}
          </Table>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">Totalurile de cantități sunt separate pe unitate de măsură; valorile în lei se adună indiferent de unitate. Încărcarea durează câteva secunde, pentru că datele se citesc direct din Senior.</p>
    </div>
  );
};

export default AvizNirInvoiceReport;
