import { supabase } from '../lib/supabase';
import { ConfirmedOrder, OrderInput, UseCaseId } from '../types/charm';
import { DEFAULT_ENCLOSURE_DESIGN, sanitizeEnclosureDesign } from '../utils/enclosurePresets';

export const UNIT_PRICE_CENTS = 2900; // $29.00 per custom OLED keychain
export const FREE_SHIPPING_THRESHOLD_CENTS = 5000; // Free shipping at $50+
export const FLAT_SHIPPING_CENTS = 600; // $6.00 standard shipping

const ORDERS_STORAGE_KEY = 'pixel-charm-studio-orders-v1';

export function calculateOrderTotals(quantity: number) {
  const safeQty = Math.max(1, Math.min(10, Math.round(quantity)));
  const subtotalCents = safeQty * UNIT_PRICE_CENTS;
  const shippingCents =
    subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;
  return {
    quantity: safeQty,
    subtotalCents,
    shippingCents,
    totalCents: subtotalCents + shippingCents,
  };
}

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export async function submitKeychainOrder(input: OrderInput): Promise<ConfirmedOrder> {
  const { quantity, subtotalCents, shippingCents, totalCents } = calculateOrderTotals(
    input.quantity
  );

  const cleanEnclosure = sanitizeEnclosureDesign(input.enclosure);
  const cleanUseCase: UseCaseId = input.useCase ?? 'bag-charm';
  const cleanName = input.customerName.trim().slice(0, 80);
  const cleanEmail = input.customerEmail.trim().slice(0, 120);
  const cleanPhone = input.phone.trim().slice(0, 30);
  const cleanAddress = input.address.trim().slice(0, 160);
  const cleanCity = input.city.trim().slice(0, 80);
  const cleanPostal = input.postalCode.trim().slice(0, 20);
  const cleanLabel = input.charmLabel.trim().slice(0, 28) || 'Supa Pixel';

  if (cleanName.length < 2) throw new Error('Please enter your full name.');
  if (!cleanEmail.includes('@') || cleanEmail.length < 5) {
    throw new Error('Please enter a valid email address for tracking updates.');
  }
  if (cleanPhone.length < 7) throw new Error('Please enter a valid phone number.');
  if (cleanAddress.length < 5) throw new Error('Please enter a complete street address.');
  if (cleanCity.length < 2) throw new Error('Please enter your city.');
  if (cleanPostal.length < 3) throw new Error('Please enter your postal / ZIP code.');

  let orderCode = `SPX-${Math.random().toString(16).slice(2, 8).toUpperCase()}`;
  let persistedToCloud = false;

  if (supabase) {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const legacyFinish =
        cleanEnclosure.finish === 'terracotta' || cleanEnclosure.finish === 'cobalt'
          ? 'matte-black'
          : cleanEnclosure.finish;

      const basePayload = {
        charm_label: cleanLabel,
        animation: input.animation,
        bitmap_rle: input.bitmapRle,
        enclosure_finish: cleanEnclosure.finish,
        enclosure_spec: cleanEnclosure,
        use_case: cleanUseCase,
        quantity,
        total_cents: totalCents,
        payment_method: input.paymentMethod,
        customer_name: cleanName,
        customer_email: cleanEmail,
        phone: cleanPhone,
        shipping_address: cleanAddress,
        shipping_city: cleanCity,
        shipping_postal: cleanPostal,
      };

      if (user) {
        let { data, error } = await supabase
          .from('orders')
          .insert({ user_id: user.id, ...basePayload })
          .select('order_code')
          .single<{ order_code: string }>();

        // Graceful fallback if migration 004/005 isn't applied yet
        if (error) {
          const retry = await supabase
            .from('orders')
            .insert({
              user_id: user.id,
              charm_label: cleanLabel,
              animation: input.animation,
              bitmap_rle: input.bitmapRle,
              enclosure_finish: legacyFinish,
              quantity,
              total_cents: totalCents,
              payment_method: input.paymentMethod,
              customer_name: cleanName,
              customer_email: cleanEmail,
              phone: cleanPhone,
              shipping_address: cleanAddress,
              shipping_city: cleanCity,
              shipping_postal: cleanPostal,
            })
            .select('order_code')
            .single<{ order_code: string }>();
          data = retry.data;
          error = retry.error;
        }

        if (!error && data?.order_code) {
          orderCode = data.order_code;
          persistedToCloud = true;
        }
      } else {
        // Guests insert with user_id: null and never query back from orders table
        let { error } = await supabase.from('orders').insert({
          user_id: null,
          order_code: orderCode,
          ...basePayload,
        });

        if (error) {
          const retry = await supabase.from('orders').insert({
            user_id: null,
            order_code: orderCode,
            charm_label: cleanLabel,
            animation: input.animation,
            bitmap_rle: input.bitmapRle,
            enclosure_finish: legacyFinish,
            quantity,
            total_cents: totalCents,
            payment_method: input.paymentMethod,
            customer_name: cleanName,
            customer_email: cleanEmail,
            phone: cleanPhone,
            shipping_address: cleanAddress,
            shipping_city: cleanCity,
            shipping_postal: cleanPostal,
          });
          error = retry.error;
        }

        if (!error) {
          persistedToCloud = true;
        }
      }
    } catch {
      // Fall back gracefully to local order receipt if Supabase is unreachable
    }
  }

  // Only store non-sensitive summary fields in localStorage (no street address, phone, or email)
  const confirmed: ConfirmedOrder = {
    orderCode,
    createdAt: Date.now(),
    charmLabel: cleanLabel,
    animation: input.animation,
    enclosure: cleanEnclosure,
    useCase: cleanUseCase,
    quantity,
    subtotalCents,
    shippingCents,
    totalCents,
    paymentMethod: input.paymentMethod,
    customerName: cleanName,
    city: cleanCity,
    postalCode: cleanPostal,
    status: 'Confirmed — Queued for Pre-Flash & CNC Shell Assembly',
    persistedToCloud,
  };

  try {
    const existingRaw = localStorage.getItem(ORDERS_STORAGE_KEY);
    const existing = existingRaw ? (JSON.parse(existingRaw) as ConfirmedOrder[]) : [];
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify([confirmed, ...existing].slice(0, 5)));
  } catch {
    // ignore storage limits
  }

  return confirmed;
}

