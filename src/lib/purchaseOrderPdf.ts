import { PDFDocument, PDFFont, PDFPage, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { format } from "date-fns";
import { palletsFor, summarizePallets } from "./forecastGroups";
import { PURCHASE_ORDER_COMPANY, generatePurchaseOrderNumber, documentDeliveryDate, shiftsDeliveryDateForDocument, routePurchaseOrders } from "./purchaseOrderIdentity";
import type { PurchaseOrderData, PurchaseOrderItem } from "./purchaseOrderIdentity";
import { orderDocumentProducts } from './purchaseDocumentOrder';

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 42;
const CONTENT_WIDTH = A4[0] - MARGIN * 2;
const BOTTOM = 58;
const COLUMN_WIDTHS = [30, 70, 180, 62, 38, 50, CONTENT_WIDTH - 430];
const COLUMN_STARTS = COLUMN_WIDTHS.reduce<number[]>((starts, width, index) => {
  starts.push((starts[index - 1] ?? MARGIN) + (index ? COLUMN_WIDTHS[index - 1] : 0));
  return starts;
}, []);

const COLORS = {
  ink: rgb(0.075, 0.145, 0.125),
  muted: rgb(0.36, 0.43, 0.39),
  green: rgb(0.075, 0.29, 0.22),
  leaf: rgb(0.37, 0.61, 0.24),
  pale: rgb(0.935, 0.965, 0.94),
  alternate: rgb(0.97, 0.982, 0.972),
  line: rgb(0.84, 0.885, 0.85),
  white: rgb(1, 1, 1),
};

import { documentProductName } from "./achizitii/productTranslations";
export type PdfLanguage = "ro" | "it" | "en";

export const PURCHASE_ORDER_PDF_COPY = {
  ro: {
    title: "COMANDĂ DE ACHIZIȚIE", series: "Seria", number: "Număr", orderDate: "DATA COMENZII",
    supplier: "FURNIZOR", delivery: "LIVRARE DORITĂ", continuation: "continuare",
    columns: ["Nr.", "Cod produs", "Denumire produs", "Cantitate", "U.M.", "Paleți", "Data livrării"],
    summary: ["ARTICOLE COMANDATE", "CANTITATE TOTALĂ", "TOTAL PALETIZARE"],
    pallets: "paleți", wholePallets: "paleți întregi de încărcat", page: "Pagina", of: "din",
    terms: "Atenție: a se livra la data specificată.",
  },
  it: {
    title: "ORDINE DI ACQUISTO", series: "Serie", number: "Numero", orderDate: "DATA ORDINE",
    supplier: "FORNITORE", delivery: "CONSEGNA RICHIESTA", continuation: "continuazione",
    columns: ["N.", "Codice prodotto", "Descrizione prodotto", "Quantità", "U.M.", "Pallet", "Data consegna"],
    summary: ["ARTICOLI ORDINATI", "QUANTITÀ TOTALE", "TOTALE PALLET"],
    pallets: "pallet", wholePallets: "pallet interi da caricare", page: "Pagina", of: "di",
    terms: "Attenzione: consegnare alla data indicata.",
  },
  en: {
    title: "PURCHASE ORDER", series: "Series", number: "Number", orderDate: "ORDER DATE",
    supplier: "SUPPLIER", delivery: "REQUESTED DELIVERY", continuation: "continued",
    columns: ["No.", "Product code", "Product name", "Quantity", "Unit", "Pallets", "Delivery date"],
    summary: ["ORDERED ITEMS", "TOTAL QUANTITY", "TOTAL PALLETS"],
    pallets: "pallets", wholePallets: "whole pallets to load", page: "Page", of: "of",
    terms: "Attention: deliver on the specified date.",
  },
} as const;

type PdfCopy = (typeof PURCHASE_ORDER_PDF_COPY)[PdfLanguage];

export interface PurchaseOrderPdfAssets {
  regularFont: ArrayBuffer | Uint8Array;
  boldFont: ArrayBuffer | Uint8Array;
  logo: ArrayBuffer | Uint8Array;
}

export interface PreparedPurchaseOrderDownload {
  blob: Blob;
  filename: string;
  orderNumbers: string[];
  language: PdfLanguage;
}

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
}

