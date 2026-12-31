import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { documentProductName } from "@/lib/achizitii/productTranslations";
import { buildPurchaseOrderSheet } from "@/lib/purchaseOrderExport";

describe("Product names on supplier documents", () => {
  it("translates the ERP name into Italian and English", () => {
    expect(documentProductName("BABY SPANAC VRAC", "it")).toBe("Spinacino");
    expect(documentProductName("BABY SPANAC VRAC", "en")).toBe("Baby spinach");
    expect(documentProductName("TARHON VRAC", "it")).toBe("Dragoncello");
    expect(documentProductName("INDIVIA RICIA VRAC", "en")).toBe("Frisée (curly endive)");
  });

  it("leaves Romanian exports unchanged", () => {
    expect(documentProductName("BABY SPANAC VRAC", "ro")).toBe("BABY SPANAC VRAC");
    expect(documentProductName("Rucola", "ro")).toBe("Rucola");
  });

  it("keeps the original name for products outside the dictionary", () => {
    expect(documentProductName("Lolo Biondo", "it")).toBe("Lolo Biondo");
    expect(documentProductName("Caserola 250 g", "en")).toBe("Caserola 250 g");
    expect(documentProductName("", "en")).toBe("");
  });

  it("ignores case, extra spaces, diacritics and apostrophe variants", () => {
    for (const name of ["BULL'S BLOOD VRAC", "bull’s blood vrac", "  Bulls   Blood  VRAC ", "BULL`S BLOOD VRAC"]) {
      expect(documentProductName(name, "en")).toBe("Bull's Blood beet leaves");
    }
    expect(documentProductName("mentă vrac", "it")).toBe("Menta");
  });

  it("recognises the names the app's own product list uses", () => {
    expect(documentProductName("Bulls Blod", "it")).toBe("Bietola rossa da foglia (Bull's Blood)");
    expect(documentProductName("Latuga Rossa", "en")).toBe("Red baby lettuce");
    expect(documentProductName("Radichio rosso", "it")).toBe("Radicchio rosso tondo");
    expect(documentProductName("Baby Spanac", "it")).toBe("Spinacino");
    expect(documentProductName("Spanac Mare", "en")).toBe("Large-leaf spinach (teen spinach)");
    expect(documentProductName("Spanac bio", "en")).toBe("Organic baby spinach (100 g bags)");
  });

  it("prints translated names in the Excel order only for the chosen language", () => {
    const order = { supplier_name: "Alfagricola", order_date: new Date("2026-12-15T09:00:00Z"), items: [
      { product_code: "396", product_name: "Rucola", quantity: 1100, unit: "kg" },
      { product_code: "999", product_name: "Lolo Biondo", quantity: 10, unit: "kg" },
    ] };
    const names = (language: "ro" | "it" | "en") => {
      const rows = XLSX.utils.sheet_to_json<any[]>(buildPurchaseOrderSheet(order as any, true, "materii-prime", language).ws, { header: 1 });
      return rows.filter(row => row?.[1] === "396" || row?.[1] === "999").map(row => row[2]);
    };
    expect(names("ro")).toEqual(["Rucola\nFurnizor: Alfagricola", "Lolo Biondo\nFurnizor: Alfagricola"]);
    expect(names("it")).toEqual(["Rucola selvatica\nFornitore: Alfagricola", "Lolo Biondo\nFornitore: Alfagricola"]);
    expect(names("en")).toEqual(["Wild rocket\nSupplier: Alfagricola", "Lolo Biondo\nSupplier: Alfagricola"]);
  });
});
