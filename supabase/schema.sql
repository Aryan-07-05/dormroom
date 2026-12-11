-- DormRoom Supabase Schema
-- Run this in your Supabase SQL Editor before testing auth, onboarding, lobby, and matchmaking flows.

create extension if not exists "pgcrypto";

-- 1. Student profiles table
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text not null,
  username text not null unique,
  account_type text not null default 'STUDENT'
    check (account_type in ('STUDENT', 'OPEN_GUEST')),
  university_name text,
  university_domain text,
  city text not null,
  country text not null,
  major_or_stream text,
  graduation_year integer check (graduation_year is null or (graduation_year >= 2020 and graduation_year <= 2036)),
  interests text[] not null default '{}',
  vibe_intent text not null default 'Friends & Hangouts'
    check (vibe_intent in ('Friends & Hangouts', 'Study & Projects', 'Open to Dating')),
  is_verified boolean not null default false,
  is_online boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Safe upgrade if Milestone 1 created `major` instead of `major_or_stream`
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'major'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'major_or_stream'
  ) then
    alter table public.profiles rename column major to major_or_stream;
  end if;
end $$;

-- Idempotent upgrade for Open Lounge (`OPEN_GUEST`) accounts
alter table public.profiles
  add column if not exists account_type text not null default 'STUDENT';

do $$
begin
  if exists (
    select 1 from pg_constraint where conname = 'profiles_account_type_check'
  ) then
    alter table public.profiles drop constraint profiles_account_type_check;
  end if;
  alter table public.profiles
    add constraint profiles_account_type_check
    check (account_type in ('STUDENT', 'OPEN_GUEST'));

  alter table public.profiles
    alter column university_name drop not null,
    alter column major_or_stream drop not null,
    alter column graduation_year drop not null;
end $$;

create index if not exists profiles_account_type_idx on public.profiles (account_type);

create index if not exists profiles_university_idx on public.profiles (university_name);
create index if not exists profiles_verified_idx on public.profiles (is_verified);

-- 2. Friendships & friend requests table
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'PENDING' check (status in ('PENDING', 'ACCEPTED', 'DECLINED')),
  created_at timestamptz not null default timezone('utc', now()),
  constraint friendships_no_self check (requester_id <> addressee_id),
  constraint friendships_unique_pair unique (requester_id, addressee_id)
);

-- Safe upgrade if Milestone 1 created lowercase status constraint
do $$
begin
  if exists (
    select 1 from pg_constraint where conname = 'friendships_status_check'
  ) then
    alter table public.friendships drop constraint friendships_status_check;
  end if;
  update public.friendships
  set status = upper(status)
  where status in ('pending', 'accepted', 'declined');
  alter table public.friendships
    alter column status set default 'PENDING',
    add constraint friendships_status_check check (status in ('PENDING', 'ACCEPTED', 'DECLINED'));
end $$;

create index if not exists friendships_requester_idx on public.friendships (requester_id, status);
create index if not exists friendships_addressee_idx on public.friendships (addressee_id, status);

-- 3. Automatic updated_at timestamp trigger
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.handle_updated_at();

-- 4. Row Level Security
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;

-- Helper functions to check verified/open-lounge lobby access without recursive RLS evaluation
create or replace function public.is_verified_student()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_verified = true
  );
$$;

create or replace function public.has_lobby_access()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and (is_verified = true or account_type = 'OPEN_GUEST')
  );
$$;

-- Profiles policies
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

-- Friendships policies
drop policy if exists "Users can view their own friendships" on public.friendships;
create policy "Users can view their own friendships"
  on public.friendships
  for select
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "Verified users can send friend requests" on public.friendships;
create policy "Verified users can send friend requests"
  on public.friendships
  for insert
  to authenticated
  with check (
    auth.uid() = requester_id
    and public.has_lobby_access()
  );

drop policy if exists "Addressees can accept or decline requests" on public.friendships;
create policy "Addressees can accept or decline requests"
  on public.friendships
  for update
  to authenticated
  using (auth.uid() = addressee_id or auth.uid() = requester_id)
  with check (auth.uid() = addressee_id or auth.uid() = requester_id);

-- 5. User reports table for safety moderation
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reported_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint reports_no_self check (reporter_id <> reported_id)
);

create index if not exists reports_reported_idx on public.reports (reported_id, created_at desc);

alter table public.reports enable row level security;

drop policy if exists "Verified users can submit reports" on public.reports;
create policy "Verified users can submit reports"
  on public.reports
  for insert
  to authenticated
  with check (
    auth.uid() = reporter_id
    and public.has_lobby_access()
  );

drop policy if exists "Users can view their own submitted reports" on public.reports;
create policy "Users can view their own submitted reports"
  on public.reports
  for select
  to authenticated
  using (auth.uid() = reporter_id);

-- 6. Friend Vault persistent messages & media
create or replace function public.is_accepted_friend(target_friendship_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.friendships
    where id = target_friendship_id
      and status = 'ACCEPTED'
      and (requester_id = auth.uid() or addressee_id = auth.uid())
  );
$$;

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  friendship_id uuid not null references public.friendships (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  content text,
  media_url text,
  media_type text check (media_type in ('IMAGE', 'VIDEO')),
  created_at timestamptz not null default timezone('utc', now()),
  constraint messages_non_empty check (
    (content is not null and length(trim(content)) > 0)
    or media_url is not null
  )
);

create index if not exists messages_friendship_created_idx
  on public.messages (friendship_id, created_at asc);

alter table public.messages enable row level security;

drop policy if exists "Accepted friends can view vault messages" on public.messages;
create policy "Accepted friends can view vault messages"
  on public.messages
  for select
  to authenticated
  using (public.is_accepted_friend(friendship_id));

drop policy if exists "Accepted friends can send vault messages" on public.messages;
create policy "Accepted friends can send vault messages"
  on public.messages
  for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and public.is_accepted_friend(friendship_id)
  );

-- Enable Supabase Realtime for live Friend Vault messages
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- 7. Supabase Storage bucket & RLS for Friend Vault media (10 MB images / 25 MB short videos enforced client-side; 25 MB bucket cap)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'friend-vault-media',
  'friend-vault-media',
  false,
  26214400,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Accepted friends can read vault media" on storage.objects;
create policy "Accepted friends can read vault media"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'friend-vault-media'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.is_accepted_friend(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "Accepted friends can upload vault media" on storage.objects;
create policy "Accepted friends can upload vault media"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'friend-vault-media'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.is_accepted_friend(((storage.foldername(name))[1])::uuid)
  );
