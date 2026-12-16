import React, { useMemo, useState } from "react";
import { format, startOfMonth } from "date-fns";
import { ro } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { CalendarIcon, Download, Info, Loader2, Search } from "lucide-react";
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
  avizMinusNir, filterLines, groupByPartner, invoiceStatus, nirMinusInvoiced, receptionStatus, totalsByUnit,
  INVOICE_STATUS_LABEL, RECEPTION_STATUS_LABEL,
  type AvizNirLine, type InvoiceStatus, type ReceptionStatus, type UnitTotal,
} from "@/lib/evidenta/avizNirInvoice";

const ALL = "__all__";
const DASH = "—";
const COLUMNS = [
  "Partener", "Aviz (serie și număr)", "Data avizului", "Nr. NIR", "Data NIR", "Produs", "U.M.",
  "Cantitate aviz", "Cantitate NIR", "Cantitate facturată", "Diferență aviz − NIR", "Rest nefacturat (NIR − facturat)",
  "Status recepție", "Status facturare", "Nr. factură", "Data facturii", "Observații",
] as const;
const NUMERIC_FROM = 7;
const NUMERIC_TO = 11;

const qty = (n: number | null) => (n == null ? DASH : n.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 3 }));
const dayRo = (d: string | null) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : DASH);
const cellNumber = (n: number | null) => (n == null ? DASH : Number(n.toFixed(3)));

const lineCells = (l: AvizNirLine): (string | number)[] => [
  l.partner || "Fără partener", l.documentNumber || DASH, dayRo(l.day), l.nirNumber ?? DASH, dayRo(l.nirDay), l.product, l.unit || DASH,
  cellNumber(l.avizQty), cellNumber(l.nirQty), cellNumber(l.invoicedQty), cellNumber(avizMinusNir(l)), cellNumber(nirMinusInvoiced(l)),
  RECEPTION_STATUS_LABEL[receptionStatus(l)], INVOICE_STATUS_LABEL[invoiceStatus(l)], l.invoiceNumber || DASH, dayRo(l.invoiceDay), l.note,
];
const totalCells = (label: string, t: UnitTotal): (string | number)[] => [
  label, "", "", "", "", `${t.lines} ${t.lines === 1 ? "linie" : "linii"}${t.linesWithoutAviz ? `, ${t.linesWithoutAviz} fără cantitate pe aviz` : ""}`, t.unit,
  Number(t.aviz.toFixed(3)), Number(t.nir.toFixed(3)), cellNumber(t.invoiced), Number(t.avizMinusNir.toFixed(3)), cellNumber(t.toInvoice), "", "", "", "", "",
];

const receptionTone: Record<ReceptionStatus, string> = {
  conform: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
  diferenta: "border-amber-500/50 text-amber-600 dark:text-amber-400",
  lipsa: "border-destructive/50 text-destructive",
  fara_document: "border-muted-foreground/30 text-muted-foreground",
};

