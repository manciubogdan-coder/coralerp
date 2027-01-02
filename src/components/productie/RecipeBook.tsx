import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import XLSXStyle from "xlsx-js-style";
import * as pdfjsLib from "pdfjs-dist";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Download, FileUp, Loader2, Pencil, Plus, Printer, Search, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useOrderPackaging } from "@/hooks/productie/useOrderPackaging";
import { useMixedCartons } from "@/hooks/productie/useMixedCartons";
import { useRecipes } from "@/hooks/productie/useRecipes";
import RecipeEditDialog from "./RecipeEditDialog";
import { findCarton } from "../../../supabase/functions/_shared/mixedCartons";
import { packagingUnits, resolveStorePackaging } from "../../../supabase/functions/_shared/packagingRules";
import {
  ALL_STORES, bookForLine, RECIPE_LINES, sheetOf, type RecipeLine, buildRecipeBook, scaleBook, grossNeeds, stockCheck, type StockLine, isMixed, lossFor, mainClient, manualOrders, matchMixedProduct, pickedStoresOf, sortPicked, storeLabel, toKg,
  type BookClient, type BookProduct, type LossRule, type ManualLine, type MixedRecipe, type RecipeBookOrder,
} from "@/lib/productie/recipeBook";
import { DEFAULT_SUBSTITUTIONS, priceFor, substituteBook } from "@/lib/productie/recipeSubstitution";
import { SubstitutionPanel, useRawMaterialPrices, useSubstitutionSettings } from "./RecipeSubstitutions";
import { useOrders } from "@/hooks/productie/useProductionData";
import { useProductionRealtime } from "@/hooks/productie/useProductionRealtime";
import { advanceSupplements, printState, type LiveOrder } from "@/lib/productie/recipeProgress";
import { packingRows, splitRecipePrintBook } from "@/lib/productie/recipePrints";
import { argusFetch } from "@/lib/argusApi";
import { findRecipeBox, findRecipeUnits, type RecipeBox } from "../../../supabase/functions/_shared/recipeBoxesRules";
import { findOrderPackaging, recipeOrderUnits, type PackagingMethod } from "@/lib/productie/orderPackaging";
import { supabaseCloud } from "@/integrations/supabase/cloudClient";
import { printPacking } from "./recipePrintDocs";
import { PrintTickBox, ProgressCell, useHallSessions, usePrintTicks, useSetPrinted } from "./RecipeTracking";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

const EXTRACT_URL = "https://yeniohmlmxhjzywqlidx.supabase.co/functions/v1/comenzi-extract";
const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InllbmlvaG1sbXhoanp5d3FsaWR4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc1NjM0ODgsImV4cCI6MjA5MzEzOTQ4OH0.8rNaYX5D5hk22o_bUqERO9ChJfQdJYkaKiD9UsRi1mE";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest" }).format(new Date());
const kg = (n: number, d = 2) => n.toLocaleString("ro-RO", { minimumFractionDigits: d, maximumFractionDigits: d });
const per = (n: number) => n.toLocaleString("ro-RO", { maximumFractionDigits: 4 });
const ro = (d: string) => d.split("-").reverse().join(".");
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const low = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Same key as the stock check uses for raw-material names. */
const plainKey = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const nameKey = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim().toUpperCase();

