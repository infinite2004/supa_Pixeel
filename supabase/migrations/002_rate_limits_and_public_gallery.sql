-- Pixel Charm Studio — Migration 002: Rate Limiting & Community Gallery Remix Tracking

-- 1. Remix counter on charms (read publicly, mutated only via controlled RPC)
alter table public.charms
  add column if not exists remix_count integer not null default 0 check (remix_count >= 0);

create or replace function public.increment_charm_remix(p_slug text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_slug !~ '^[a-f0-9]{10}$' then
    return;
  end if;

  update public.charms
  set remix_count = remix_count + 1
  where slug = p_slug
    and is_public = true;
end;
$$;

grant execute on function public.increment_charm_remix(text) to anon, authenticated;

-- 2. Sliding-window rate-limit table (locked from direct client access)
create table if not exists public.api_rate_limits (
  actor_key text not null,
  endpoint text not null,
  window_start timestamptz not null default now(),
  request_count integer not null default 1,
  primary key (actor_key, endpoint)
);

alter table public.api_rate_limits enable row level security;
alter table public.api_rate_limits force row level security;
revoke all on public.api_rate_limits from anon, authenticated;

create or replace function public.check_and_increment_rate_limit(
  p_actor text,
  p_endpoint text,
  p_max_requests integer default 10,
  p_window_seconds integer default 60
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_count integer;
  v_window timestamptz;
begin
  insert into public.api_rate_limits (actor_key, endpoint, window_start, request_count)
  values (p_actor, p_endpoint, v_now, 1)
  on conflict (actor_key, endpoint) do update
  set
    request_count = case
      when api_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now then 1
      else api_rate_limits.request_count + 1
    end,
    window_start = case
      when api_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now then v_now
      else api_rate_limits.window_start
    end
  returning request_count, window_start into v_count, v_window;

  return v_count <= p_max_requests;
end;
$$;

revoke all on function public.check_and_increment_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_and_increment_rate_limit(text, text, integer, integer) to service_role;