const numberText = (value: number) => value.toLocaleString("ro-RO", { maximumFractionDigits: 2 });
const dayText = (date: Date) => format(date, "dd.MM.yyyy");

export const purchaseOrderFilePart = (value: string) =>
  (value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "Furnizor").slice(0, 70);

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const output: string[] = [];
  for (const paragraph of String(text || "—").split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) output.push(line);
      line = "";
      let fragment = "";
      for (const character of word) {
        if (fragment && font.widthOfTextAtSize(fragment + character, size) > maxWidth) {
          output.push(fragment);
          fragment = character;
        } else fragment += character;
      }
      line = fragment;
    }
    output.push(line);
  }
  return output.length ? output : ["—"];
}

function drawLines(page: PDFPage, lines: string[], x: number, top: number, font: PDFFont, size: number, color = COLORS.ink, lineHeight = size + 3) {
  lines.forEach((line, index) => page.drawText(line, { x, y: top - index * lineHeight, font, size, color }));
}

function drawRight(page: PDFPage, text: string, right: number, y: number, font: PDFFont, size: number, color = COLORS.ink) {
  page.drawText(text, { x: right - font.widthOfTextAtSize(text, size), y, font, size, color });
}

function drawTableHeader(page: PDFPage, top: number, fonts: Fonts, copy: PdfCopy): number {
  const height = 31;
  page.drawRectangle({ x: MARGIN, y: top - height, width: CONTENT_WIDTH, height, color: COLORS.green });
  copy.columns.forEach((label, index) => {
    const fontSize = index === 6 ? 7.6 : 8.2;
    const width = COLUMN_WIDTHS[index] - 12;
    const lines = wrapText(label, fonts.bold, fontSize, width);
    drawLines(page, lines.slice(0, 2), COLUMN_STARTS[index] + 6, top - 12 - (lines.length - 1) * 4, fonts.bold, fontSize, COLORS.white, 9);
  });
  return top - height;
}

function drawPageBase(page: PDFPage) {
  page.drawRectangle({ x: 0, y: A4[1] - 7, width: A4[0], height: 7, color: COLORS.green });
  page.drawRectangle({ x: 0, y: A4[1] - 7, width: 150, height: 7, color: COLORS.leaf });
}

function drawFirstHeader(
  page: PDFPage,
  data: PurchaseOrderData,
  orderNumber: string,
  orderDate: Date,
  earliestDelivery: Date,
  shift: boolean,
  fonts: Fonts,
  logo: Awaited<ReturnType<PDFDocument["embedPng"]>>,
  copy: PdfCopy,
): number {
  drawPageBase(page);
  const logoHeight = 70;
  const logoWidth = logoWidthForHeight(logo.width, logo.height, logoHeight);
  page.drawImage(logo, { x: MARGIN, y: 741, width: logoWidth, height: logoHeight });
  const companyX = MARGIN + logoWidth + 15;
  page.drawText(PURCHASE_ORDER_COMPANY.name, { x: companyX, y: 793, font: fonts.bold, size: 12.2, color: COLORS.ink });
  page.drawText(`CUI ${PURCHASE_ORDER_COMPANY.cui}`, { x: companyX, y: 776, font: fonts.regular, size: 9, color: COLORS.muted });
  drawLines(page, wrapText(PURCHASE_ORDER_COMPANY.address, fonts.regular, 8.5, 250), companyX, 760, fonts.regular, 8.5, COLORS.muted, 11);

  page.drawText(copy.title, { x: MARGIN, y: 698, font: fonts.bold, size: 22, color: COLORS.green });
  const [series, number] = [orderNumber.slice(0, 3), orderNumber.slice(4)];
  page.drawText(`${copy.series} ${series}   ·   ${copy.number} ${number}`, { x: MARGIN, y: 677, font: fonts.regular, size: 10, color: COLORS.muted });
  drawRight(page, copy.orderDate, A4[0] - MARGIN, 704, fonts.bold, 7.8, COLORS.muted);
  drawRight(page, dayText(orderDate), A4[0] - MARGIN, 686, fonts.bold, 11, COLORS.ink);

  page.drawRectangle({ x: MARGIN, y: 608, width: CONTENT_WIDTH, height: 54, color: COLORS.pale });
  page.drawText(copy.supplier, { x: MARGIN + 14, y: 642, font: fonts.bold, size: 7.5, color: COLORS.muted });
  drawLines(page, wrapText(data.supplier_name, fonts.bold, 11, 295).slice(0, 2), MARGIN + 14, 625, fonts.bold, 11, COLORS.ink, 13);
  const detailsX = 390;
  page.drawText(copy.delivery, { x: detailsX, y: 642, font: fonts.bold, size: 7.5, color: COLORS.muted });
  page.drawText(dayText(documentDeliveryDate(earliestDelivery, shift)), { x: detailsX, y: 624, font: fonts.bold, size: 11, color: COLORS.green });
  return drawTableHeader(page, 586, fonts, copy);
}

