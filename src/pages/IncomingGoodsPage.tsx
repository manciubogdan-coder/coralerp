import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { format, addDays, parseISO } from "date-fns";
import { ro } from "date-fns/locale";
import { Loader2, Truck, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useInventoryType } from "@/context/inventory-type";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const TABLES = {
  "materii-prime": { orders: "product_orders", products: "products", suppliers: "suppliers", label: "Materie Primă" },
  ambalaje: { orders: "ambalaje_product_orders", products: "ambalaje_products", suppliers: "ambalaje_suppliers", label: "Ambalaje" },
  etichete: { orders: "etichete_product_orders", products: "etichete_products", suppliers: "etichete_suppliers", label: "Etichete" },
} as const;

async function readAll(build: (from: number, to: number) => any) {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

async function readByIds(table: string, cols: string, ids: string[]) {
  const out: any[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const { data, error } = await (supabase as any).from(table).select(cols).in("id", ids.slice(i, i + 50));
    if (error) throw error;
    out.push(...(data || []));
  }
  return out;
}

/** Read-only view: what the purchasing team ordered and on which day it should arrive. */
const IncomingGoodsPage: React.FC = () => {
  const { inventoryType } = useInventoryType();
  const t = TABLES[inventoryType];
  const [params, setParams] = useSearchParams();
  const search = params.get("q") || "";
  const today = format(new Date(), "yyyy-MM-dd");
  const from = params.get("de") || today;
  const to = params.get("pana") || format(addDays(new Date(), 21), "yyyy-MM-dd");
  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ["incoming-goods", inventoryType, from, to],
    queryFn: async () => {
      const orders = await readAll((a, b) =>
        (supabase as any).from(t.orders).select("id, product_id, supplier_id, quantity_ordered, expected_delivery_date, status, notes")
          .in("status", ["pending", "ordered"])
          .gte("expected_delivery_date", from).lte("expected_delivery_date", to + "T23:59:59")
          .order("id").range(a, b));
      const pIds = [...new Set(orders.map((o) => o.product_id).filter(Boolean))] as string[];
      const sIds = [...new Set(orders.map((o) => o.supplier_id).filter(Boolean))] as string[];
      const [products, suppliers] = await Promise.all([
        readByIds(t.products, "id, name, cod_produs, default_unit", pIds),
        readByIds(t.suppliers, "id, name", sIds),
      ]);
      const pm = new Map(products.map((p) => [p.id, p]));
      const sm = new Map(suppliers.map((s) => [s.id, s.name]));
      return orders.map((o) => ({
        ...o,
        day: String(o.expected_delivery_date).slice(0, 10),
        product: pm.get(o.product_id)?.name || "Produs necunoscut",
        code: pm.get(o.product_id)?.cod_produs || "",
        unit: pm.get(o.product_id)?.default_unit || "buc",
        supplier: sm.get(o.supplier_id) || "—",
      }));
    },
  });

  const days = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = (data || []).filter((r) => !q || `${r.product} ${r.code} ${r.supplier}`.toLowerCase().includes(q));
    const map = new Map<string, typeof rows>();
    rows.forEach((r) => map.set(r.day, [...(map.get(r.day) || []), r]));
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([day, list]) => [day, list.sort((a, b) => a.supplier.localeCompare(b.supplier) || a.product.localeCompare(b.product))] as const);
  }, [data, search]);

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Truck className="h-6 w-6 text-primary" />
        <h1 className="text-2xl font-semibold">Marfă de primit — {t.label}</h1>
      </div>
      <p className="text-sm text-muted-foreground">Comenzile făcute de Achiziții, pe ziua în care trebuie să ajungă. Doar vizualizare.</p>
      <div className="flex flex-wrap gap-3 items-end">
        <label className="text-sm space-y-1"><span className="block">De la</span>
          <Input type="date" value={from} onChange={(e) => setParam("de", e.target.value)} className="w-40" /></label>
        <label className="text-sm space-y-1"><span className="block">Până la</span>
          <Input type="date" value={to} onChange={(e) => setParam("pana", e.target.value)} className="w-40" /></label>
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Caută produs sau furnizor" value={search} onChange={(e) => setParam("q", e.target.value)} className="pl-8 w-64" />
        </div>
      </div>
      {isLoading && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Se încarcă…</div>}
      {error && <div className="text-destructive text-sm">Nu am putut încărca comenzile.</div>}
      {!isLoading && !error && days.length === 0 && <div className="text-muted-foreground text-sm">Nu există marfă comandată în perioada aleasă.</div>}
      {days.map(([day, list]) => (
        <div key={day} className="rounded-lg border">
          <div className="flex items-center justify-between px-4 py-2 bg-muted/50 border-b">
            <span className="font-medium capitalize">{format(parseISO(day), "EEEE, dd.MM.yyyy", { locale: ro })}</span>
            {day === today && <Badge>Azi</Badge>}
            <span className="text-sm text-muted-foreground">{list.length} produse</span>
          </div>
          <Table>
            <TableHeader><TableRow>
              <TableHead>Furnizor</TableHead><TableHead>Produs</TableHead>
              <TableHead className="text-right">Cantitate</TableHead><TableHead>Observații</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {list.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.supplier}</TableCell>
                  <TableCell>{r.product}{r.code && <span className="text-xs text-muted-foreground ml-1">({r.code})</span>}</TableCell>
                  <TableCell className="text-right tabular-nums">{Number(r.quantity_ordered).toLocaleString("ro-RO")} {r.unit}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{r.notes || ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}
    </div>
  );
};

export default IncomingGoodsPage;
