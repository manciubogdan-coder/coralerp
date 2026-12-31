import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import { ro } from 'date-fns/locale';
import { palletsFor, summarizePallets } from './forecastGroups';
import { PURCHASE_ORDER_COMPANY, generatePurchaseOrderNumber, documentDeliveryDate, shiftsDeliveryDateForDocument, routePurchaseOrders } from './purchaseOrderIdentity';
import type { PurchaseOrderData, PurchaseOrderItem } from './purchaseOrderIdentity';
import { orderDocumentProducts } from './purchaseDocumentOrder';
import { documentProductName, type DocumentLanguage } from './achizitii/productTranslations';

export type { PurchaseOrderData, PurchaseOrderItem } from './purchaseOrderIdentity';

const COMPANY_INFO = PURCHASE_ORDER_COMPANY;

const palletsOfItem = (item: PurchaseOrderItem, supplier: string): number | null => {
  const pal = palletsFor(item.product_name, item.quantity, item.unit, supplier);
  return pal == null ? null : Math.round(pal * 100) / 100;
};

/** One purchase order sheet (same layout for single and multi-supplier exports). */
export const buildPurchaseOrderSheet = (data: PurchaseOrderData, shift = true, inventoryType = 'materii-prime', language: DocumentLanguage = 'ro') => {
  data = routePurchaseOrders([data], inventoryType)[0];
  // Same product order as the daily projection and the PDF.
  data = { ...data, items: orderDocumentProducts(data.items, item => ({ name: item.product_name, unit: item.unit }), inventoryType) };
  const orderNumber = generatePurchaseOrderNumber();
  const orderDate = data.order_date || new Date();
  
  // Calculăm data de livrare dorită (prima dată de livrare din items sau +7 zile)
  const deliveryDates = data.items
    .map(i => i.expected_delivery_date)
    .filter(Boolean) as Date[];
  
  const earliestDelivery = deliveryDates.length > 0 
    ? new Date(Math.min(...deliveryDates.map(d => d.getTime())))
    : new Date(orderDate.getTime() + 7 * 24 * 60 * 60 * 1000);

  const palletTotals = summarizePallets(
    data.items.map(i => ({ name: i.product_name, unit: i.unit, qty: i.quantity, supplier: i.source_supplier_name || data.supplier_name }))
  );

  // Construim datele pentru sheet
  const sheetData: any[][] = [];

  // Header - Titlu
  sheetData.push([]);
  sheetData.push(["", "", "COMANDĂ DE ACHIZIȚIE", "", "", "", ""]);
  sheetData.push([]);

  // Număr comandă și dată
  sheetData.push(["Nr. Comandă:", orderNumber, "", "Data:", format(orderDate, "dd.MM.yyyy")]);
  sheetData.push([]);

  // Informații cumpărător
  sheetData.push(["CUMPĂRĂTOR:"]);
  sheetData.push(["Denumire:", COMPANY_INFO.name]);
  sheetData.push(["CUI:", COMPANY_INFO.cui]);
  sheetData.push([]);

  // Informații furnizor
  sheetData.push(["FURNIZOR:"]);
  sheetData.push(["Denumire:", data.supplier_name]);
  sheetData.push([]);

  // Data livrare dorită
  sheetData.push(["DATA LIVRARE DORITĂ:", format(documentDeliveryDate(earliestDelivery, shift), "dd.MM.yyyy")]);
  sheetData.push([]);

  // Separator
  sheetData.push([]);

  // Header tabel produse
  const tableHeaderRow = sheetData.length;
  sheetData.push(["Nr.", "Cod Produs", "Denumire Produs", "Cantitate", "U.M.", "Paleți", "Data Livrare"]);

  // Produse
  data.items.forEach((item, index) => {
    const pal = palletsOfItem(item, item.source_supplier_name || data.supplier_name);
    sheetData.push([
      index + 1,
      item.product_code || "-",
      documentProductName(item.product_name, language) + (item.source_supplier_name ? `\n${language === 'it' ? 'Fornitore' : language === 'en' ? 'Supplier' : 'Furnizor'}: ${item.source_supplier_name}` : ''),
      item.quantity,
      item.unit,
      pal === null ? "-" : pal,
      format(documentDeliveryDate(item.expected_delivery_date || earliestDelivery, shift), "dd.MM.yyyy")
    ]);
  });

  // Total produse și paleți
  const totalRow = sheetData.length;
  sheetData.push([]);
  sheetData.push(["", "", "TOTAL PRODUSE:", data.items.length, "", palletTotals.pallets > 0 ? Math.round(palletTotals.pallets * 100) / 100 : "", ""]);
  if (palletTotals.pallets > 0) {
    sheetData.push(["", "", "TOTAL PALEȚI DE ÎNCĂRCAT:", palletTotals.wholePallets, "", `${Math.round(palletTotals.kg * 100) / 100} kg`, ""]);
    palletTotals.byPieces.forEach(c => {
      sheetData.push(["", "", `Paleți de ${c.perPalletPieces} buc:`, Math.round(c.pallets * 100) / 100, "", `${c.pieces} buc`, ""]);
    });
    palletTotals.byClass.forEach(c => {
      sheetData.push(["", "", `Paleți de ${c.perPalletKg} kg:`, Math.round(c.pallets * 100) / 100, "", `${Math.round(c.kg * 100) / 100} kg`, ""]);
    });
  }
  sheetData.push([]);

  // Termeni și condiții
  sheetData.push(["TERMENI ȘI CONDIȚII:"]);
  sheetData.push([COMPANY_INFO.terms]);
  sheetData.push([]);
  sheetData.push([]);

  // Semnături
  sheetData.push(["CUMPĂRĂTOR", "", "", "", "", "FURNIZOR", ""]);
  sheetData.push([]);
  sheetData.push(["Semnătură:", "_____________________", "", "", "", "Semnătură:", "_____________________"]);
  sheetData.push([]);
  sheetData.push(["Data:", "_____________________", "", "", "", "Data:", "_____________________"]);
  sheetData.push([]);
  sheetData.push(["Ștampila:", "", "", "", "", "Ștampila:", ""]);

  // Creăm sheet-ul
  const ws = XLSX.utils.aoa_to_sheet(sheetData);

  // Stilizare coloane
  ws['!cols'] = [
    { wch: 6 },   // Nr.
    { wch: 15 },  // Cod Produs
    { wch: 40 },  // Denumire Produs
    { wch: 12 },  // Cantitate
    { wch: 8 },   // U.M.
    { wch: 10 },  // Paleți
    { wch: 14 }   // Data Livrare
  ];

  // Merge cells pentru titlu
  ws['!merges'] = [
    { s: { r: 1, c: 2 }, e: { r: 1, c: 5 } }, // Titlu "COMANDĂ DE ACHIZIȚIE"
  ];

  // Asigură formatarea numerică pentru cantități
  const dataStartRow = tableHeaderRow + 1;
  const dataEndRow = totalRow - 1;
  
  for (let r = dataStartRow; r < dataEndRow; r++) {
    const cellAddr = XLSX.utils.encode_cell({ r, c: 3 }); // Coloana Cantitate
    if (ws[cellAddr] && typeof ws[cellAddr].v === 'number') {
      ws[cellAddr].t = 'n';
      ws[cellAddr].z = '#,##0';
    }
    const palAddr = XLSX.utils.encode_cell({ r, c: 5 }); // Coloana Paleți
    if (ws[palAddr] && typeof ws[palAddr].v === 'number') {
      ws[palAddr].t = 'n';
      ws[palAddr].z = '#,##0.00';
    }
  }

  return { ws, orderNumber, orderDate };
};

