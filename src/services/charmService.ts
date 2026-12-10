import { supabase } from '../lib/supabase';
import { AnimationMode, ConversionMode, EnclosureDesign, SavedCharm } from '../types/charm';
import { DEFAULT_ENCLOSURE_DESIGN, sanitizeEnclosureDesign } from '../utils/enclosurePresets';
import { decodeCharmPayload, encodeCharmPayload, renderShareablePng } from '../utils/oledProcessor';

const BUCKET_NAME = 'charm-previews';
const SLUG_REGEX = /^[a-f0-9]{10}$/;

interface CloudCharmRow {
  id: string;
  slug: string;
  label: string;
  animation: AnimationMode;
  conversion_mode: ConversionMode;
  threshold: number;
  inverted: boolean;
  bitmap_rle: string;
  enclosure_spec?: Partial<EnclosureDesign> | null;
  preview_image_path: string | null;
  is_public: boolean;
  remix_count?: number;
  created_at: string;
}

export async function saveCharmToSupabase(params: {
  buffer: Uint8Array;
  animation: AnimationMode;
  label: string;
  conversionMode: ConversionMode;
  threshold: number;
  inverted: boolean;
  enclosure?: EnclosureDesign;
  isPublic?: boolean;
}): Promise<SavedCharm> {
  if (!supabase) {
    throw new Error('Supabase is not configured yet.');
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Sign in to save charms to your cloud library.');
  }

  const sanitizedLabel = params.label.trim().slice(0, 28) || 'Pixel Charm';
  const cleanEnclosure = sanitizeEnclosureDesign(params.enclosure ?? DEFAULT_ENCLOSURE_DESIGN);
  const bitmapRle = encodeCharmPayload(
    params.buffer,
    params.animation,
    sanitizedLabel,
    cleanEnclosure
  );

  if (bitmapRle.length < 4 || bitmapRle.length > 2048) {
    throw new Error('Encoded OLED bitmap size is invalid.');
  }

  const dataUrl = renderShareablePng(
    params.buffer,
    params.animation,
    sanitizedLabel,
    cleanEnclosure
  );

  // Prefer the rate-limited & PNG-signature-verified Edge Function when deployed
  try {
    const { data: edgeData, error: edgeErr } = await supabase.functions.invoke<{
      charm?: CloudCharmRow;
    }>('save-charm', {
      body: {
        label: sanitizedLabel,
        animation: params.animation,
        conversion_mode: params.conversionMode,
        threshold: Math.max(32, Math.min(224, Math.round(params.threshold))),
        inverted: params.inverted,
        bitmap_rle: bitmapRle,
        enclosure_spec: cleanEnclosure,
        preview_base64: dataUrl,
        is_public: Boolean(params.isPublic),
      },
    });

    if (!edgeErr && edgeData?.charm) {
      const row = edgeData.charm;
      let signedPreview = dataUrl;
      if (row.preview_image_path) {
        const { data: signed } = await supabase.storage
          .from(BUCKET_NAME)
          .createSignedUrl(row.preview_image_path, 3600);
        if (signed?.signedUrl) signedPreview = signed.signedUrl;
      }
      return {
        id: row.id,
        slug: row.slug,
        label: row.label,
        animation: row.animation,
        enclosure: cleanEnclosure,
        createdAt: new Date(row.created_at).getTime(),
        hashData: row.bitmap_rle,
        previewDataUrl: signedPreview,
        isPublic: row.is_public,
        previewStoragePath: row.preview_image_path,
        remixCount: row.remix_count ?? 0,
        source: 'cloud',
      };
    }
  } catch {
    // Edge Function not deployed yet — fall back seamlessly to direct RLS Storage + PostgREST
  }

  const res = await fetch(dataUrl);
  const pngBlob = await res.blob();

  if (pngBlob.type !== 'image/png' || pngBlob.size > 2 * 1024 * 1024) {
    throw new Error('Preview PNG failed validation.');
  }

  const charmId = crypto.randomUUID();
  const storagePath = `${user.id}/${charmId}.png`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(storagePath, pngBlob, {
      contentType: 'image/png',
      upsert: false,
    });

  if (uploadError) {
    throw new Error('Could not upload PNG preview to cloud storage.');
  }

  const { data, error: dbError } = await supabase
    .from('charms')
    .insert({
      id: charmId,
      label: sanitizedLabel,
      animation: params.animation,
      conversion_mode: params.conversionMode,
      threshold: Math.max(32, Math.min(224, Math.round(params.threshold))),
      inverted: params.inverted,
      bitmap_rle: bitmapRle,
      preview_image_path: storagePath,
      is_public: Boolean(params.isPublic),
    })
    .select()
    .single<CloudCharmRow>();

  if (dbError || !data) {
    await supabase.storage.from(BUCKET_NAME).remove([storagePath]);
    throw new Error(
      dbError?.message?.includes('Quota exceeded')
        ? 'Cloud library limit reached (50 saved charms max).'
        : 'Could not save charm record to database.'
    );
  }

  const { data: signed } = await supabase.storage
    .from(BUCKET_NAME)
    .createSignedUrl(storagePath, 3600);

  return {
    id: data.id,
    slug: data.slug,
    label: data.label,
    animation: data.animation,
    enclosure: cleanEnclosure,
    createdAt: new Date(data.created_at).getTime(),
    hashData: data.bitmap_rle,
    previewDataUrl: signed?.signedUrl || dataUrl,
    isPublic: data.is_public,
    previewStoragePath: data.preview_image_path,
    remixCount: data.remix_count ?? 0,
    source: 'cloud',
  };
}

