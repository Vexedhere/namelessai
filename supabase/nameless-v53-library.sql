-- NamelessAI V5.3 Library storage.
-- Run in Supabase SQL Editor for project nzaelikbjumaidaombmp.
-- Files are accessed through authenticated server routes using the service role.
-- The bucket is private; do not add public read access.

create table if not exists public.user_library_items (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  file_path text not null unique,
  mime_type text not null default 'application/pdf',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  page_count integer,
  category text not null default 'generated_pdf',
  created_at timestamptz not null default now()
);

create index if not exists user_library_items_user_created_idx
  on public.user_library_items (user_id, created_at desc);

alter table public.user_library_items enable row level security;

drop policy if exists "library_items_select_own" on public.user_library_items;
create policy "library_items_select_own"
  on public.user_library_items for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "library_items_insert_own" on public.user_library_items;
create policy "library_items_insert_own"
  on public.user_library_items for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "library_items_delete_own" on public.user_library_items;
create policy "library_items_delete_own"
  on public.user_library_items for delete to authenticated
  using (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nameless-library', 'nameless-library', false, 10485760, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf'];

-- No storage.objects policies are created: browser clients cannot directly read or write this bucket.
-- The server uses the Supabase service role after verifying the user's Supabase session.
