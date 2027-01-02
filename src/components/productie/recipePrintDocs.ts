// Rețetar printouts for the end of the line and for picking (A4, printed through a hidden frame).
import { casesText, isLidlMediterranean, type PackRow } from "@/lib/productie/recipePrints";
import { RECIPE_LINES } from "@/lib/productie/recipeBook";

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
