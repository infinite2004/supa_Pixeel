import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { encodeCharmPayload } from '../utils/oledProcessor';
import type { AnimationMode, EnclosureDesign } from '../types/charm';

export function FirstBatchRequest({ bitmap, animation, label, enclosure, price }: {
  bitmap: Uint8Array; animation: AnimationMode; label: string; enclosure: EnclosureDesign; price: string;
}) {
  const [status, setStatus] = useState<'loading'|'open'|'full'|'unavailable'|'submitting'|'received'>('loading');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [consented, setConsented] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);

  const checkStatus = async () => {
    if (!supabase) return setStatus('unavailable');
    setStatus('loading');
    try {
      const { data, error: failure } = await supabase.rpc('first_charm_request_status');
      if (failure || typeof data?.full !== 'boolean') setStatus('unavailable');
      else setStatus(data.full ? 'full' : 'open');
    } catch {
      setStatus('unavailable');
    }
  };

  useEffect(() => { void checkStatus(); }, []);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!supabase || status !== 'open' || !consented || busy.current) return;
    const trap = new FormData(e.currentTarget).get('contact_website')?.toString() ?? '';
    const designLabel = label.trim().slice(0, 28) || 'Custom Charm';
    setError('');
    setStatus('submitting');
    busy.current = true;

    try {
      const { data, error: failure } = await supabase.rpc('submit_first_charm_request', {
        p_email: email.trim(),
        p_label: designLabel,
        p_payload: encodeCharmPayload(bitmap, animation, designLabel, enclosure),
        p_note: note.trim(),
        p_contact_url: trap,
      });
      if (failure) throw new Error('Unconfirmed request');
      if (data === 'received') {
        setEmail(''); setNote(''); setConsented(false); setStatus('received');
      } else if (data === 'full') {
        setStatus('full');
      } else {
        setError(data === 'invalid' ? 'Check your email and try a shorter note.' : 'Requests are temporarily paused. Try again later.');
        setStatus('open');
      }
    } catch {
      setError('Your request could not be confirmed. You can retry with the same email; that won’t create a duplicate.');
      setStatus('open');
    } finally {
      busy.current = false;
    }
  };

  return (
    <section id="trace-request" tabIndex={-1} aria-label="First batch request" className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6">
      <p className="font-mono text-xs text-zinc-600">TRACE / 001 · FIRST PHYSICAL BATCH</p>
      <h2 className="text-xl font-semibold">Request a Trace charm</h2>
      <p className="text-sm text-zinc-700">The planned price is {price}. Requests are free, one per customer, and reviewed by the studio. A request is not an order or a reservation.</p>
      {status === 'loading' && <p role="status" className="text-sm">Checking availability…</p>}
      {status === 'full' && <p role="status" className="text-sm font-semibold">All 20 spots have been approved. The studio and gallery are still open.</p>}
      {status === 'unavailable' && <p role="status" className="text-sm">Requests aren’t available right now. <button type="button" className="underline" onClick={() => void checkStatus()}>Check again</button></p>}
      {status === 'received' && <p role="status" className="rounded-lg bg-zinc-100 p-3 text-sm">Request received. No payment was taken and no spot is reserved. If approved, the studio can contact you at the email you provided.</p>}
      {(status === 'open' || status === 'submitting') && (
        <form onSubmit={submit} className="space-y-3">
          <label className="block text-sm font-medium">Email for your request
            <input type="email" required maxLength={254} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-300 p-2.5" />
          </label>
          <label className="block text-sm font-medium">Anything you want the studio to know? (optional)
            <textarea maxLength={240} rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-300 p-2.5" />
          </label>
          <div hidden><label>Leave blank<input name="contact_website" tabIndex={-1} autoComplete="off" /></label></div>
          <label className="flex items-start gap-2 text-sm text-zinc-700">
            <input type="checkbox" required checked={consented} onChange={(e) => setConsented(e.target.checked)} className="mt-1" />
            Send my current charm design, email and note privately to the studio for this request. No original image file, address or payment details are sent.
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={status === 'submitting'} className="min-h-11 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white disabled:opacity-60">
            {status === 'submitting' ? 'Sending request…' : 'Send free request'}
          </button>
        </form>
      )}
    </section>
  );
}
