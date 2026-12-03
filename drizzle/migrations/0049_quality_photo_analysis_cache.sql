CREATE TABLE public.reception_quality_analyses (
 cache_key text PRIMARY KEY,
 receipt_id uuid NOT NULL,
 status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','done','failed')),
 result jsonb,
 error_message text,
 created_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz,
 CHECK (status <> 'done' OR result IS NOT NULL)
);
GRANT ALL ON public.reception_quality_analyses TO service_role;
REVOKE ALL ON public.reception_quality_analyses FROM anon, authenticated;
ALTER TABLE public.reception_quality_analyses ENABLE ROW LEVEL SECURITY;
CREATE INDEX reception_quality_analyses_receipt_idx ON public.reception_quality_analyses(receipt_id);