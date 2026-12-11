-- Supa Pixel — Migration 005: End-to-End Use Cases, Server Total Enforcement & Privacy Hardening

-- 1. Track workflow use-case blueprint on saved charms & orders
alter table public.charms
  add column if not exists use_case text not null default 'bag-charm'
  check (use_case in ('bag-charm', 'desk-pet', 'smart-badge', 'dev-kit'));

alter table public.orders
  add column if not exists use_case text not null default 'bag-charm'
  check (use_case in ('bag-charm', 'desk-pet', 'smart-badge', 'dev-kit'));

alter table public.orders
  alter column order_code set default ('SPX-' || upper(encode(gen_random_bytes(3), 'hex')));

-- Validate enclosure_spec JSONB columns are objects
alter table public.charms
  drop constraint if exists charms_enclosure_spec_object_check;
alter table public.charms
  add constraint charms_enclosure_spec_object_check
  check (jsonb_typeof(enclosure_spec) = 'object');

alter table public.orders
  drop constraint if exists orders_enclosure_spec_object_check;
alter table public.orders
  add constraint orders_enclosure_spec_object_check
  check (jsonb_typeof(enclosure_spec) = 'object');

-- 2. Private-by-default guarantee on saved charms
alter table public.charms
  alter column is_public set default false;

-- 3. Authoritative server-side order pricing & status trigger (prevents client price tampering)
create or replace function public.enforce_order_totals_and_defaults()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_subtotal integer;
  v_shipping integer;
begin
  if new.quantity < 1 or new.quantity > 10 then
    raise exception 'Invalid order quantity (must be 1..10).'
      using errcode = '22023';
  end if;

  v_subtotal := new.quantity * 2900;
  v_shipping := case when v_subtotal >= 5000 then 0 else 600 end;
  new.total_cents := v_subtotal + v_shipping;
  new.status := 'confirmed_pre_flash';
  return new;
end;
$$;

drop trigger if exists enforce_order_totals_before_insert on public.orders;
create trigger enforce_order_totals_before_insert
  before insert on public.orders
  for each row execute function public.enforce_order_totals_and_defaults();

-- 4. Strict least-privilege table grants so PII tables cannot be queried or mutated anonymously
revoke all on public.profiles from anon;
revoke all on public.orders from anon;

-- Anonymous checkout can ONLY insert guest orders (user_id is null); zero SELECT/UPDATE/DELETE access
grant insert (
  order_code,
  user_id,
  charm_label,
  animation,
  bitmap_rle,
  enclosure_finish,
  enclosure_spec,
  use_case,
  quantity,
  total_cents,
  payment_method,
  customer_name,
  customer_email,
  phone,
  shipping_address,
  shipping_city,
  shipping_postal
) on public.orders to anon;

-- Authenticated users can only read or insert their own orders (orders remain immutable once placed)
revoke update, delete on public.orders from authenticated;

-- 5. Lock private storage reads strictly to file owner unless charm row is explicitly marked public
drop policy if exists "Read own preview or public charm preview" on storage.objects;
create policy "Read own preview or public charm preview"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'charm-previews'
    and (
      (
        auth.role() = 'authenticated'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      )
      or exists (
        select 1 from public.charms c
        where c.preview_image_path = storage.objects.name
          and c.is_public = true
      )
    )
  );
