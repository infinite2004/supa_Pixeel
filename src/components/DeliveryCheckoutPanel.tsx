import React, { useEffect, useState } from 'react';
import { CheckCircle2, Minus, Package, Plus, ShieldCheck, Truck } from 'lucide-react';
import {
  calculateOrderTotals,
  formatUsd,
  FREE_SHIPPING_THRESHOLD_CENTS,
  loadRecentLocalOrders,
  submitKeychainOrder,
  UNIT_PRICE_CENTS,
} from '../services/orderService';
import {
  AnimationMode,
  ConfirmedOrder,
  EnclosureDesign,
  EnclosureFinish,
  PaymentMethod,
  UseCaseId,
} from '../types/charm';
import {
  BUTTON_ACCENT_META,
  ENCLOSURE_FINISHES,
  MOUNT_META,
  SILHOUETTE_META,
} from '../utils/enclosurePresets';
import { encodeCharmPayload } from '../utils/oledProcessor';

interface DeliveryCheckoutPanelProps {
  buffer: Uint8Array;
  animation: AnimationMode;
  charmLabel: string;
  enclosure: EnclosureDesign;
  useCase?: UseCaseId;
  onChangeEnclosure: (next: EnclosureDesign) => void;
  onEditEnclosureClick?: () => void;
  defaultEmail?: string | null;
  localDataVersion?: number;
  onOrderConfirmed?: (order: ConfirmedOrder) => void;
}

const FINISH_LIST = Object.values(ENCLOSURE_FINISHES);

