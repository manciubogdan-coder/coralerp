CREATE TABLE public.productie_retetar_printari (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data_productie date NOT NULL,
  produs_id text NOT NULL,
  magazin text NOT NULL,
  bucati numeric NOT NULL CHECK (bucati >= 0),
  printed_by text,
  printed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (data_productie, produs_id, magazin)
);
GRANT SELECT ON public.productie_retetar_printari TO anon, authenticated;
GRANT ALL ON public.productie_retetar_printari TO service_role;
ALTER TABLE public.productie_retetar_printari ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read recipe book print ticks" ON public.productie_retetar_printari FOR SELECT TO anon, authenticated USING (true);
COMMENT ON TABLE public.productie_retetar_printari IS 'Rețetar: product/store sheets ticked as printed and handed to the hall, with the quantity at that moment. Written only through argus retetar_print_set.';