const AvizNirInvoiceReport: React.FC = () => {
  const [range, setRange] = useState<DateRange | undefined>({ from: startOfMonth(new Date()), to: new Date() });
  const [partner, setPartner] = useState(ALL);
  const [reception, setReception] = useState<ReceptionStatus | typeof ALL>(ALL);
  const [invoice, setInvoice] = useState<InvoiceStatus | typeof ALL>(ALL);
  const [search, setSearch] = useState("");

  const from = range?.from ? format(range.from, "yyyy-MM-dd") : "";
  const to = range?.to ? format(range.to, "yyyy-MM-dd") : "";
  const { data, isLoading, isFetching, error, refetch } = useAvizNirReport(from, to);
  const all = data ?? [];

  const partners = useMemo(() => [...new Set(all.map((l) => l.partner.trim() || "Fără partener"))].sort((a, b) => a.localeCompare(b, "ro")), [all]);
  const shown = useMemo(
    () => filterLines(all, { partner: partner === ALL ? "" : partner, reception: reception === ALL ? "" : reception, invoice: invoice === ALL ? "" : invoice, search }),
    [all, partner, reception, invoice, search],
  );
  const groups = useMemo(() => groupByPartner(shown), [shown]);
  const grand = useMemo(() => totalsByUnit(shown), [shown]);

  const exportExcel = () => {
    const rows: (string | number)[][] = [];
    for (const g of groups) {
      g.lines.forEach((l) => rows.push(lineCells(l)));
      g.totals.forEach((t) => rows.push(totalCells(`Total ${g.partner}`, t)));
    }
    grand.forEach((t) => rows.push(totalCells("TOTAL RAPORT", t)));
    const head = [
      ["Avize intrare – aviz / NIR / facturat"],
      [`Perioada (data avizului): ${dayRo(from)} – ${dayRo(to)}`],
      ["Sursa: Senior ERP — avize de intrare, cu NIR-urile și facturile legate de fiecare linie de aviz."],
      [],
      [...COLUMNS],
    ];
    const ws = XLSX.utils.aoa_to_sheet([...head, ...rows]);
    ws["!cols"] = COLUMNS.map((_, i) => ({ wch: i === 0 || i === 5 ? 32 : i === 16 ? 28 : 18 }));
    const bold = { font: { bold: true } };
    COLUMNS.forEach((_, c) => { const cell = ws[XLSX.utils.encode_cell({ r: head.length - 1, c })]; if (cell) cell.s = bold; });
    if (ws.A1) ws.A1.s = { font: { bold: true, sz: 14 } };
    rows.forEach((row, i) => {
      if (!String(row[0]).startsWith("Total ") && row[0] !== "TOTAL RAPORT") return;
      COLUMNS.forEach((_, c) => { const cell = ws[XLSX.utils.encode_cell({ r: head.length + i, c })]; if (cell) cell.s = bold; });
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Aviz - NIR - facturat");
    XLSX.writeFile(wb, `avize-intrare-aviz-nir-facturat-${from}_${to}.xlsx`);
  };

  const renderTotal = (label: string, t: UnitTotal, key: string, strong = false) => (
    <TableRow key={key} className={cn("bg-muted/40 font-medium", strong && "font-semibold")}>
      {totalCells(label, t).map((v, i) => (
        <TableCell key={i} className={cn("py-1.5", i >= NUMERIC_FROM && i <= NUMERIC_TO && "text-right tabular-nums")}>
          {typeof v === "number" ? qty(v) : v}
        </TableCell>
      ))}
    </TableRow>
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Avize intrare – aviz / NIR / facturat</h2>
        <p className="text-sm text-muted-foreground">Detaliat pe partener și document: cantitatea de pe avizul furnizorului, cantitatea recepționată (NIR) și cantitatea facturată, citite direct din Senior.</p>
      </div>

      <Alert>
        <Info className="h-4 w-4" />
        <AlertTitle>Cum se citește raportul</AlertTitle>
        <AlertDescription className="space-y-1 text-sm">
          <p>Fiecare rând este o linie dintr-un <strong>aviz de intrare din Senior</strong>, pentru toate gestiunile. Perioada se alege după data avizului.</p>
          <p><strong>Cantitatea NIR</strong> și <strong>cantitatea facturată</strong> sunt cele legate în Senior de acea linie de aviz (NIR-ul și factura făcute din aviz). O factură introdusă separat, fără legătură cu avizul, nu apare aici, iar avizul rămâne „{INVOICE_STATUS_LABEL.nefacturat}”.</p>
          <p>Documentele anulate nu sunt luate în calcul. Cantitățile negative sunt retururi sau corecții.</p>
        </AlertDescription>
      </Alert>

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
              {(Object.keys(INVOICE_STATUS_LABEL) as InvoiceStatus[]).map((s) => <SelectItem key={s} value={s}>{INVOICE_STATUS_LABEL[s]}</SelectItem>)}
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
        <Button onClick={exportExcel} disabled={shown.length === 0} variant="outline">
          <Download className="mr-2 h-4 w-4" /> Excel
        </Button>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Raportul nu a putut fi încărcat</AlertTitle>
          <AlertDescription>{(error as Error).message || "Încearcă din nou."}</AlertDescription>
        </Alert>
      ) : null}

      <Card className="p-0 overflow-x-auto">
        <Table className="text-[12px]">
          <TableHeader>
            <TableRow>
              {COLUMNS.map((c, i) => (
                <TableHead key={c} className={cn("text-[11px] whitespace-nowrap", i >= NUMERIC_FROM && i <= NUMERIC_TO && "text-right")}>{c}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow><TableCell colSpan={COLUMNS.length} className="text-center py-8"><Loader2 className="h-5 w-5 animate-spin inline" /></TableCell></TableRow>
            ) : groups.length === 0 ? (
              <TableRow><TableCell colSpan={COLUMNS.length} className="text-center py-8 text-muted-foreground">
                {!from || !to ? "Selectează perioada." : "Nu există avize pentru filtrele selectate."}
              </TableCell></TableRow>
            ) : groups.map((g) => (
              <React.Fragment key={g.partner}>
                {g.lines.map((l) => {
                  const rs = receptionStatus(l);
                  const is = invoiceStatus(l);
                  const diff = avizMinusNir(l);
                  return (
                    <TableRow key={l.key}>
                      <TableCell className="py-1.5 font-medium">{l.partner || "Fără partener"}</TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{l.documentNumber || DASH}</TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{dayRo(l.day)}</TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{l.nirNumber ?? DASH}</TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{dayRo(l.nirDay)}</TableCell>
                      <TableCell className="py-1.5">{l.product}</TableCell>
                      <TableCell className="py-1.5">{l.unit || DASH}</TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">{qty(l.avizQty)}</TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">{qty(l.nirQty)}</TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">{qty(l.invoicedQty)}</TableCell>
                      <TableCell className={cn("py-1.5 text-right tabular-nums", rs === "diferenta" && "font-semibold text-amber-600 dark:text-amber-400", rs === "lipsa" && "font-semibold text-destructive")}>{qty(diff)}</TableCell>
                      <TableCell className={cn("py-1.5 text-right tabular-nums", is !== "facturat" && "font-semibold text-amber-600 dark:text-amber-400")}>{qty(nirMinusInvoiced(l))}</TableCell>
                      <TableCell className="py-1.5"><Badge variant="outline" className={cn("whitespace-nowrap font-normal", receptionTone[rs])}>{RECEPTION_STATUS_LABEL[rs]}</Badge></TableCell>
                      <TableCell className="py-1.5"><Badge variant="outline" className={cn("whitespace-nowrap font-normal", is === "facturat" ? receptionTone.conform : receptionTone.diferenta)}>{INVOICE_STATUS_LABEL[is]}</Badge></TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{l.invoiceNumber || DASH}</TableCell>
                      <TableCell className="py-1.5 whitespace-nowrap">{dayRo(l.invoiceDay)}</TableCell>
                      <TableCell className="py-1.5">{l.note}</TableCell>
                    </TableRow>
                  );
                })}
                {g.totals.map((t) => renderTotal(`Total ${g.partner}`, t, `${g.partner}-${t.unit}`))}
              </React.Fragment>
            ))}
          </TableBody>
          {grand.length > 0 && (
            <TableFooter>{grand.map((t) => renderTotal("TOTAL RAPORT", t, `grand-${t.unit}`, true))}</TableFooter>
          )}
        </Table>
      </Card>
      <p className="text-xs text-muted-foreground">Totalurile sunt separate pe unitate de măsură. Încărcarea durează câteva secunde, pentru că datele se citesc direct din Senior.</p>
    </div>
  );
};

export default AvizNirInvoiceReport;
