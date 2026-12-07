CREATE TABLE public.achizitii_supplier_transport_origins (
 supplier_id uuid PRIMARY KEY,
 country text NOT NULL,
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.achizitii_supplier_transport_origins TO service_role;
REVOKE ALL ON public.achizitii_supplier_transport_origins FROM anon, authenticated;
ALTER TABLE public.achizitii_supplier_transport_origins ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.achizitii_supplier_transport_origins IS 'Server-only transport origin overrides for operational raw-material suppliers; access through validated purchasing actions.';