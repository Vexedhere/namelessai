-- NamelessAI Google integrations (Gmail + Drive).
-- Run in Supabase SQL Editor. OAuth tokens are encrypted by the application before storage.
create table if not exists public.user_integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  account_email text,
  access_token_enc text not null,
  refresh_token_enc text not null,
  expires_at timestamptz not null,
  scopes text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);
alter table public.user_integrations enable row level security;
-- Deliberately no client policies: only server-side service-role routes can read or mutate OAuth tokens.
revoke all on public.user_integrations from anon, authenticated;
