CREATE TABLE public.argus_long_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL,
  user_id uuid NOT NULL,
  email text NOT NULL DEFAULT '',
  message_id text NOT NULL,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','done','failed')),
  ui_messages jsonb NOT NULL,
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  segments integer NOT NULL DEFAULT 1,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX argus_long_runs_thread_idx ON public.argus_long_runs (thread_id, status);
ALTER TABLE public.argus_long_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.argus_long_runs FROM anon, authenticated;
GRANT ALL ON public.argus_long_runs TO service_role;