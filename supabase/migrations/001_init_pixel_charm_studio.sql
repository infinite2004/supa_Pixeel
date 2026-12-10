-- Pixel Charm Studio — Production Supabase Schema, RLS, Storage & Security Audit
-- Run this migration in your Supabase SQL Editor or via `supabase db push`.

create extension if not exists pgcrypto;

-- 1. User Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Maker' check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(left(trim(new.raw_user_meta_data ->> 'full_name'), 40), ''), 'Maker')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Saved OLED Charms
create table if not exists public.charms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  slug text not null unique default encode(gen_random_bytes(5), 'hex'),
  label text not null check (char_length(trim(label)) between 1 and 28),
  animation text not null check (animation in ('drift', 'bounce')),
  conversion_mode text not null default 'dither' check (conversion_mode in ('dither', 'threshold')),
  threshold integer not null default 128 check (threshold between 32 and 224),
  inverted boolean not null default false,
  bitmap_rle text not null check (char_length(bitmap_rle) between 4 and 2048),
  preview_image_path text check (preview_image_path is null or char_length(preview_image_path) <= 255),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_charms_user_created on public.charms (user_id, created_at desc);
create index if not exists idx_charms_public_created on public.charms (created_at desc) where is_public = true;

-- Auto-update updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists charms_set_updated_at on public.charms;
create trigger charms_set_updated_at
  before update on public.charms
  for each row execute function public.set_updated_at();

-- Per-account quota protection (max 50 charms per user)
create or replace function public.enforce_user_charm_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  current_count integer;
begin
  select count(*) into current_count
  from public.charms
  where user_id = new.user_id;

  if current_count >= 50 then
    raise exception 'Quota exceeded: maximum 50 saved charms per account.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists check_charm_quota_before_insert on public.charms;
create trigger check_charm_quota_before_insert
  before insert on public.charms
  for each row execute function public.enforce_user_charm_quota();

-- Protect immutable columns on update
create or replace function public.protect_immutable_charm_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id <> old.id or new.user_id <> old.user_id or new.created_at <> old.created_at then
    raise exception 'Cannot modify immutable columns (id, user_id, created_at).';
  end if;
  return new;
end;
$$;

drop trigger if exists lock_immutable_charm_columns on public.charms;
create trigger lock_immutable_charm_columns
  before update on public.charms
  for each row execute function public.protect_immutable_charm_columns();

-- 3. Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.charms enable row level security;
alter table public.charms force row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Read own charms or public charms" on public.charms;
create policy "Read own charms or public charms"
  on public.charms for select
  to anon, authenticated
  using (
    is_public = true
    or (select auth.uid()) = user_id
  );

drop policy if exists "Insert own charms only" on public.charms;
create policy "Insert own charms only"
  on public.charms for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Update own charms only" on public.charms;
create policy "Update own charms only"
  on public.charms for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Delete own charms only" on public.charms;
create policy "Delete own charms only"
  on public.charms for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 4. Private Storage Bucket for 1200x900 PNG Previews
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'charm-previews',
  'charm-previews',
  false,
  2097152,
  array['image/png']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Upload PNG into own user folder" on storage.objects;
create policy "Upload PNG into own user folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'charm-previews'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and lower(storage.extension(name)) = 'png'
  );

drop policy if exists "Read own preview or public charm preview" on storage.objects;
create policy "Read own preview or public charm preview"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'charm-previews'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.charms c
        where c.preview_image_path = storage.objects.name
          and c.is_public = true
      )
    )
  );

drop policy if exists "Delete own preview PNGs" on storage.objects;
create policy "Delete own preview PNGs"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'charm-previews'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 5. Security Audit Trail
create table if not exists public.security_audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_user_id uuid,
  action text not null,
  target_charm_id uuid,
  details jsonb not null default '{}'::jsonb
);

alter table public.security_audit_logs enable row level security;
alter table public.security_audit_logs force row level security;
revoke all on public.security_audit_logs from anon, authenticated;

create or replace function public.log_charm_security_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    insert into public.security_audit_logs (actor_user_id, action, target_charm_id, details)
    values (new.user_id, 'CHARM_CREATED', new.id, jsonb_build_object('is_public', new.is_public));
    return new;
  elsif (tg_op = 'UPDATE') and (old.is_public is distinct from new.is_public) then
    insert into public.security_audit_logs (actor_user_id, action, target_charm_id, details)
    values (
      new.user_id,
      'VISIBILITY_CHANGED',
      new.id,
      jsonb_build_object('from', old.is_public, 'to', new.is_public)
    );
    return new;
  elsif (tg_op = 'DELETE') then
    insert into public.security_audit_logs (actor_user_id, action, target_charm_id, details)
    values (old.user_id, 'CHARM_DELETED', old.id, jsonb_build_object('was_public', old.is_public));
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists audit_charms_changes on public.charms;
create trigger audit_charms_changes
  after insert or update or delete on public.charms
  for each row execute function public.log_charm_security_event();