function drawContinuationHeader(page: PDFPage, orderNumber: string, fonts: Fonts, logo: Awaited<ReturnType<PDFDocument["embedPng"]>>, copy: PdfCopy): number {
  drawPageBase(page);
  page.drawImage(logo, { x: MARGIN, y: 777, width: 33, height: 35 });
  page.drawText("CORAL BIOGREENS", { x: 84, y: 793, font: fonts.bold, size: 10, color: COLORS.green });
  drawRight(page, `${orderNumber} · ${copy.continuation}`, A4[0] - MARGIN, 793, fonts.regular, 8.5, COLORS.muted);
  return drawTableHeader(page, 764, fonts, copy);
}

function logoWidthForHeight(width: number, height: number, targetHeight: number) {
  return (width / height) * targetHeight;
}

function itemRowHeight(item: PurchaseOrderItem, fonts: Fonts, shownName = item.product_name): number {
  const names = wrapText(shownName, fonts.regular, 8.6, COLUMN_WIDTHS[2] - 12);
  const codes = wrapText(item.product_code || "—", fonts.regular, 8, COLUMN_WIDTHS[1] - 12);
  return Math.max(29, Math.max(names.length, codes.length) * 11 + 13);
}

function drawItemRow(
  page: PDFPage,
  item: PurchaseOrderItem,
  index: number,
  top: number,
  height: number,
  earliestDelivery: Date,
  fonts: Fonts,
  shift: boolean,
  shownName = item.product_name,
  supplier?: string,
) {
  page.drawRectangle({ x: MARGIN, y: top - height, width: CONTENT_WIDTH, height, color: index % 2 ? COLORS.alternate : COLORS.white });
  page.drawLine({ start: { x: MARGIN, y: top - height }, end: { x: A4[0] - MARGIN, y: top - height }, thickness: 0.55, color: COLORS.line });
  const baseline = top - 18;
  page.drawText(String(index + 1), { x: COLUMN_STARTS[0] + 6, y: baseline, font: fonts.regular, size: 8.3, color: COLORS.muted });
  drawLines(page, wrapText(item.product_code || "—", fonts.regular, 8, COLUMN_WIDTHS[1] - 12), COLUMN_STARTS[1] + 6, baseline, fonts.regular, 8, COLORS.muted, 11);
  drawLines(page, wrapText(shownName, fonts.regular, 8.6, COLUMN_WIDTHS[2] - 12), COLUMN_STARTS[2] + 6, baseline, fonts.regular, 8.6, COLORS.ink, 11);
  drawRight(page, numberText(item.quantity), COLUMN_STARTS[3] + COLUMN_WIDTHS[3] - 6, baseline, fonts.bold, 8.7);
  page.drawText(item.unit || "—", { x: COLUMN_STARTS[4] + 6, y: baseline, font: fonts.regular, size: 8.4, color: COLORS.muted });
  const pallets = palletsFor(item.product_name, item.quantity, item.unit, item.source_supplier_name || supplier);
  drawRight(page, pallets == null ? "—" : numberText(pallets), COLUMN_STARTS[5] + COLUMN_WIDTHS[5] - 6, baseline, fonts.regular, 8.5);
  page.drawText(dayText(documentDeliveryDate(item.expected_delivery_date || earliestDelivery, shift)), { x: COLUMN_STARTS[6] + 6, y: baseline, font: fonts.regular, size: 7.8, color: COLORS.muted });
}

