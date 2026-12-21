import { useQuery } from "@tanstack/react-query";
import { argusFetch } from "@/lib/argusApi";
import type { AvizNirLine } from "@/lib/evidenta/avizNirInvoice";

/** Read-only, live from Senior: supplier delivery notes with the NIR and invoice quantities Senior links to each line. */
export const useAvizNirReport = (from: string, to: string) =>
  useQuery({
    // Do not reuse responses loaded before invoice-price fields were added.
    queryKey: ["aviz-nir-report", "invoice-prices-v1", from, to],
    queryFn: async () => {
      try {
        return (await argusFetch<{ lines: AvizNirLine[] }>("aviz_nir_report", {}, { start: from, end: to })).lines;
      } catch (e) {
        const message = (e as Error)?.message || "";
        throw new Error(/timeout|nu a r\u0103spuns/i.test(message)
          ? "Senior nu a apucat s\u0103 r\u0103spund\u0103 la timp. \u00cencearc\u0103 din nou sau alege o perioad\u0103 mai scurt\u0103."
          : message || "Raportul nu a putut fi \u00eenc\u0103rcat.");
      }
    },
    enabled: !!from && !!to && from <= to,
    staleTime: 60_000,
    retry: false,
  });
