import { supabase } from '../lib/supabase';
import {
  AnimationMode,
  ConversionMode,
  EnclosureDesign,
  SavedCharm,
  UseCaseId,
} from '../types/charm';
import { DEFAULT_ENCLOSURE_DESIGN, sanitizeEnclosureDesign } from '../utils/enclosurePresets';
import {
  dataUrlToPngBlob,
  decodeCharmPayload,
  encodeCharmPayload,
  renderShareablePng,
} from '../utils/oledProcessor';

const BUCKET_NAME = 'charm-previews';
const SLUG_REGEX = /^[a-f0-9]{10}$/;
const VALID_USE_CASES: UseCaseId[] = ['bag-charm', 'desk-pet', 'smart-badge', 'dev-kit'];

function sanitizeUseCase(raw?: string | null): UseCaseId {
  return raw && VALID_USE_CASES.includes(raw as UseCaseId) ? (raw as UseCaseId) : 'bag-charm';
}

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
  use_case?: string | null;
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
  useCase?: UseCaseId;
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
    throw new Error('Sign in to save charms to your cloud vault.');
  }

  const sanitizedLabel = params.label.trim().slice(0, 28) || 'Supa Pixel';
  const cleanEnclosure = sanitizeEnclosureDesign(params.enclosure ?? DEFAULT_ENCLOSURE_DESIGN);
  const cleanUseCase = sanitizeUseCase(params.useCase);
  const isPublic = params.isPublic === true; // Private by default unless explicitly published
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
        use_case: cleanUseCase,
        preview_base64: dataUrl,
        is_public: isPublic,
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
        useCase: sanitizeUseCase(row.use_case),
        createdAt: new Date(row.created_at).getTime(),
        hashData: row.bitmap_rle,
        previewDataUrl: signedPreview,
        isPublic: row.is_public,
        previewStoragePath: row.preview_image_path,
        remixCount: row.remix_count ?? 0,
        source: 'cloud',
      };
    }

    const status = (edgeErr as { context?: { status?: number } } | null)?.context?.status;
    if (status === 429) {
      throw new Error('Save rate limit reached. Wait a minute before saving again.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('rate limit')) {
      throw err;
    }
    // Edge Function not deployed yet — fall back seamlessly to direct RLS Storage + PostgREST
  }

  const pngBlob = dataUrlToPngBlob(dataUrl);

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

  let { data, error: dbError } = await supabase
    .from('charms')
    .insert({
      id: charmId,
      label: sanitizedLabel,
      animation: params.animation,
      conversion_mode: params.conversionMode,
      threshold: Math.max(32, Math.min(224, Math.round(params.threshold))),
      inverted: params.inverted,
      bitmap_rle: bitmapRle,
      enclosure_spec: cleanEnclosure,
      use_case: cleanUseCase,
      preview_image_path: storagePath,
      is_public: isPublic,
    })
    .select()
    .single<CloudCharmRow>();

  // Graceful fallback if migration 005/004 columns aren't applied yet
  if (dbError) {
    const retry = await supabase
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
        is_public: isPublic,
      })
      .select()
      .single<CloudCharmRow>();
    data = retry.data;
    dbError = retry.error;
  }

  if (dbError || !data) {
    await supabase.storage.from(BUCKET_NAME).remove([storagePath]);
    throw new Error(
      dbError?.message?.includes('Quota exceeded')
        ? 'Cloud vault limit reached (50 saved charms max).'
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
    useCase: sanitizeUseCase(data.use_case ?? cleanUseCase),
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
      useCase: sanitizeUseCase(row.use_case),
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

  let { data, error } = await supabase
    .from('charms')
    .select(
      'id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, enclosure_spec, use_case, preview_image_path, is_public, remix_count, created_at'
    )
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(24)
    .returns<CloudCharmRow[]>();

  if (error) {
    const legacy = await supabase
      .from('charms')
      .select(
        'id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, preview_image_path, is_public, created_at'
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(24)
      .returns<CloudCharmRow[]>();
    data = legacy.data;
    error = legacy.error;
  }

  if (error || !data) {
    throw new Error('Could not load saved charms from cloud.');
  }

  return attachSignedUrls(data, 'cloud');
}

export async function listPublicCommunityCharms(): Promise<SavedCharm[]> {
  if (!supabase) return [];

  let { data, error } = await supabase
    .from('charms')
    .select(
      'id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, enclosure_spec, use_case, preview_image_path, is_public, remix_count, created_at'
    )
    .eq('is_public', true)
    .order('created_at', { ascending: false })
    .limit(12)
    .returns<CloudCharmRow[]>();

  if (error) {
    const legacy = await supabase
      .from('charms')
      .select(
        'id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, preview_image_path, is_public, created_at'
      )
      .eq('is_public', true)
      .order('created_at', { ascending: false })
      .limit(12)
      .returns<CloudCharmRow[]>();
    data = legacy.data;
    error = legacy.error;
  }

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

  let { data, error } = await supabase
    .from('charms')
    .select(
      'id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, enclosure_spec, use_case, preview_image_path, is_public, remix_count, created_at'
    )
    .eq('slug', slug)
    .eq('is_public', true)
    .maybeSingle<CloudCharmRow>();

  if (error) {
    const legacy = await supabase
      .from('charms')
      .select(
        'id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, preview_image_path, is_public, created_at'
      )
      .eq('slug', slug)
      .eq('is_public', true)
      .maybeSingle<CloudCharmRow>();
    data = legacy.data;
    error = legacy.error;
  }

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
    useCase: sanitizeUseCase(data.use_case),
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
    throw new Error('Could not delete charm from cloud vault.');
  }

  if (previewStoragePath) {
    await supabase.storage.from(BUCKET_NAME).remove([previewStoragePath]);
  }
}
