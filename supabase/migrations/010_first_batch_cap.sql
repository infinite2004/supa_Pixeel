-- The first physical batch is closed until a verified checkout is connected.
-- There is no browser grant to place an order or change this counter.
create table public.first_charm_batch (
  id boolean primary key default true check (id),
  capacity integer not null default 20 check (capacity = 20),
  committed_pieces integer not null check (committed_pieces between 0 and 20),
  unit_price_cents integer not null default 10000 check (unit_price_cents = 10000),
  accepting_orders boolean not null default false
);

insert into public.first_charm_batch (id, committed_pieces)
select true, coalesce(sum(quantity), 0)::integer from public.orders;

alter table public.first_charm_batch enable row level security;
alter table public.first_charm_batch force row level security;
revoke all on public.first_charm_batch from public, anon, authenticated;
-- One allocation per customer email; deleted/cancelled orders do not restore supply.
create unique index orders_one_first_batch_per_email on public.orders (lower(btrim(customer_email)));

create or replace function public.enforce_order_totals_and_defaults()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.quantity is distinct from 1 then
    raise exception 'The first batch is limited to one piece per customer.'
      using errcode = '22023';
  end if;
  -- A single guarded UPDATE serializes competing attempts. The counter rolls
  -- back with the order if the insert fails, including a duplicate email.
  update public.first_charm_batch
     set committed_pieces = committed_pieces + 1
   where id and accepting_orders and committed_pieces < capacity
   returning unit_price_cents into new.total_cents;
  if not found then
    raise exception 'The first batch is closed or sold out.' using errcode = 'P0001';
  end if;
  new.status := 'order_received';
  return new;
end;
$$;
