CREATE OR REPLACE FUNCTION public.argus_skills_ensure_schedule(p_url text, p_secret text, p_enabled boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'cron', 'net'
AS $function$
BEGIN
  IF p_url !~ '^https://[a-z]+\.supabase\.co/functions/v1/argus\?action=skills_cron$' OR length(p_secret) < 32 THEN RAISE EXCEPTION 'Invalid scheduling configuration'; END IF;
  IF NOT p_enabled THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'argus-skills-nightly') THEN PERFORM cron.unschedule('argus-skills-nightly'); END IF;
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'argus-skills-nightly') THEN RETURN false; END IF;
  PERFORM cron.schedule('argus-skills-nightly', '20 1 * * *', format('SELECT net.http_post(url:=%L,headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-argus-skills-job'',%L),body:=''{}''::jsonb,timeout_milliseconds:=150000)', p_url, p_secret));
  RETURN true;
END $function$;
REVOKE EXECUTE ON FUNCTION public.argus_skills_ensure_schedule(text, text, boolean) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.argus_skills_ensure_schedule(text, text, boolean) TO service_role;