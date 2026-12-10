import { supabase } from '../lib/supabase';
import { ConfirmedOrder, OrderInput } from '../types/charm';
import { sanitizeEnclosureDesign } from '../utils/enclosurePresets';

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
  const cleanName = input.customerName.trim().slice(0, 80);
  const cleanEmail = input.customerEmail.trim().slice(0, 120);
  const cleanPhone = input.phone.trim().slice(0, 30);
  const cleanAddress = input.address.trim().slice(0, 160);
  const cleanCity = input.city.trim().slice(0, 80);
  const cleanPostal = input.postalCode.trim().slice(0, 20);
  const cleanLabel = input.charmLabel.trim().slice(0, 28) || 'Pixel Charm';

  if (cleanName.length < 2) throw new Error('Please enter your full name.');
  if (!cleanEmail.includes('@') || cleanEmail.length < 5) {
    throw new Error('Please enter a valid email address for tracking updates.');
  }
  if (cleanPhone.length < 7) throw new Error('Please enter a valid phone number.');
  if (cleanAddress.length < 5) throw new Error('Please enter a complete street address.');
  if (cleanCity.length < 2) throw new Error('Please enter your city.');
  if (cleanPostal.length < 3) throw new Error('Please enter your postal / ZIP code.');

  let orderCode = `PCS-${Math.random().toString(16).slice(2, 8).toUpperCase()}`;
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

        // Graceful fallback if migration 004 isn't applied yet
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

  const confirmed: ConfirmedOrder = {
    orderCode,
    createdAt: Date.now(),
    charmLabel: cleanLabel,
    animation: input.animation,
    enclosure: cleanEnclosure,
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
