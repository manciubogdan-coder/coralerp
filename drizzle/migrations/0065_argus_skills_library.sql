create table public.argus_skills (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null,
  body text not null,
  status text not null default 'draft',
  source text not null default 'manual',
  sources jsonb not null default '[]'::jsonb,
  improves uuid references public.argus_skills(id) on delete cascade,
  previous_body text,
  version integer not null default 1,
  uses integer not null default 0,
  last_used_at timestamptz,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index argus_skills_status_idx on public.argus_skills (status, uses desc);
create index argus_skills_improves_idx on public.argus_skills (improves);
alter table public.argus_skills enable row level security;
revoke all on public.argus_skills from anon, authenticated;
grant all on public.argus_skills to service_role;

create table public.argus_skill_sources (
  thread_id uuid primary key,
  learned_at timestamptz not null default now(),
  found integer not null default 0
);
alter table public.argus_skill_sources enable row level security;
revoke all on public.argus_skill_sources from anon, authenticated;
grant all on public.argus_skill_sources to service_role;

create table public.argus_skill_settings (
  id boolean primary key default true check (id),
  auto_learn boolean not null default true,
  auto_activate boolean not null default true,
  auto_online boolean not null default true,
  last_online_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.argus_skill_settings (id) values (true);
alter table public.argus_skill_settings enable row level security;
revoke all on public.argus_skill_settings from anon, authenticated;
grant all on public.argus_skill_settings to service_role;

alter table public.argus_threads add column working_at timestamptz, add column working_step text;

create or replace function public.argus_skill_used(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update public.argus_skills set uses = uses + 1, last_used_at = now() where id = p_id;
$$;
revoke execute on function public.argus_skill_used(uuid) from public, anon, authenticated;
grant execute on function public.argus_skill_used(uuid) to service_role;