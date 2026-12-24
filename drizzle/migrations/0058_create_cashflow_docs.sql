CREATE TABLE public.cashflow_docs (
  firma text NOT NULL CHECK (firma IN ('coral','lrd')),
  colectie text NOT NULL,
  id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  PRIMARY KEY (firma, colectie, id)
);
GRANT ALL ON public.cashflow_docs TO service_role;
ALTER TABLE public.cashflow_docs ENABLE ROW LEVEL SECURITY;