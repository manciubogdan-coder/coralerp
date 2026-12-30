CREATE TABLE public.productie_comenzi_comandat (
  comanda_id text PRIMARY KEY,
  numar_comanda text,
  produs_id text,
  data_productie date,
  cantitate_comandata numeric NOT NULL,
  cantitate_acceptata numeric,
  synced_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.productie_comenzi_comandat TO anon, authenticated;
GRANT ALL ON public.productie_comenzi_comandat TO service_role;
ALTER TABLE public.productie_comenzi_comandat ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Commanded quantities readable like the production catalog"
  ON public.productie_comenzi_comandat FOR SELECT TO anon, authenticated USING (true);

COMMENT ON TABLE public.productie_comenzi_comandat IS 'Cantitatea comandată în Senior (Cantitate) per linie de comandă importată, alături de cea acceptată; scrisă doar de importul ERP, citită de proiecție pentru necesarul din comenzi.';
COMMENT ON COLUMN public.productie_comenzi_comandat.cantitate_comandata IS 'Câmpul „Cantitate” din linia de comandă Senior, în unitatea comenzii; baza necesarului din comenzi.';
COMMENT ON COLUMN public.productie_comenzi_comandat.cantitate_acceptata IS 'Câmpul „Acceptat” (Cantitate_Disponibila) din aceeași linie, păstrat pentru comparație.';