async function attachSignedUrls(
  rows: CloudCharmRow[],
  source: 'cloud' | 'community'
): Promise<SavedCharm[]> {
  if (!supabase) return [];

  const paths = rows
    .map((row) => row.preview_image_path)
    .filter((p): p is string => Boolean(p));

  const signedUrlMap = new Map<string, string>();
  if (paths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from(BUCKET_NAME)
      .createSignedUrls(paths, 3600);

    signedList?.forEach((item) => {
      if (item.path && item.signedUrl) {
        signedUrlMap.set(item.path, item.signedUrl);
      }
    });
  }

  return rows.map((row) => {
    const decodedEnc = decodeCharmPayload(row.bitmap_rle)?.enclosure;
    return {
      id: row.id,
      slug: row.slug,
      label: row.label,
      animation: row.animation,
      enclosure: sanitizeEnclosureDesign(row.enclosure_spec ?? decodedEnc),
      createdAt: new Date(row.created_at).getTime(),
      hashData: row.bitmap_rle,
      previewDataUrl:
        (row.preview_image_path && signedUrlMap.get(row.preview_image_path)) || '',
      isPublic: row.is_public,
      previewStoragePath: row.preview_image_path,
      remixCount: row.remix_count ?? 0,
      source,
    };
  });
}

export async function listUserCloudCharms(): Promise<SavedCharm[]> {
  if (!supabase) return [];

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('charms')
    .select('id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, preview_image_path, is_public, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(24)
    .returns<CloudCharmRow[]>();

  if (error || !data) {
    throw new Error('Could not load saved charms from cloud.');
  }

  return attachSignedUrls(data, 'cloud');
}

export async function listPublicCommunityCharms(): Promise<SavedCharm[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('charms')
    .select('id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, preview_image_path, is_public, created_at')
    .eq('is_public', true)
    .order('created_at', { ascending: false })
    .limit(12)
    .returns<CloudCharmRow[]>();

  if (error || !data) {
    return [];
  }

  return attachSignedUrls(data, 'community');
}

export async function recordCharmRemix(slug: string): Promise<void> {
  if (!supabase || !SLUG_REGEX.test(slug)) return;
  await supabase.rpc('increment_charm_remix', { p_slug: slug });
}

export async function fetchPublicCharmBySlug(slug: string): Promise<SavedCharm | null> {
  if (!supabase || !SLUG_REGEX.test(slug)) return null;

  const { data, error } = await supabase
    .from('charms')
    .select('id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, preview_image_path, is_public, created_at')
    .eq('slug', slug)
    .eq('is_public', true)
    .maybeSingle<CloudCharmRow>();

  if (error || !data) return null;

  let previewUrl = '';
  if (data.preview_image_path) {
    const { data: signed } = await supabase.storage
      .from(BUCKET_NAME)
      .createSignedUrl(data.preview_image_path, 3600);
    previewUrl = signed?.signedUrl ?? '';
  }

  return {
    id: data.id,
    slug: data.slug,
    label: data.label,
    animation: data.animation,
    enclosure: sanitizeEnclosureDesign(
      data.enclosure_spec ?? decodeCharmPayload(data.bitmap_rle)?.enclosure
    ),
    createdAt: new Date(data.created_at).getTime(),
    hashData: data.bitmap_rle,
    previewDataUrl: previewUrl,
    isPublic: data.is_public,
    previewStoragePath: data.preview_image_path,
    remixCount: data.remix_count ?? 0,
    source: 'community',
  };
}

export async function toggleCharmVisibility(
  charmId: string,
  nextPublic: boolean
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('charms')
    .update({ is_public: nextPublic })
    .eq('id', charmId);

  if (error) {
    throw new Error('Could not update charm sharing visibility.');
  }
}

export async function deleteCloudCharm(
  charmId: string,
  previewStoragePath?: string | null
): Promise<void> {
  if (!supabase) return;

  const { error } = await supabase.from('charms').delete().eq('id', charmId);
  if (error) {
    throw new Error('Could not delete charm from cloud library.');
  }

  if (previewStoragePath) {
    await supabase.storage.from(BUCKET_NAME).remove([previewStoragePath]);
  }
}
