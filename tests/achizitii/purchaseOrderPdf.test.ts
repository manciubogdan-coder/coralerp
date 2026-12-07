import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { PDFDocument } from "pdf-lib";
import { buildPurchaseOrderPdf, PURCHASE_ORDER_PDF_COPY, purchaseOrderFilePart, type PdfLanguage } from "@/lib/purchaseOrderPdf";
import { buildPurchaseOrderSheet } from "@/lib/purchaseOrderExport";
import { generatePurchaseOrderNumber, PURCHASE_ORDER_COMPANY, shiftsDeliveryDateForDocument } from "@/lib/purchaseOrderIdentity";

const assets = {
  regularFont: readFileSync(new URL("../../public/fonts/CoralSans-Regular.ttf", import.meta.url)),
  boldFont: readFileSync(new URL("../../public/fonts/CoralSans-Bold.ttf", import.meta.url)),
  logo: readFileSync(new URL("../../public/brand/coral-biogreens-logo.png", import.meta.url)),
};

const order = {
  supplier_name: "Alphacom Italia",
  order_date: new Date("2026-12-07T09:00:00Z"),
  items: [
    { product_code: "RUC-125", product_name: "Rucola sălbatică 125 g", quantity: 220, unit: "kg", expected_delivery_date: new Date("2026-12-10T12:00:00") },
    { product_code: "BIO-100", product_name: "Bio Baby Spanac", quantity: 1000, unit: "Buc", expected_delivery_date: new Date("2026-12-10T12:00:00") },
  ],
};

describe("Supplier order PDF", () => {
  it("uses the CMD series and a dated three-digit order number", () => {
    expect(generatePurchaseOrderNumber(new Date("2026-12-07T09:00:00Z"), () => 0.1239)).toBe("CMD-20261207-123");
    expect(PURCHASE_ORDER_COMPANY.address).toBe("România, jud. Bihor, sat Mădăras, nr. 483");
  });

  it("creates a real one-page A4 PDF with supplier metadata and embedded brand assets", async () => {
    const result = await buildPurchaseOrderPdf(order, assets, "CMD-20261207-123");
    expect(new TextDecoder().decode(result.bytes.slice(0, 5))).toBe("%PDF-");
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.89);
    expect(pdf.getTitle()).toContain("Alphacom Italia");
    expect(pdf.getTitle()).toContain("CMD-20261207-123");
    expect(pdf.getAuthor()).toBe("SC Coral Biogreens SRL");
  });

  it("translates the full supplier document into Italian and English on demand", async () => {
    expect(PURCHASE_ORDER_PDF_COPY.it.columns).toEqual(["N.", "Codice prodotto", "Descrizione prodotto", "Quantità", "U.M.", "Pallet", "Data consegna"]);
    expect(PURCHASE_ORDER_PDF_COPY.en.columns).toEqual(["No.", "Product code", "Product name", "Quantity", "Unit", "Pallets", "Delivery date"]);
    expect(PURCHASE_ORDER_PDF_COPY.it.terms).toBe("Attenzione: consegnare alla data indicata.");
    expect(PURCHASE_ORDER_PDF_COPY.en.terms).toBe("Attention: deliver on the specified date.");

    for (const [language, title] of [["it", "ORDINE DI ACQUISTO"], ["en", "PURCHASE ORDER"]] as [PdfLanguage, string][]) {
      const result = await buildPurchaseOrderPdf(order, assets, `CMD-20261207-${language === "it" ? "125" : "126"}`, language);
      const pdf = await PDFDocument.load(result.bytes);
      expect(pdf.getTitle()).toContain(title);
    }
  });

  it("paginates long orders instead of clipping articles", async () => {
    const longOrder = {
      ...order,
      items: Array.from({ length: 48 }, (_, index) => ({
        ...order.items[0],
        product_code: `COD-${index + 1}`,
        product_name: `Produs de test cu denumire lungă ${index + 1}`,
      })),
    };
    const result = await buildPurchaseOrderPdf(longOrder, assets, "CMD-20261207-124");
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });

  it("keeps supplier filenames safe and without diacritics", () => {
    expect(purchaseOrderFilePart("Furnizor Țâţu & Fiii / Italia")).toBe("Furnizor_Tatu_Fiii_Italia");
  });

  it("asks the supplier for the goods one day before the desired delivery date", async () => {
    const { ws } = buildPurchaseOrderSheet(order);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
    expect(rows.find((row) => row[0] === "DATA LIVRARE DORITĂ:")?.[1]).toBe("09.12.2026");
    expect(rows.find((row) => row[1] === "RUC-125")?.[6]).toBe("09.12.2026");

    const result = await buildPurchaseOrderPdf(order, assets, "CMD-20261207-127");
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getSubject()).toContain("09.12.2026");
  });

  it("moves the delivery date one day back only for raw materials, not for packaging or labels", async () => {
    const headerFor = (inventoryType: string) =>
      XLSX.utils.sheet_to_json<unknown[]>(
        buildPurchaseOrderSheet(order, shiftsDeliveryDateForDocument(inventoryType)).ws,
        { header: 1 },
      );

    expect(headerFor("materii-prime").find((row) => row[0] === "DATA LIVRARE DORITĂ:")?.[1]).toBe("09.12.2026");
    expect(headerFor("ambalaje").find((row) => row[0] === "DATA LIVRARE DORITĂ:")?.[1]).toBe("10.12.2026");
    expect(headerFor("etichete").find((row) => row[0] === "DATA LIVRARE DORITĂ:")?.[1]).toBe("10.12.2026");
    expect(headerFor("ambalaje").find((row) => row[1] === "RUC-125")?.[6]).toBe("10.12.2026");

    const packaging = await buildPurchaseOrderPdf(order, assets, "CMD-20261207-128", "ro", shiftsDeliveryDateForDocument("ambalaje"));
    expect((await PDFDocument.load(packaging.bytes)).getSubject()).toContain("10.12.2026");
  });
});
