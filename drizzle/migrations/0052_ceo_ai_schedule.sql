CREATE OR REPLACE FUNCTION public.ceo_ai_ensure_schedule(p_url text, p_secret text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'cron', 'net'
AS $function$
BEGIN
  IF p_url !~ '^https://[a-z]+\.supabase\.co/functions/v1/ceo-ai$' OR length(p_secret) < 32 THEN RAISE EXCEPTION 'Invalid scheduling configuration'; END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ceo-ai-scan') THEN RETURN false; END IF;
  PERFORM cron.schedule('ceo-ai-scan', '31 5-16 * * *', format('SELECT net.http_post(url:=%L,headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-ceo-job'',%L),body:=''{"action":"scheduled_scan"}''::jsonb,timeout_milliseconds:=150000)', p_url, p_secret));
  RETURN true;
END $function$;
REVOKE EXECUTE ON FUNCTION public.ceo_ai_ensure_schedule(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ceo_ai_ensure_schedule(text, text) TO service_role;