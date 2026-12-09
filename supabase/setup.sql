-- ============================================================================
-- StudyHub — Private Student Study Platform
-- Complete Reset & Setup Script for Supabase SQL Editor
-- Creates tables, indexes, triggers, RLS policies, and the private notes bucket.
-- ============================================================================

-- 1. Extensions
create extension if not exists "pgcrypto";

-- 2. Clean reset of app tables (ensures matching columns if older tables exist)
drop table if exists public.lecture_progress cascade;
drop table if exists public.lectures cascade;
drop table if exists public.modules cascade;
drop table if exists public.subjects cascade;
drop table if exists public.announcements cascade;
drop table if exists public.profiles cascade;

-- 3. Tables
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  email text not null default '',
  role text not null default 'pending' check (role in ('admin', 'student', 'pending')),
  active_session_token text,
  session_seen_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  "order" integer not null default 1,
  created_at timestamptz not null default now()
);

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  description text not null default '',
  "order" integer not null default 1,
  created_at timestamptz not null default now()
);

create table public.lectures (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id) on delete cascade,
  title text not null,
  description text not null default '',
  drive_url text not null,
  notes_url text not null default '',
  "order" integer not null default 1,
  created_at timestamptz not null default now()
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  pinned boolean not null default false,
  attachment_url text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.lecture_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  watched boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (user_id, lecture_id)
);

-- 4. Indexes
create index idx_modules_subject_order on public.modules (subject_id, "order");
create index idx_lectures_module_order on public.lectures (module_id, "order");
create index idx_progress_user on public.lecture_progress (user_id);
create index idx_progress_lecture on public.lecture_progress (lecture_id);
create index idx_announcements_pinned_created on public.announcements (pinned desc, created_at desc);

-- 5. Backfill profiles for any existing auth.users accounts
insert into public.profiles (id, name, email, role)
select
  u.id,
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'name'), ''), split_part(u.email, '@', 1)),
  coalesce(u.email, ''),
  'pending'
from auth.users u
on conflict (id) do nothing;

-- 6. Helper functions for RLS (SECURITY DEFINER avoids recursive RLS checks)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.is_approved_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid() and role in ('admin', 'student')
  );
$$;

-- 7. Trigger: auto-create profile when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    'pending'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 8. Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.modules enable row level security;
alter table public.lectures enable row level security;
alter table public.announcements enable row level security;
alter table public.lecture_progress enable row level security;

-- 9. RLS Policies

-- profiles: users read own profile; admins read/manage all profiles
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "profiles_insert_admin"
  on public.profiles for insert
  with check (public.is_admin());

create policy "profiles_update_admin"
  on public.profiles for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "profiles_delete_admin"
  on public.profiles for delete
  using (public.is_admin());

-- subjects: approved users read; only admins write
create policy "subjects_select_approved"
  on public.subjects for select
  using (public.is_approved_user());

create policy "subjects_write_admin"
  on public.subjects for all
  using (public.is_admin())
  with check (public.is_admin());

-- modules: approved users read; only admins write
create policy "modules_select_approved"
  on public.modules for select
  using (public.is_approved_user());

create policy "modules_write_admin"
  on public.modules for all
  using (public.is_admin())
  with check (public.is_admin());

-- lectures: approved users read; only admins write
create policy "lectures_select_approved"
  on public.lectures for select
  using (public.is_approved_user());

create policy "lectures_write_admin"
  on public.lectures for all
  using (public.is_admin())
  with check (public.is_admin());

-- announcements: approved users read; only admins write
create policy "announcements_select_approved"
  on public.announcements for select
  using (public.is_approved_user());

create policy "announcements_write_admin"
  on public.announcements for all
  using (public.is_admin())
  with check (public.is_admin());

-- lecture_progress: users read/write ONLY their own rows; admins can read all
create policy "progress_select_own_or_admin"
  on public.lecture_progress for select
  using (auth.uid() = user_id or public.is_admin());

create policy "progress_insert_own"
  on public.lecture_progress for insert
  with check (public.is_approved_user() and auth.uid() = user_id);

create policy "progress_update_own"
  on public.lecture_progress for update
  using (public.is_approved_user() and auth.uid() = user_id)
  with check (public.is_approved_user() and auth.uid() = user_id);

create policy "progress_delete_own_or_admin"
  on public.lecture_progress for delete
  using (auth.uid() = user_id or public.is_admin());

-- 10. Explicit Postgres Role Grants (RLS still enforces row-level access)
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on all tables in schema public to anon;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
grant execute on function public.is_admin() to anon, authenticated, service_role;
grant execute on function public.is_approved_user() to anon, authenticated, service_role;

do $$
begin
  grant usage on schema public to supabase_auth_admin;
  grant select, insert, update, delete on table public.profiles to supabase_auth_admin;
  grant execute on function public.handle_new_user() to supabase_auth_admin;
exception
  when undefined_object then null;
end $$;

-- 11. Storage Bucket for PDF Notes (private bucket; signed URLs used for approved users)
insert into storage.buckets (id, name, public)
values ('notes', 'notes', false)
on conflict (id) do nothing;

