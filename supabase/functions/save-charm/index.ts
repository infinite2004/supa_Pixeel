// Supabase Edge Function: Validated, Strict-Origin & Rate-Limited Charm Save
// Deploy with: supabase functions deploy save-charm

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const ALLOWED_FINISHES = new Set(['matte-black', 'brushed-alu', 'clear-dev', 'terracotta', 'cobalt']);
const ALLOWED_SILHOUETTES = new Set(['beveled', 'pill', 'chamfered']);
const ALLOWED_MOUNTS = new Set(['top-loop', 'corner-eyelet', 'side-lug']);
const ALLOWED_ACCENTS = new Set(['orange', 'brass', 'silver', 'stealth']);
const ALLOWED_USE_CASES = new Set(['bag-charm', 'desk-pet', 'smart-badge', 'dev-kit']);

function isOriginAllowed(origin: string): boolean {
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  const configured = (Deno.env.get('ALLOWED_ORIGIN') ?? Deno.env.get('APP_ORIGIN') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const local = ['localhost', '127.0.0.1'].includes(parsed.hostname);
  return parsed.origin === origin && configured.includes(origin) &&
    (parsed.protocol === 'https:' || (local && parsed.protocol === 'http:'));
}

function resolveCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };

  if (isOriginAllowed(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function sanitizeEnclosure(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const finish = typeof obj.finish === 'string' && ALLOWED_FINISHES.has(obj.finish) ? obj.finish : 'matte-black';
  const silhouette =
    typeof obj.silhouette === 'string' && ALLOWED_SILHOUETTES.has(obj.silhouette)
      ? obj.silhouette
      : 'beveled';
  const lanyardMount =
    typeof obj.lanyardMount === 'string' && ALLOWED_MOUNTS.has(obj.lanyardMount)
      ? obj.lanyardMount
      : 'top-loop';
  const buttonAccent =
    typeof obj.buttonAccent === 'string' && ALLOWED_ACCENTS.has(obj.buttonAccent)
      ? obj.buttonAccent
      : 'orange';
  const showScrews = typeof obj.showScrews === 'boolean' ? obj.showScrews : true;
  const engraving = typeof obj.engraving === 'string' ? obj.engraving.trim().slice(0, 14) : '';

  return { finish, silhouette, lanyardMount, buttonAccent, showScrews, engraving };
}

function hasPngMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_MAGIC.length) return false;
  return PNG_MAGIC.every((b, idx) => bytes[idx] === b);
}

