-- DormRoom Profile Details & Live Persistence Migration (Non-Destructive)
-- Run this in your Supabase SQL Editor after supabase/schema.sql and supabase/admin_migration.sql.

-- 1. Ensure editable profile columns exist without dropping or altering existing columns
alter table public.profiles
  add column if not exists email text,
  add column if not exists major text,
  add column if not exists academic_year text,
  add column if not exists bio text,
  add column if not exists campus_or_dorm text,
  add column if not exists city text,
  add column if not exists username text,
  add column if not exists interests text[] not null default '{}',
  add column if not exists target_year text,
  add column if not exists dorm_preference text,
  add column if not exists open_topics text,
  add column if not exists vibe_intent text,
  add column if not exists github_handle text,
  add column if not exists spotify_handle text,
  add column if not exists updated_at timestamptz not null default timezone('utc', now());

-- Allow optional / unselected vibe_intent, city, and country when editing on /profile
do $$
begin
  alter table public.profiles alter column vibe_intent drop not null;
  alter table public.profiles alter column vibe_intent drop default;
  alter table public.profiles alter column city drop not null;
  alter table public.profiles alter column country drop not null;

  if exists (
    select 1 from pg_constraint where conname = 'profiles_vibe_intent_check'
  ) then
    alter table public.profiles drop constraint profiles_vibe_intent_check;
  end if;

  alter table public.profiles
    add constraint profiles_vibe_intent_check
    check (
      vibe_intent is null
      or vibe_intent in ('Friends & Hangouts', 'Study & Projects', 'Open to Dating')
    );
end $$;

-- 2. Backfill email from auth.users and major from major_or_stream where missing
update public.profiles p
set email = lower(u.email)
from auth.users u
where u.id = p.id
  and u.email is not null
  and (p.email is null or p.email <> lower(u.email));

update public.profiles
set major = major_or_stream
where major is null
  and major_or_stream is not null;

create index if not exists profiles_email_lower_idx
  on public.profiles (lower(email));

-- 3. Enforce RLS on public.profiles so authenticated users only manage their own row
alter table public.profiles enable row level security;

drop policy if exists "Verified students can view verified profiles or own profile" on public.profiles;
create policy "Verified students can view verified profiles or own profile"
  on public.profiles
  for select
  to authenticated
  using (
    auth.uid() = id
    or (
      public.has_lobby_access()
      and (is_verified = true or account_type = 'OPEN_GUEST')
    )
  );

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);
