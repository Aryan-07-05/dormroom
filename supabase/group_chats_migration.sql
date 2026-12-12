-- DormRoom Friend Group Chats Migration (Non-Destructive)
-- Run this in your Supabase SQL Editor after supabase/schema.sql and supabase/admin_migration.sql.

-- 1. Core tables
create table if not exists public.group_chats (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 60),
  invite_code text unique not null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists group_chats_created_by_idx
  on public.group_chats (created_by);

create table if not exists public.group_chat_members (
  group_id uuid not null references public.group_chats(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'MEMBER' check (role in ('OWNER', 'MEMBER')),
  joined_at timestamptz not null default timezone('utc', now()),
  primary key (group_id, user_id)
);

create index if not exists group_chat_members_user_idx
  on public.group_chat_members (user_id, joined_at desc);

create table if not exists public.group_chat_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.group_chats(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists group_chat_messages_group_created_idx
  on public.group_chat_messages (group_id, created_at asc);

-- 2. Security-definer helpers to avoid recursive RLS lookups
create or replace function public.is_group_chat_member(
  p_group_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_chat_members m
    where m.group_id = p_group_id
      and m.user_id = p_user_id
  );
$$;

create or replace function public.is_active_unrestricted_user(
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_user_id
      and coalesce(p.is_banned, false) = false
      and (p.suspended_until is null or p.suspended_until <= now())
  );
$$;

-- 3. Enable RLS
alter table public.group_chats enable row level security;
alter table public.group_chat_members enable row level security;
alter table public.group_chat_messages enable row level security;

-- 4. RLS Policies for group_chats
drop policy if exists "Members can view their group chats" on public.group_chats;
create policy "Members can view their group chats"
  on public.group_chats
  for select
  using (
    created_by = auth.uid()
    or public.is_group_chat_member(id, auth.uid())
  );

drop policy if exists "Active users can create group chats" on public.group_chats;
create policy "Active users can create group chats"
  on public.group_chats
  for insert
  with check (
    auth.uid() = created_by
    and public.is_active_unrestricted_user(auth.uid())
  );

-- 5. RLS Policies for group_chat_members
drop policy if exists "Members can view group chat roster" on public.group_chat_members;
create policy "Members can view group chat roster"
  on public.group_chat_members
  for select
  using (public.is_group_chat_member(group_id, auth.uid()));

drop policy if exists "Creators can add accepted friends and users can join self" on public.group_chat_members;
create policy "Creators can add accepted friends and users can join self"
  on public.group_chat_members
  for insert
  with check (
    public.is_active_unrestricted_user(auth.uid())
    and (
      auth.uid() = user_id
      or (
        exists (
          select 1
          from public.group_chats gc
          where gc.id = group_id
            and gc.created_by = auth.uid()
        )
        and exists (
          select 1
          from public.friendships f
          where f.status = 'ACCEPTED'
            and (
              (f.requester_id = auth.uid() and f.addressee_id = user_id)
              or (f.addressee_id = auth.uid() and f.requester_id = user_id)
            )
        )
      )
    )
  );

drop policy if exists "Members can leave group chats" on public.group_chat_members;
create policy "Members can leave group chats"
  on public.group_chat_members
  for delete
  using (auth.uid() = user_id);

-- 6. RLS Policies for group_chat_messages
drop policy if exists "Members can read group chat messages" on public.group_chat_messages;
create policy "Members can read group chat messages"
  on public.group_chat_messages
  for select
  using (public.is_group_chat_member(group_id, auth.uid()));

drop policy if exists "Active members can send group chat messages" on public.group_chat_messages;
create policy "Active members can send group chat messages"
  on public.group_chat_messages
  for insert
  with check (
    auth.uid() = sender_id
    and public.is_group_chat_member(group_id, auth.uid())
    and public.is_active_unrestricted_user(auth.uid())
  );

-- 7. Enable Supabase Realtime for live group messages (idempotent)
do $$
begin
  alter publication supabase_realtime add table public.group_chat_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
