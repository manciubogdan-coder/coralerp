import { toast } from "sonner";
// Rețetar printouts for the end of the line and for picking (A4, printed through a hidden frame).
import { casesText, isLidlMediterranean, splitRecipePrintBook, packingRows, type PackInfo, type PackRow } from "@/lib/productie/recipePrints";
import { bookForLine, type BookClient, RECIPE_LINES } from "@/lib/productie/recipeBook";

const ro = (d: string) => d.split("-").reverse().join(".");
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const n = (v: number) => v.toLocaleString("ro-RO");

export function packingHtml(rows: PackRow[], kind: "line" | "picking", day: string, source: string) {
  const title = kind === "line" ? "Capăt de linie" : "Picking";
  const cells = (r: PackRow) => `<td>${esc(r.produs)}</td><td class="r b">${n(r.bucati)}</td><td class="c">${r.bucBax ? `${esc(r.bucBax)} buc/bax` : "—"}</td><td class="c b">${casesText(r)}</td><td>${esc(r.cutie ?? "—")}</td>`;
  const total = (list: PackRow[], label: string, span: number) => {
    const known = list.every(r => r.baxuri != null);
    return `<tr class="t"><td colspan="${span}">${esc(label)}</td><td class="r">${n(list.reduce((s, r) => s + r.bucati, 0))}</td><td></td><td class="c">${known ? casesText({ baxuri: list.reduce((s, r) => s + (r.baxuri ?? 0), 0), rest: list.reduce((s, r) => s + r.rest, 0) }) : "—"}</td><td></td></tr>`;
  };
  const head = `<th>Produs</th><th>Bucăți</th><th>Baxare</th><th>Nr. baxuri</th><th>Tip cutie</th>`;
  const groups = (kind === 'picking' ? [{ rows, suffix: '' }] : RECIPE_LINES.flatMap(line => [
    { rows: rows.filter(r => (r.line ?? 'Rețete mixte') === line && !isLidlMediterranean(r.produs, r.partner)), suffix: ` — ${line}` },
    { rows: rows.filter(r => (r.line ?? 'Rețete mixte') === line && isLidlMediterranean(r.produs, r.partner)), suffix: ` — ${line} — MIX MEDITERANEAN LIDL` },
  ])).filter(group => group.rows.length);
  const body = groups.map(group => {
    const rows = group.rows, partners = [...new Set(rows.map(r => r.partner))];
    return kind === "line"
    ? `<section><h1>${title}${group.suffix}</h1><p class="sub">Data producție: ${ro(day)} · ${esc(source)}</p>
      <table><thead><tr><th>Partener central</th>${head}</tr></thead><tbody>
      ${partners.map(p => { const list = rows.filter(r => r.partner === p);
        return list.map((r, k) => `<tr>${k ? "" : `<td rowspan="${list.length}" class="b">${esc(p)}</td>`}${cells(r)}</tr>`).join("") + total(list, `TOTAL ${p}`, 2); }).join("")}
      </tbody></table></section>`
    : partners.map(p => { const list = rows.filter(r => r.partner === p), stores = [...new Set(list.map(r => r.store ?? ""))];
        return `<section><h1>${title} — ${esc(p)}${group.suffix}</h1><p class="sub">Data producție: ${ro(day)} · ${esc(source)} · ${stores.length} ${stores.length === 1 ? "punct de livrare" : "puncte de livrare"}</p>
        <table><thead><tr><th>Punct de livrare</th>${head}</tr></thead><tbody>
        ${stores.map(s => { const sl = list.filter(r => (r.store ?? "") === s);
          return sl.map((r, k) => `<tr>${k ? "" : `<td rowspan="${sl.length}" class="b">${esc(s)}</td>`}${cells(r)}</tr>`).join("") + (sl.length > 1 ? total(sl, `Total ${s}`, 2) : ""); }).join("")}
        ${total(list, `TOTAL ${p}`, 2)}
        </tbody></table></section>`; }).join("");
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title} ${ro(day)}</title><style>
    @page{size:A4 portrait;margin:10mm} body{font-family:Arial,sans-serif;font-size:12px;color:#000;margin:0}
    section{page-break-after:always} section:last-child{page-break-after:auto}
    h1{font-size:17px;margin:0 0 3px} .sub{margin:0 0 10px;font-style:italic}
    table{border-collapse:collapse;width:100%} th,td{border:1px solid #000;padding:5px;vertical-align:middle}
    th{background:#d9e1f2} tr{page-break-inside:avoid} .r{text-align:right;white-space:nowrap} .c{text-align:center;white-space:nowrap} .b{font-weight:bold}
    .t td{font-weight:bold;background:#fce4d6} *{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${body}</body></html>`;
}

export function printPacking(rows: PackRow[], kind: "line" | "picking", day: string, source: string) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.setAttribute("data-print", kind);
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open(); doc.write(packingHtml(rows, kind, day, source)); doc.close();
  setTimeout(() => { frame.contentWindow!.focus(); frame.contentWindow!.print(); setTimeout(() => frame.remove(), 1000); }, 300);
}

const kg = (n: number, d = 2) => n.toLocaleString("ro-RO", { minimumFractionDigits: d, maximumFractionDigits: d });
const per = (n: number) => n.toLocaleString("ro-RO", { maximumFractionDigits: 4 });
const HEAD = ["Nr.", "Produs", "Buc/bax", "Ingredient", "Kg / buc", "Total buc", "Kg net", "PT %", "Kg brut", "Total net produs", "Total brut produs"];
const BOOK_TITLE = "Rețete pentru comenzile primite";
export function recipeHtml(book: BookClient[], day: string, source: string, title = BOOK_TITLE, recipesOnly = false) {
  book = splitRecipePrintBook(recipesOnly ? bookForLine(book, "Rețete mixte") : book);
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
  return `<!doctype html><html><head><meta charset="utf-8"><title>Rețetar ${ro(day)}</title><style>
    @page{size:A4 landscape;margin:8mm} body{font-family:Arial,sans-serif;font-size:11px;color:#000;margin:0}
    section{page-break-after:always} section:last-child{page-break-after:auto}
    h1{font-size:16px;margin:0 0 2px} h2{font-size:13px;margin:10px 0 4px} .sub{margin:0 0 6px;font-style:italic}
    table{border-collapse:collapse;width:100%} table.m{width:auto;min-width:50%} th,td{border:1px solid #000;padding:3px 5px;vertical-align:middle}
    th{background:#d9e1f2} tr{page-break-inside:avoid} .c{text-align:center} .r{text-align:right} .b{font-weight:bold} .t td{font-weight:bold;background:#fce4d6} .chg{background:#fff2cc} .note{font-size:9px;font-style:italic}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${body}</body></html>`;
}

export function materialsHtml(book: BookClient[], day: string, source: string) {
  book = splitRecipePrintBook(book);
  const body = book.map(c => `
    <section><h1>Necesar materie primă pentru magazie</h1><p class="sub">${esc(c.client)} · Data producție: ${ro(day)} · ${esc(source)}</p>
    <table><thead><tr><th>Materie primă</th><th>Kg net</th><th>PT %</th><th>Kg brut</th><th>Magazine (kg brut)</th></tr></thead><tbody>
    ${c.materials.map(m => `<tr><td class="b">${esc(m.nume)}</td><td class="r">${kg(m.netKg)}</td><td class="r">${m.ptPct ?? "—"}</td><td class="r b">${kg(m.brutKg)}</td><td>${m.stores.map(s => `<div class="store"><span>${esc(s.store)}</span><span>${kg(s.brutKg)} kg</span></div>`).join("") || "—"}</td></tr>`).join("")}
    <tr class="t"><td>TOTAL</td><td class="r">${kg(c.netKg, 1)}</td><td></td><td class="r">${kg(c.brutKg, 1)}</td><td>${c.stores.length} puncte de livrare</td></tr>
    </tbody></table></section>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Necesar materie primă ${ro(day)}</title><style>
    @page{size:A4 portrait;margin:10mm} body{font-family:Arial,sans-serif;font-size:11px;color:#000;margin:0}
    section{page-break-after:always} section:last-child{page-break-after:auto}
    h1{font-size:17px;margin:0 0 3px} .sub{margin:0 0 10px;font-style:italic}
    table{border-collapse:collapse;width:100%} th,td{border:1px solid #000;padding:5px;vertical-align:top}
    th{background:#d9e1f2} tr{page-break-inside:avoid} .r{text-align:right;white-space:nowrap} .b{font-weight:bold}
    .t td{font-weight:bold;background:#fce4d6} .store{display:flex;justify-content:space-between;gap:12px;border-bottom:1px dotted #999;padding:2px 0}
    .store:last-child{border-bottom:0} *{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${body}</body></html>`;
}

/** One print job: recipe preparation only for mixes, warehouse/line pages per category, one complete picking. */
export function completePrintHtml(book: BookClient[], info: PackInfo, day: string, source: string) {
  const documents = [recipeHtml(book, day, source, "Preparare", true), materialsHtml(book, day, source),
    packingHtml(packingRows(book, info, false), "line", day, source),
    packingHtml(packingRows(book, info, true), "picking", day, source)];
  const bodies = documents.map(html => html.match(/<body>([\s\S]*)<\/body>/)?.[1] ?? "").join("");
  const styles = documents.map(html => (html.match(/<style>([\s\S]*)<\/style>/)?.[1] ?? "").replace(/@page\s*\{[^}]*\}/g, "")).join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Listare completă ${ro(day)}</title><style>${styles}
    @page{size:A4 landscape;margin:10mm} section{page-break-after:always} section:last-child{page-break-after:auto}
    </style></head><body>${bodies}</body></html>`;
}

export function printDocument(html: string, onReturned?: () => void, onFailed?: () => void) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.setAttribute("data-print", "complete");
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => {
    try { frame.contentWindow!.focus(); frame.contentWindow!.print(); onReturned?.(); }
    catch { frame.remove(); onFailed?.(); toast.error("Nu am putut deschide listarea. Încearcă din nou."); return; }
    setTimeout(() => frame.remove(), 1000);
  }, 300);
}

export function printBook(book: BookClient[], day: string, source: string, title = BOOK_TITLE, recipesOnly = false) {
  printDocument(recipeHtml(book, day, source, title, recipesOnly));
}
export function printMaterials(book: BookClient[], day: string, source: string) {
  printDocument(materialsHtml(book, day, source));
}
