ALTER TABLE public.etichete_comenzi_versiuni
  ADD COLUMN IF NOT EXISTS cantitate_tiparita numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ultima_tiparire_la timestamptz;

UPDATE public.etichete_comenzi_versiuni
SET cantitate_tiparita = GREATEST(0, COALESCE((continut->>'cantitate')::numeric, 0))
WHERE tiparita_la IS NOT NULL AND cantitate_tiparita = 0;

UPDATE public.etichete_comenzi_versiuni
SET ultima_tiparire_la = tiparita_la
WHERE tiparita_la IS NOT NULL AND ultima_tiparire_la IS NULL;

COMMENT ON COLUMN public.etichete_comenzi_versiuni.cantitate_tiparita IS 'Cantitatea cumulată tipărită pentru eticheta din această versiune; integrală când tiparita_la este completat.';
COMMENT ON COLUMN public.etichete_comenzi_versiuni.ultima_tiparire_la IS 'Momentul ultimei confirmări de tipărire, inclusiv parțială.';