import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchMissingGoods } from "@/lib/prereceptie";
import { bucharestDay, missingNote } from "../../../supabase/functions/_shared/prereceptieMissing";
import type { AvizNirLine } from "@/lib/evidenta/avizNirInvoice";

const receptionTable = (t: string) => (t === "ambalaje" ? "ambalaje_reception_records" : t === "etichete" ? "etichete_reception_records" : "reception_records");
const shiftDay = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * Read-only. Document lines for the accounting report, from what the app really stores:
 * NIR = reception record (number, day, received quantity), aviz quantity = `reception_report_data.cantitate_document`
 * of the same reception, plus goods on documents that never arrived. Invoices are not stored, so they stay null.
 */
export async function loadAvizNirLines(inventoryType: string, from: string, to: string): Promise<AvizNirLine[]> {
  const db = supabase as any;
  const receptions: any[] = [];
  // One day wider on both sides, then cut on the Bucharest calendar day (safe across DST).
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from(receptionTable(inventoryType))
      .select("id, name, original_quantity, net_quantity, unit, receipt_date, document_number, supplier_name, entry_number")
      .gte("receipt_date", `${shiftDay(from, -1)}T00:00:00Z`).lte("receipt_date", `${shiftDay(to, 1)}T23:59:59Z`)
      .order("id", { ascending: true }).range(offset, offset + 999);
    if (error) throw error;
    receptions.push(...((data as any[]) || []));
    if (((data as any[]) || []).length < 1000) break;
  }
  const inRange = receptions.filter((r) => { const d = r.receipt_date ? bucharestDay(r.receipt_date) : ""; return d >= from && d <= to; });

  const docQty = new Map<string, number | null>();
  const ids = inRange.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 50) {
    const { data, error } = await db.from("reception_report_data").select("inventory_id, cantitate_document").in("inventory_id", ids.slice(i, i + 50));
    if (error) throw error;
    for (const r of (data as any[]) || []) docQty.set(r.inventory_id, num(r.cantitate_document));
  }

  const lines: AvizNirLine[] = inRange.map((r) => ({
    key: `r-${r.id}`,
    partner: r.supplier_name || "",
    documentNumber: r.document_number || "",
    day: bucharestDay(r.receipt_date),
    nirNumber: r.entry_number ?? null,
    product: r.name || "",
    unit: r.unit || "",
    avizQty: docQty.get(r.id) ?? null,
    nirQty: num(r.original_quantity ?? r.net_quantity) ?? 0,
    invoicedQty: null, invoiceNumber: null, invoiceDay: null,
    missing: false, note: "",
  }));

  const missing = await fetchMissingGoods(inventoryType, from, to);
  for (const m of missing) lines.push({
    key: `m-${m.lineId}`,
    partner: m.supplier_name || "",
    documentNumber: m.document_number || "",
    day: m.day,
    nirNumber: null,
    product: m.product_name || "",
    unit: m.unit || "",
    avizQty: m.cantitate_document,
    nirQty: 0,
    invoicedQty: null, invoiceNumber: null, invoiceDay: null,
    missing: true, note: missingNote(m.missing_reason),
  });
  return lines;
}

export const useAvizNirReport = (inventoryType: string, from: string, to: string) =>
  useQuery({
    queryKey: ["aviz-nir-report", inventoryType, from, to],
    queryFn: () => loadAvizNirLines(inventoryType, from, to),
    enabled: !!from && !!to && from <= to,
    staleTime: 60_000,
  });
