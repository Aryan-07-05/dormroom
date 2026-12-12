-- DormRoom Campus Events & RSVPs Migration (Idempotent)
-- Defines public.campus_events and public.event_rsvps with ADMIN write access and self-only RSVPs.

create table if not exists public.campus_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 2 and 120),
  host_label text null,
  description text null,
  location text null,
  category text not null default 'Social',
  starts_at timestamptz not null,
  max_spots integer null check (max_spots is null or max_spots > 0),
  created_by uuid null references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.event_rsvps (
  event_id uuid not null references public.campus_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (event_id, user_id)
);

create index if not exists idx_campus_events_starts_at
  on public.campus_events (starts_at asc);

create index if not exists idx_event_rsvps_user_id
  on public.event_rsvps (user_id);

alter table public.campus_events enable row level security;
alter table public.event_rsvps enable row level security;

-- campus_events policies: authenticated read, ADMIN-only write
drop policy if exists "Authenticated users can view campus events" on public.campus_events;
create policy "Authenticated users can view campus events"
  on public.campus_events
  for select
  to authenticated
  using (true);

drop policy if exists "Admins can insert campus events" on public.campus_events;
create policy "Admins can insert campus events"
  on public.campus_events
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'ADMIN'
    )
  );

drop policy if exists "Admins can update campus events" on public.campus_events;
create policy "Admins can update campus events"
  on public.campus_events
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'ADMIN'
    )
  )
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'ADMIN'
    )
  );

drop policy if exists "Admins can delete campus events" on public.campus_events;
create policy "Admins can delete campus events"
  on public.campus_events
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'ADMIN'
    )
  );

-- event_rsvps policies: authenticated read, self-only insert/delete
drop policy if exists "Authenticated users can view event RSVPs" on public.event_rsvps;
create policy "Authenticated users can view event RSVPs"
  on public.event_rsvps
  for select
  to authenticated
  using (true);

drop policy if exists "Users can RSVP for themselves" on public.event_rsvps;
create policy "Users can RSVP for themselves"
  on public.event_rsvps
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can remove their own RSVP" on public.event_rsvps;
create policy "Users can remove their own RSVP"
  on public.event_rsvps
  for delete
  to authenticated
  using (user_id = auth.uid());
