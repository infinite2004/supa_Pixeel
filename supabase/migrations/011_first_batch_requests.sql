-- No payment, no delivery address, no browser read/write access to the queue.
create table public.first_charm_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and char_length(email) between 5 and 254),
  design_label text not null check (char_length(design_label) between 1 and 28),
  bitmap_payload text not null check (char_length(bitmap_payload) between 5 and 2048 and bitmap_payload ~ '^[12]\.[A-Za-z0-9._~%-]+$'),
  design_preview_url text generated always as
    ('https://infinite2004.github.io/supa_Pixeel/#charm=' || bitmap_payload) stored,
  note text not null default '' check (char_length(note) <= 240),
  price_cents integer not null default 10000 check (price_cents = 10000),
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  created_at timestamptz not null default clock_timestamp(),
  reviewed_at timestamptz
);
alter table public.first_charm_requests enable row level security;
alter table public.first_charm_requests force row level security;
revoke all on public.first_charm_requests from public, anon, authenticated;

-- Approved requests share the locked counter with existing first-batch orders.
-- Only operators with database access can edit the queue. No application-side
-- role can approve requests. A final review cannot be changed to reuse a slot.
create function public.review_first_charm_request()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if new.status = old.status then return new; end if;
  if old.status <> 'pending' or new.status not in ('approved','declined') then
    raise exception 'The request has already been reviewed.' using errcode='P0001';
  end if;
  if new.status = 'approved' then
    update public.first_charm_batch b
      set committed_pieces = b.committed_pieces + 1
      where b.id and b.committed_pieces < b.capacity;
    if not found then raise exception 'The first batch has reached 20 approvals.' using errcode='P0001'; end if;
  end if;
  new.reviewed_at := clock_timestamp();
  return new;
end;
$$;
create trigger review_first_charm_request_before_update
before update of status on public.first_charm_requests for each row
execute function public.review_first_charm_request();
revoke all on function public.review_first_charm_request() from public, anon, authenticated;

create function public.first_charm_request_status()
returns jsonb language sql stable security definer set search_path = pg_catalog, public as $$
  select jsonb_build_object('full', b.committed_pieces >= b.capacity)
  from public.first_charm_batch b where b.id
$$;
revoke all on function public.first_charm_request_status() from public;
grant execute on function public.first_charm_request_status() to anon, authenticated;

create function public.submit_first_charm_request(p_email text, p_label text, p_payload text, p_note text default '', p_contact_url text default '')
returns text language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  email_clean text := lower(btrim(coalesce(p_email,'')));
  label_clean text := btrim(coalesce(p_label,''));
  note_clean text := btrim(coalesce(p_note,''));
begin
  if coalesce(p_contact_url,'') <> '' then return 'received'; end if;
  if char_length(email_clean) not between 5 and 254
    or email_clean !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or char_length(label_clean) not between 1 and 28
    or p_payload is null or char_length(p_payload) > 2048
    or p_payload !~ '^[12]\.[A-Za-z0-9._~%-]+$'
    or char_length(note_clean) > 240 then
      return 'invalid';
  end if;

  -- Lock the same batch row for signoff and intake: no new pending request
  -- can slip in after approval of the twentieth piece.
  perform 1 from public.first_charm_batch b where b.id and b.committed_pieces < b.capacity for update;
  if not found then return 'full'; end if;
  if not public.check_and_increment_rate_limit('first-batch-requests','public-submit',40,900)
    or (select count(*) from public.first_charm_requests where status='pending') >= 200
    then return 'try_later'; end if;

  insert into public.first_charm_requests(email,design_label,bitmap_payload,note)
  values(email_clean,label_clean,p_payload,note_clean)
  on conflict (email) do nothing;
  return 'received';
end;
$$;
revoke all on function public.submit_first_charm_request(text,text,text,text,text) from public;
grant execute on function public.submit_first_charm_request(text,text,text,text,text) to anon, authenticated;
