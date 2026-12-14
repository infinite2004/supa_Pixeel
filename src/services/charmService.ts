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
  caption: string | null;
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

function restoreCloudEnclosure(row: Pick<CloudCharmRow, 'bitmap_rle' | 'enclosure_spec'>): EnclosureDesign {
  const decoded = decodeCharmPayload(row.bitmap_rle)?.enclosure;
  return sanitizeEnclosureDesign(decoded?.finish === 'frosted-clear' ? decoded : row.enclosure_spec ?? decoded);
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
  caption?: string;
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
  // The deployed save API accepts the original finish enum. Keep the exact
  // Frosted Clear variant in the versioned artwork payload and send compatible
  // metadata for the old server; readers below restore the specific finish.
  const serverEnclosure = cleanEnclosure.finish === 'frosted-clear'
    ? { ...cleanEnclosure, finish: 'brushed-alu' as const }
    : cleanEnclosure;
  const cleanUseCase = sanitizeUseCase(params.useCase);
  const isPublic = params.isPublic === true; // Private by default unless explicitly published
  const caption = params.caption?.trim() || null;
  if (caption && (!isPublic || Array.from(caption).length > 280 || /[\x00-\x09\x0B-\x1F\x7F]/.test(caption))) {
    throw new Error('A caption is only for a public post and can contain up to 280 plain-text characters.');
  }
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

  // Exactly one write path. A network failure may occur after the server commits.
  const uncertain = 'Cloud save could not be confirmed. Check your Cloud Vault before saving again.';
  let result;
  try {
    result = await supabase.functions.invoke<{ charm?: CloudCharmRow }>('save-charm', {
      body: {
        label: sanitizedLabel,
        animation: params.animation,
        conversion_mode: params.conversionMode,
        threshold: Math.max(32, Math.min(224, Math.round(params.threshold))),
        inverted: params.inverted,
        bitmap_rle: bitmapRle,
        enclosure_spec: serverEnclosure,
        use_case: cleanUseCase,
        preview_base64: dataUrl,
        is_public: isPublic,
        caption,
      },
    });
  } catch {
    throw new Error(uncertain);
  }
  if (result.error) {
    const status = (result.error as { context?: { status?: number } }).context?.status;
    if (status === 429) throw new Error('Save rate limit reached. Wait a minute before saving again.');
    if (status === 401 || status === 403) throw new Error('Cloud save is not authorized. Check your sign-in.');
    if (status === 400 || status === 413 || status === 415) throw new Error('The server rejected this charm or its preview.');
    if (status === 409) throw new Error('Cloud vault limit reached (50 saved charms max).');
    if (status === 404) throw new Error('Cloud save is unavailable. Your charm was not saved to the cloud.');
    throw new Error(uncertain);
  }
  const row = result.data?.charm;
  if (!row || typeof row.id !== 'string' || !SLUG_REGEX.test(row.slug)
      || row.bitmap_rle !== bitmapRle || row.use_case !== cleanUseCase
      || (row.caption ?? null) !== caption || row.is_public !== isPublic || !row.enclosure_spec || !Number.isFinite(Date.parse(row.created_at))) {
    throw new Error(uncertain);
  }
  // The response already acknowledges the write. Preview signing is secondary;
  // never turn a completed save into a failed save because signing failed.
  return {
    id: row.id, slug: row.slug, label: row.label, caption: row.caption ?? undefined, animation: row.animation,
    enclosure: cleanEnclosure, useCase: cleanUseCase,
    createdAt: Date.parse(row.created_at), hashData: row.bitmap_rle, previewDataUrl: dataUrl,
    isPublic: row.is_public, previewStoragePath: row.preview_image_path,
    remixCount: row.remix_count ?? 0, source: 'cloud',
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
    return {
      id: row.id,
      slug: row.slug,
      label: row.label,
      caption: row.caption ?? undefined,
      animation: row.animation,
      enclosure: restoreCloudEnclosure(row),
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
    data: { user }, error: authError,
  } = await supabase.auth.getUser();
  if (authError && authError.name !== 'AuthSessionMissingError') throw new Error('Could not verify cloud sign-in.');
  if (!user) return [];

  const { data, error } = await supabase
    .from('charms')
    .select(
      'id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, enclosure_spec, use_case, preview_image_path, is_public, remix_count, created_at, caption'
    )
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
    .select(
      'id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, enclosure_spec, use_case, preview_image_path, is_public, remix_count, created_at, caption'
    )
    .eq('is_public', true)
    .order('created_at', { ascending: false })
    .limit(12)
    .returns<CloudCharmRow[]>();


  if (error || !data) {
    throw new Error('Could not load the Community Gallery.');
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
    .select(
      'id, slug, label, animation, conversion_mode, threshold, inverted, bitmap_rle, enclosure_spec, use_case, preview_image_path, is_public, remix_count, created_at, caption'
    )
    .eq('slug', slug)
    .eq('is_public', true)
    .maybeSingle<CloudCharmRow>();


  if (error) throw new Error('Could not load this shared charm.');
  if (!data) return null;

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
    caption: data.caption ?? undefined,
    animation: data.animation,
    enclosure: restoreCloudEnclosure(data),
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
