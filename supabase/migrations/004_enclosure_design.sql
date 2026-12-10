-- Pixel Charm Studio — Migration 004: Custom Enclosure Designer Spec End-to-End

-- 1. Add enclosure_spec JSONB column to saved charms
alter table public.charms
  add column if not exists enclosure_spec jsonb not null default '{}'::jsonb;

-- 2. Expand order enclosure_finish options + store full custom enclosure_spec JSONB
alter table public.orders
  drop constraint if exists orders_enclosure_finish_check;

alter table public.orders
  add constraint orders_enclosure_finish_check
  check (enclosure_finish in ('matte-black', 'brushed-alu', 'clear-dev', 'terracotta', 'cobalt'));

alter table public.orders
  add column if not exists enclosure_spec jsonb not null default '{}'::jsonb;
