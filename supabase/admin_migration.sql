-- DormRoom Admin & Moderation Migration (Non-Destructive)
-- Run this in your Supabase SQL Editor after supabase/schema.sql.

-- 1. Extend profiles with role-based access control and moderation fields
alter table public.profiles
  add column if not exists role text not null default 'USER',
  add column if not exists is_banned boolean not null default false,
  add column if not exists suspended_until timestamptz null;

do $$
begin
  if exists (
    select 1 from pg_constraint where conname = 'profiles_role_check'
  ) then
    alter table public.profiles drop constraint profiles_role_check;
  end if;
  alter table public.profiles
    add constraint profiles_role_check check (role in ('USER', 'ADMIN'));
end $$;

create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists profiles_banned_idx on public.profiles (is_banned);

-- 2. Prevent non-service_role callers from modifying protected moderation/role columns
create or replace function public.protect_profile_admin_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  jwt_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    coalesce(current_setting('request.jwt.claims', true), '{}')::jsonb ->> 'role',
    ''
  );
begin
  -- Allow direct Supabase SQL Editor roles and backend service_role clients
  if current_user in ('postgres', 'supabase_admin') or jwt_role = 'service_role' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role := 'USER';
    new.is_banned := false;
    new.suspended_until := null;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.role is distinct from old.role
       or new.is_banned is distinct from old.is_banned
       or new.suspended_until is distinct from old.suspended_until
       or new.is_verified is distinct from old.is_verified then
      raise exception 'Insufficient privileges to modify protected profile fields'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_profile_admin_fields_insert on public.profiles;
create trigger enforce_profile_admin_fields_insert
  before insert on public.profiles
  for each row
  execute function public.protect_profile_admin_fields();

drop trigger if exists enforce_profile_admin_fields_update on public.profiles;
create trigger enforce_profile_admin_fields_update
  before update on public.profiles
  for each row
  execute function public.protect_profile_admin_fields();

-- 3. Extend reports with moderation workflow columns
alter table public.reports
  add column if not exists status text not null default 'OPEN',
  add column if not exists reviewed_by uuid null references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz null,
  add column if not exists resolution_note text null;

do $$
begin
  if exists (
    select 1 from pg_constraint where conname = 'reports_status_check'
  ) then
    alter table public.reports drop constraint reports_status_check;
  end if;
  alter table public.reports
    add constraint reports_status_check check (status in ('OPEN', 'RESOLVED', 'DISMISSED'));
end $$;

create index if not exists reports_status_created_idx on public.reports (status, created_at desc);

-- 4. Admin audit logs table (service_role access only)
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  target_id text null,
  reason text null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_idx
  on public.admin_audit_logs (created_at desc);

alter table public.admin_audit_logs enable row level security;

-- 5. Singleton runtime feature/quota settings table
create table if not exists public.app_runtime_settings (
  id integer primary key check (id = 1),
  open_lounge_enabled boolean not null default true,
  student_lounge_enabled boolean not null default true,
  video_unlock_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.app_runtime_settings (id, open_lounge_enabled, student_lounge_enabled, video_unlock_enabled)
values (1, true, true, true)
on conflict (id) do nothing;

alter table public.app_runtime_settings enable row level security;

drop policy if exists "Authenticated users can read runtime settings" on public.app_runtime_settings;
create policy "Authenticated users can read runtime settings"
  on public.app_runtime_settings
  for select
  to authenticated
  using (true);

-- Note: No public INSERT/UPDATE/DELETE policies exist on admin_audit_logs or app_runtime_settings.
-- Only backend service_role routes can write to these tables.

-- ============================================================================
-- Promote your own account to ADMIN in Supabase SQL Editor:
--
-- UPDATE public.profiles
-- SET role = 'ADMIN'
-- WHERE id = (
--   SELECT id FROM auth.users WHERE email = 'your-email@example.com' LIMIT 1
-- );
-- ============================================================================