async function pages<T = any>(query: () => any): Promise<T[]> {
  const rows: T[] = [];
  while (true) {
    const { data, error } = await query().range(rows.length, rows.length + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

function useRecipeData() {
  return useQuery({
    queryKey: ["retetar-recipes"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [recipes, losses] = await Promise.all([
        pages(() => supabase.from("productie_retete").select("id, produs_id, activa, versiune, productie_produse(id, nume, descriere), productie_retete_ingrediente(cantitate_necesara, unitate_masura, productie_ingrediente(nume))").order("id")),
        pages<LossRule>(() => supabase.from("products").select("name, pt_percent").order("id")),
      ]);
      // One recipe per product: the active one, latest version first.
      const best = new Map<string, any>();
      for (const r of recipes as any[]) {
        const cur = best.get(r.produs_id);
        if (!cur || Number(r.activa) > Number(cur.activa) || (r.activa === cur.activa && Number(r.versiune) > Number(cur.versiune))) best.set(r.produs_id, r);
      }
      const list: MixedRecipe[] = [...best.values()].map((r: any) => ({
        produsId: String(r.produs_id), recipeId: String(r.id), produs: r.productie_produse?.nume || "?",
        seniorCode: r.productie_produse?.descriere?.match(/auto-import Senior ERP · cod ([^\]]+)/)?.[1]?.trim() ?? null,
        ingredients: (r.productie_retete_ingrediente || []).map((i: any) => ({ nume: i.productie_ingrediente?.nume || "?", kgPerBuc: toKg(Number(i.cantitate_necesara) || 0, i.unitate_masura) })),
      }));
      return { recipes: list, losses };
    },
  });
}

/** Store → main client (nickname from Configurări → Clienți, else company name). */
function useClientOf() {
  const clients = useQuery({
    queryKey: ["retetar-clients"],
    staleTime: 5 * 60_000,
    queryFn: () => pages(() => supabase.from("productie_clienti").select("id, nume_magazin, punct_livrare, nickname").order("id")),
  });
  return useMemo(() => {
    const exact = new Map<string, string>(), byName = new Map<string, string>();
    (clients.data || []).forEach((c: any) => {
      if (!String(c.nickname ?? "").trim()) return;
      exact.set(`${nameKey(c.nume_magazin)}||${nameKey(c.punct_livrare)}`, c.nickname);
      if (!byName.has(nameKey(c.nume_magazin))) byName.set(nameKey(c.nume_magazin), c.nickname);
    });
    const clientOf = (o: any) => mainClient(o.magazin, exact.get(`${nameKey(o.magazin)}||${nameKey(o.punct_livrare)}`) ?? byName.get(nameKey(o.magazin)));
    const stores = [...new Set((clients.data || []).map((c: any) => String(c.nume_magazin ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ro"));
    return { clientOf, stores, loading: clients.isLoading };
  }, [clients.data, clients.isLoading]);
}

const border = { style: "thin", color: { rgb: "000000" } };
const box = { top: border, bottom: border, left: border, right: border };
const HEAD = ["Nr.", "Produs", "Buc/bax", "Ingredient", "Kg / buc", "Total buc", "Kg net", "PT %", "Kg brut", "Total net produs", "Total brut produs"];

const BOOK_TITLE = "Rețete pentru comenzile primite";

function clientSheet(c: BookClient, day: string, source: string, title = BOOK_TITLE) {
  const aoa: any[][] = [[`${title.toUpperCase()} — ${c.client}`], [`Data producție: ${ro(day)} · ${source}`], [], HEAD];
  const merges: any[] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: HEAD.length - 1 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: HEAD.length - 1 } }];
  const changedRows = new Set<number>();
  c.products.forEach((p, i) => {
    const start = aoa.length;
    p.ingredients.forEach((ing, k) => {
      if (ing.nota) changedRows.add(aoa.length);
      aoa.push([
      k ? "" : i + 1, k ? "" : p.produs, k ? "" : p.bucBax ? `${p.bucBax} buc/bax` : "", ing.nota ? `${ing.nume} (${ing.nota}; rețetă ${per(ing.origKgPerBuc ?? 0)})` : ing.nume, ing.kgPerBuc, k ? "" : p.bucati,
      { f: `E${aoa.length + 1}*$F$${start + 1}`, v: ing.netKg }, ing.ptPct ?? "", { f: `G${aoa.length + 1}*(1+N(H${aoa.length + 1})/100)`, v: ing.brutKg },
      k ? "" : { f: `SUM(G${start + 1}:G${start + p.ingredients.length})`, v: p.netKg }, k ? "" : { f: `SUM(I${start + 1}:I${start + p.ingredients.length})`, v: p.brutKg },
      ]);
    });
    if (p.ingredients.length > 1) [0, 1, 2, 5, 9, 10].forEach(col => merges.push({ s: { r: start, c: col }, e: { r: aoa.length - 1, c: col } }));
  });
  const last = aoa.length;
  aoa.push(["", "TOTAL " + c.client, "", "", "", { f: `SUM(F5:F${last})`, v: c.bucati }, "", "", "", { f: `SUM(J5:J${last})`, v: c.netKg }, { f: `SUM(K5:K${last})`, v: c.brutKg }]);
  const totalRow = aoa.length - 1;
  aoa.push([], ["", "TOTAL PE MATERIE PRIMĂ", "", "Ingredient", "", "", "Kg net", "PT %", "Kg brut"]);
  const matHead = aoa.length - 1;
  c.materials.forEach(m => aoa.push(["", "", "", m.nume, "", "", m.netKg, m.ptPct ?? "", { f: `G${aoa.length + 1}*(1+N(H${aoa.length + 1})/100)`, v: m.brutKg }]));
  aoa.push([], ["", `PUNCTE DE LIVRARE (${c.stores.length})`, "", "Produs", "", "Buc"]);
  const storeHead = aoa.length - 1;
  c.stores.forEach(s => {
    const lines = c.products.flatMap(p => p.storeQty.filter(q => q.store === s).map(q => [p.produs, q.bucati] as const));
    lines.forEach(([produs, buc], k) => aoa.push(["", k ? "" : s, "", produs, "", buc]));
  });
  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws["!merges"] = merges;
  ws["!cols"] = [6, 34, 11, 24, 10, 10, 11, 7, 11, 14, 14].map(wch => ({ wch }));
  Object.keys(ws).forEach(ref => {
    if (ref.startsWith("!")) return;
    const { r, c: col } = XLSXStyle.utils.decode_cell(ref);
    const cell = ws[ref];
    const font = { name: "Arial", sz: 10 } as any;
    if (r === 0) { cell.s = { font: { name: "Arial", sz: 14, bold: true }, alignment: { horizontal: "center" } }; return; }
    if (r === 1) { cell.s = { font: { name: "Arial", sz: 10, italic: true }, alignment: { horizontal: "center" } }; return; }
    const head = r === 3 || r === matHead || r === storeHead;
    const numFmt = col === 4 ? "0.0000" : col === 5 ? "#,##0" : col === 7 ? "0" : [6, 8, 9, 10].includes(col) ? "#,##0.00" : undefined;
    cell.s = {
      font: { ...font, bold: head || r === totalRow || col === 1 || col >= 9 },
      fill: head ? { fgColor: { rgb: "D9E1F2" } } : r === totalRow ? { fgColor: { rgb: "FCE4D6" } } : changedRows.has(r) && (col === 3 || col === 4) ? { fgColor: { rgb: "FFF2CC" } } : undefined,
      border: r > matHead && col < 3 ? undefined : box,
      alignment: { vertical: "center", horizontal: head || [0, 2, 5].includes(col) ? "center" : col >= 4 ? "right" : "left", wrapText: true },
      ...(numFmt && !head ? { numFmt } : {}),
    };
  });
  return ws;
}

function exportBook(book: BookClient[], day: string, source: string, fileName: string, title = BOOK_TITLE) {
  const wb = XLSXStyle.utils.book_new();
  const used = new Set<string>();
  book.forEach(c => {
    let name = c.client.replace(/[\\/?*[\]:]/g, " ").slice(0, 28).trim() || "Client";
    for (let i = 2; used.has(name); i++) name = `${name.slice(0, 26)} ${i}`;
    used.add(name);
    XLSXStyle.utils.book_append_sheet(wb, clientSheet(c, day, source, title), name);
  });
  XLSXStyle.writeFile(wb, `${fileName} ${ro(day)}.xlsx`);
}

/** `recipesOnly`: the salad-preparation printout, only the recipe table. */
function printBook(book: BookClient[], day: string, source: string, title = BOOK_TITLE, recipesOnly = false) {
  book = splitRecipePrintBook(book);
  const th = HEAD.map(h => `<th>${esc(h)}</th>`).join("");
  const body = book.map(c => `
    <section><h1>${esc(title)} — ${esc(c.client)}</h1><p class="sub">Data producție: ${ro(day)} · ${esc(source)}</p>
    <table><thead><tr>${th}</tr></thead><tbody>
    ${c.products.map((p, i) => p.ingredients.map((ing, k) => `<tr>
      ${k ? "" : `<td rowspan="${p.ingredients.length}" class="c">${i + 1}</td><td rowspan="${p.ingredients.length}" class="b">${esc(p.produs)}</td><td rowspan="${p.ingredients.length}" class="c">${p.bucBax ? `${esc(p.bucBax)} buc/bax` : ""}</td>`}
      <td${ing.nota ? ' class="chg"' : ""}>${esc(ing.nume)}${ing.nota ? `<div class="note">${esc(ing.nota)}</div>` : ""}</td><td class="r${ing.nota ? " chg" : ""}">${per(ing.kgPerBuc)}${ing.origKgPerBuc != null ? `<div class="note"><s>${per(ing.origKgPerBuc)}</s></div>` : ""}</td>
      ${k ? "" : `<td rowspan="${p.ingredients.length}" class="c b">${p.bucati.toLocaleString("ro-RO")}</td>`}
      <td class="r">${kg(ing.netKg)}</td><td class="r">${ing.ptPct ?? "—"}</td><td class="r">${kg(ing.brutKg)}</td>
      ${k ? "" : `<td rowspan="${p.ingredients.length}" class="r b">${kg(p.netKg, 1)}</td><td rowspan="${p.ingredients.length}" class="r b">${kg(p.brutKg, 1)}</td>`}
    </tr>`).join("")).join("")}
    <tr class="t"><td></td><td colspan="4">TOTAL ${esc(c.client)}</td><td class="c">${c.bucati.toLocaleString("ro-RO")}</td><td colspan="3"></td><td class="r">${kg(c.netKg, 1)}</td><td class="r">${kg(c.brutKg, 1)}</td></tr>
    </tbody></table>${recipesOnly ? "</section>" : `
    <h2>Total pe materie primă</h2>
    <table class="m"><thead><tr><th>Ingredient</th><th>Kg net</th><th>PT %</th><th>Kg brut</th></tr></thead><tbody>
    ${c.materials.map(m => `<tr><td>${esc(m.nume)}</td><td class="r">${kg(m.netKg)}</td><td class="r">${m.ptPct ?? "—"}</td><td class="r">${kg(m.brutKg)}</td></tr>`).join("")}
    </tbody></table>
    <h2>Puncte de livrare (${c.stores.length})</h2>
    <table class="m"><thead><tr><th>Magazin</th><th>Produs</th><th>Buc</th></tr></thead><tbody>
    ${c.stores.map(s => {
      const lines = c.products.flatMap(p => p.storeQty.filter(q => q.store === s).map(q => [p.produs, q.bucati] as const));
      return lines.map(([produs, buc], k) => `<tr>${k ? "" : `<td rowspan="${lines.length}" class="b">${esc(s)}</td>`}<td>${esc(produs)}</td><td class="r">${buc.toLocaleString("ro-RO")}</td></tr>`).join("");
    }).join("")}
    </tbody></table></section>`}`).join("");
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>Rețetar ${ro(day)}</title><style>
    @page{size:A4 landscape;margin:8mm} body{font-family:Arial,sans-serif;font-size:11px;color:#000;margin:0}
    section{page-break-after:always} section:last-child{page-break-after:auto}
    h1{font-size:16px;margin:0 0 2px} h2{font-size:13px;margin:10px 0 4px} .sub{margin:0 0 6px;font-style:italic}
    table{border-collapse:collapse;width:100%} table.m{width:auto;min-width:50%} th,td{border:1px solid #000;padding:3px 5px;vertical-align:middle}
    th{background:#d9e1f2} tr{page-break-inside:avoid} .c{text-align:center} .r{text-align:right} .b{font-weight:bold} .t td{font-weight:bold;background:#fce4d6} .chg{background:#fff2cc} .note{font-size:9px;font-style:italic}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${body}</body></html>`);
  doc.close();
  setTimeout(() => { frame.contentWindow!.focus(); frame.contentWindow!.print(); setTimeout(() => frame.remove(), 1000); }, 300);
}

/** Warehouse-only printout: raw-material totals and the stores they are for, without product recipe sheets. */
function printMaterials(book: BookClient[], day: string, source: string) {
  book = splitRecipePrintBook(book);
  const body = book.map(c => `
    <section><h1>Necesar materie primă pentru magazie</h1><p class="sub">${esc(c.client)} · Data producție: ${ro(day)} · ${esc(source)}</p>
    <table><thead><tr><th>Materie primă</th><th>Kg net</th><th>PT %</th><th>Kg brut</th><th>Magazine (kg brut)</th></tr></thead><tbody>
    ${c.materials.map(m => `<tr><td class="b">${esc(m.nume)}</td><td class="r">${kg(m.netKg)}</td><td class="r">${m.ptPct ?? "—"}</td><td class="r b">${kg(m.brutKg)}</td><td>${m.stores.map(s => `<div class="store"><span>${esc(s.store)}</span><span>${kg(s.brutKg)} kg</span></div>`).join("") || "—"}</td></tr>`).join("")}
    <tr class="t"><td>TOTAL</td><td class="r">${kg(c.netKg, 1)}</td><td></td><td class="r">${kg(c.brutKg, 1)}</td><td>${c.stores.length} puncte de livrare</td></tr>
    </tbody></table></section>`).join("");
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>Necesar materie primă ${ro(day)}</title><style>
    @page{size:A4 portrait;margin:10mm} body{font-family:Arial,sans-serif;font-size:11px;color:#000;margin:0}
    section{page-break-after:always} section:last-child{page-break-after:auto}
    h1{font-size:17px;margin:0 0 3px} .sub{margin:0 0 10px;font-style:italic}
    table{border-collapse:collapse;width:100%} th,td{border:1px solid #000;padding:5px;vertical-align:top}
    th{background:#d9e1f2} tr{page-break-inside:avoid} .r{text-align:right;white-space:nowrap} .b{font-weight:bold}
    .t td{font-weight:bold;background:#fce4d6} .store{display:flex;justify-content:space-between;gap:12px;border-bottom:1px dotted #999;padding:2px 0}
    .store:last-child{border-bottom:0} *{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${body}</body></html>`);
  doc.close();
  setTimeout(() => { frame.contentWindow!.focus(); frame.contentWindow!.print(); setTimeout(() => frame.remove(), 1000); }, 300);
}

/** Opens the Configurări recipe form for one recipe, loaded from the full recipe list. */
function EditRecipeById({ recipeId, onClose }: { recipeId: string; onClose: () => void }) {
  const recipes = useRecipes();
  const recipe = (recipes.data || []).find(r => r.id === recipeId) ?? null;
  if (!recipe) return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Editează rețeta</DialogTitle></DialogHeader>
        {recipes.isLoading
          ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Se încarcă rețeta…</div>
          : <p className="text-sm text-destructive">{recipes.error ? `Nu am putut încărca rețeta: ${(recipes.error as Error).message}` : "Rețeta nu a fost găsită."}</p>}
      </DialogContent>
    </Dialog>
  );
  return <RecipeEditDialog open onOpenChange={o => !o && onClose()} recipe={recipe} />;
}

// ---------- How sheets are summed: per client, or all stores together with the stores the user ticks ----------

type ViewMode = "client" | "total";
const MODE_KEY = "retetar-mod-insumare-v1";
const SUBS_KEY = "retetar-aplica-inlocuiri-v1";

/** Tick the stores to sum together; unticked stores get their own sheet. */
function StorePicker({ stores, unticked, setUnticked }: {
  stores: { store: string; client: string; bucati: number }[];
  unticked: string[]; setUnticked: (f: (u: string[]) => string[]) => void;
}) {
  const [q, setQ] = useState("");
  const out = new Set(unticked);
  const toggle = (list: string[], on: boolean) => setUnticked(u => on ? u.filter(s => !list.includes(s)) : [...new Set([...u, ...list])]);
  const byClient = useMemo(() => {
    const s = low(q.trim());
    const m = new Map<string, typeof stores>();
    stores.filter(r => !s || low(r.store).includes(s) || low(r.client).includes(s))
      .sort((a, b) => a.store.localeCompare(b.store, "ro"))
      .forEach(r => { if (!m.has(r.client)) m.set(r.client, []); m.get(r.client)!.push(r); });
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "ro"));
  }, [stores, q]);
  const picked = stores.filter(s => !out.has(s.store));
  const sum = (l: typeof stores) => l.reduce((t, x) => t + x.bucati, 0).toLocaleString("ro-RO");

  return (
    <Card>
      <CardContent className="pt-4 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-bold">Ce magazine însumez împreună</h3>
          <span className="text-sm text-muted-foreground">Bifate: {picked.length} din {stores.length} · {sum(picked)} buc</span>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setUnticked(() => [])}>Bifează toate</Button>
            <Button size="sm" variant="outline" onClick={() => setUnticked(() => stores.map(s => s.store))}>Debifează toate</Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Magazinele bifate se adună într-o singură foaie. Cele debifate apar într-o a doua foaie, „Celelalte magazine", pe care o printezi separat.</p>
        <div className="relative w-64"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={e => setQ(e.target.value)} placeholder="Caută magazin" className="pl-8" /></div>
        {!stores.length && <p className="text-sm text-muted-foreground">Nu există magazine cu produse mixte pentru filtrele alese.</p>}
        <div className="max-h-80 overflow-y-auto space-y-3 pr-1">
          {byClient.map(([client, rows]) => {
            const all = rows.every(r => !out.has(r.store)), some = rows.some(r => !out.has(r.store));
            return (
              <div key={client}>
                <label className="flex items-center gap-2 border-b pb-1 mb-1 text-sm font-semibold cursor-pointer">
                  <Checkbox checked={all ? true : some ? "indeterminate" : false} onCheckedChange={v => toggle(rows.map(r => r.store), v === true)} aria-label={`Toate magazinele ${client}`} />
                  <span className="flex-1">{client} <span className="font-normal text-muted-foreground">({rows.length})</span></span>
                </label>
                <div className="grid gap-x-6 sm:grid-cols-2">
                  {rows.map(r => (
                    <label key={r.store} className="flex items-center gap-2 py-0.5 text-sm cursor-pointer">
                      <Checkbox checked={!out.has(r.store)} onCheckedChange={v => toggle([r.store], v === true)} aria-label={r.store} />
                      <span className="flex-1">{r.store}</span>
                      <span className="tabular-nums text-muted-foreground">{r.bucati.toLocaleString("ro-RO")} buc</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

// ---------- Stock check: start-of-day stock for today/past days, current warehouse stock for future days ----------

type StockSource = { lines: StockLine[]; label: string; fallback: boolean };

function useStockFor(day: string) {
  return useQuery({
    queryKey: ["retetar-stock", day],
    staleTime: 60_000,
    queryFn: async (): Promise<StockSource> => {
      const toLines = (rows: any[]) => rows.map(r => ({ name: String(r.name ?? ""), kg: toKg(Number(r.quantity) || 0, r.unit) })).filter(l => l.kg > 0);
      const current = async () => toLines(await pages(() => supabase.from("inventory").select("name, quantity, unit").gt("quantity", 0).order("id")));
      if (day > today()) return { lines: await current(), label: `Stocul curent din depozit (acum), pentru ${ro(day)}`, fallback: false };
      const snap = toLines(await pages(() => (supabase as any).from("daily_stock_snapshots").select("name, quantity, unit").eq("snapshot_date", day).gt("quantity", 0).order("id")));
      if (snap.length) return { lines: snap, label: `Stocul de început de zi ${ro(day)}`, fallback: false };
      return { lines: await current(), label: `Stocul curent din depozit — nu există stoc de început de zi pentru ${ro(day)}`, fallback: true };
    },
  });
}

function StockCheckPanel({ check, source, loading, error, afterSubs }: {
  check: ReturnType<typeof stockCheck>; source?: StockSource; loading: boolean; error: unknown; afterSubs?: boolean;
}) {
  const short = check.rows.filter(r => r.status === "short"), tight = check.rows.filter(r => r.status === "tight");
  const [open, setOpen] = useState(false);
  if (!check.rows.length) return null;
  return (
    <Card className={short.length ? "border-destructive border-2" : tight.length ? "border-crm-warning border-2" : undefined}>
      <CardContent className="pt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {short.length ? <AlertTriangle className="h-5 w-5 text-destructive" /> : tight.length ? <AlertTriangle className="h-5 w-5 text-crm-warning" /> : <CheckCircle2 className="h-5 w-5 text-primary" />}
          <h3 className="font-bold">Îmi ajunge materia primă?{afterSubs && <span className="ml-1 text-sm font-normal text-muted-foreground">(după înlocuiri)</span>}</h3>
          <span className={`text-sm font-semibold ${short.length ? "text-destructive" : tight.length ? "text-crm-warning" : "text-primary"}`}>
            {loading ? "Se încarcă stocul…" : short.length ? `NU — lipsesc ${short.length} materii prime` : tight.length ? "Da pentru foile afișate, dar nu și pentru restul comenzilor zilei" : "Da, ajunge tot"}
          </span>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setOpen(o => !o)}>{open ? "Ascunde detaliile" : "Arată detaliile"}</Button>
        </div>
        {source && <p className={`text-xs ${source.fallback ? "text-crm-warning font-medium" : "text-muted-foreground"}`}>Comparat cu: {source.label}. Necesarul e brut (cu PT %). Recepțiile care încă n-au intrat nu sunt adunate.</p>}
        {error && <p className="text-sm text-destructive">Nu am putut citi stocul: {(error as Error).message}</p>}
        {!loading && short.length > 0 && (
          <div className="rounded-md bg-destructive/10 p-3 space-y-2">
            <div className="text-sm font-bold text-destructive">Nu ajunge: {short.map(r => `${r.nume} (ai ${kg(r.stockKg, 1)} kg, trebuie ${kg(r.needKg, 1)} kg, lipsă ${kg(-r.leftKg, 1)} kg)`).join(" · ")}</div>
            {check.shortages.length > 0 && (
              <div>
                <div className="text-sm font-semibold text-destructive">Magazine care rămân fără marfă ({check.shortages.length}):</div>
                <ul className="mt-1 grid gap-x-6 gap-y-0.5 text-sm md:grid-cols-2">
                  {check.shortages.map(s => (
                    <li key={`${s.sheet}|${s.store}`} className="text-destructive">
                      <span className="font-semibold">{s.store}</span>
                      {" — "}{s.missing.map(m => `${m.nume}: lipsă ${kg(m.shortKg, 1)} din ${kg(m.needKg, 1)} kg`).join(", ")}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">Stocul e împărțit în ordinea foilor de mai jos și, în fiecare foaie, a magazinelor în ordine alfabetică. În „Centralizat”, magazinele bifate primesc primele.</p>
              </div>
            )}
          </div>
        )}
        {open && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead className="bg-muted"><tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1.5">
                <th>Materie primă</th><th>Necesar foi (kg brut)</th><th>Stoc (kg)</th><th>Rămâne (kg)</th><th>Alte comenzi ale zilei (kg)</th><th>Rămâne după tot (kg)</th><th>Stare</th>
              </tr></thead>
              <tbody>{check.rows.map(r => (
                <tr key={r.key} className={`[&>td]:border [&>td]:px-2 [&>td]:py-1 ${r.status === "short" ? "bg-destructive/10 text-destructive font-semibold" : r.status === "tight" ? "bg-crm-warning/10" : ""}`}>
                  <td title={r.stockNames.length ? `Loturi din stoc: ${r.stockNames.join(", ")}` : "Nu am găsit materia primă în stoc"}>{r.nume}</td>
                  <td className="text-right tabular-nums">{kg(r.needKg, 1)}</td>
                  <td className="text-right tabular-nums">{kg(r.stockKg, 1)}{!r.stockNames.length && <span className="ml-1 text-xs">(negăsit)</span>}</td>
                  <td className="text-right tabular-nums">{kg(r.leftKg, 1)}</td>
                  <td className="text-right tabular-nums">{r.otherKg ? kg(r.otherKg, 1) : "—"}</td>
                  <td className={`text-right tabular-nums ${r.leftAfterOtherKg < 0 ? "text-destructive font-semibold" : ""}`}>{kg(r.leftAfterOtherKg, 1)}</td>
                  <td className={r.status === "tight" ? "text-crm-warning font-semibold" : undefined}>{r.status === "short" ? "NU AJUNGE" : r.status === "tight" ? "Ajunge doar pentru foi" : "Ajunge"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function useSeniorRecipeBoxes() {
  return useQuery({
    queryKey: ['retetar-senior-boxes-v2'], staleTime: 5 * 60_000, retry: 1,
    queryFn: () => argusFetch<{ boxes: RecipeBox[]; checked: number }>('retetar_boxes'),
  });
}

/** Shared sheet view: search by product and client, Excel/print for all or one client, edit recipes. */
function BookPanel({ orders, recipes, losses, clientOf, unitsOf, day, source, fileName, empty, live }: {
  orders: RecipeBookOrder[]; recipes: MixedRecipe[]; losses: LossRule[];
  clientOf: (o: any) => string; unitsOf: (o: any) => string | null;
  day: string; source: string; fileName: string; empty: string;
  /** Real orders only: the day's production list (operator figures), for print ticks, hall progress and the supplement above the advance. */
  live?: { orders: LiveOrder[] | undefined; error: unknown };
}) {
  const [params, setParams] = useSearchParams();
  const selectedLine: RecipeLine = RECIPE_LINES.find(l => l === params.get('retetar_linie')) ?? 'Rețete mixte';
  const [productQ, setProductQ] = useState("");
  const [clientQ, setClientQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewMode>(() => {
    const saved = localStorage.getItem(MODE_KEY);
    return saved === "total" ? saved : "client";
  });
  const [unticked, setUnticked] = useState<string[]>([]);
  useEffect(() => { localStorage.setItem(MODE_KEY, mode); }, [mode]);

  const allClients = useMemo(() => [...new Set((Array.isArray(orders) ? orders : []).map(clientOf))].sort((a, b) => a.localeCompare(b, "ro")), [orders, clientOf]);
  const shown = useMemo(() => {
    const pq = low(productQ.trim()), cq = low(clientQ.trim());
    const names = new Map(recipes.map(r => [r.produsId, low(r.produs)]));
    return (Array.isArray(orders) ? orders : []).filter(o =>
      (!pq || (names.get(String(o.produs_id)) || "").includes(pq)) &&
      (!cq || low(clientOf(o)).includes(cq) || low(o.magazin).includes(cq)));
  }, [orders, recipes, clientOf, productQ, clientQ]);
  const methods = useQuery({
    queryKey: ["retetar-packaging-methods"], staleTime: 5 * 60_000,
    queryFn: async () => {
      const rows: PackagingMethod[] = [];
      while (true) {
        const { data, error } = await supabaseCloud.from("packaging_methods").select("client_name, product_name, weight, units_per_case, tertiary_packaging").order("id").range(rows.length, rows.length + 999);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < 1000) return rows;
      }
    },
  });
  const seniorBoxes = useSeniorRecipeBoxes();
  const effectiveUnitsOf = useMemo(() => {
    const byId = new Map(recipes.map(r => [r.produsId, r]));
    return (o: RecipeBookOrder) => {
      const r = byId.get(String(o.produs_id));
      return packagingUnits(unitsOf(o)) ?? findRecipeUnits(r?.produs ?? '', seniorBoxes.data?.boxes ?? [], r?.seniorCode, r?.produsId)
        ?? recipeOrderUnits(o.magazin, r?.produs ?? '', null, methods.data ?? []);
    };
  }, [recipes, unitsOf, methods.data, seniorBoxes.data]);
  const baseBook = useMemo(() => {
    if (mode === "total") return sortPicked(buildRecipeBook(shown, recipes, losses, pickedStoresOf(unticked), effectiveUnitsOf));
    return buildRecipeBook(shown, recipes, losses, clientOf, effectiveUnitsOf);
  }, [shown, recipes, losses, clientOf, effectiveUnitsOf, mode, unticked]);
  // Stores with mixed products in the current filter, for ticking which ones are summed together.
  const storeRows = useMemo(() => {
    if (mode !== "total") return [];
    const clientByStore = new Map<string, string>();
    shown.forEach(o => { const s = storeLabel(o); if (s && !clientByStore.has(s)) clientByStore.set(s, clientOf(o)); });
    const qty = new Map<string, number>();
    buildRecipeBook(shown, recipes, losses, () => ALL_STORES, effectiveUnitsOf).forEach(c => c.products.forEach(p => p.storeQty.forEach(s => qty.set(s.store, (qty.get(s.store) || 0) + s.bucati))));
    return [...qty.entries()].map(([store, bucati]) => ({ store, bucati, client: clientByStore.get(store) || "" }));
  }, [mode, shown, recipes, losses, clientOf, effectiveUnitsOf]);

  const stock = useStockFor(day);
  const other = useMemo(() => {
    const inShown = new Set(shown);
    return grossNeeds((Array.isArray(orders) ? orders : []).filter(o => !inShown.has(o)), recipes, losses);
  }, [shown, orders, recipes, losses]);
  // Missing raw material: replace it, or put more of the recipe's cheaper ingredients.
  const subSettings = useSubstitutionSettings();
  const prices = useRawMaterialPrices();
  const [applySubs, setApplySubs] = useState(() => localStorage.getItem(SUBS_KEY) !== "0");
  useEffect(() => { localStorage.setItem(SUBS_KEY, applySubs ? "1" : "0"); }, [applySubs]);
  const subs = useMemo(() => {
    // Mono materials are reserved, never substituted as if they were mixed salads.
    const reserved = new Map(other);
    baseBook.forEach(c => c.products.filter(p => p.line !== 'Rețete mixte').forEach(p => p.ingredients.forEach(i => {
      const k = plainKey(i.nume); reserved.set(k, (reserved.get(k) ?? 0) + i.brutKg);
    })));
    return substituteBook(bookForLine(baseBook, 'Rețete mixte'), {
      stock: stock.data?.lines ?? null, other: reserved, settings: subSettings.data ?? DEFAULT_SUBSTITUTIONS,
      priceOf: n => priceFor(n, prices.data?.prices ?? []), ptOf: n => lossFor(n, losses),
    });
  }, [baseBook, stock.data, other, subSettings.data, prices.data, losses]);
  const allBook = useMemo(() => !applySubs ? baseBook : baseBook.map(c => {
    const changed = new Map(subs.book.find(s => s.client === c.client)?.products.map(p => [p.produsId, p]) ?? []);
    return sheetOf(c.client, c.products.map(p => changed.get(p.produsId) ?? p));
  }), [applySubs, baseBook, subs.book]);
  const book = useMemo(() => bookForLine(allBook, selectedLine), [allBook, selectedLine]);
  const ingredientNames = useMemo(() => [...new Set(recipes.flatMap(r => r.ingredients.map(i => i.nume.trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ro")), [recipes]);
  const check = useMemo(() => stockCheck(allBook, stock.data?.lines ?? [], other), [allBook, stock.data, other]);
  const shortBySheet = useMemo(() => {
    const m = new Map<string, number>();
    check.shortages.forEach(s => m.set(s.sheet, (m.get(s.sheet) || 0) + 1));
    return m;
  }, [check]);
  const shortMat = useMemo(() => new Set(check.rows.filter(r => r.status === "short").map(r => r.key)), [check]);

  // Follow-up of real orders: printed and handed to the hall, made in the hall, asked above the advance.
  const tracked = !!live;
  const ticks = usePrintTicks(day, tracked);
  const setPrinted = useSetPrinted(day);
  const onTick = (printed: boolean, products: BookProduct[]) => setPrinted.mutate({ printed, products });
  const liveById = useMemo(() => live?.orders ? new Map(live.orders.map(o => [String(o.id), o])) : undefined, [live?.orders]);
  const sessions = useHallSessions(day, useMemo(() => book.flatMap(c => c.products.flatMap(p => p.orderIds ?? [])), [book]), tracked);
  const supplement = useMemo(() => live?.orders ? advanceSupplements(live.orders) : null, [live?.orders]);
  const storeOfOrder = useMemo(() => new Map((Array.isArray(orders) ? orders : []).filter(o => o.id).map(o => [String(o.id), storeLabel(o)])), [orders]);
  const supBook = useMemo(() => !supplement?.byOrder.size ? [] : scaleBook(book, (_c, p) => {
    const perStore = new Map<string, number>();
    (p.orderIds ?? []).forEach(id => { const q = supplement.byOrder.get(id), st = storeOfOrder.get(id); if (q && st) perStore.set(st, (perStore.get(st) || 0) + q); });
    return [...perStore].map(([store, bucati]) => ({ store, bucati }));
  }), [book, supplement, storeOfOrder]);
  const firmQty = useMemo(() => new Map(book.flatMap(c => c.products.map(p => [`${c.client}|${p.produsId}`, p.bucati] as const))), [book]);
  const SUP_TITLE = "Supliment peste producția în avans — pentru magazie";
  const SUP_SOURCE = "doar bucățile cerute de comenzile ferme peste avans";

  // The four printouts: salad preparation, warehouse, end of line (per main partner), picking (per delivery point).
  const missingBoxes = useMemo(() => seniorBoxes.data ? [...new Set(allBook.flatMap(c => c.products
    .filter(p => !findRecipeBox(p.produs, seniorBoxes.data.boxes, p.seniorCode, p.produsId)).map(p => p.produs)))].sort() : [], [allBook, seniorBoxes.data]);
  const packInfo = useMemo(() => {
    const byStore = new Map<string, { magazin: string; partner: string }>();
    shown.forEach(o => { const s = storeLabel(o); if (s && !byStore.has(s)) byStore.set(s, { magazin: String(o.magazin ?? ""), partner: clientOf(o) }); });
    return {
      partnerOf: (store: string) => byStore.get(store)?.partner ?? "",
      boxOf: (produs: string, store: string, product?: BookProduct) => {
        const m = findOrderPackaging({ magazin: byStore.get(store)?.magazin ?? store, cantitate: 0, productie_produse: { nume: produs } }, methods.data || []);
        return { units: m?.units_per_case, box: findRecipeBox(produs, seniorBoxes.data?.boxes ?? [], product?.seniorCode, product?.produsId) };
      },
    };
  }, [shown, clientOf, methods.data, seniorBoxes.data]);
  const printButtons = (b: BookClient[], size: "sm" | "default", scope: string) => (<>
    <Button size={size} variant="outline" disabled={!b.length} aria-label={`Print preparare salate${scope}`} title="Doar rețetarul pentru linia aleasă" onClick={() => printBook(b, day, source, "Preparare", true)}><Printer className="h-4 w-4 mr-1" />1 · Preparare</Button>
    <Button size={size} variant="outline" disabled={!b.length} aria-label={`Print magazie${scope}`} title="Doar totalul pe materie primă" onClick={() => printMaterials(b, day, source)}><Printer className="h-4 w-4 mr-1" />2 · Magazie</Button>
    <Button size={size} variant="outline" disabled={!b.length || seniorBoxes.isPending || seniorBoxes.isError} aria-label={`Print capăt de linie${scope}`} title="Pe partener central: produs, bucăți, baxare, număr de baxuri, tip cutie" onClick={() => printPacking(packingRows(b, packInfo, false), "line", day, source)}><Printer className="h-4 w-4 mr-1" />3 · Capăt de linie</Button>
    <Button size={size} variant="outline" disabled={!allBook.length || seniorBoxes.isPending || seniorBoxes.isError} aria-label={`Print picking${scope}`} title="Toate liniile împreună, cu fiecare punct de livrare separat" onClick={() => printPacking(packingRows(scope ? allBook.filter(c => b.some(s => s.client === c.client)) : allBook, packInfo, true), "picking", day, source)}><Printer className="h-4 w-4 mr-1" />4 · Picking complet</Button>
  </>);

  return (
    <div className="space-y-3">
      <Tabs value={selectedLine} onValueChange={v => setParams(prev => { const next = new URLSearchParams(prev); next.set('retetar_linie', v); return next; })}>
        <TabsList className="flex flex-wrap h-auto justify-start">
          {RECIPE_LINES.map((line, i) => <TabsTrigger key={line} value={line}>{i + 1} · {line} ({bookForLine(allBook, line).reduce((s, c) => s + c.products.length, 0)})</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <p className="text-xs text-muted-foreground">Preparare, Magazie și Capăt de linie listează doar fila aleasă. Picking complet include toate cele patru linii pentru clienții filtrați, cu punctele de livrare separate.</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Foi separate pentru toate liniile:</span>
        <Button size="sm" variant="outline" disabled={!allBook.length} onClick={() => printBook(allBook, day, source, 'Preparare', true)}>Preparare · toate liniile</Button>
        <Button size="sm" variant="outline" disabled={!allBook.length} onClick={() => printMaterials(allBook, day, source)}>Magazie · toate liniile</Button>
        <Button size="sm" variant="outline" disabled={!allBook.length || seniorBoxes.isPending || seniorBoxes.isError} onClick={() => printPacking(packingRows(allBook, packInfo, false), 'line', day, source)}>Capăt de linie · toate liniile</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Însumează:</span>
        {([["client", "Pe client"], ["total", "Centralizat pe produse"]] as const).map(([v, label]) => (
          <Button key={v} size="sm" variant={mode === v ? "default" : "outline"} aria-pressed={mode === v} onClick={() => setMode(v)}>{label}</Button>
        ))}
      </div>
      {mode === "total" && <StorePicker stores={storeRows} unticked={unticked} setUnticked={setUnticked} />}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input aria-label="Caută produs" value={productQ} onChange={e => setProductQ(e.target.value)} placeholder="Caută produs" className="pl-8 w-56" />
        </div>
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input aria-label="Caută client sau magazin" list="retetar-clienti" value={clientQ} onChange={e => setClientQ(e.target.value)} placeholder="Caută client sau magazin" className="pl-8 w-64" />
          <datalist id="retetar-clienti">{allClients.map(c => <option key={c} value={c} />)}</datalist>
        </div>
        {(productQ || clientQ) && <Button variant="ghost" size="sm" onClick={() => { setProductQ(""); setClientQ(""); }}><X className="h-4 w-4 mr-1" />Șterge filtrele</Button>}
        <div className="ml-auto flex flex-wrap gap-2">
          {printButtons(book, "default", "")}
          <Button onClick={() => exportBook(book, day, source, fileName)} disabled={!book.length}><Download className="h-4 w-4 mr-1" />Export Excel</Button>
        </div>
      </div>
      {stock.isLoading ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Verific stocul de materie primă…</div>
        : <StockCheckPanel check={check} source={stock.data} loading={stock.isLoading} error={stock.error} afterSubs={applySubs && subs.changes.length > 0} />}
      {!stock.isLoading && baseBook.length > 0 && (
        <SubstitutionPanel changes={subs.changes} costDelta={subs.costDelta} unpriced={subs.unpriced} applied={applySubs} setApplied={setApplySubs} prices={prices} ingredients={ingredientNames} />
      )}
      {seniorBoxes.isPending && <p className="text-sm text-muted-foreground">Verific cutiile din rețetele Senior…</p>}
      {!!seniorBoxes.error && <p className="text-sm text-destructive">Nu am putut verifica cutiile din Senior: {(seniorBoxes.error as Error).message}. Listările de ambalare sunt oprite până la citirea rețetelor.</p>}
      {!!missingBoxes.length && <details className="text-sm text-destructive"><summary>{missingBoxes.length} produse fără cutie identificată în rețeta Senior</summary><ul className="list-disc pl-5">{missingBoxes.map(p => <li key={p}>{p}</li>)}</ul></details>}
      {!!methods.error && <p className="text-sm text-destructive">Nu am putut citi modurile de ambalare: {(methods.error as Error).message}. Baxarea existentă pe comandă rămâne păstrată.</p>}
      {tracked && !!live?.error && <p className="text-sm text-destructive">Nu am putut citi producția din hală: {(live.error as Error).message}. Foile de mai jos rămân corecte, dar fără „Făcut în hală” și fără suplimentul peste avans.</p>}
      {tracked && !!ticks.error && <p className="text-sm text-destructive">Nu am putut citi bifele de printare: {(ticks.error as Error).message}</p>}
      {supBook.length > 0 && (
        <Card className="border-2 border-crm-warning">
          <CardContent className="pt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h3 className="text-lg font-bold">Supliment peste avans</h3>
              <span className="text-sm text-muted-foreground">{supBook.reduce((s, c) => s + c.bucati, 0).toLocaleString("ro-RO")} buc · {kg(supBook.reduce((s, c) => s + c.brutKg, 0), 1)} kg brut de dat de la magazie</span>
              <div className="ml-auto flex gap-2">
                <Button size="sm" variant="outline" onClick={() => printBook(supBook, day, SUP_SOURCE, SUP_TITLE)}><Printer className="h-4 w-4 mr-1" />Printează suplimentul</Button>
                <Button size="sm" variant="outline" onClick={() => exportBook(supBook, day, SUP_SOURCE, "Supliment peste avans", SUP_TITLE)}><Download className="h-4 w-4 mr-1" />Excel</Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Producția a fost băgată în avans, iar comenzile ferme venite apoi cer mai mult. Aici sunt doar bucățile peste avans, cu aceleași rețete ca în foile de mai jos (care arată în continuare toată comanda).</p>
            {supBook.map(c => (
              <div key={c.client} className="overflow-x-auto">
                <div className="text-sm font-semibold mb-1">{c.client}</div>
                <table className="w-full text-sm border-collapse">
                  <thead className="bg-muted"><tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1.5"><th>Produs</th><th>Supliment buc</th><th>Ingredient</th><th>Kg / buc</th><th>Kg net</th><th>PT %</th><th>Kg brut</th></tr></thead>
                  <tbody>
                    {c.products.map(p => p.ingredients.map((ing, k) => (
                      <tr key={`${p.produsId}-${k}`} className="[&>td]:border [&>td]:px-2 [&>td]:py-1">
                        {k === 0 && <>
                          <td rowSpan={p.ingredients.length} className="font-semibold">
                            {p.produs}
                            <div className="text-[11px] font-normal text-muted-foreground tabular-nums">comandă fermă {(firmQty.get(`${c.client}|${p.produsId}`) ?? 0).toLocaleString("ro-RO")} buc · acoperit din avans {((firmQty.get(`${c.client}|${p.produsId}`) ?? 0) - p.bucati).toLocaleString("ro-RO")} buc</div>
                          </td>
                          <td rowSpan={p.ingredients.length} className="text-center font-bold tabular-nums">{p.bucati.toLocaleString("ro-RO")}</td>
                        </>}
                        <td>{ing.nume}{ing.nota && <div className="text-[11px] font-medium text-crm-warning">{ing.nota}</div>}</td>
                        <td className="text-right tabular-nums">{per(ing.kgPerBuc)}</td>
                        <td className="text-right tabular-nums">{kg(ing.netKg)}</td>
                        <td className="text-right tabular-nums">{ing.ptPct ?? "—"}</td>
                        <td className="text-right tabular-nums">{kg(ing.brutKg)}</td>
                      </tr>
                    )))}
                    <tr className="bg-muted font-bold [&>td]:border [&>td]:px-2 [&>td]:py-1"><td>TOTAL</td><td className="text-center tabular-nums">{c.bucati.toLocaleString("ro-RO")}</td><td colSpan={2}></td><td className="text-right tabular-nums">{kg(c.netKg, 1)}</td><td></td><td className="text-right tabular-nums">{kg(c.brutKg, 1)}</td></tr>
                  </tbody>
                </table>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      {!book.length && <p className="text-sm text-muted-foreground">{orders.length && (productQ || clientQ) ? "Nimic nu corespunde filtrelor." : empty}</p>}
      {book.map(c => (
        <Card key={c.client}>
          <CardContent className="pt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h3 className="text-lg font-bold">{c.client}</h3>
              {!!shortBySheet.get(c.client) && <span className="inline-flex items-center gap-1 rounded-md bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground"><AlertTriangle className="h-3.5 w-3.5" />Nu ajunge materia primă la {shortBySheet.get(c.client)} {shortBySheet.get(c.client) === 1 ? "magazin" : "magazine"}</span>}
              <span className="text-sm text-muted-foreground">{c.bucati.toLocaleString("ro-RO")} buc · {kg(c.netKg, 1)} kg net · {kg(c.brutKg, 1)} kg brut · <span title={c.stores.join("\n")}>{c.stores.length} {c.stores.length === 1 ? "punct de livrare" : "puncte de livrare"}</span></span>
              {tracked && ticks.data && (() => {
                const done = c.products.filter(p => printState(p, ticks.data!).state === "printed").length;
                return (
                  <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <Checkbox aria-label={`Toată foaia ${c.client} printată și dată în hală`} disabled={setPrinted.isPending}
                      checked={done === c.products.length ? true : done > 0 ? "indeterminate" : false}
                      onCheckedChange={() => onTick(done !== c.products.length, c.products)} />
                    Printat și dat în hală <span className="text-muted-foreground tabular-nums">({done}/{c.products.length})</span>
                  </label>
                );
              })()}
              <div className="ml-auto flex flex-wrap gap-2">
                {printButtons([c], "sm", ` ${c.client}`)}
                <Button size="sm" variant="outline" onClick={() => exportBook([c], day, source, `${fileName} ${c.client.replace(/[\\/?*[\]:"<>|]/g, " ").trim()}`)}><Download className="h-4 w-4 mr-1" />Excel</Button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead className="bg-muted"><tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1.5">{tracked && <th>Printat</th>}{HEAD.map(h => <th key={h}>{h}</th>)}{tracked && <th>Făcut în hală</th>}</tr></thead>
                <tbody>
                  {c.products.map((p, i) => p.ingredients.map((ing, k) => (
                    <tr key={`${p.produsId}-${k}`} className="[&>td]:border [&>td]:px-2 [&>td]:py-1">
                      {k === 0 && <>
                        {tracked && <td rowSpan={p.ingredients.length} className="text-center align-middle"><PrintTickBox p={p} ticks={ticks.data} onSet={onTick} busy={setPrinted.isPending} /></td>}
                        <td rowSpan={p.ingredients.length} className="text-center">{i + 1}</td>
                        <td rowSpan={p.ingredients.length} className="font-semibold" title={p.stores.join("\n")}>
                          <div className="flex items-start gap-1">
                            <span className="flex-1">{p.produs}</span>
                            {p.recipeId && <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0" aria-label={`Editează rețeta ${p.produs}`} title="Editează rețeta" onClick={() => setEditing(p.recipeId!)}><Pencil className="h-3.5 w-3.5" /></Button>}
                          </div>
                          <details className="text-[11px] font-normal text-muted-foreground">
                            <summary className="cursor-pointer">{p.stores.length} {p.stores.length === 1 ? "punct de livrare" : "puncte de livrare"}</summary>
                            <ul className="mt-1 space-y-0.5">{p.storeQty.map(s => <li key={s.store} className="flex justify-between gap-2"><span>{s.store}</span><span className="tabular-nums">{s.bucati.toLocaleString("ro-RO")} buc</span></li>)}</ul>
                          </details>
                        </td>
                        <td rowSpan={p.ingredients.length} className="text-center">{p.bucBax ? `${p.bucBax} buc/bax` : "—"}</td>
                      </>}
                      <td className={shortMat.has(plainKey(ing.nume)) ? "bg-destructive/10 text-destructive font-semibold" : ing.nota ? "bg-crm-warning/15" : undefined} title={shortMat.has(plainKey(ing.nume)) ? "Nu ajunge în stoc" : undefined}>
                        {ing.nume}
                        {ing.nota && <div className="text-[11px] font-medium text-crm-warning">{ing.nota}</div>}
                      </td>
                      <td className={`text-right tabular-nums ${ing.nota ? "bg-crm-warning/15" : ""}`}>
                        {per(ing.kgPerBuc)}
                        {ing.origKgPerBuc != null && <div className="text-[11px] text-muted-foreground line-through">{per(ing.origKgPerBuc)}</div>}
                      </td>
                      {k === 0 && <td rowSpan={p.ingredients.length} className="text-center font-bold tabular-nums">{p.bucati.toLocaleString("ro-RO")}</td>}
                      <td className="text-right tabular-nums">{kg(ing.netKg)}</td>
                      <td className={`text-right tabular-nums ${ing.ptPct == null ? "text-destructive" : ""}`} title={ing.ptPct == null ? "PT nesetat în nomenclatorul de materii prime" : undefined}>{ing.ptPct ?? "—"}</td>
                      <td className="text-right tabular-nums">{kg(ing.brutKg)}</td>
                      {k === 0 && <>
                        <td rowSpan={p.ingredients.length} className="text-right font-bold tabular-nums">{kg(p.netKg, 1)}</td>
                        <td rowSpan={p.ingredients.length} className="text-right font-bold tabular-nums">{kg(p.brutKg, 1)}</td>
                        {tracked && <td rowSpan={p.ingredients.length} className="align-top"><ProgressCell p={p} byId={liveById} sessions={sessions.data} /></td>}
                      </>}
                    </tr>
                  )))}
                  <tr className="bg-muted font-bold [&>td]:border [&>td]:px-2 [&>td]:py-1">
                    {tracked && <td></td>}<td></td><td colSpan={4}>TOTAL {c.client}</td><td className="text-center tabular-nums">{c.bucati.toLocaleString("ro-RO")}</td><td colSpan={3}></td>
                    <td className="text-right tabular-nums">{kg(c.netKg, 1)}</td><td className="text-right tabular-nums">{kg(c.brutKg, 1)}</td>{tracked && <td></td>}
                  </tr>
                </tbody>
              </table>
            </div>
            <details>
              <summary className="cursor-pointer text-sm font-medium">Total pe materie primă ({c.materials.length})</summary>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <p className="text-xs text-muted-foreground">Listare separată pentru magazie, fără rețetele pe produse.</p>
                <Button size="sm" variant="outline" className="ml-auto" onClick={() => printMaterials([c], day, source)}><Printer className="h-4 w-4 mr-1" />Printează pentru magazie</Button>
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="mt-2 text-sm border-collapse min-w-[760px]">
                  <thead className="bg-muted"><tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1"><th>Ingredient</th><th>Kg net</th><th>PT %</th><th>Kg brut</th><th>Magazine (kg brut)</th></tr></thead>
                  <tbody>{c.materials.map(m => (
                    <tr key={m.nume} className="[&>td]:border [&>td]:px-2 [&>td]:py-1">
                      <td>{m.nume}</td><td className="text-right tabular-nums">{kg(m.netKg)}</td><td className="text-right">{m.ptPct ?? "—"}</td><td className="text-right tabular-nums">{kg(m.brutKg)}</td>
                      <td className="min-w-[240px]">{m.stores.map(s => <div key={s.store} className="flex justify-between gap-4 text-xs"><span>{s.store}</span><span className="tabular-nums whitespace-nowrap">{kg(s.brutKg)} kg</span></div>)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <div className="md:hidden mt-2 space-y-2">
                {c.materials.map(m => (
                  <div key={m.nume} className="rounded-md border p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold">{m.nume}</span>
                      <span className="font-bold tabular-nums">{kg(m.brutKg)} kg brut</span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">{kg(m.netKg)} kg net · PT: {m.ptPct ?? "—"}</div>
                    <div className="mt-2 space-y-1 border-t pt-2">
                      {m.stores.map(s => <div key={s.store} className="flex justify-between gap-3 text-xs"><span>{s.store}</span><span className="tabular-nums whitespace-nowrap">{kg(s.brutKg)} kg</span></div>)}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          </CardContent>
        </Card>
      ))}
      {editing && <EditRecipeById recipeId={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function OrdersRecipes() {
  const [day, setDay] = useState(today);
  const recipeData = useRecipeData();
  const packaging = useOrderPackaging();
  const { clientOf, loading: clientsLoading } = useClientOf();
  const orders = useQuery({
    queryKey: ["retetar-senior-orders", day],
    refetchInterval: 60_000,
    queryFn: () => pages(() => supabase.from("productie_comenzi").select("id, magazin, punct_livrare, produs_id, cantitate, baxare, tip_comanda").eq("data_productie", day).eq("sursa", "senior-erp").order("id")),
  });
  // The same production list the operator interface works on (advance compensation included), kept fresh the same way.
  useProductionRealtime();
  const production = useOrders(day);
  const live = useMemo(() => ({
    orders: production.data ? (production.data as any[]).filter(o => String(o.data_productie || "").slice(0, 10) === day) as LiveOrder[] : undefined,
    error: production.error,
  }), [production.data, production.error, day]);
  const unitsOf = useMemo(() => (o: any) => packagingUnits(o.baxare) ?? (o.produs_id && o.magazin ? resolveStorePackaging(o.produs_id, o.magazin, packaging.data || []) : null), [packaging.data]);
  const loading = orders.isLoading || recipeData.isLoading || clientsLoading;
  const error = orders.error || recipeData.error;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="text-xs text-muted-foreground">Data producție</label><Input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} className="w-40" /></div>
        <p className="text-xs text-muted-foreground max-w-3xl">Produsele din comenzile Senior ale zilei, împărțite în Rețete mixte, Salate mono, Aromate și Spanac mare. Toate magazinele unui client sunt însumate (ex. toate depozitele Lidl), iar clienții HoReCa sunt însumați după porecla din Configurări → Clienți. Kg brut = kg net × (1 + PT %) din nomenclatorul de materii prime. Creionul de lângă produs deschide rețeta, ca în Configurări → Rețete. Bifa „Printat” ține minte ce ai dat în hală, iar „Făcut în hală” arată ce s-a lucrat în interfața operatorului.</p>
      </div>
      {loading && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Se încarcă comenzile și rețetele…</div>}
      {error && <p className="text-sm text-destructive">Nu am putut încărca datele: {(error as Error).message}</p>}
      {!loading && !error && (
        <BookPanel orders={Array.isArray(orders.data) ? orders.data : []} recipes={recipeData.data!.recipes} losses={recipeData.data!.losses} clientOf={clientOf} unitsOf={unitsOf}
          day={day} source="comenzi Senior" fileName="Retetar comenzi" empty={`Nu există comenzi Senior cu rețete în această filă pentru ${ro(day)}.`} live={live} />
      )}
    </div>
  );
}

// ---------- Necesar manual: typed or uploaded orders, same sheet ----------

const DRAFT_KEY = "retetar-necesar-manual-v1";
const newId = () => (crypto as any).randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

async function imageToDataUrl(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Imaginea nu se poate citi")); i.src = url; });
    const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  } finally { URL.revokeObjectURL(url); }
}

async function fileToPayload(file: File): Promise<{ text: string; images: string[] }> {
  const name = file.name.toLowerCase();
  if (/\.(xlsx|xls|csv)$/.test(name)) {
    const wb = XLSX.read(await file.arrayBuffer());
    return { text: wb.SheetNames.map(n => `## ${n}\n` + XLSX.utils.sheet_to_csv(wb.Sheets[n])).join("\n"), images: [] };
  }
  if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return { text: value, images: [] };
  }
  if (name.endsWith(".doc")) throw new Error("Formatul .doc vechi nu se poate citi. Salvează-l ca .docx sau PDF.");
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp)$/.test(name)) return { text: "", images: [await imageToDataUrl(file)] };
  if (name.endsWith(".pdf")) {
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = "";
    const images: string[] = [];
    for (let p = 1; p <= Math.min(pdf.numPages, 8); p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      text += (tc.items as any[]).map(i => i.str + (i.hasEOL ? "\n" : " ")).join("") + "\n";
      const vp = page.getViewport({ scale: 1.6 });
      const c = document.createElement("canvas");
      c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
      images.push(c.toDataURL("image/jpeg", 0.75));
    }
    return text.trim().length > 50 ? { text, images: images.slice(0, 2) } : { text: "", images };
  }
  throw new Error("Tip de fișier necunoscut. Folosește PDF, Excel, Word sau o poză.");
}

function ManualNeeds() {
  const recipeData = useRecipeData();
  const cartons = useMixedCartons();
  const packaging = useOrderPackaging();
  const seniorBoxes = useSeniorRecipeBoxes();
  const { clientOf, stores } = useClientOf();
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}"); } catch { return {}; } }, []);
  const [day, setDay] = useState<string>(saved.day || today());
  const [lines, setLines] = useState<ManualLine[]>(Array.isArray(saved.lines) ? saved.lines : []);
  const [draft, setDraft] = useState({ magazin: "", produs: "", cantitate: "", unit: "buc" as "buc" | "bax", bucBax: "" });
  const [reading, setReading] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { localStorage.setItem(DRAFT_KEY, JSON.stringify({ day, lines })); }, [day, lines]);

  const recipes = recipeData.data?.recipes || [];
  const mixed = useMemo(() => recipes.filter(isMixed).sort((a, b) => a.produs.localeCompare(b.produs, "ro")), [recipes]);
  const cartonDefs = useMemo(() => (cartons.data || []).filter(c => c.enabled).map(c => ({ produs_id: c.produs_id, denumire: c.denumire, components: c.components })), [cartons.data]);
  // Product options: mixed cartons first (Lupino/Amorino 6+2…), then mixed recipes.
  const options = useMemo(() => [
    ...cartonDefs.map(c => ({ id: c.produs_id, label: `${c.denumire} (bax ${c.components.map(x => x.units).join("+")})`, carton: true })),
    ...mixed.map(r => ({ id: r.produsId, label: r.produs, carton: false })),
  ], [cartonDefs, mixed]);
  const labelOf = (id: string) => options.find(o => o.id === id)?.label ?? "";
  const idOf = (label: string) => options.find(o => o.label.toUpperCase() === label.trim().toUpperCase())?.id ?? "";
  const unitsFor = (produsId: string, magazin: string) => {
    const r = recipes.find(r => r.produsId === produsId);
    return resolveStorePackaging(produsId, magazin, packaging.data || [])
      ?? findRecipeUnits(r?.produs ?? '', seniorBoxes.data?.boxes ?? [], r?.seniorCode, produsId);
  };

  const { orders, problems } = useMemo(() => manualOrders(lines, cartonDefs), [lines, cartonDefs]);
  const problemOf = new Map(problems.map(p => [p.id, p.message]));
  const unitsOf = useMemo(() => (o: any) => o.baxare ?? null, []);

  const draftId = idOf(draft.produs);
  const draftIsCarton = cartonDefs.some(c => c.produs_id === draftId);
  useEffect(() => {
    if (draftIsCarton || !draftId || !draft.magazin) return;
    const u = unitsFor(draftId, draft.magazin);
    if (u) setDraft(d => ({ ...d, bucBax: u }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId, draft.magazin, packaging.data, seniorBoxes.data]);

  const addLine = () => {
    const qty = Number(draft.cantitate.replace(",", "."));
    if (!draft.magazin.trim()) return toast.error("Alege sau scrie magazinul.");
    if (!draftId) return toast.error("Alege produsul din listă.");
    if (!(qty > 0)) return toast.error("Scrie cantitatea.");
    setLines(ls => [...ls, { id: newId(), magazin: draft.magazin.trim(), produsId: draftId, cantitate: qty, unit: draftIsCarton ? "bax" : draft.unit, bucBax: draftIsCarton ? null : draft.bucBax || null }]);
    setDraft(d => ({ ...d, produs: "", cantitate: "" }));
  };
  const updateLine = (id: string, patch: Partial<ManualLine>) => setLines(ls => ls.map(l => l.id === id ? { ...l, ...patch } : l));

  const handleFiles = async (files: FileList) => {
    for (const file of Array.from(files)) {
      setReading(r => [...r, file.name]);
      try {
        const payload = await fileToPayload(file);
        const r = await fetch(EXTRACT_URL, { method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` }, body: JSON.stringify({ ...payload, fileName: file.name }) });
        const res = await r.json();
        if (!r.ok || res.error) throw new Error(res.error || "Fișierul nu a putut fi citit");
        const client = String(res.client || "").trim().toUpperCase();
        let added = 0, mono = 0, unknown = 0;
        const next: ManualLine[] = [];
        for (const x of res.linii || []) {
          const qty = Number(x.bucati) || 0;
          if (qty <= 0) continue;
          const magazin = [client || "CLIENT", x.depozit].filter(Boolean).join(" - ");
          const sursa = `${x.produs}${x.gramaj ? ` ${x.gramaj}g` : ""} · ${qty} ${x.unitate_cantitate || "buc"}`;
          let carton: any = null;
          try { carton = findCarton(cartons.data || [], null, x.produs); } catch { carton = null; }
          if (carton) {
            next.push({ id: newId(), magazin, produsId: carton.produs_id, cantitate: qty, unit: x.unitate_cantitate === "buc" ? "buc" : "bax", sursa });
            added++; continue;
          }
          const hit = matchMixedProduct(x.produs, x.gramaj, mixed, client);
          if (hit) {
            next.push({ id: newId(), magazin, produsId: hit.produsId, cantitate: qty, unit: "buc", bucBax: x.buc_bax ? String(x.buc_bax) : unitsFor(hit.produsId, magazin), sursa });
            added++; continue;
          }
          // Mono products (one ingredient) don't belong to the Rețetar; anything else waits for a manual choice.
          if (matchMixedProduct(x.produs, x.gramaj, recipes.filter(r => !isMixed(r)), client)) { mono++; continue; }
          next.push({ id: newId(), magazin, produsId: "", cantitate: qty, unit: "buc", sursa });
          unknown++;
        }
        setLines(ls => [...ls, ...next]);
        toast.success(`${file.name}: ${added} produse mixte adăugate${mono ? `, ${mono} produse simple ignorate` : ""}${unknown ? `, ${unknown} de ales manual` : ""}`);
      } catch (e: any) {
        toast.error(`${file.name}: ${e.message}`);
      }
      setReading(r => r.filter(n => n !== file.name));
    }
  };

  if (recipeData.isLoading) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Se încarcă rețetele…</div>;
  if (recipeData.error) return <p className="text-sm text-destructive">Nu am putut încărca rețetele: {(recipeData.error as Error).message}</p>;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="pt-4 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div><label className="text-xs text-muted-foreground">Data producție</label><Input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} className="w-40" /></div>
            <p className="text-xs text-muted-foreground flex-1 min-w-[240px]">Pentru zilele în care comenzile nu sunt încă în Senior: adaugă magazin, produs și cantitate sau încarcă comanda (PDF, Excel, Word, poză). Necesarul nu creează comenzi de producție; rămâne salvat în acest browser până îl golești.</p>
            <input ref={fileRef} type="file" multiple accept=".pdf,.xlsx,.xls,.csv,.docx,.doc,image/*" className="hidden" onChange={e => { if (e.target.files?.length) handleFiles(e.target.files); e.target.value = ""; }} />
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={!!reading.length}>
              {reading.length ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <FileUp className="h-4 w-4 mr-1" />}
              {reading.length ? `Citesc ${reading.join(", ")}…` : "Încarcă comandă din fișier"}
            </Button>
            {!!lines.length && <Button variant="ghost" onClick={() => confirm("Golești tot necesarul introdus?") && setLines([])}><Trash2 className="h-4 w-4 mr-1" />Golește</Button>}
          </div>

          <div className="flex flex-wrap items-end gap-2 rounded-md border p-3 bg-muted/40">
            <div className="min-w-[220px] flex-1">
              <label className="text-xs text-muted-foreground">Magazin</label>
              <Input aria-label="Magazin" list="retetar-magazine" value={draft.magazin} onChange={e => setDraft(d => ({ ...d, magazin: e.target.value }))} placeholder="ex. LIDL DISCOUNT SRL - ARICESTI" />
              <datalist id="retetar-magazine">{stores.map(s => <option key={s} value={s} />)}</datalist>
            </div>
            <div className="min-w-[240px] flex-1">
              <label className="text-xs text-muted-foreground">Produs</label>
              <Input aria-label="Produs" list="retetar-produse" value={draft.produs} onChange={e => setDraft(d => ({ ...d, produs: e.target.value }))} placeholder="Scrie și alege din listă" className={draft.produs && !draftId ? "border-destructive" : ""} />
              <datalist id="retetar-produse">{options.map(o => <option key={o.id} value={o.label} />)}</datalist>
            </div>
            <div className="w-24"><label className="text-xs text-muted-foreground">Cantitate</label><Input aria-label="Cantitate" inputMode="decimal" value={draft.cantitate} onChange={e => setDraft(d => ({ ...d, cantitate: e.target.value }))} onKeyDown={e => e.key === "Enter" && addLine()} /></div>
            <div>
              <label className="text-xs text-muted-foreground">Unitate</label>
              <select aria-label="Unitate" value={draftIsCarton ? "bax" : draft.unit} disabled={draftIsCarton} onChange={e => setDraft(d => ({ ...d, unit: e.target.value as any }))} className="block h-10 rounded-md border bg-background px-2 text-sm">
                <option value="buc">buc</option><option value="bax">bax</option>
              </select>
            </div>
            {!draftIsCarton && <div className="w-20"><label className="text-xs text-muted-foreground">Buc/bax</label><Input aria-label="Buc/bax" value={draft.bucBax} onChange={e => setDraft(d => ({ ...d, bucBax: e.target.value }))} placeholder="6" /></div>}
            <Button onClick={addLine}><Plus className="h-4 w-4 mr-1" />Adaugă</Button>
          </div>

          {!!lines.length && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead className="bg-muted"><tr className="[&>th]:border [&>th]:px-2 [&>th]:py-1 [&>th]:text-left"><th>Magazin</th><th>Produs</th><th>Cantitate</th><th>Unitate</th><th>Buc/bax</th><th>Din fișier</th><th></th></tr></thead>
                <tbody>{lines.map(l => {
                  const isCarton = cartonDefs.some(c => c.produs_id === l.produsId);
                  const problem = problemOf.get(l.id);
                  return (
                    <tr key={l.id} className={`[&>td]:border [&>td]:px-2 [&>td]:py-1 ${problem ? "bg-destructive/10" : ""}`}>
                      <td><Input className="h-8" list="retetar-magazine" value={l.magazin} onChange={e => updateLine(l.id, { magazin: e.target.value })} /></td>
                      <td>
                        <select aria-label="Produs" value={l.produsId} onChange={e => updateLine(l.id, { produsId: e.target.value, unit: cartonDefs.some(c => c.produs_id === e.target.value) ? "bax" : l.unit })} className="h-8 w-full min-w-[220px] rounded-md border bg-background px-1 text-sm">
                          <option value="">— alege produsul —</option>
                          {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                        </select>
                        {problem && <div className="text-xs text-destructive mt-0.5">{problem}</div>}
                      </td>
                      <td className="w-24"><Input className="h-8" inputMode="decimal" value={String(l.cantitate)} onChange={e => updateLine(l.id, { cantitate: Number(e.target.value.replace(",", ".")) || 0 })} /></td>
                      <td>
                        <select aria-label="Unitate" value={l.unit} onChange={e => updateLine(l.id, { unit: e.target.value as any })} className="h-8 rounded-md border bg-background px-1 text-sm">
                          <option value="buc">buc</option><option value="bax">bax</option>
                        </select>
                      </td>
                      <td className="w-20">{isCarton ? <span className="text-xs text-muted-foreground">{cartonDefs.find(c => c.produs_id === l.produsId)!.components.map(x => x.units).join("+")}</span> : <Input className="h-8" value={l.bucBax ?? ""} onChange={e => updateLine(l.id, { bucBax: e.target.value || null })} />}</td>
                      <td className="text-xs text-muted-foreground max-w-[220px]" title={l.produsId ? labelOf(l.produsId) : undefined}>{l.sursa || "—"}</td>
                      <td><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Șterge rândul" onClick={() => setLines(ls => ls.filter(x => x.id !== l.id))}><Trash2 className="h-4 w-4" /></Button></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <BookPanel orders={orders} recipes={recipes} losses={recipeData.data!.losses} clientOf={clientOf} unitsOf={unitsOf}
        day={day} source="necesar introdus manual" fileName="Necesar retetar" empty="Adaugă produse mixte mai sus ca să vezi rețetarul." />
    </div>
  );
}

function AllMixedRecipes() {
  const recipeData = useRecipeData();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const list = useMemo(() => {
    const all = (recipeData.data?.recipes || []).filter(isMixed).sort((a, b) => a.produs.localeCompare(b.produs, "ro"));
    const s = low(q.trim());
    return s ? all.filter(r => low(r.produs).includes(s) || r.ingredients.some(i => low(i.nume).includes(s))) : all;
  }, [recipeData.data, q]);
  const losses = recipeData.data?.losses || [];
  const exportAll = () => {
    const aoa: any[][] = [["Produs", "Ingredient", "Kg / buc", "PT %", "Kg brut / buc"]];
    list.forEach(r => r.ingredients.filter(i => i.kgPerBuc > 0).forEach((i, k) => {
      const pt = lossFor(i.nume, losses);
      aoa.push([k ? "" : r.produs, i.nume, i.kgPerBuc, pt ?? "", { f: `C${aoa.length + 1}*(1+N(D${aoa.length + 1})/100)`, v: i.kgPerBuc * (1 + (pt ?? 0) / 100) }]);
    }));
    const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 36 }, { wch: 26 }, { wch: 10 }, { wch: 7 }, { wch: 12 }];
    Object.keys(ws).forEach(ref => {
      if (ref.startsWith("!")) return;
      const { r, c } = XLSXStyle.utils.decode_cell(ref);
      ws[ref].s = { font: { name: "Arial", sz: 10, bold: r === 0 || c === 0 }, border: box, fill: r === 0 ? { fgColor: { rgb: "D9E1F2" } } : undefined, ...(r && (c === 2 || c === 4) ? { numFmt: "0.0000" } : {}) };
    });
    const wb = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(wb, ws, "Rețete mixte");
    XLSXStyle.writeFile(wb, "Retete produse mixte.xlsx");
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={e => setQ(e.target.value)} placeholder="Caută produs sau ingredient" className="pl-8 w-72" /></div>
        <span className="text-sm text-muted-foreground">{list.length} rețete mixte</span>
        <Button className="ml-auto" onClick={exportAll} disabled={!list.length}><Download className="h-4 w-4 mr-1" />Export Excel</Button>
      </div>
      {recipeData.isLoading && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Se încarcă rețetele…</div>}
      {recipeData.error && <p className="text-sm text-destructive">Nu am putut încărca rețetele: {(recipeData.error as Error).message}</p>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map(r => {
          const ings = r.ingredients.filter(i => i.kgPerBuc > 0);
          return (
            <Card key={r.produsId}><CardContent className="pt-3">
              <div className="flex items-start gap-1 mb-1">
                <div className="font-semibold flex-1">{r.produs}</div>
                {r.recipeId && <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Editează rețeta ${r.produs}`} title="Editează rețeta" onClick={() => setEditing(r.recipeId!)}><Pencil className="h-4 w-4" /></Button>}
              </div>
              <table className="w-full text-xs">
                <thead><tr className="text-muted-foreground [&>th]:text-left [&>th]:font-normal"><th>Ingredient</th><th className="!text-right">Kg/buc</th><th className="!text-right">PT %</th></tr></thead>
                <tbody>{ings.map(i => { const pt = lossFor(i.nume, losses); return (
                  <tr key={i.nume} className="border-t"><td className="py-0.5">{i.nume}</td><td className="text-right tabular-nums">{per(i.kgPerBuc)}</td><td className="text-right">{pt ?? "—"}</td></tr>
                ); })}
                  <tr className="border-t font-semibold"><td className="py-0.5">Total net / buc</td><td className="text-right tabular-nums">{per(ings.reduce((s, i) => s + i.kgPerBuc, 0))}</td><td></td></tr>
                </tbody>
              </table>
            </CardContent></Card>
          );
        })}
      </div>
      {editing && <EditRecipeById recipeId={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export default function RecipeBook() {
  return (
    <Tabs defaultValue="orders" className="w-full">
      <TabsList className="flex flex-wrap h-auto">
        <TabsTrigger value="orders">Rețete pentru comenzile primite</TabsTrigger>
        <TabsTrigger value="manual">Generează necesar</TabsTrigger>
        <TabsTrigger value="all">Toate rețetele mixte</TabsTrigger>
      </TabsList>
      <TabsContent value="orders" className="mt-4"><OrdersRecipes /></TabsContent>
      <TabsContent value="manual" className="mt-4"><ManualNeeds /></TabsContent>
      <TabsContent value="all" className="mt-4"><AllMixedRecipes /></TabsContent>
    </Tabs>
  );
}