Deno.serve(async (req) => {
  const corsHeaders = resolveCorsHeaders(req);

  if (!isOriginAllowed(req.headers.get('Origin') ?? '')) {
    return Response.json({ error: 'Origin not allowed' }, { status: 403, headers: corsHeaders });
  }
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return Response.json({ error: 'Missing Authorization header' }, { status: 401, headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return Response.json({ error: 'Server configuration incomplete' }, { status: 500, headers: corsHeaders });
    }

    // Verify caller JWT using anon client + bearer token
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();

    if (authErr || !user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Sliding-window rate limit: max 10 saves per 60 seconds per user
    const { data: allowed, error: rlErr } = await adminClient.rpc(
      'check_and_increment_rate_limit',
      {
        p_actor: `user:${user.id}`,
        p_endpoint: 'save-charm',
        p_max_requests: 10,
        p_window_seconds: 60,
      }
    );

    if (rlErr) return Response.json({ error: 'Cloud save unavailable' }, { status: 503, headers: corsHeaders });
    if (allowed !== true) {
      return Response.json(
        { error: 'Rate limit exceeded. Wait a minute before saving again.' },
        { status: 429, headers: corsHeaders }
      );
    }

    const contentLength = Number(req.headers.get('content-length') ?? '0');
    if (Number.isFinite(contentLength) && contentLength > 3_500_000) {
      return Response.json({ error: 'Payload too large' }, { status: 413, headers: corsHeaders });
    }

    if (!/^application\/json(?:;|$)/i.test(req.headers.get('content-type') ?? '')) {
      return Response.json({ error: 'Expected JSON' }, { status: 415, headers: corsHeaders });
    }
    const reader = req.body?.getReader();
    if (!reader) return Response.json({ error: 'Missing payload' }, { status: 400, headers: corsHeaders });
    let total = 0;
    const decoder = new TextDecoder();
    const chunks: string[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 3_500_000) {
        await reader.cancel();
        return Response.json({ error: 'Payload too large' }, { status: 413, headers: corsHeaders });
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    let body;
    try { body = JSON.parse(chunks.join('') + decoder.decode()); }
    catch { return Response.json({ error: 'Malformed JSON' }, { status: 400, headers: corsHeaders }); }
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        typeof body.label !== 'string' || typeof body.bitmap_rle !== 'string' ||
        typeof body.preview_base64 !== 'string' || typeof body.inverted !== 'boolean' ||
        typeof body.is_public !== 'boolean' ||
        !['bounce','drift'].includes(body.animation) || !['threshold','dither'].includes(body.conversion_mode) ||
        !Number.isInteger(body.threshold) || body.threshold < 32 || body.threshold > 224 ||
        !ALLOWED_USE_CASES.has(body.use_case)) {
      return Response.json({ error: 'Invalid charm payload' }, { status: 400, headers: corsHeaders });
    }
    const caption = typeof body.caption === 'string' ? body.caption.trim() || null : null;
    if ((body.caption != null && typeof body.caption !== 'string') ||
        (caption && (!body.is_public || Array.from(caption).length > 280 ||
          /[\x00-\x09\x0B-\x1F\x7F]/.test(caption)))) {
      return Response.json({ error: 'Invalid public caption' }, { status: 400, headers: corsHeaders });
    }

    const label = String(body.label ?? '').trim().slice(0, 28);
    const animation = body.animation === 'bounce' ? 'bounce' : 'drift';
    const conversionMode = body.conversion_mode === 'threshold' ? 'threshold' : 'dither';
    const rawThreshold = Number(body.threshold ?? 128);
    const threshold = Number.isFinite(rawThreshold)
      ? Math.max(32, Math.min(224, Math.round(rawThreshold)))
      : 128;
    const inverted = Boolean(body.inverted);
    const isPublic = Boolean(body.is_public);
    const useCase =
      typeof body.use_case === 'string' && ALLOWED_USE_CASES.has(body.use_case)
        ? body.use_case
        : 'bag-charm';
    const bitmapRle = String(body.bitmap_rle ?? '');
    const previewBase64 = String(body.preview_base64 ?? '');
    const enclosureSpec = sanitizeEnclosure(body.enclosure_spec);

    if (
      !label ||
      !/^[A-Za-z0-9._~%-]{4,2048}$/.test(bitmapRle) ||
      !previewBase64.startsWith('data:image/png;base64,') ||
      previewBase64.length > 3_000_000
    ) {
      return Response.json({ error: 'Invalid charm payload' }, { status: 400, headers: corsHeaders });
    }

    // Decode & validate PNG magic bytes + 2MB max size
    const rawB64 = previewBase64.slice('data:image/png;base64,'.length);
    let binaryStr;
    try { binaryStr = atob(rawB64); }
    catch { return Response.json({ error: 'Invalid preview encoding' }, { status: 400, headers: corsHeaders }); }
    if (binaryStr.length > 2 * 1024 * 1024) {
      return Response.json({ error: 'Oversized PNG payload' }, { status: 413, headers: corsHeaders });
    }
    const pngBytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      pngBytes[i] = binaryStr.charCodeAt(i);
    }

    if (!hasPngMagicBytes(pngBytes)) {
      return Response.json({ error: 'Invalid PNG signature' }, { status: 415, headers: corsHeaders });
    }

    const charmId = crypto.randomUUID();
    const storagePath = `${user.id}/${charmId}.png`;

    const { error: uploadErr } = await adminClient.storage
      .from('charm-previews')
      .upload(storagePath, pngBytes, { contentType: 'image/png', upsert: false });

    if (uploadErr) {
      return Response.json({ error: 'Storage upload failed' }, { status: 500, headers: corsHeaders });
    }

    const { data: inserted, error: insertErr } = await adminClient
      .from('charms')
      .insert({
        id: charmId,
        user_id: user.id,
        label,
        caption,
        animation,
        conversion_mode: conversionMode,
        threshold,
        inverted,
        bitmap_rle: bitmapRle,
        enclosure_spec: enclosureSpec,
        use_case: useCase,
        preview_image_path: storagePath,
        is_public: isPublic,
      })
      .select()
      .single();

    if (insertErr || !inserted) {
      // The database may already have committed when a response is lost.
      // Never remove a potentially referenced preview on an ambiguous result.
      if (insertErr?.code === 'P0001' && insertErr.message.includes('Quota exceeded')) {
        await adminClient.storage.from('charm-previews').remove([storagePath]);
        return Response.json({ error: 'Vault capacity reached' }, { status: 409, headers: corsHeaders });
      }
      return Response.json({ error: 'Cloud save could not be confirmed' }, { status: 503, headers: corsHeaders });
    }

    return Response.json({ charm: inserted }, { status: 201, headers: corsHeaders });
  } catch {
    return Response.json({ error: 'Cloud save could not be confirmed' }, { status: 503, headers: corsHeaders });
  }
});
