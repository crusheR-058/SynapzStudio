-- ============================================================================
-- Synapz Music — Supabase schema
-- Run this in your project: Supabase Dashboard → SQL Editor → New query →
-- paste → Run. Safe to re-run (idempotent), and it HAS to be re-run whenever
-- this file changes, before the app version that needs it is deployed.
--
-- Every table has Row-Level Security ON with policies scoped to auth.uid(), so a
-- signed-in user can only ever read/write their OWN rows. The frontend uses the
-- public "anon" key; RLS — not the key — is what protects the data.
--
-- The three places where people reach each other's data — a shared playlist, a
-- collaborative one, a Listen Along room — go through functions that take the
-- exact id or code. A select policy can't express "whoever knows the id": it
-- would hand the whole table to anyone who asks without one.
-- ============================================================================

-- ---------------------------------------------------------------- profiles ---
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text,
  name       text,
  picture    text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Auto-create a profile row whenever a new auth user signs up (Google).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, name, picture)
  values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(coalesce(new.email, 'listener'), '@', 1)
    ),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------ liked_tracks ---
-- The full track object is stored as jsonb so it stays playable without
-- re-querying Audius/YouTube.
create table if not exists public.liked_tracks (
  user_id  uuid not null references auth.users (id) on delete cascade,
  track_id text not null,
  track    jsonb not null,
  added_at timestamptz not null default now(),
  primary key (user_id, track_id)
);

alter table public.liked_tracks enable row level security;

drop policy if exists "liked_all_own" on public.liked_tracks;
create policy "liked_all_own" on public.liked_tracks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists liked_tracks_user_added
  on public.liked_tracks (user_id, added_at desc);

-- --------------------------------------------------------------- playlists ---
create table if not exists public.playlists (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Sharing flags (added after the initial release). The app SELECTs these, so
-- they must exist or PostgREST rejects the whole query. Idempotent.
alter table public.playlists add column if not exists is_public boolean not null default false;
alter table public.playlists add column if not exists is_collaborative boolean not null default false;

alter table public.playlists enable row level security;

drop policy if exists "playlists_all_own" on public.playlists;
create policy "playlists_all_own" on public.playlists
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Shared playlists are read through get_shared_playlist() below. This policy used
-- to do it, and let anyone list every shared playlist along with its owner's id.
drop policy if exists "playlists_select_shared" on public.playlists;
drop policy if exists "playlists_select_public" on public.playlists; -- a copy of it

create index if not exists playlists_user on public.playlists (user_id, updated_at desc);

-- --------------------------------------------------------- playlist_tracks ---
create table if not exists public.playlist_tracks (
  id          bigint generated always as identity primary key,
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  track_id    text not null,
  track       jsonb not null,
  position    integer not null default 0,
  added_at    timestamptz not null default now()
);

alter table public.playlist_tracks enable row level security;

-- Replaced below. The first let anyone insert into ANY playlist, since it only
-- looked at whose name was on the row and policies are OR-ed.
drop policy if exists "playlist_tracks_all_own" on public.playlist_tracks;
drop policy if exists "playlist_tracks_select_shared" on public.playlist_tracks;
drop policy if exists "playlist_tracks_insert_collab" on public.playlist_tracks;
drop policy if exists "playlist_tracks_delete_collab" on public.playlist_tracks;

-- A row belongs to whoever added it AND to the playlist's owner, who sees and
-- can remove what collaborators add.
drop policy if exists "playlist_tracks_select" on public.playlist_tracks;
create policy "playlist_tracks_select" on public.playlist_tracks
  for select using (
    auth.uid() = user_id
    or exists (
      select 1 from public.playlists p
      where p.id = playlist_tracks.playlist_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "playlist_tracks_delete" on public.playlist_tracks;
create policy "playlist_tracks_delete" on public.playlist_tracks
  for delete using (
    auth.uid() = user_id
    or exists (
      select 1 from public.playlists p
      where p.id = playlist_tracks.playlist_id and p.user_id = auth.uid()
    )
  );

-- Only the owner inserts directly. Collaborators go through
-- add_playlist_tracks(), which checks the playlist really is collaborative.
drop policy if exists "playlist_tracks_insert" on public.playlist_tracks;
create policy "playlist_tracks_insert" on public.playlist_tracks
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.playlists p
      where p.id = playlist_tracks.playlist_id and p.user_id = auth.uid()
    )
  );

create index if not exists playlist_tracks_order
  on public.playlist_tracks (playlist_id, position);

-- Open a shared playlist by id — what makes shared links work, signed in or out.
-- Null when it is private or doesn't exist: the two are not told apart. The
-- owner's id is not in the answer, only whether it is the caller's own.
create or replace function public.get_shared_playlist(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'playlist', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'description', p.description,
      'updated_at', p.updated_at,
      'is_public', p.is_public,
      'is_collaborative', p.is_collaborative,
      'is_owner', coalesce(p.user_id = (select auth.uid()), false)
    ),
    'tracks', coalesce(
      (select jsonb_agg(t.track order by t.position, t.id)
         from public.playlist_tracks t
        where t.playlist_id = p.id),
      '[]'::jsonb
    )
  )
  from public.playlists p
  where p.id = p_id
    and (p.is_public or p.is_collaborative or p.user_id = (select auth.uid()));