export const exportPurchaseOrder = (data: PurchaseOrderData, inventoryType: string, language: DocumentLanguage = 'ro') => {
  data = routePurchaseOrders([data], inventoryType)[0];
  const { ws, orderNumber, orderDate } = buildPurchaseOrderSheet(data, shiftsDeliveryDateForDocument(inventoryType), inventoryType, language);
  const wb = XLSX.utils.book_new();
  wb.Props = { Title: `Comandă Achiziție - ${data.supplier_name}`, Author: COMPANY_INFO.name, Company: COMPANY_INFO.name };
  XLSX.utils.book_append_sheet(wb, ws, "Comandă");

  // Generează numele fișierului
  const inventoryLabel = inventoryType === "materii-prime" ? "MP" 
    : inventoryType === "ambalaje" ? "AMB" : "ETI";
  
  const supplierClean = data.supplier_name.replace(/[^a-zA-Z0-9]/g, "_");
  const filename = `Comanda_${supplierClean}_${inventoryLabel}_${format(orderDate, "yyyyMMdd")}.xlsx`;

  // Salvează fișierul
  XLSX.writeFile(wb, filename);

  return orderNumber;
};

/** Several supplier orders in one file, one sheet per supplier (e.g. one truck with goods from several suppliers). */
export const exportPurchaseOrders = (orders: PurchaseOrderData[], filename: string, inventoryType?: string) => {
  orders = routePurchaseOrders(orders, inventoryType);
  const shift = shiftsDeliveryDateForDocument(inventoryType);
  const wb = XLSX.utils.book_new();
  wb.Props = { Title: filename, Author: COMPANY_INFO.name, Company: COMPANY_INFO.name };
  const used = new Set<string>();
  const numbers = orders.map((o) => {
    const { ws, orderNumber } = buildPurchaseOrderSheet(o, shift, inventoryType);
    const base = (o.supplier_name.replace(/[\\/?*[\]:]/g, " ").trim() || "Furnizor").slice(0, 28);
    let name = base; for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 26)} ${i}`;
    used.add(name.toLowerCase());
    XLSX.utils.book_append_sheet(wb, ws, name);
    return orderNumber;
  });
  XLSX.writeFile(wb, filename);
  return numbers;
};
