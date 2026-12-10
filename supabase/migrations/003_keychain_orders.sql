-- Pixel Charm Studio — Migration 003: Custom Keychain Hardware Orders

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique default ('PCS-' || upper(encode(gen_random_bytes(3), 'hex'))),
  user_id uuid references auth.users(id) on delete set null default auth.uid(),
  charm_label text not null check (char_length(trim(charm_label)) between 1 and 28),
  animation text not null check (animation in ('drift', 'bounce')),
  bitmap_rle text not null check (char_length(bitmap_rle) between 4 and 2048),
  enclosure_finish text not null check (enclosure_finish in ('matte-black', 'brushed-alu', 'clear-dev')),
  quantity integer not null check (quantity between 1 and 10),
  total_cents integer not null check (total_cents between 100 and 100000),
  payment_method text not null check (payment_method in ('cod', 'card')),
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 80),
  customer_email text not null check (char_length(trim(customer_email)) between 5 and 120),
  phone text not null check (char_length(trim(phone)) between 7 and 30),
  shipping_address text not null check (char_length(trim(shipping_address)) between 5 and 160),
  shipping_city text not null check (char_length(trim(shipping_city)) between 2 and 80),
  shipping_postal text not null check (char_length(trim(shipping_postal)) between 3 and 20),
  status text not null default 'confirmed_pre_flash',
  created_at timestamptz not null default now()
);

create index if not exists idx_orders_user_created on public.orders (user_id, created_at desc);

alter table public.orders enable row level security;
alter table public.orders force row level security;

-- Authenticated users can read only their own orders (anon cannot read PII/addresses)
drop policy if exists "Users read own orders" on public.orders;
create policy "Users read own orders"
  on public.orders for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Authenticated users can place orders linked to their uid
drop policy if exists "Authenticated users place own orders" on public.orders;
create policy "Authenticated users place own orders"
  on public.orders for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- Guests can submit an order with user_id = null (no read access back to table)
drop policy if exists "Guests submit orders without reading" on public.orders;
create policy "Guests submit orders without reading"
  on public.orders for insert
  to anon
  with check (user_id is null);
