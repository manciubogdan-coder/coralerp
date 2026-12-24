CREATE TABLE public.lrd_cashflow_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind='sql'), payload jsonb NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','running','done','error')), result jsonb, error text, created_at timestamptz NOT NULL DEFAULT now(), picked_at timestamptz, finished_at timestamptz);
GRANT ALL ON public.lrd_cashflow_requests TO service_role;
REVOKE ALL ON public.lrd_cashflow_requests FROM anon, authenticated;
ALTER TABLE public.lrd_cashflow_requests ENABLE ROW LEVEL SECURITY;
CREATE INDEX lrd_cashflow_requests_pending ON public.lrd_cashflow_requests(status, created_at);
CREATE FUNCTION public.lrd_cashflow_enqueue(p_kind text,p_payload jsonb) RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ INSERT INTO public.lrd_cashflow_requests(kind,payload) VALUES(p_kind,p_payload) RETURNING id $$;
CREATE FUNCTION public.lrd_cashflow_get(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT jsonb_build_object('status',status,'result',result,'error',error) FROM public.lrd_cashflow_requests WHERE id=p_id $$;
CREATE FUNCTION public.lrd_cashflow_pull() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r jsonb; BEGIN
DELETE FROM public.lrd_cashflow_requests WHERE created_at < now()-interval '1 hour';
UPDATE public.lrd_cashflow_requests SET status='error',error='Puntea LRD nu a răspuns în timp util.',finished_at=now() WHERE status IN ('pending','running') AND created_at < now()-interval '2 minutes';
WITH picked AS (SELECT id FROM public.lrd_cashflow_requests WHERE status='pending' ORDER BY created_at LIMIT 2 FOR UPDATE SKIP LOCKED), upd AS (UPDATE public.lrd_cashflow_requests q SET status='running',picked_at=now() FROM picked WHERE q.id=picked.id RETURNING q.id,q.kind,q.payload) SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'payload',payload)),'[]'::jsonb) INTO r FROM upd;
RETURN r; END $$;
REVOKE ALL ON FUNCTION public.lrd_cashflow_enqueue(text,jsonb), public.lrd_cashflow_get(uuid), public.lrd_cashflow_pull() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lrd_cashflow_enqueue(text,jsonb), public.lrd_cashflow_get(uuid), public.lrd_cashflow_pull() TO service_role;