function drawSummary(page: PDFPage, data: PurchaseOrderData, top: number, fonts: Fonts, copy: PdfCopy): number {
  const palletTotals = summarizePallets(data.items.map((item) => ({ name: item.product_name, unit: item.unit, qty: item.quantity, supplier: item.source_supplier_name || data.supplier_name })));
  const quantities = [...data.items.reduce((totals, item) => totals.set(item.unit || "—", (totals.get(item.unit || "—") || 0) + item.quantity), new Map<string, number>()).entries()];
  const height = 68;
  page.drawRectangle({ x: MARGIN, y: top - height, width: CONTENT_WIDTH, height, color: COLORS.pale });
  const columns = [MARGIN + 14, MARGIN + 135, MARGIN + 355];
  copy.summary.forEach((label, index) => {
    page.drawText(label, { x: columns[index], y: top - 19, font: fonts.bold, size: 7.3, color: COLORS.muted });
  });
  page.drawText(String(data.items.length), { x: columns[0], y: top - 43, font: fonts.bold, size: 16, color: COLORS.green });
  drawLines(page, quantities.map(([unit, quantity]) => `${numberText(quantity)} ${unit}`).slice(0, 2), columns[1], top - 39, fonts.bold, 10, COLORS.ink, 13);
  page.drawText(`${numberText(palletTotals.pallets)} ${copy.pallets}`, { x: columns[2], y: top - 40, font: fonts.bold, size: 11, color: COLORS.green });
  page.drawText(`${palletTotals.wholePallets} ${copy.wholePallets}`, { x: columns[2], y: top - 54, font: fonts.regular, size: 7.8, color: COLORS.muted });
  page.drawText(copy.terms, { x: MARGIN, y: top - height - 24, font: fonts.bold, size: 9, color: COLORS.green });
  return top - height - 40;
}

export async function buildPurchaseOrderPdf(
  data: PurchaseOrderData,
  assets: PurchaseOrderPdfAssets,
  orderNumber = generatePurchaseOrderNumber(),
  language: PdfLanguage = "ro",
  shift = true,
  inventoryType = 'materii-prime',
): Promise<{ bytes: Uint8Array; orderNumber: string; orderDate: Date }> {
  if (!data.items.length) throw new Error("Comanda nu conține articole.");
  data = routePurchaseOrders([data], inventoryType)[0];
  data = { ...data, items: orderDocumentProducts(data.items, item => ({ name: item.product_name, unit: item.unit }), inventoryType) };
  const copy = PURCHASE_ORDER_PDF_COPY[language];
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const [regular, bold, logo] = await Promise.all([
    document.embedFont(assets.regularFont, { subset: true }),
    document.embedFont(assets.boldFont, { subset: true }),
    document.embedPng(assets.logo),
  ]);
  const fonts = { regular, bold };
  const orderDate = data.order_date || new Date();
  const deliveryDates = data.items.map((item) => item.expected_delivery_date).filter(Boolean) as Date[];
  const earliestDelivery = deliveryDates.length
    ? new Date(Math.min(...deliveryDates.map((date) => date.getTime())))
    : new Date(orderDate.getTime() + 7 * 86_400_000);

  document.setTitle(`${copy.title} ${orderNumber} — ${data.supplier_name}`);
  document.setAuthor(PURCHASE_ORDER_COMPANY.name);
  document.setSubject(`${copy.title} — ${data.supplier_name} — ${dayText(documentDeliveryDate(earliestDelivery, shift))}`);
  document.setCreator("CoralERP");
  document.setProducer("CoralERP");
  document.setCreationDate(orderDate);

  let page = document.addPage(A4);
  let y = drawFirstHeader(page, data, orderNumber, orderDate, earliestDelivery, shift, fonts, logo, copy);
  data.items.forEach((item, index) => {
    // Translated for the supplier only on paper; pallets and ordering keep the original name.
    const shownName = documentProductName(item.product_name, language) + (item.source_supplier_name ? `\n${language === 'it' ? 'Fornitore' : language === 'en' ? 'Supplier' : 'Furnizor'}: ${item.source_supplier_name}` : '');
    const height = itemRowHeight(item, fonts, shownName);
    if (y - height < BOTTOM + 105) {
      page = document.addPage(A4);
      y = drawContinuationHeader(page, orderNumber, fonts, logo, copy);
    }
    drawItemRow(page, item, index, y, height, earliestDelivery, fonts, shift, shownName, data.supplier_name);
    y -= height;
  });

  if (y - 112 < BOTTOM) {
    page = document.addPage(A4);
    drawPageBase(page);
    page.drawImage(logo, { x: MARGIN, y: 777, width: 33, height: 35 });
    page.drawText("CORAL BIOGREENS", { x: 84, y: 793, font: fonts.bold, size: 10, color: COLORS.green });
    y = 748;
  }
  drawSummary(page, data, y - 12, fonts, copy);

  const pages = document.getPages();
  pages.forEach((currentPage, index) => {
    currentPage.drawLine({ start: { x: MARGIN, y: 42 }, end: { x: A4[0] - MARGIN, y: 42 }, thickness: 0.5, color: COLORS.line });
    currentPage.drawText(`${PURCHASE_ORDER_COMPANY.name} · ${orderNumber}`, { x: MARGIN, y: 27, font: fonts.regular, size: 7.2, color: COLORS.muted });
    drawRight(currentPage, `${copy.page} ${index + 1} ${copy.of} ${pages.length}`, A4[0] - MARGIN, 27, fonts.regular, 7.2, COLORS.muted);
  });

  return { bytes: await document.save(), orderNumber, orderDate };
}

