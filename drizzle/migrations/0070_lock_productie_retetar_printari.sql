DROP POLICY IF EXISTS "Read recipe book print ticks" ON public.productie_retetar_printari;
REVOKE ALL ON public.productie_retetar_printari FROM anon, authenticated;
GRANT ALL ON public.productie_retetar_printari TO service_role;