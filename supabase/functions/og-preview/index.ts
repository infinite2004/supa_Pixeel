// Supabase Edge Function: Dynamic OpenGraph Social Preview Card for ?c=<slug>
// Deploy with: supabase functions deploy og-preview --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SLUG_RE = /^[a-f0-9]{10}$/;

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const slug = url.searchParams.get('c') ?? '';
  const rawOrigin = Deno.env.get('APP_ORIGIN') ?? '';
  let appOrigin = 'https://supapixel.studio';
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      appOrigin = parsed.origin;
    }
  } catch {
    // Use safe default origin when APP_ORIGIN is unset
  }

  if (!SLUG_RE.test(slug)) {
    return Response.redirect(appOrigin, 302);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceRoleKey) {
    return Response.redirect(appOrigin, 302);
  }
  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  const { data: charm } = await adminClient
    .from('charms')
    .select('label, animation, preview_image_path')
    .eq('slug', slug)
    .eq('is_public', true)
    .maybeSingle();

  if (!charm) {
    return Response.redirect(appOrigin, 302);
  }

  let ogImage = '';
  if (charm.preview_image_path) {
    const { data: signed } = await adminClient.storage
      .from('charm-previews')
      .createSignedUrl(charm.preview_image_path, 86400);
    ogImage = signed?.signedUrl ?? '';
  }

  const safeTitle = escapeHtml(`${charm.label} — Supa Pixel`);
  const safeDesc = escapeHtml(
    `128x64 3D OLED keychain charm (${charm.animation === 'drift' ? 'Drift & Sparkle' : 'Bounce & Wave'}).`
  );
  const targetUrl = `${appOrigin}/?c=${encodeURIComponent(slug)}`;
  const safeTarget = escapeHtml(targetUrl);
  const safeImage = escapeHtml(ogImage);

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:url" content="${safeTarget}" />
  ${safeImage ? `<meta property="og:image" content="${safeImage}" />` : ''}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  ${safeImage ? `<meta name="twitter:image" content="${safeImage}" />` : ''}
  <meta http-equiv="refresh" content="0;url=${safeTarget}" />
</head>
<body>
  <p>Opening <a href="${safeTarget}">${safeTitle}</a>...</p>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=300',
    },
  });
});