$$;

revoke all on function public.get_shared_playlist(uuid) from public;
grant execute on function public.get_shared_playlist(uuid) to anon, authenticated;

-- Append songs, in order, to a playlist the caller owns or one its owner made
-- collaborative. Songs already in it are skipped. Returns how many were added.
--
-- Positions are assigned here, under a lock on the playlist. Clients used to
-- read the highest position and then insert, so two adds at once took the same
-- one and the order was lost.
create or replace function public.add_playlist_tracks(p_id uuid, p_tracks jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  added integer;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if jsonb_typeof(p_tracks) is distinct from 'array'
     or jsonb_array_length(p_tracks) > 500
     or pg_column_size(p_tracks) > 2000000 then
    raise exception 'Expected an array of at most 500 tracks' using errcode = '22023';
  end if;

  perform 1 from public.playlists p
   where p.id = p_id and (p.user_id = me or p.is_collaborative)
     for update;
  if not found then
    raise exception 'No such playlist' using errcode = '42501';
  end if;

  if (select count(*) from public.playlist_tracks t where t.playlist_id = p_id)
     + jsonb_array_length(p_tracks) > 10000 then
    raise exception 'This playlist is full' using errcode = '22023';
  end if;

  insert into public.playlist_tracks (playlist_id, user_id, track_id, track, position)
  select p_id, me, fresh.track ->> 'id', fresh.track,
         coalesce(
           (select max(t.position) + 1 from public.playlist_tracks t where t.playlist_id = p_id), 0
         ) + (row_number() over (order by fresh.ord))::integer - 1
    from (
      select distinct on (e.track ->> 'id') e.track, e.ord
        from jsonb_array_elements(p_tracks) with ordinality as e(track, ord)
       where jsonb_typeof(e.track) = 'object'
         and jsonb_typeof(e.track -> 'title') = 'string'
         and length(e.track ->> 'id') between 1 and 80
         and not exists (
           select 1 from public.playlist_tracks t
            where t.playlist_id = p_id and t.track_id = e.track ->> 'id'
         )
       order by e.track ->> 'id', e.ord
    ) fresh;
  get diagnostics added = row_count;

  update public.playlists set updated_at = now() where id = p_id;
  return added;
end;
$$;

revoke all on function public.add_playlist_tracks(uuid, jsonb) from public, anon;
grant execute on function public.add_playlist_tracks(uuid, jsonb) to authenticated;

-- ------------------------------------------------------------ play_history ---
create table if not exists public.play_history (
  id        bigint generated always as identity primary key,
  user_id   uuid not null references auth.users (id) on delete cascade,
  track_id  text not null,
  track     jsonb not null,
  seconds   integer not null default 0,
  played_at timestamptz not null default now()
);

alter table public.play_history enable row level security;

drop policy if exists "history_all_own" on public.play_history;
create policy "history_all_own" on public.play_history
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists play_history_user_time
  on public.play_history (user_id, played_at desc);

-- ----------------------------------------------------------- user_settings ---
-- One row per user holding volume / EQ / crossfade / rate etc. as jsonb.
create table if not exists public.user_settings (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  settings   jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

drop policy if exists "settings_all_own" on public.user_settings;
create policy "settings_all_own" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ------------------------------------------------------------ listen_rooms ---
-- Listen Along: one row per live session, holding the host's authoritative
-- playback state. Realtime broadcast carries the frequent position ticks (too
-- chatty for the DB); this row is the SNAPSHOT a guest reads on join so they
-- start in sync immediately instead of waiting for the next tick.
--
-- `code` is the short, link-safe id that appears in the share URL and the
-- Discord button, so it — not the uuid — is the primary key.
create table if not exists public.listen_rooms (
  code         text primary key,
  host_id      uuid not null references auth.users (id) on delete cascade,
  host_name    text not null default 'Someone',
  track        jsonb,
  position_sec double precision not null default 0,
  is_playing   boolean not null default false,
  updated_at   timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

alter table public.listen_rooms enable row level security;

-- The host owns the row outright.
drop policy if exists "rooms_all_own" on public.listen_rooms;
create policy "rooms_all_own" on public.listen_rooms
  for all using (auth.uid() = host_id) with check (auth.uid() = host_id);

-- Anyone may READ a room by its code — that is what makes a shared link (or the
-- Discord "Listen Along" button) resolve for someone who isn't the host. The
-- code is the capability: unguessable, and the row holds only what the host is
-- already broadcasting to whoever has it. So the read goes through
-- get_listen_room(code). A policy here used to allow it, and with it anyone
-- could list the code of every live room. Guests never write here either.
drop policy if exists "rooms_select_any" on public.listen_rooms;

create index if not exists listen_rooms_host on public.listen_rooms (host_id);

-- The host re-stamps updated_at every minute while hosting. A row that has gone
-- quiet belongs to a host that crashed, so the room reads as ended.
create or replace function public.get_listen_room(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'code', r.code,
    'host_id', r.host_id,
    'host_name', r.host_name,
    'track', r.track,
    'is_playing', r.is_playing,
    'position_sec', r.position_sec
  )
  from public.listen_rooms r
  where r.code = p_code
    and r.updated_at > now() - interval '3 minutes';
$$;

revoke all on function public.get_listen_room(text) from public;
grant execute on function public.get_listen_room(text) to anon, authenticated;

-- The room behind a Realtime topic ("listen:<code>"), for the policies below.
-- Security definer because a guest can't see the row itself.
create or replace function public.listen_topic_host(p_topic text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.host_id from public.listen_rooms r
  where p_topic like 'listen:%' and r.code = substr(p_topic, 8);
$$;

revoke all on function public.listen_topic_host(text) from public, anon;
grant execute on function public.listen_topic_host(text) to authenticated;

-- Who may do what on a room's private Realtime channel. Signed-in people with
-- the code can listen and show up in the member list. Only the HOST can
-- broadcast, which is what makes "play this" and "the session is over" theirs
-- alone to say.
drop policy if exists "listen_receive" on realtime.messages;
create policy "listen_receive" on realtime.messages
  for select to authenticated using (
    realtime.messages.extension in ('broadcast', 'presence')
    and public.listen_topic_host((select realtime.topic())) is not null
  );

drop policy if exists "listen_send" on realtime.messages;
create policy "listen_send" on realtime.messages
  for insert to authenticated with check (
    (
      realtime.messages.extension = 'presence'
      and public.listen_topic_host((select realtime.topic())) is not null
    )
    or (
      realtime.messages.extension = 'broadcast'
      and public.listen_topic_host((select realtime.topic())) = (select auth.uid())
    )
  );

-- How everyone in a room, host or guest, chats, reacts, requests and votes. The
-- sender's id is stamped here, so nobody can speak or vote as someone else.
create or replace function public.listen_room_send(p_code text, p_event text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if p_event not in ('chat', 'react', 'request', 'vote')
     or jsonb_typeof(p_payload) is distinct from 'object'
     or pg_column_size(p_payload) > 8000 then
    raise exception 'Not a room message' using errcode = '22023';
  end if;
  if not exists (select 1 from public.listen_rooms r where r.code = p_code) then
    raise exception 'No such room' using errcode = '42501';
  end if;
  perform realtime.send(
    p_payload || jsonb_build_object('userId', me), p_event, 'listen:' || p_code, true
  );
end;
$$;

revoke all on function public.listen_room_send(text, text, jsonb) from public, anon;
grant execute on function public.listen_room_send(text, text, jsonb) to authenticated;

-- Rooms are ephemeral. This reaps the ones whose host vanished without a clean
-- disconnect; it is scheduled at the end of this file.
--
-- SECURITY: this is `security definer`, so it deletes with the owner's rights
-- and RLS does NOT apply to it. Postgres grants EXECUTE on new functions to
-- PUBLIC by default, and the anon key is shipped inside the client bundle —
-- so without the revoke below, anyone could call it with max_age => '0 seconds'
-- and wipe every live session. Hence: locked to service_role, and the age is
-- floored at an hour so even a caller that does get through cannot delete
-- sessions that are still in use.
create or replace function public.prune_stale_listen_rooms(max_age interval default '12 hours')
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.listen_rooms
  where updated_at < now() - greatest(max_age, interval '1 hour');
$$;

revoke all on function public.prune_stale_listen_rooms(interval) from public;
revoke all on function public.prune_stale_listen_rooms(interval) from anon;
revoke all on function public.prune_stale_listen_rooms(interval) from authenticated;
grant execute on function public.prune_stale_listen_rooms(interval) to service_role;

-- Every hour, when the project has pg_cron (Dashboard → Database → Extensions).
-- Without it nothing breaks: dead rooms read as ended and only take up space.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'prune-listen-rooms', '17 * * * *', 'select public.prune_stale_listen_rooms()'
    );
  end if;
end;
$$;
