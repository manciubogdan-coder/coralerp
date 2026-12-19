CREATE TABLE public.achizitii_decizii_comanda (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_type text NOT NULL,
  product_id text NOT NULL,
  product_name text NOT NULL,
  unit text NOT NULL DEFAULT 'kg',
  supplier_name text,
  delivery_date date NOT NULL,
  order_day date NOT NULL,
  suggested_qty numeric,
  ordered_qty numeric NOT NULL,
  stock_now numeric,
  expected jsonb NOT NULL DEFAULT '[]'::jsonb,
  source text NOT NULL DEFAULT 'forecast',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX achizitii_decizii_comanda_type_delivery_idx ON public.achizitii_decizii_comanda (inventory_type, delivery_date, id);
GRANT ALL ON public.achizitii_decizii_comanda TO service_role;
ALTER TABLE public.achizitii_decizii_comanda ENABLE ROW LEVEL SECURITY;