/**
 * Fetches only the signed-in user's own hardware orders (enforced by Supabase RLS auth.uid() = user_id).
 */
export async function fetchUserCloudOrders(): Promise<ConfirmedOrder[]> {
  if (!supabase) return [];

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  let { data, error } = await supabase
    .from('orders')
    .select(
      'order_code, charm_label, animation, enclosure_finish, enclosure_spec, use_case, quantity, total_cents, payment_method, customer_name, shipping_city, shipping_postal, status, created_at'
    )
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    const legacy = await supabase
      .from('orders')
      .select(
        'order_code, charm_label, animation, enclosure_finish, quantity, total_cents, payment_method, customer_name, shipping_city, shipping_postal, status, created_at'
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(10);
    data = legacy.data as typeof data;
    error = legacy.error;
  }

  if (error || !data) return [];

  return data.map((row) => {
    const qty = Number(row.quantity) || 1;
    const totals = calculateOrderTotals(qty);
    return {
      orderCode: row.order_code,
      createdAt: new Date(row.created_at).getTime(),
      charmLabel: row.charm_label,
      animation: row.animation === 'bounce' ? 'bounce' : 'drift',
      enclosure: sanitizeEnclosureDesign(
        (row as { enclosure_spec?: Partial<typeof DEFAULT_ENCLOSURE_DESIGN> }).enclosure_spec ?? {
          finish: row.enclosure_finish as typeof DEFAULT_ENCLOSURE_DESIGN.finish,
        }
      ),
      useCase: ((row as { use_case?: UseCaseId }).use_case ?? 'bag-charm') as UseCaseId,
      quantity: qty,
      subtotalCents: totals.subtotalCents,
      shippingCents: totals.shippingCents,
      totalCents: Number(row.total_cents) || totals.totalCents,
      paymentMethod: row.payment_method === 'card' ? 'card' : 'cod',
      customerName: row.customer_name,
      city: row.shipping_city,
      postalCode: row.shipping_postal,
      status: row.status === 'confirmed_pre_flash' ? 'Queued for Pre-Flash & CNC Assembly' : String(row.status),
      persistedToCloud: true,
    };
  });
}

export function loadRecentLocalOrders(): ConfirmedOrder[] {
  try {
    const raw = localStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearLocalOrders(): void {
  try {
    localStorage.removeItem(ORDERS_STORAGE_KEY);
  } catch {
    // ignore
  }
}