let assetPromise: Promise<PurchaseOrderPdfAssets> | null = null;
async function fetchBytes(path: string): Promise<Uint8Array> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Resursa PDF nu a putut fi încărcată: ${path}`);
  return new Uint8Array(await response.arrayBuffer());
}

export function loadPurchaseOrderPdfAssets(): Promise<PurchaseOrderPdfAssets> {
  assetPromise ??= Promise.all([
    fetchBytes("/fonts/CoralSans-Regular.ttf"),
    fetchBytes("/fonts/CoralSans-Bold.ttf"),
    fetchBytes("/brand/coral-biogreens-logo.png"),
  ]).then(([regularFont, boldFont, logo]) => ({ regularFont, boldFont, logo }));
  assetPromise.catch(() => { assetPromise = null; });
  return assetPromise;
}

export async function preparePurchaseOrdersPdf(orders: PurchaseOrderData[], language: PdfLanguage = "ro", inventoryType?: string): Promise<PreparedPurchaseOrderDownload> {
  if (!orders.length) throw new Error("Nu există comenzi de exportat.");
  orders = routePurchaseOrders(orders, inventoryType);
  const shift = shiftsDeliveryDateForDocument(inventoryType);
  const assets = await loadPurchaseOrderPdfAssets();
  const generated = [] as { bytes: Uint8Array; orderNumber: string; orderDate: Date; supplier: string }[];
  for (const order of orders) {
    const result = await buildPurchaseOrderPdf(order, assets, generatePurchaseOrderNumber(), language, shift, inventoryType);
    generated.push({ ...result, supplier: order.supplier_name });
  }
  const orderNumbers = generated.map((order) => order.orderNumber);
  if (generated.length === 1) {
    const order = generated[0];
    return {
      blob: new Blob([order.bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }),
      filename: `Comanda_${purchaseOrderFilePart(order.supplier)}_${order.orderNumber}.pdf`,
      orderNumbers,
      language,
    };
  }
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  generated.forEach((order) => zip.file(`Comanda_${purchaseOrderFilePart(order.supplier)}_${order.orderNumber}.pdf`, order.bytes));
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  return {
    blob,
    filename: `Comenzi_furnizori_${format(generated[0].orderDate, "yyyyMMdd")}.zip`,
    orderNumbers,
    language,
  };
}