export const DeliveryCheckoutPanel: React.FC<DeliveryCheckoutPanelProps> = ({
  buffer,
  animation,
  charmLabel,
  enclosure,
  useCase = 'bag-charm',
  onChangeEnclosure,
  onEditEnclosureClick,
  defaultEmail,
  localDataVersion = 0,
  onOrderConfirmed,
}) => {
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState(defaultEmail ?? '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrder | null>(null);
  const [recentOrders, setRecentOrders] = useState<ConfirmedOrder[]>(() => loadRecentLocalOrders());

  useEffect(() => {
    setRecentOrders(loadRecentLocalOrders());
  }, [localDataVersion]);

  useEffect(() => {
    if (defaultEmail && !customerEmail) {
      setCustomerEmail(defaultEmail);
    }
  }, [defaultEmail, customerEmail]);

  const totals = calculateOrderTotals(quantity);
  const remainingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD_CENTS - totals.subtotalCents);

  const finishMeta = ENCLOSURE_FINISHES[enclosure.finish];
  const silhouetteMeta = SILHOUETTE_META[enclosure.silhouette];
  const mountMeta = MOUNT_META[enclosure.lanyardMount];
  const accentMeta = BUTTON_ACCENT_META[enclosure.buttonAccent];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const bitmapRle = encodeCharmPayload(buffer, animation, charmLabel, enclosure);
      const confirmed = await submitKeychainOrder({
        charmLabel,
        animation,
        bitmapRle,
        enclosure,
        useCase,
        quantity,
        paymentMethod,
        customerName,
        customerEmail,
        phone,
        address,
        city,
        postalCode,
      });
      setConfirmedOrder(confirmed);
      setRecentOrders(loadRecentLocalOrders());
      onOrderConfirmed?.(confirmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit order.');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    const confirmedFinish = ENCLOSURE_FINISHES[confirmedOrder.enclosure.finish];
    const confirmedSilhouette = SILHOUETTE_META[confirmedOrder.enclosure.silhouette];
    const confirmedMount = MOUNT_META[confirmedOrder.enclosure.lanyardMount];

    return (
      <section className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          </div>
          <div>
            <div className="text-xs font-mono text-emerald-700 font-medium">
              Order #{confirmedOrder.orderCode}
            </div>
            <h3 className="text-lg font-semibold text-zinc-900 mt-0.5">
              Custom OLED Keychain Confirmed
            </h3>
            <p className="text-xs text-zinc-600 mt-1">{confirmedOrder.status}</p>
          </div>
        </div>

        <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">Pre-Flashed Artwork</span>
            <span className="font-medium text-zinc-900">
              {confirmedOrder.charmLabel} ·{' '}
              {confirmedOrder.animation === 'drift' ? '01 Drift' : '02 Bounce'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">Custom Shell Spec</span>
            <span className="font-medium text-zinc-900">
              {confirmedFinish.name} · {confirmedSilhouette.label} · {confirmedMount.label}
            </span>
          </div>
          {confirmedOrder.enclosure.engraving && (
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">Laser Engraving</span>
              <span className="font-mono font-medium text-zinc-900 uppercase">
                {confirmedOrder.enclosure.engraving}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">Quantity</span>
            <span className="font-mono font-medium text-zinc-900">
              × {confirmedOrder.quantity}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">Delivering To</span>
            <span className="font-medium text-zinc-900">
              {confirmedOrder.customerName} · {confirmedOrder.city}, {confirmedOrder.postalCode}
            </span>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-zinc-200">
            <span className="text-zinc-600 font-medium">
              {confirmedOrder.paymentMethod === 'cod' ? 'Pay on Delivery' : 'Order Total'}
            </span>
            <span className="font-mono text-sm font-semibold tabular-nums text-zinc-900">
              {formatUsd(confirmedOrder.totalCents)}
            </span>
          </div>
        </div>

        <p className="text-xs text-zinc-500">
          {confirmedOrder.persistedToCloud
            ? 'Synced to your order ledger. Tracking details will arrive by email before dispatch.'
            : 'Saved in your browser order history. Apply Supabase migrations 001–005 to persist orders in your database.'}
        </p>

        <button
          type="button"
          onClick={() => setConfirmedOrder(null)}
          className="w-full py-2.5 px-4 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-medium text-zinc-800 transition-colors cursor-pointer"
        >
          Order Another Unit
        </button>
      </section>
    );
  }

  return (
    <section className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-orange-600 font-medium">
            <Package className="w-3.5 h-3.5" />
            <span>Pre-Flashed Hardware Delivery</span>
          </div>
          <h3 className="text-lg font-semibold text-zinc-900 mt-1">
            Order Your Custom Keychain
          </h3>
          <p className="text-xs text-zinc-600 mt-0.5">
            Machined &amp; assembled in your designed enclosure, pre-flashed with &ldquo;
            {charmLabel || 'Supa Pixel'}&rdquo;, USB-C 120 mAh battery, and split-ring.
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="font-mono text-lg font-semibold tabular-nums text-zinc-900">
            {formatUsd(UNIT_PRICE_CENTS)}
          </div>
          <div className="text-[11px] text-zinc-500">per unit</div>
        </div>
      </div>

      {/* Synced Custom Enclosure Build Summary */}
      <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-800">Selected Custom Enclosure Spec</span>
          {onEditEnclosureClick && (
            <button
              type="button"
              onClick={onEditEnclosureClick}
              className="text-orange-600 hover:text-orange-700 font-medium cursor-pointer"
            >
              Edit Case Geometry
            </button>
          )}
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {FINISH_LIST.map((option) => {
            const active = enclosure.finish === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() =>
                  onChangeEnclosure({ ...enclosure, finish: option.id as EnclosureFinish })
                }
                title={option.name}
                className={`p-1.5 rounded-lg border flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'border-zinc-900 bg-white shadow-xs'
                    : 'border-zinc-200 bg-white/60 hover:border-zinc-300'
                }`}
              >
                <span className={`w-4 h-4 rounded-full border ${option.swatchBg}`} />
                <span className="text-[10px] font-medium text-zinc-700 truncate max-w-full">
                  {option.name.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-zinc-600 pt-1">
          <span>{finishMeta.name}</span>
          <span aria-hidden="true">·</span>
          <span>{silhouetteMeta.label} Cut</span>
          <span aria-hidden="true">·</span>
          <span>{mountMeta.label}</span>
          <span aria-hidden="true">·</span>
          <span>{accentMeta.label} SW1</span>
          <span aria-hidden="true">·</span>
          <span>{enclosure.showScrews ? 'M1.4 Torx' : 'Snap-fit'}</span>
          {enclosure.engraving && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-zinc-900 font-semibold">
                &ldquo;{enclosure.engraving.toUpperCase()}&rdquo;
              </span>
            </>
          )}
        </div>
      </div>

      {/* Quantity & Free Shipping Threshold */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-zinc-50 border border-zinc-200/80 px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs text-zinc-700">
          <Truck className="w-4 h-4 text-orange-600 shrink-0" />
          <span>
            {remainingForFreeShipping === 0
              ? 'Free tracked shipping unlocked'
              : `Add ${formatUsd(remainingForFreeShipping)} more (2+ units) for free shipping`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            aria-label="Decrease quantity"
            className="w-7 h-7 rounded-lg bg-white border border-zinc-200 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums text-zinc-900">
            {totals.quantity}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(10, q + 1))}
            aria-label="Increase quantity"
            className="w-7 h-7 rounded-lg bg-white border border-zinc-200 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setPaymentMethod('cod')}
            className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors cursor-pointer ${
              paymentMethod === 'cod'
                ? 'border-orange-600 bg-orange-50/70 text-zinc-900'
                : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'
            }`}
          >
            <div className="font-semibold">Cash on Delivery</div>
            <div className="text-[11px] text-zinc-500">Pay at doorstep · 3–5 days</div>
          </button>
          <button
            type="button"
            onClick={() => setPaymentMethod('card')}
            className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors cursor-pointer ${
              paymentMethod === 'card'
                ? 'border-orange-600 bg-orange-50/70 text-zinc-900'
                : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'
            }`}
          >
            <div className="font-semibold">Invoice / Card Reserve</div>
            <div className="text-[11px] text-zinc-500">Priority build queue</div>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="order-name" className="block text-xs text-zinc-600 mb-1">
              Full Name
            </label>
            <input
              id="order-name"
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Alex Mercer"
              className="w-full px-3 py-2 text-sm bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900 focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="order-phone" className="block text-xs text-zinc-600 mb-1">
              Phone (Delivery SMS)
            </label>
            <input
              id="order-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 555 234 5678"
              className="w-full px-3 py-2 text-sm bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900 focus:bg-white"
            />
          </div>
        </div>

        <div>
          <label htmlFor="order-email" className="block text-xs text-zinc-600 mb-1">
            Email for Firmware &amp; Tracking Updates
          </label>
          <input
            id="order-email"
            type="email"
            required
            value={customerEmail}
            onChange={(e) => setCustomerEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full px-3 py-2 text-sm bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900 focus:bg-white"
          />
        </div>

        <div>
          <label htmlFor="order-address" className="block text-xs text-zinc-600 mb-1">
            Street Address
          </label>
          <input
            id="order-address"
            type="text"
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="742 Evergreen Terrace, Apt 4B"
            className="w-full px-3 py-2 text-sm bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900 focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="order-city" className="block text-xs text-zinc-600 mb-1">
              City
            </label>
            <input
              id="order-city"
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Portland"
              className="w-full px-3 py-2 text-sm bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900 focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="order-postal" className="block text-xs text-zinc-600 mb-1">
              Postal / ZIP Code
            </label>
            <input
              id="order-postal"
              type="text"
              required
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              placeholder="97205"
              className="w-full px-3 py-2 text-sm bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900 focus:bg-white"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-600">
            {error}
          </p>
        )}

        <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-zinc-600">
            <span>
              Custom Keychain ({totals.quantity} × {formatUsd(UNIT_PRICE_CENTS)})
            </span>
            <span className="font-mono tabular-nums text-zinc-900">
              {formatUsd(totals.subtotalCents)}
            </span>
          </div>
          <div className="flex items-center justify-between text-zinc-600">
            <span>Tracked Delivery</span>
            <span className="font-mono tabular-nums text-zinc-900">
              {totals.shippingCents === 0 ? 'FREE' : formatUsd(totals.shippingCents)}
            </span>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-zinc-200 text-sm font-semibold text-zinc-900">
            <span>Total</span>
            <span className="font-mono tabular-nums">{formatUsd(totals.totalCents)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-zinc-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>
            Shipping details are write-only for guests or locked to your private signed-in account.
          </span>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>
            {submitting
              ? 'Placing Order...'
              : `Order Pre-Flashed Keychain · ${formatUsd(totals.totalCents)}`}
          </span>
        </button>
      </form>

      {recentOrders.length > 0 && (
        <div className="pt-3 border-t border-zinc-100 text-xs text-zinc-500 flex items-center justify-between">
          <span>
            Last order: <span className="font-mono text-zinc-800">{recentOrders[0].orderCode}</span> (
            {recentOrders[0].charmLabel})
          </span>
          <span className="font-mono tabular-nums">{formatUsd(recentOrders[0].totalCents)}</span>
        </div>
      )}
    </section>
  );
};
