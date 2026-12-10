// Supabase Edge Function: Validated & Rate-Limited Charm Save
// Deploy with: supabase functions deploy save-charm

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function hasPngMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_MAGIC.length) return false;
  return PNG_MAGIC.every((b, idx) => bytes[idx] === b);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return Response.json({ error: 'Missing Authorization header' }, { status: 401, headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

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

    if (rlErr || !allowed) {
      return Response.json(
        { error: 'Rate limit exceeded. Wait a minute before saving again.' },
        { status: 429, headers: corsHeaders }
      );
    }

    const body = await req.json();
    const label = String(body.label ?? '').trim().slice(0, 28);
    const animation = body.animation === 'bounce' ? 'bounce' : 'drift';
    const conversionMode = body.conversion_mode === 'threshold' ? 'threshold' : 'dither';
    const threshold = Math.max(32, Math.min(224, Math.round(Number(body.threshold ?? 128))));
    const inverted = Boolean(body.inverted);
    const isPublic = Boolean(body.is_public);
    const bitmapRle = String(body.bitmap_rle ?? '');
    const previewBase64 = String(body.preview_base64 ?? '');
    const enclosureSpec =
      body.enclosure_spec && typeof body.enclosure_spec === 'object' ? body.enclosure_spec : {};

    if (!label || bitmapRle.length < 4 || bitmapRle.length > 2048) {
      return Response.json({ error: 'Invalid charm payload' }, { status: 400, headers: corsHeaders });
    }

    // Decode & validate PNG magic bytes + 2MB max size
    const rawB64 = previewBase64.replace(/^data:image\/png;base64,/, '');
    const binaryStr = atob(rawB64);
    const pngBytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      pngBytes[i] = binaryStr.charCodeAt(i);
    }

    if (pngBytes.length > 2 * 1024 * 1024 || !hasPngMagicBytes(pngBytes)) {
      return Response.json({ error: 'Invalid PNG signature or oversized file' }, { status: 415, headers: corsHeaders });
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
        animation,
        conversion_mode: conversionMode,
        threshold,
        inverted,
        bitmap_rle: bitmapRle,
        enclosure_spec: enclosureSpec,
        preview_image_path: storagePath,
        is_public: isPublic,
      })
      .select()
      .single();

    if (insertErr || !inserted) {
      await adminClient.storage.from('charm-previews').remove([storagePath]);
      return Response.json({ error: insertErr?.message ?? 'Database insert failed' }, { status: 400, headers: corsHeaders });
    }

    return Response.json({ charm: inserted }, { status: 201, headers: corsHeaders });
  } catch {
    return Response.json({ error: 'Malformed request' }, { status: 400, headers: corsHeaders });
  }
});
