-- Launch candidate serves the design studio, not a live store.
-- Server-side gate: UI feature flags alone cannot stop direct order requests.
-- Existing order history and service-role operations are not changed here.
-- Do not re-grant browser order inserts to open checkout; use the verified
-- server-side checkout workflow after payment, inventory and fulfillment work.
revoke insert on public.orders from public, anon, authenticated;

-- Revoke column-level grants as well; table and column grants are independent.
revoke insert (
  order_code, user_id, charm_label, animation, bitmap_rle, enclosure_finish,
  enclosure_spec, use_case, quantity, total_cents, payment_method, customer_name,
  customer_email, phone, shipping_address, shipping_city, shipping_postal
) on public.orders from public, anon, authenticated;

drop policy if exists "Authenticated users place own orders" on public.orders;
drop policy if exists "Guests submit orders without reading" on public.orders;