drop policy if exists "notes_read_approved" on storage.objects;
create policy "notes_read_approved"
  on storage.objects for select
  using (bucket_id = 'notes' and public.is_approved_user());

drop policy if exists "notes_insert_admin" on storage.objects;
create policy "notes_insert_admin"
  on storage.objects for insert
  with check (bucket_id = 'notes' and public.is_admin());

drop policy if exists "notes_update_admin" on storage.objects;
create policy "notes_update_admin"
  on storage.objects for update
  using (bucket_id = 'notes' and public.is_admin())
  with check (bucket_id = 'notes' and public.is_admin());

drop policy if exists "notes_delete_admin" on storage.objects;
create policy "notes_delete_admin"
  on storage.objects for delete
  using (bucket_id = 'notes' and public.is_admin());

-- 12. Login IP Rate Limiting (5 failed password attempts per 1 hour)
create table if not exists public.login_attempts (
  id uuid primary key default gen_random_uuid(),
  ip text not null,
  email text not null default '',
  failed_at timestamptz not null default now()
);

create index if not exists idx_login_attempts_ip_time
  on public.login_attempts (ip, failed_at desc);

alter table public.login_attempts enable row level security;
revoke all on table public.login_attempts from anon, authenticated;

create or replace function public.get_request_ip()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  hdrs jsonb;
  raw_ip text;
begin
  hdrs := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  raw_ip := coalesce(
    nullif(trim(hdrs ->> 'cf-connecting-ip'), ''),
    nullif(trim(split_part(coalesce(hdrs ->> 'x-forwarded-for', ''), ',', 1)), ''),
    nullif(trim(hdrs ->> 'x-real-ip'), ''),
    'unknown'
  );
  return raw_ip;
end;
$$;

create or replace function public.check_login_rate_limit()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  client_ip text := public.get_request_ip();
  cnt integer;
  oldest timestamptz;
  retry_secs integer := 0;
begin
  select count(*), min(failed_at)
  into cnt, oldest
  from public.login_attempts
  where ip = client_ip
    and failed_at > now() - interval '1 hour';

  if cnt >= 5 and oldest is not null then
    retry_secs := greatest(1, ceil(extract(epoch from (oldest + interval '1 hour' - now())))::integer);
    return jsonb_build_object('allowed', false, 'attempts', cnt, 'retry_after_seconds', retry_secs);
  end if;

  return jsonb_build_object('allowed', true, 'attempts', cnt, 'retry_after_seconds', 0);
end;
$$;

create or replace function public.record_login_failure(p_email text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  client_ip text := public.get_request_ip();
begin
  delete from public.login_attempts where failed_at <= now() - interval '1 hour';
  insert into public.login_attempts (ip, email)
  values (client_ip, lower(coalesce(trim(p_email), '')));
  return public.check_login_rate_limit();
end;
$$;

create or replace function public.clear_login_failures()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  delete from public.login_attempts where ip = public.get_request_ip();
end;
$$;

grant execute on function public.check_login_rate_limit() to anon, authenticated;
grant execute on function public.record_login_failure(text) to anon, authenticated;
grant execute on function public.clear_login_failures() to authenticated;

-- 13. Single-Device Active Session Enforcement (new login logs out previous device)
create or replace function public.claim_active_session(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or nullif(trim(p_token), '') is null then
    return jsonb_build_object('allowed', false, 'reason', 'not_authenticated');
  end if;

  update public.profiles
  set active_session_token = p_token,
      session_seen_at = now()
  where id = auth.uid();

  return jsonb_build_object('allowed', true);
end;
$$;

create or replace function public.touch_active_session(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_count integer;
begin
  if auth.uid() is null or nullif(trim(p_token), '') is null then
    return false;
  end if;

  update public.profiles
  set session_seen_at = now()
  where id = auth.uid()
    and active_session_token = p_token;

  get diagnostics updated_count = row_count;
  return updated_count > 0;
end;
$$;

create or replace function public.release_active_session(p_token text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;

  update public.profiles
  set active_session_token = null,
      session_seen_at = null
  where id = auth.uid()
    and (p_token is null or active_session_token = p_token);
end;
$$;

grant execute on function public.claim_active_session(text) to authenticated;
grant execute on function public.touch_active_session(text) to authenticated;
grant execute on function public.release_active_session(text) to authenticated;

insert into storage.buckets (id, name, public)
values ('videos', 'videos', false)
on conflict (id) do nothing;

drop policy if exists "videos_read_approved" on storage.objects;
create policy "videos_read_approved"
  on storage.objects for select
  using (bucket_id = 'videos' and public.is_approved_user());

drop policy if exists "videos_insert_admin" on storage.objects;
create policy "videos_insert_admin"
  on storage.objects for insert
  with check (bucket_id = 'videos' and public.is_admin());

drop policy if exists "videos_update_admin" on storage.objects;
create policy "videos_update_admin"
  on storage.objects for update
  using (bucket_id = 'videos' and public.is_admin())
  with check (bucket_id = 'videos' and public.is_admin());

drop policy if exists "videos_delete_admin" on storage.objects;
create policy "videos_delete_admin"
  on storage.objects for delete
  using (bucket_id = 'videos' and public.is_admin());
