import { useQuery } from "@tanstack/react-query";
import { argusFetch } from "@/lib/argusApi";
import type { AvizNirLine } from "@/lib/evidenta/avizNirInvoice";

/** Read-only, live from Senior: supplier delivery notes with the NIR and invoice quantities Senior links to each line. */
export const useAvizNirReport = (from: string, to: string) =>
  useQuery({
    queryKey: ["aviz-nir-report", from, to],
    queryFn: async () => (await argusFetch<{ lines: AvizNirLine[] }>("aviz_nir_report", {}, { start: from, end: to })).lines,
    enabled: !!from && !!to && from <= to,
    staleTime: 60_000,
    retry: false,
  });
