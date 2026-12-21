CREATE TABLE public.achizitii_camioane_incarcare (
  country text NOT NULL,
  day date NOT NULL,
  plan jsonb NOT NULL,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (country, day)
);
CREATE INDEX achizitii_camioane_incarcare_day_idx ON public.achizitii_camioane_incarcare (day, country);
GRANT ALL ON public.achizitii_camioane_incarcare TO service_role;
ALTER TABLE public.achizitii_camioane_incarcare ENABLE ROW LEVEL SECURITY;