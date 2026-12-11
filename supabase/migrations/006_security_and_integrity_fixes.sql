-- Supa Pixel — Migration 006: Immutable Slug/Remix Protection & Order Validation Hardening

-- 1. Lock slug and direct remix_count tampering on public.charms updates
create or replace function public.protect_immutable_charm_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id <> old.id or new.user_id <> old.user_id or new.created_at <> old.created_at then
    raise exception 'Cannot modify immutable columns (id, user_id, created_at).';
  end if;

  if new.slug <> old.slug then
    raise exception 'Cannot modify immutable charm slug.';
  end if;

  if new.remix_count is distinct from old.remix_count
     and current_setting('app.allow_remix_bump', true) is distinct from '1' then
    raise exception 'Cannot modify remix_count directly.';
  end if;

  return new;
end;
$$;

-- Update increment_charm_remix to authorize its controlled +1 increment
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

  perform set_config('app.allow_remix_bump', '1', true);

  update public.charms
  set remix_count = remix_count + 1
  where slug = p_slug
    and is_public = true;
end;
$$;

-- 2. Enforce clean email and order_code formatting on public.orders
alter table public.orders
  drop constraint if exists orders_order_code_format_check;
alter table public.orders
  add constraint orders_order_code_format_check
  check (order_code ~ '^(SPX|PCS)-[A-F0-9]{6}$');

alter table public.orders
  drop constraint if exists orders_customer_email_format_check;
alter table public.orders
  add constraint orders_customer_email_format_check
  check (customer_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');

-- 3. Add sliding-window order rate-limit protection inside BEFORE INSERT trigger
create or replace function public.enforce_order_totals_and_defaults()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_subtotal integer;
  v_shipping integer;
  v_actor text;
  v_allowed boolean;
begin
  if new.quantity < 1 or new.quantity > 10 then
    raise exception 'Invalid order quantity (must be 1..10).'
      using errcode = '22023';
  end if;

  v_actor := coalesce('user:' || new.user_id::text, 'guest:' || lower(trim(new.customer_email)));
  select public.check_and_increment_rate_limit(v_actor, 'orders-insert', 5, 300) into v_allowed;
  if not coalesce(v_allowed, false) then
    raise exception 'Order rate limit exceeded. Please wait a few minutes before submitting another order.'
      using errcode = 'P0001';
  end if;

  v_subtotal := new.quantity * 2900;
  v_shipping := case when v_subtotal >= 5000 then 0 else 600 end;
  new.total_cents := v_subtotal + v_shipping;
  new.status := 'confirmed_pre_flash';
  return new;
end;
$$;
