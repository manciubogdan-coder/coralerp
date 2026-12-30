CREATE TABLE public.etichete_tiparire_comenzi (
  comanda_id uuid PRIMARY KEY,
  tiparita_la timestamptz NOT NULL DEFAULT now(),
  tiparita_de text NOT NULL,
  actualizat_la timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.etichete_tiparire_comenzi TO service_role;
REVOKE ALL ON public.etichete_tiparire_comenzi FROM anon, authenticated;
ALTER TABLE public.etichete_tiparire_comenzi ENABLE ROW LEVEL SECURITY;