CREATE TABLE public.ceo_ai_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.ceo_ai_settings TO service_role;
ALTER TABLE public.ceo_ai_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ceo_ai_settings FROM public, anon, authenticated;
INSERT INTO public.ceo_ai_settings (id, enabled) VALUES (true, false);

CREATE OR REPLACE FUNCTION public.ceo_ai_ensure_schedule(p_url text, p_secret text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'cron', 'net'
AS $function$
BEGIN
  IF p_url !~ '^https://[a-z]+\.supabase\.co/functions/v1/ceo-ai$' OR length(p_secret) < 32 THEN RAISE EXCEPTION 'Invalid scheduling configuration'; END IF;
  IF NOT COALESCE((SELECT enabled FROM public.ceo_ai_settings WHERE id = true), false) THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ceo-ai-scan') THEN PERFORM cron.unschedule('ceo-ai-scan'); END IF;
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ceo-ai-scan') THEN RETURN false; END IF;
  PERFORM cron.schedule('ceo-ai-scan', '31 5-16 * * *', format('SELECT net.http_post(url:=%L,headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-ceo-job'',%L),body:=''{"action":"scheduled_scan"}''::jsonb,timeout_milliseconds:=150000)', p_url, p_secret));
  RETURN true;
END $function$;
REVOKE EXECUTE ON FUNCTION public.ceo_ai_ensure_schedule(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ceo_ai_ensure_schedule(text, text) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ceo-ai-scan') THEN
    PERFORM cron.unschedule('ceo-ai-scan');
  END IF;
END $$;