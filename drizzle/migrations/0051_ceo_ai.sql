CREATE TABLE public.ceo_ai_permissions (
  user_id uuid PRIMARY KEY,
  email text,
  can_chat boolean NOT NULL DEFAULT false,
  receives_reports boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.ceo_ai_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  email text,
  display_name text,
  path text NOT NULL,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  origin text NOT NULL DEFAULT 'om' CHECK (origin IN ('om','ceo_ai','om_peste_ai')),
  alert_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ceo_ai_events_created_idx ON public.ceo_ai_events (created_at DESC);
CREATE INDEX ceo_ai_events_user_idx ON public.ceo_ai_events (user_id, created_at DESC);
CREATE TABLE public.ceo_ai_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('briefing','debriefing','alerta','indrumare','raport_echipa')),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info','atentie','critic')),
  target_user_id uuid,
  title text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'nou' CHECK (status IN ('nou','citit','urmat','ignorat')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ceo_ai_alerts_target_idx ON public.ceo_ai_alerts (target_user_id, created_at DESC);
CREATE INDEX ceo_ai_alerts_created_idx ON public.ceo_ai_alerts (created_at DESC);
ALTER TABLE public.ceo_ai_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceo_ai_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceo_ai_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ceo_ai_permissions, public.ceo_ai_events, public.ceo_ai_alerts FROM anon, authenticated;