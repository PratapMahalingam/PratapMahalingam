-- OPTIONAL Supabase/Postgres schema for syncing MISO across devices.
-- NOT wired into the app yet: MISO is local-first (IndexedDB) and works fully without this.
-- Run in the Supabase SQL editor only if you decide to add sync. Row-level security keeps each user's rows private.

create table if not exists public.opportunities (
  id text not null, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null, updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create table if not exists public.applications (
  id text not null, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  stage text not null, data jsonb not null, rev integer not null default 0, updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create table if not exists public.reminders (
  id text not null, user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null, updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
-- CV text and files are deliberately NOT part of the schema; keep them on-device or in a private, signed-URL bucket.

alter table public.opportunities enable row level security;
alter table public.applications  enable row level security;
alter table public.reminders     enable row level security;
create policy "own rows" on public.opportunities for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.applications  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.reminders     for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create index if not exists applications_stage on public.applications (user_id, stage);
