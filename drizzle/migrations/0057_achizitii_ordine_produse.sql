CREATE TABLE public.achizitii_ordine_produse (
  inventory_type text PRIMARY KEY,
  product_order jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.achizitii_ordine_produse TO service_role;
ALTER TABLE public.achizitii_ordine_produse ENABLE ROW LEVEL SECURITY;