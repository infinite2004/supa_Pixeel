import { applyPixelOverrides, newPixelOverrides, recordPixelChanges } from './utils/monochromeEdits';
import { formatTraceSketch, traceSketchFileName } from './services/traceFirmware';
import { FirstBatchRequest } from './components/FirstBatchRequest';
import { EditionArchive } from './components/EditionArchive';
import { TRACE_APPEARANCE } from './components/ShellEditions';
import { prepareSvgArtwork } from './utils/svgArtwork';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BatteryCharging,
  BookOpen,
  Check,
  CircuitBoard,
  Cloud,
  Copy,
  Cpu,
  Download,
  Globe,
  Hand,
  ImagePlus,
  Layers,
  Lock,
  LogOut,
  RotateCcw,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { CloudAuthModal } from './components/CloudAuthModal';
import { DeliveryCheckoutPanel } from './components/DeliveryCheckoutPanel';
import { EnclosureDesignerPanel } from './components/EnclosureDesignerPanel';
import { HardwareSyncModal } from './components/HardwareSyncModal';
import { Keychain3DStage } from './components/Keychain3DStage';
import { KeychainHardwareModel } from './components/KeychainHardwareModel';
import { OledKeychainStage } from './components/OledKeychainStage';
import { PixelTouchUpPad } from './components/PixelTouchUpPad';
import { PreviewExportModal } from './components/PreviewExportModal';
import { StudioGuideModal } from './components/StudioGuideModal';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  deleteCloudCharm,
  fetchPublicCharmBySlug,
  listPublicCommunityCharms,
  listUserCloudCharms,
  recordCharmRemix,
  saveCharmToSupabase,
  toggleCharmVisibility,
} from './services/charmService';
import {
  clearLocalOrders,
  FIRST_BATCH_PIECES,
  UNIT_PRICE_CENTS,
  fetchUserCloudOrders,
  formatUsd,
} from './services/orderService';
import {
  AnimationMode,
  ConfirmedOrder,
  ConversionMode,
  EnclosureDesign,
  FitMode,
  ProcessingOptions,
  SavedCharm,
  StageMode,
  StarterCharm,
  StudioPage,
  UseCaseId,
} from './types/charm';
import {
  DEFAULT_ENCLOSURE_DESIGN,
  ENCLOSURE_FINISHES,
  SILHOUETTE_META,
} from './utils/enclosurePresets';
import {
  decodeCharmPayload,
  encodeCharmPayload,
  imageToOledBuffer,
  OLED_HEIGHT,
  OLED_WIDTH,
  renderShareablePng,
} from './utils/oledProcessor';
import {
  BadgeStampStyle,
  estimateOledPowerStats,
  renderPixelBadgeCanvas,
} from './utils/pixelTextStamp';
import { renderStarterCharmCanvas, STARTER_CHARMS } from './utils/starterCharms';
import { playSwitchClick, playWakeChirp } from './utils/tactileAudio';
import { USE_CASE_BLUEPRINTS, USE_CASE_LIST } from './utils/useCaseBlueprints';

const STORAGE_KEY = 'pixel-charm-studio-saved-v1';
const LIVE_ORDERS = import.meta.env.VITE_ENABLE_LIVE_ORDERS === 'true' && isSupabaseConfigured;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_EDGE = 4096;
const MAX_IMAGE_PIXELS = 12_000_000;

function supportedRaster(bytes: Uint8Array) {
  const at = (n: number, signature: number[]) => signature.every((value, index) => bytes[n + index] === value);
  if (at(0, [137,80,78,71,13,10,26,10])) return 'image/png';
  if (at(0, [255,216,255])) return 'image/jpeg';
  if (at(0, [82,73,70,70]) && at(8, [87,69,66,80])) return 'image/webp';
  return null;
}
function rasterDimensions(bytes: Uint8Array, mime: string) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === 'image/png' && bytes.length >= 24) return [d.getUint32(16), d.getUint32(20)];
  if (mime === 'image/jpeg') {
    let i = 2;
    while (i + 3 < bytes.length && bytes[i] === 255) {
      while (bytes[i] === 255) i++;
      const marker = bytes[i++];
      if (i + 2 > bytes.length || marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const length = d.getUint16(i);
      if (length < 2 || i + length > bytes.length) break;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 7) {
        return [d.getUint16(i + 5), d.getUint16(i + 3)];
      }
      i += length;
    }
  }
  if (mime === 'image/webp' && bytes.length >= 30) {
    const chunk = String.fromCharCode(...bytes.subarray(12,16));
    const u24 = (i: number) => bytes[i] + bytes[i + 1] * 256 + bytes[i + 2] * 65536;
    if (chunk === 'VP8X') return [u24(24) + 1, u24(27) + 1];
    if (chunk === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) return [d.getUint16(26,true) & 0x3fff, d.getUint16(28,true) & 0x3fff];
    if (chunk === 'VP8L' && bytes[20] === 0x2f) {
      const bits = d.getUint32(21,true);
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
    }
  }
  return null;
}

const allowedDimensions = (width: number, height: number) =>
  width > 0 && height > 0 && width <= MAX_IMAGE_EDGE && height <= MAX_IMAGE_EDGE &&
  width * height <= MAX_IMAGE_PIXELS;


const STUDIO_PAGES: Array<{
  id: Exclude<StudioPage, 'gallery'>;
  stepNum: number;
  label: string;
  heading: string;
  subheading: string;
}> = [
  {
    id: 'character',
    stepNum: 1,
    label: 'Upload artwork',
    heading: 'Bring your artwork',
    subheading: 'Drop a PNG, JPG, WebP, or simple SVG, or pick a built-in charm.',
  },
  {
    id: 'tune',
    stepNum: 2,
    label: 'Adjust artwork',
    heading: 'Tune pixels & touch up details',
    subheading: 'Dial in dithering, framing, contrast, or paint individual 128 × 64 pixels.',
  },
  {
    id: 'stage',
    stepNum: 2,
    label: 'See it on Trace',
    heading: 'See your art on Trace',
    subheading: 'Preview your artwork and add an optional engraving. Shell studies are digital previews only.',
  },
  {
    id: 'save',
    stepNum: 3,
    label: 'Send a request',
    heading: 'Request your handmade Trace',
    subheading: 'Review your design and send a free request. No payment or reservation.',
  },
];

interface StarterThumbProps {
  charm: StarterCharm;
}

const StarterThumb: React.FC<StarterThumbProps> = ({ charm }) => {
  const thumbRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = thumbRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const src = renderStarterCharmCanvas(charm);
    const buf = imageToOledBuffer(src, {
      conversion: charm.defaultConversion,
      threshold: 128,
      fit: 'contain',
      invert: false,
    });

    ctx.fillStyle = '#030508';
    ctx.fillRect(0, 0, OLED_WIDTH, OLED_HEIGHT);
    ctx.fillStyle = '#9FF3FF';
    for (let y = 0; y < OLED_HEIGHT; y++) {
      for (let x = 0; x < OLED_WIDTH; x++) {
        if (buf[y * OLED_WIDTH + x]) {
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }, [charm]);

  return (
    <canvas
      ref={thumbRef}
      width={OLED_WIDTH}
      height={OLED_HEIGHT}
      className="w-16 h-8 rounded border border-zinc-800 bg-[#030508] shrink-0"
    />
  );
};

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sourceMediaRef = useRef<HTMLImageElement | HTMLCanvasElement | null>(null);

  const [currentPage, setCurrentPage] = useState<StudioPage | 'archive'>('archive');
  const screenTitle = useRef<HTMLHeadingElement | null>(null);
  const focusScreen = useRef(false);
  const [stageMode, setStageMode] = useState<StageMode>('bench');

  const [activePresetId, setActivePresetId] = useState<string | null>(STARTER_CHARMS[0].id);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [charmLabel, setCharmLabel] = useState<string>(STARTER_CHARMS[0].name);
  const [animation, setAnimation] = useState<AnimationMode>('drift');
  const [enclosure, setEnclosure] = useState<EnclosureDesign>(() => ({
    ...DEFAULT_ENCLOSURE_DESIGN,
  }));
  const [options, setOptions] = useState<ProcessingOptions>({
    conversion: STARTER_CHARMS[0].defaultConversion,
    threshold: 128,
    fit: 'contain',
    invert: false,
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    contrast: 100,
  });
  const [editorTab, setEditorTab] = useState<'convert' | 'paint'>('convert');

  const [activeUseCase, setActiveUseCase] = useState<UseCaseId>('bag-charm');
  const [guideOpen, setGuideOpen] = useState(false);
  const [sourceInputMode, setSourceInputMode] = useState<'artwork' | 'badge'>('artwork');
  const [badgeHeadline, setBadgeHeadline] = useState(
    USE_CASE_BLUEPRINTS['bag-charm'].badgeTemplate.headline
  );
  const [badgeSubtitle, setBadgeSubtitle] = useState(
    USE_CASE_BLUEPRINTS['bag-charm'].badgeTemplate.subtitle
  );
  const [badgeStyle, setBadgeStyle] = useState<BadgeStampStyle>(
    USE_CASE_BLUEPRINTS['bag-charm'].badgeTemplate.style
  );

  const [buffer, setBuffer] = useState<Uint8Array>(() => new Uint8Array(OLED_WIDTH * OLED_HEIGHT));
  const convertedBitmap = useRef<Uint8Array>(new Uint8Array(OLED_WIDTH * OLED_HEIGHT));
  const drawnPixels = useRef(newPixelOverrides(OLED_WIDTH * OLED_HEIGHT));
  const [editorRevision, setEditorRevision] = useState(0);
  const [submittedDesign, setSubmittedDesign] = useState<Pick<SavedCharm, 'label' | 'animation'> & { buffer: Uint8Array } | null>(null);
  const replaceBitmap = useCallback((next: Uint8Array) => {
    convertedBitmap.current = next;
    drawnPixels.current = newPixelOverrides(next.length);
    setBuffer(next);
    setEditorRevision(old => old + 1);
  }, []);
  const editBitmap = (next: Uint8Array) => {
    recordPixelChanges(convertedBitmap.current, drawnPixels.current, next);
    setBuffer(next);
  };
  const downloadSubmittedSketch = () => {
    if (!submittedDesign) return;
    const source = formatTraceSketch(submittedDesign.buffer, submittedDesign.animation);
    const url = URL.createObjectURL(new Blob([source], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = traceSketchFileName(submittedDesign.label);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  const [isDragging, setIsDragging] = useState(false);
  const uploadGeneration = useRef(0);
  const latestUploadOptions = useRef(options);
  latestUploadOptions.current = options;
  const [openingSharedCharm, setOpeningSharedCharm] = useState(() => new URLSearchParams(window.location.search).has('c') || window.location.hash.startsWith('#charm='));
  const [shareOpenError, setShareOpenError] = useState('');
  const [sharedPostCaption, setSharedPostCaption] = useState('');
  const [galleryDraft, setGalleryDraft] = useState<{
    buffer: Uint8Array;
    animation: SavedCharm['animation'];
    label: string;
    enclosure: NonNullable<SavedCharm['enclosure']>;
    useCase: NonNullable<SavedCharm['useCase']>;
  } | null>(null);
  const [galleryCaption, setGalleryCaption] = useState('');
  const [gallerySubmitting, setGallerySubmitting] = useState(false);
  const galleryPostPending = useRef(false);
  const [galleryPostStatus, setGalleryPostStatus] = useState('');
  const [galleryManualLink, setGalleryManualLink] = useState('');
  const [modalShareStatus, setModalShareStatus] = useState('');
  const savePendingRef = useRef(false);
  useEffect(() => () => { uploadGeneration.current++; }, []);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalPreviewUrl, setModalPreviewUrl] = useState('');
  const [modalShareUrl, setModalShareUrl] = useState('');
  const [hardwareModalOpen, setHardwareModalOpen] = useState(false);

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const galleryIdentity = useRef<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'signin' | 'update_password'>('signin');
  const [cloudCharms, setCloudCharms] = useState<SavedCharm[]>([]);
  const [communityCharms, setCommunityCharms] = useState<SavedCharm[]>([]);
  const [cloudOrders, setCloudOrders] = useState<ConfirmedOrder[]>([]);
  const [saveAsPublic, setSaveAsPublic] = useState(false); // Private by default!
  const [shelfTab, setShelfTab] = useState<'mine' | 'community'>('community');
  const [cloudSaving, setCloudSaving] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [localDataVersion, setLocalDataVersion] = useState(0);
  const [previewBurstUntil, setPreviewBurstUntil] = useState(0);
  const linkCopiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (linkCopiedTimerRef.current !== null) window.clearTimeout(linkCopiedTimerRef.current);
    };
  }, []);

  const [localCharms, setLocalCharms] = useState<SavedCharm[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(localCharms));
    } catch {
      // Ignore quota exceeded gracefully
    }
  }, [localCharms]);

  const navigateToPage = useCallback((page: StudioPage | 'archive', nextStageMode?: StageMode) => {
    if (nextStageMode) {
      setStageMode(nextStageMode);
    }
    focusScreen.current = true;
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    if (!focusScreen.current) return;
    focusScreen.current = false;
    const target = screenTitle.current ?? document.getElementById('main-content');
    target?.focus({ preventScroll: true });
  }, [currentPage]);

  const chooseTrace = () => {
    setSubmittedDesign(null);
    setEnclosure(previous => ({ ...previous, ...TRACE_APPEARANCE }));
    navigateToPage('character');
  };

  const cloudReadGeneration = useRef(0);
  const galleryReadGeneration = useRef(0);
  const [cloudReadError, setCloudReadError] = useState('');
  const [galleryReadError, setGalleryReadError] = useState('');

  const refreshPublicGallery = useCallback(async () => {
    if (!supabase) return;
    const request = ++galleryReadGeneration.current;
    try {
      const items = await listPublicCommunityCharms();
      if (request !== galleryReadGeneration.current) return;
      setCommunityCharms(items);
      setGalleryReadError('');
    } catch {
      if (request === galleryReadGeneration.current) setGalleryReadError('The public gallery could not load. Please try again.');
    }
  }, []);

  const refreshCloudCharms = useCallback(async () => {
    if (!supabase) return;
    const request = ++cloudReadGeneration.current;
    const [mine, orders] = await Promise.allSettled([listUserCloudCharms(), fetchUserCloudOrders()]);
    if (request !== cloudReadGeneration.current) return;
    if (mine.status === 'fulfilled') setCloudCharms(mine.value);
    if (orders.status === 'fulfilled') setCloudOrders(orders.value);
    setCloudReadError(mine.status === 'rejected' || orders.status === 'rejected' ? 'Some account records could not load. Please try again.' : '');
    void refreshPublicGallery();
  }, [refreshPublicGallery]);

  useEffect(() => {
    if (!supabase) return;
    let observed = false;
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active || observed) return;
      galleryIdentity.current = data.user?.id ?? null;
      setCloudUser(data.user ?? null);
      if (data.user) void refreshCloudCharms();
    }).catch(() => {});
    void refreshPublicGallery();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      observed = true;
      cloudReadGeneration.current++;
      galleryIdentity.current = session?.user?.id ?? null;
      setCloudUser(session?.user ?? null);
      setCloudCharms([]);
      setCloudOrders([]);
      setCloudReadError('');
      if (event === 'PASSWORD_RECOVERY') {
        setAuthInitialMode('update_password');
        setAuthModalOpen(true);
      }
      if (session?.user) window.setTimeout(() => { if (active) void refreshCloudCharms(); }, 0);
    });
    return () => {
      active = false;
      cloudReadGeneration.current++;
      galleryReadGeneration.current++;
      sub.subscription.unsubscribe();
    };
  }, [refreshCloudCharms, refreshPublicGallery]);

  const reprocessCurrentSource = useCallback((nextOptions: ProcessingOptions) => {
    if (!sourceMediaRef.current) return;
    const nextBuf = imageToOledBuffer(sourceMediaRef.current, nextOptions);
    convertedBitmap.current = nextBuf;
    setBuffer(applyPixelOverrides(nextBuf, drawnPixels.current));
    setEditorRevision(old => old + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const generation = uploadGeneration.current;
    const unchanged = () => active && generation === uploadGeneration.current;

    const hydrate = async () => {
      const params = new URLSearchParams(window.location.search);
      const slug = params.get('c');

      if (slug && isSupabaseConfigured) {
        const cloudCharm = await fetchPublicCharmBySlug(slug).catch(() => null);
        if (unchanged() && cloudCharm) {
          const decoded = decodeCharmPayload(cloudCharm.hashData);
          if (decoded) {
            replaceBitmap(decoded.buffer);
            setAnimation(cloudCharm.animation);
            setCharmLabel(cloudCharm.label);
            setEnclosure(cloudCharm.enclosure ?? decoded.enclosure);
            if (cloudCharm.useCase) setActiveUseCase(cloudCharm.useCase);
            setActivePresetId(null);
            setUploadedFileName('Shared Cloud Charm');
            setSharedPostCaption(cloudCharm.caption ?? '');
            sourceMediaRef.current = null;
            setCurrentPage('stage');
            return;
          }
        }
      }

      const hash = window.location.hash;
      if (hash.startsWith('#charm=')) {
        const payload = hash.slice('#charm='.length);
        const decoded = decodeCharmPayload(payload);
        if (unchanged() && decoded) {
          setSubmittedDesign({ label: decoded.label, animation: decoded.animation, buffer: decoded.buffer.slice() });
          replaceBitmap(decoded.buffer);
          setAnimation(decoded.animation);
          setCharmLabel(decoded.label);
          setEnclosure(decoded.enclosure);
          setActivePresetId(null);
          setUploadedFileName('Shared Charm');
          sourceMediaRef.current = null;
          setCurrentPage('stage');
          return;
        }
      }

      if (!unchanged()) return;
      if (slug || hash.startsWith('#charm=')) setShareOpenError('This share link could not be opened. It may be invalid, unavailable, or no longer public. A starter is shown instead.');
      const first = STARTER_CHARMS[0];
      const canvas = renderStarterCharmCanvas(first);
      sourceMediaRef.current = canvas;
      const initialOptions: ProcessingOptions = {
        conversion: first.defaultConversion,
        threshold: 128,
        fit: 'contain',
        invert: false,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        contrast: 100,
      };
      setOptions(initialOptions);
      replaceBitmap(imageToOledBuffer(canvas, initialOptions));
    };

    void hydrate().catch(() => {
      if (active) setShareOpenError('Could not open this shared charm. You can start a new design.');
    }).finally(() => { if (active) setOpeningSharedCharm(false); });
    return () => {
      active = false;
    };
  }, [replaceBitmap]);

  const handleSelectStarter = (charm: StarterCharm) => {
    setSubmittedDesign(null);
    uploadGeneration.current++;
    setUploadError(null);
    setActivePresetId(charm.id);
    setUploadedFileName(null);
    setCharmLabel(charm.name);
    const canvas = renderStarterCharmCanvas(charm);
    sourceMediaRef.current = canvas;
    const nextOptions: ProcessingOptions = {
      ...options,
      conversion: charm.defaultConversion,
      threshold: 128,
      invert: false,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      contrast: 100,
    };
    setOptions(nextOptions);
    replaceBitmap(imageToOledBuffer(canvas, nextOptions));
  };

  const processUploadedFile = async (file: File) => {
    const generation = ++uploadGeneration.current;
    setUploadError(null);
    let objectUrl: string | undefined;
    try {
      if (!file.size || file.size > MAX_UPLOAD_BYTES) throw new Error('Choose an image smaller than 5 MB.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const mime = supportedRaster(bytes);
      if (generation !== uploadGeneration.current) return;
      if (mime) {
        const dimensions = rasterDimensions(bytes, mime);
        if (!dimensions) throw new Error('This image header could not be read. Try a different file.');
        if (!allowedDimensions(dimensions[0], dimensions[1])) throw new Error('Choose an image up to 4,096 pixels per side and 12 megapixels.');
        objectUrl = URL.createObjectURL(file.slice(0, file.size, mime));
      } else if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
        objectUrl = URL.createObjectURL(prepareSvgArtwork(bytes));
      } else {
        throw new Error('Choose a valid PNG, JPG, WebP, or simple SVG image.');
      }
      const img = new Image();
      img.src = objectUrl;
      try { await img.decode(); } catch { throw new Error('This image could not be decoded. Try a different file.'); }
      if (generation !== uploadGeneration.current) return;
      if (!allowedDimensions(img.naturalWidth, img.naturalHeight)) {
        throw new Error('Choose an image up to 4,096 pixels per side and 12 megapixels.');
      }
      const nextBuf = imageToOledBuffer(img, latestUploadOptions.current);
      sourceMediaRef.current = img;
      setSubmittedDesign(null);
      setActivePresetId(null);
      setUploadedFileName(file.name);
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 28);
      setCharmLabel(cleanName || 'Custom Upload');
      replaceBitmap(nextBuf);
      setEditorTab('convert');
    } catch (error) {
      if (generation === uploadGeneration.current) setUploadError(error instanceof Error ? error.message : 'Unable to import this image.');
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processUploadedFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processUploadedFile(file);
  };

  const updateOption = <K extends keyof ProcessingOptions>(
    key: K,
    value: ProcessingOptions[K]
  ) => {
    const next = { ...options, [key]: value };
    setOptions(next);
    if (sourceMediaRef.current) {
      reprocessCurrentSource(next);
    } else if (key === 'invert') {
      replaceBitmap(buffer.map(v => v ? 0 : 1));
    }
  };

  const applyUseCaseBlueprint = (useCaseId: UseCaseId) => {
    setSubmittedDesign(null);
    uploadGeneration.current++;
    const bp = USE_CASE_BLUEPRINTS[useCaseId];
    setActiveUseCase(useCaseId);
    setUploadError(null);
    setAnimation(bp.animation);
    setEnclosure({ ...bp.enclosure });
    setStageMode(bp.recommendedStageMode);
    setCharmLabel(bp.defaultLabel);
    setBadgeHeadline(bp.badgeTemplate.headline);
    setBadgeSubtitle(bp.badgeTemplate.subtitle);
    setBadgeStyle(bp.badgeTemplate.style);

    const starter = STARTER_CHARMS.find((c) => c.id === bp.starterId) ?? STARTER_CHARMS[0];
    setActivePresetId(starter.id);
    setUploadedFileName(null);
    const canvas =
      useCaseId === 'smart-badge'
        ? renderPixelBadgeCanvas({
            headline: bp.badgeTemplate.headline,
            subtitle: bp.badgeTemplate.subtitle,
            style: bp.badgeTemplate.style,
          })
        : renderStarterCharmCanvas(starter);
    sourceMediaRef.current = canvas;
    setSourceInputMode(useCaseId === 'smart-badge' ? 'badge' : 'artwork');
    const nextOpts = { ...bp.processing };
    setOptions(nextOpts);
    replaceBitmap(imageToOledBuffer(canvas, nextOpts));
  };

  const applyPixelBadgeStamp = (
    headline = badgeHeadline,
    subtitle = badgeSubtitle,
    style = badgeStyle
  ) => {
    setUploadError(null);
    setActivePresetId(null);
    setSubmittedDesign(null);
    setUploadedFileName('Badge Stamp');
    const canvas = renderPixelBadgeCanvas({ headline, subtitle, style });
    sourceMediaRef.current = canvas;
    const nextOptions: ProcessingOptions = {
      ...options,
      conversion: 'threshold',
      threshold: 120,
      fit: 'contain',
      invert: false,
      zoom: 1,
      contrast: 125,
    };
    setOptions(nextOptions);
    replaceBitmap(imageToOledBuffer(canvas, nextOptions));
    if (headline.trim()) {
      setCharmLabel(headline.trim().slice(0, 28));
    }
  };

  const handleOpenPngPreview = () => {
    const payload = encodeCharmPayload(buffer, animation, charmLabel, enclosure);
    const url = new URL(window.location.pathname, window.location.origin);
    url.hash = `charm=${payload}`;
    setModalPreviewUrl(renderShareablePng(buffer, animation, charmLabel, enclosure));
    setModalShareUrl(url.toString());
    setModalShareStatus('Anyone with this link can open a copy. It does not publish to the community gallery.');
    setModalOpen(true);
  };

  const galleryPublicLink = (item: SavedCharm) => {
    if (!item.isPublic || !item.slug || !/^[A-Za-z0-9_-]{1,100}$/.test(item.slug)) return '';
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set('c', item.slug);
    return url.href;
  };
  const beginGalleryPost = (item?: SavedCharm) => {
    if (galleryPostPending.current) return;
    const decoded = item ? decodeCharmPayload(item.hashData) : null;
    setShelfTab('community');
    setGalleryPostStatus('');
    setGalleryManualLink('');
    if (item && !decoded) { setGalleryPostStatus('This saved design could not be opened.'); return; }
    setGalleryCaption('');
    setGalleryDraft({
      buffer: (decoded?.buffer || buffer).slice(),
      animation: item?.animation || animation,
      label: (item?.label || charmLabel).trim() || 'Supa Pixel',
      enclosure: { ...(item?.enclosure || decoded?.enclosure || enclosure) },
      useCase: item?.useCase || activeUseCase,
    });
  };
  const publishGalleryPost = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cloudUser || !galleryDraft || !supabase || galleryPostPending.current) return;
    if (galleryCaption.length > 280) { setGalleryPostStatus('The caption must be 280 characters or less.'); return; }
    const postingUid = cloudUser.id;
    if (galleryIdentity.current !== postingUid) return;
    const caption = galleryCaption.trim();
    galleryPostPending.current = true;
    setGallerySubmitting(true);
    setGalleryPostStatus('Publishing design…');
    try {
      const payload = {
        ...galleryDraft,
        caption,
        conversionMode: options.conversion,
        threshold: options.threshold,
        inverted: options.invert,
        isPublic: true,
      };
      const item = await saveCharmToSupabase(payload);
      if (galleryIdentity.current !== postingUid) {
        setGalleryDraft(null);
        setGalleryCaption('');
        setGalleryPostStatus('Account changed. Verify the post from the original account before retrying.');
        return;
      }
      const publicUrl = galleryPublicLink(item);
      if (!publicUrl) {
        setGalleryPostStatus('The public link could not be confirmed. Check My Designs before posting again.');
        return;
      }
      setCloudCharms(prev => [item, ...prev.filter(saved => saved.id !== item.id)]);
      setCommunityCharms(prev => [{ ...item, source: 'community' }, ...prev.filter(saved => saved.id !== item.id)]);
      setGalleryDraft(null);
      setGalleryCaption('');
      setGalleryPostStatus('Posted to the public gallery.');
    } catch {
      setGalleryPostStatus('Publishing could not be confirmed. Check My Designs before retrying; no local copy was created.');
    } finally {
      galleryPostPending.current = false;
      setGallerySubmitting(false);
    }
  };

  const copyGalleryLink = async (item: SavedCharm) => {
    const url = galleryPublicLink(item);
    if (!url) return;
    setGalleryManualLink('');
    try {
      await navigator.clipboard.writeText(url);
      setGalleryPostStatus('Public design link copied.');
    } catch {
      setGalleryManualLink(url);
      setGalleryPostStatus('Clipboard unavailable. Copy the public link below.');
    }
  };

  const handleSaveShareablePreview = async () => {
    if (savePendingRef.current) return;
    const previewUrl = renderShareablePng(buffer, animation, charmLabel, enclosure);
    const payload = encodeCharmPayload(buffer, animation, charmLabel, enclosure);
    let shareUrl = `${window.location.origin}${window.location.pathname}#charm=${payload}`;

    let shareStatus = 'Saved in this browser. Anyone with this link can open a copy.';
    savePendingRef.current = true;

    if (cloudUser && supabase) {
      setCloudSaving(true);
      setCloudNotice(null);
      try {
        const savedCloud = await saveCharmToSupabase({
          buffer,
          animation,
          label: charmLabel,
          conversionMode: options.conversion,
          threshold: options.threshold,
          inverted: options.invert,
          enclosure,
          useCase: activeUseCase,
          isPublic: saveAsPublic,
        });
        setCloudCharms((prev) => [savedCloud, ...prev]);
        shareStatus = savedCloud.isPublic
          ? 'Published to the community gallery. Anyone with the link can view it.'
          : 'Saved to your private library. No public link was created.';
        if (!savedCloud.isPublic) shareUrl = '';
        if (savedCloud.isPublic) {
          setCommunityCharms((prev) => [savedCloud, ...prev]);
          if (savedCloud.slug) {
            shareUrl = `${window.location.origin}${window.location.pathname}?c=${savedCloud.slug}`;
          }
        }
      } catch (err) {
        setCloudNotice('Cloud save could not be confirmed. Check My Designs before retrying.');
        shareStatus = 'Cloud save could not be confirmed. You can download this preview or share a copy by link.';
        if (!saveAsPublic) shareUrl = '';
      } finally {
        setCloudSaving(false);
      }
    }

    if (!cloudUser) {
      const newEntry: SavedCharm = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        label: charmLabel.trim() || 'Supa Pixel',
        animation,
        enclosure,
        useCase: activeUseCase,
        createdAt: Date.now(),
        hashData: payload,
        previewDataUrl: previewUrl,
        source: 'local',
      };
      setLocalCharms((prev) => [newEntry, ...prev].slice(0, 8));
    }

    setModalPreviewUrl(previewUrl);
    savePendingRef.current = false;
    setModalShareUrl(shareUrl);
    setModalShareStatus(shareStatus);
    setModalOpen(true);
  };

  const handleCopyShareLink = async () => {
    const payload = encodeCharmPayload(buffer, animation, charmLabel, enclosure);
    const url = `${window.location.origin}${window.location.pathname}#charm=${payload}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      handleOpenPngPreview();
      return;
    }
    setLinkCopied(true);
    if (linkCopiedTimerRef.current !== null) window.clearTimeout(linkCopiedTimerRef.current);
    linkCopiedTimerRef.current = window.setTimeout(() => setLinkCopied(false), 2000);
  };

  const handleLoadSaved = (saved: SavedCharm) => {
    setSubmittedDesign(null);
    setSharedPostCaption('');
    uploadGeneration.current++;
    const decoded = decodeCharmPayload(saved.hashData);
    if (!decoded) return;
    replaceBitmap(decoded.buffer);
    setAnimation(saved.animation);
    setEnclosure(saved.enclosure ?? decoded.enclosure);
    if (saved.useCase) setActiveUseCase(saved.useCase);
    setCharmLabel(saved.source === 'community' ? `${saved.label} Remix` : saved.label);
    setActivePresetId(null);
    setUploadedFileName(
      saved.source === 'community'
        ? 'Community Remix'
        : saved.source === 'cloud'
          ? 'Cloud Library'
          : 'Saved Preview'
    );
    sourceMediaRef.current = null;
    navigateToPage('stage', 'bench');

    if (saved.source === 'community' && saved.slug) {
      recordCharmRemix(saved.slug).catch(() => {});
    }

    if (saved.slug && saved.isPublic) {
      window.history.replaceState(null, '', `${window.location.pathname}?c=${saved.slug}`);
    } else {
      window.history.replaceState(null, '', `${window.location.pathname}#charm=${saved.hashData}`);
    }
  };

  const handleDeleteSaved = async (item: SavedCharm) => {
    if (item.source === 'cloud') {
      try {
        await deleteCloudCharm(item.id, item.previewStoragePath);
        setCloudCharms((prev) => prev.filter((c) => c.id !== item.id));
        setCommunityCharms((prev) => prev.filter((c) => c.id !== item.id));
      } catch (err) {
        setCloudNotice(err instanceof Error ? err.message : 'Unable to delete charm.');
      }
      return;
    }
    setLocalCharms((prev) => prev.filter((c) => c.id !== item.id));
  };

  const handleToggleCloudVisibility = async (item: SavedCharm) => {
    if (item.source !== 'cloud') return;
    const nextPublic = !item.isPublic;
    try {
      await toggleCharmVisibility(item.id, nextPublic);
      setCloudCharms((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, isPublic: nextPublic } : c))
      );
      refreshCloudCharms();
    } catch (err) {
      setCloudNotice(err instanceof Error ? err.message : 'Unable to change visibility.');
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    galleryIdentity.current = null;
    setCloudUser(null);
    setCloudCharms([]);
    setCloudOrders([]);
    setSaveAsPublic(false);
  };

  const handleResetToDefault = () => {
    setSharedPostCaption('');
    uploadGeneration.current++;
    window.history.replaceState(null, '', window.location.pathname);
    setActiveUseCase('bag-charm');
    setSourceInputMode('artwork');
    setSaveAsPublic(false);
    handleSelectStarter(STARTER_CHARMS[0]);
    setAnimation('drift');
    setEnclosure({ ...DEFAULT_ENCLOSURE_DESIGN });
    navigateToPage('character', 'bench');
  };

  const handleClearLocalBrowserData = () => {
    setLocalCharms([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    clearLocalOrders();
    setLocalDataVersion((v) => v + 1);
    setCloudNotice('Cleared local browser previews and order receipts from this device.');
  };

  const handle3dWake = () => {
    playWakeChirp(true);
    setPreviewBurstUntil(performance.now() + 1100);
  };

  const mineCharms = cloudUser ? cloudCharms : localCharms;
  const displayedCharms = shelfTab === 'community' ? communityCharms : mineCharms;
  const activePageMeta = STUDIO_PAGES.find((p) => p.id === currentPage);
  const isTraceShell = (Object.keys(TRACE_APPEARANCE) as (keyof typeof TRACE_APPEARANCE)[]).every(key => enclosure[key] === TRACE_APPEARANCE[key]);
  const activeBlueprint = USE_CASE_BLUEPRINTS[activeUseCase];
  const powerStats = useMemo(() => estimateOledPowerStats(buffer), [buffer]);

  return (
    <div className="min-h-screen flex flex-col text-zinc-900 edition-background">
      <header id="top" className={currentPage === 'archive' ? 'edition-topbar' : 'edition-topbar edition-topbar-studio'}>
        <div className="edition-frame edition-header-row">
          <button type="button" className="edition-brand" onClick={() => navigateToPage('archive')}>Supa Pixel</button>
          <nav className="edition-nav" aria-label="Main navigation">
            <button type="button" aria-current={currentPage === 'archive' ? 'page' : undefined} onClick={() => navigateToPage('archive')}>Edition Archive</button>
            {currentPage === 'archive' ? <a href="#shell-editions">Shell editions</a> :
              <button type="button" onClick={() => {
                navigateToPage('archive');
                requestAnimationFrame(() => document.getElementById('shell-editions')?.scrollIntoView());
              }}>Shell editions</button>}
            <button type="button" aria-current={currentPage === 'gallery' ? 'page' : undefined} onClick={() => navigateToPage('gallery')}>Gallery</button>
          </nav>
          {currentPage === 'archive' ? <span className="edition-index">FIELD MANUAL / VOL. 01</span> :
            <button type="button" className="edition-tool" onClick={() => setGuideOpen(true)}>Studio guide</button>}
        </div>
      </header>

      {currentPage === 'archive' ? <EditionArchive
        onDesign={chooseTrace}
        onShellPreview={appearance => {
          setEnclosure(previous => ({ ...previous, ...appearance }));
          navigateToPage('stage', 'bench');
        }}
        price={formatUsd(UNIT_PRICE_CENTS)}
        limit={FIRST_BATCH_PIECES}
      /> : (
      <main id="main-content" tabIndex={-1} className="fm-studio flex-1 edition-frame py-7 sm:py-9">
        {currentPage !== 'gallery' ? (
          <div className="mb-6 space-y-5">
            <nav aria-label="Trace request steps" className="fm-steps">
              {STUDIO_PAGES.filter(page => page.id !== 'tune').map(page => {
                const isActive = currentPage === page.id || (currentPage === 'tune' && page.id === 'stage');
                return (
                  <button key={page.id} type="button" aria-current={isActive ? 'step' : undefined}
                    onClick={() => navigateToPage(page.id, page.id === 'stage' ? 'bench' : undefined)}>
                    <small>0{page.stepNum} /</small>{page.id === 'stage' && !isTraceShell ? 'Preview design' : page.label}
                  </button>
                );
              })}
            </nav>
            {activePageMeta && <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="font-mono text-xs uppercase tracking-wider text-[#99420d]">
                  Trace / 001 · {currentPage === 'tune' ? 'Fine adjustment' : `Step 0${activePageMeta.stepNum} of 03`}
                </p>
                <h1 ref={screenTitle} tabIndex={-1} className="fm-studio-title mt-2 text-3xl sm:text-5xl font-bold">{currentPage === 'stage' && !isTraceShell ? 'Preview your shell study' : activePageMeta.heading}</h1>
                <p className="mt-2 max-w-2xl text-sm sm:text-base text-zinc-700">{currentPage === 'stage' && !isTraceShell ? 'This shell is a digital study. First-run requests use Trace; your art and engraving will carry over.' : activePageMeta.subheading}</p>
              </div>
              {currentPage === 'character' && <button type="button" onClick={handleResetToDefault} className="min-h-11 inline-flex items-center gap-2 text-sm underline underline-offset-4"><RotateCcw size={14} aria-hidden="true" />Reset design</button>}
            </div>}
          </div>
        ) : (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <button
                type="button"
                onClick={() => navigateToPage('character')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Studio</span>
              </button>
              <h1 ref={screenTitle} tabIndex={-1} className="fm-studio-title text-3xl sm:text-5xl font-bold">
                Charm Library &amp; Community Gallery
              </h1>
            </div>
          </div>
        )}

        {/* PAGE 1: CHARACTER & END-TO-END USE CASE */}
        {currentPage === 'character' && (
          <motion.div
            key="page-character"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <section className="lg:col-span-6 bg-white border border-zinc-200 rounded-2xl p-6 space-y-5 flex flex-col justify-between">
                <div className="space-y-5">
                  {/* Source Input Switcher: Upload/Starter vs Pixel Badge & Tag Maker */}
                  <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setSourceInputMode('artwork')}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        sourceInputMode === 'artwork'
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Upload / Starters</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceInputMode('badge')}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        sourceInputMode === 'badge'
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <Type className="w-3.5 h-3.5" />
                      <span>Badge &amp; Tag Maker</span>
                    </button>
                  </div>

                  {sourceInputMode === 'artwork' ? (
                    <>
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDragging(true);
                        }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={handleDrop}
                        onClick={() => fileInputRef.current?.click()}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            fileInputRef.current?.click();
                          }
                        }}
                        className={`rounded-xl border border-dashed p-6 text-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${
                          isDragging
                            ? 'border-orange-500 bg-orange-50/70'
                            : 'border-zinc-300 bg-zinc-50 hover:border-zinc-400 hover:bg-zinc-100/70'
                        }`}
                      >
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                          onChange={handleFileChange}
                          className="sr-only"
                        />
                        <div className="flex flex-col items-center gap-2.5">
                          <div className="w-11 h-11 rounded-xl bg-white border border-zinc-200 flex items-center justify-center text-zinc-700">
                            {uploadedFileName ? (
                              <ImagePlus className="w-5 h-5 text-orange-600" />
                            ) : (
                              <Upload className="w-5 h-5" />
                            )}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-zinc-900">
                              {uploadedFileName
                                ? `Loaded: ${uploadedFileName}`
                                : 'Drop your image or click to browse'}
                            </p>
                            <p className="text-xs text-zinc-500 mt-0.5">
                              Processed locally in your browser · Never uploaded raw
                            </p>
                          </div>
                        </div>
                      </div>

                      {uploadError && (
                        <p role="alert" className="text-xs font-medium text-red-600">
                          {uploadError}
                        </p>
                      )}

                      <div>
                        <p className="text-xs font-medium text-zinc-500 mb-2">
                          Or pick a built-in starter sprite
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {STARTER_CHARMS.map((charm) => {
                            const isActive = activePresetId === charm.id;
                            return (
                              <button
                                key={charm.id}
                                type="button"
                                onClick={() => handleSelectStarter(charm)}
                                className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${
                                  isActive
                                    ? 'border-zinc-900 bg-zinc-50'
                                    : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50'
                                }`}
                              >
                                <StarterThumb charm={charm} />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-zinc-900 truncate">
                                    {charm.name}
                                  </div>
                                  <div className="text-[11px] text-zinc-500 truncate">
                                    {charm.defaultConversion === 'dither' ? 'Dithered' : 'Crisp 1-bit'}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  ) : (
                    /* Built-In Badge & Pet ID Nameplate Generator */
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-4">
                      <div>
                        <span className="block text-xs font-medium text-zinc-600 mb-1.5">
                          Stamp Frame Style
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              ['pet-tag', 'Pet ID Tag'],
                              ['name-badge', 'Event Badge'],
                              ['desk-banner', 'Desk Banner'],
                            ] as const
                          ).map(([styleId, label]) => (
                            <button
                              key={styleId}
                              type="button"
                              onClick={() => {
                                setBadgeStyle(styleId);
                                applyPixelBadgeStamp(badgeHeadline, badgeSubtitle, styleId);
                              }}
                              className={`py-2 px-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                                badgeStyle === styleId
                                  ? 'border-zinc-900 bg-zinc-900 text-white'
                                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="badge-headline" className="block text-xs text-zinc-600 mb-1">
                            Main Handle / Name
                          </label>
                          <input
                            id="badge-headline"
                            type="text"
                            maxLength={14}
                            value={badgeHeadline}
                            onChange={(e) => {
                              setBadgeHeadline(e.target.value);
                              applyPixelBadgeStamp(e.target.value, badgeSubtitle, badgeStyle);
                            }}
                            placeholder="@ALEX or MISO"
                            className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900"
                          />
                        </div>

                        <div>
                          <label htmlFor="badge-subtitle" className="block text-xs text-zinc-600 mb-1">
                            Subtitle / Contact Info
                          </label>
                          <input
                            id="badge-subtitle"
                            type="text"
                            maxLength={22}
                            value={badgeSubtitle}
                            onChange={(e) => {
                              setBadgeSubtitle(e.target.value);
                              applyPixelBadgeStamp(badgeHeadline, e.target.value, badgeStyle);
                            }}
                            placeholder="CALL 555-0192"
                            className="w-full px-3 py-2 text-xs font-mono uppercase bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => applyPixelBadgeStamp()}
                        className="w-full py-2 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Refresh OLED Badge Bitmap
                      </button>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="charm-label-input"
                      className="block text-xs font-medium text-zinc-600 mb-1.5"
                    >
                      Build Label
                    </label>
                    <input
                      id="charm-label-input"
                      type="text"
                      maxLength={28}
                      value={charmLabel}
                      onChange={(e) => setCharmLabel(e.target.value)}
                      placeholder="My Supa Pixel"
                      className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-zinc-900 focus:bg-white transition-colors"
                    />
                  </div>
                </div>
              </section>

            {/* Right: Live 3D Hardware Preview + Next Page CTA */}
            <section className="lg:col-span-6 studio-dot-mat border border-zinc-200 rounded-2xl overflow-hidden flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs font-mono text-zinc-600 px-6 py-3.5 bg-white border-b border-zinc-200">
                <span>Live 3D Preview · Drag to Orbit</span>
                <span>{ENCLOSURE_FINISHES[enclosure.finish].name} Shell</span>
              </div>

              <Keychain3DStage
                buffer={buffer}
                animation={animation}
                enclosure={enclosure}
                isPaused={false}
                osdUntil={0}
                pulseBurstUntil={previewBurstUntil}
                onToggleAnimation={() => {
                  playSwitchClick(true);
                  setAnimation((prev) => (prev === 'drift' ? 'bounce' : 'drift'));
                }}
                onTriggerWake={handle3dWake}
                compact={true}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-zinc-200 bg-white">
                <button
                  type="button"
                  onClick={() => navigateToPage('gallery')}
                  className="text-xs font-medium text-zinc-600 hover:text-zinc-900 cursor-pointer"
                >
                  Browse Community Gallery
                </button>

                <button
                  type="button"
                  onClick={() => navigateToPage('stage', 'bench')}
                  className="fm-next inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-zinc-900 hover:bg-orange-600 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Next: See it on Trace</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
            </div>
            {/* End-to-End Use-Case Blueprints Strip */}
            <details className="bg-white border border-zinc-200 rounded-2xl px-4 sm:px-5 pb-2">
              <summary>Other ways to use the Studio</summary>
              <div className="space-y-3 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900">
                    Choose a build preset (optional)
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Presets replace your current artwork and shell settings with a matching example.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideOpen(true)}
                  className="text-xs font-medium text-orange-600 hover:text-orange-700 cursor-pointer"
                >
                  Compare all 4 workflows →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {USE_CASE_LIST.map((uc) => {
                  const selected = activeUseCase === uc.id;
                  return (
                    <button
                      key={uc.id}
                      type="button"
                      onClick={() => applyUseCaseBlueprint(uc.id)}
                      aria-pressed={selected}
                      className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-zinc-900 bg-zinc-900 text-white'
                          : 'border-zinc-200 bg-zinc-50/60 text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{uc.title}</span>
                        {selected && <Check className="w-3.5 h-3.5 text-orange-400 shrink-0" />}
                      </div>
                      <p
                        className={`text-[11px] mt-1 ${
                          selected ? 'text-zinc-300' : 'text-zinc-500'
                        }`}
                      >
                        {uc.tagline}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
            </details>

          </motion.div>
        )}

        {/* PAGE 2: TUNE SOURCE ARTWORK */}
        {currentPage === 'tune' && (
          <motion.div
            key="page-tune"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            {/* Left: Crisp Live OLED Preview */}
            <section className="lg:col-span-6 studio-dot-mat border border-zinc-200 rounded-2xl p-6 sm:p-7 flex flex-col justify-between min-h-[460px]">
              <div className="flex items-center justify-between text-xs font-mono text-zinc-500">
                <span>{charmLabel || 'Supa Pixel'}</span>
                <span>
                  {options.conversion === 'dither' ? 'Floyd-Steinberg' : 'Binary Threshold'} ·{' '}
                  {options.fit === 'contain' ? 'Fit' : 'Fill'}
                </span>
              </div>

              <div className="my-auto py-6 flex flex-col items-center justify-center gap-4">
                <KeychainHardwareModel
                  buffer={buffer}
                  animation={animation}
                  enclosure={enclosure}
                  charmLabel={charmLabel}
                  isPaused={true}
                  showKeyring={false}
                  size="bench"
                />

                {/* Real-time OLED Battery & Pixel Density Readout */}
                <div className="inline-flex flex-wrap items-center gap-3 px-3.5 py-2 rounded-xl bg-white border border-zinc-200 text-[11px] font-mono text-zinc-700">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                    <BatteryCharging className="w-3.5 h-3.5" />
                    <span>Estimated runtime: ~{powerStats.estimatedHours} h</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{powerStats.litPercent}% pixels lit</span>
                  <span aria-hidden="true">·</span>
                  <span>{powerStats.estimatedMa} mA draw</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-zinc-200/80 bg-white/80 -mx-6 -mb-6 sm:-mx-7 sm:-mb-7 px-6 sm:px-7 py-4 rounded-b-2xl">
                <button
                  type="button"
                  onClick={() => navigateToPage('character')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:text-zinc-900 rounded-lg hover:bg-zinc-200/60 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back: Upload artwork</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateToPage('stage')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-zinc-900 hover:bg-orange-600 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Back to preview</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* Right: Auto Convert + Pixel Touch-Up Pad */}
            <section className="lg:col-span-6 bg-white border border-zinc-200 rounded-2xl p-6 space-y-5">
              <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setEditorTab('convert')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    editorTab === 'convert'
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Auto Convert</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTab('paint')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    editorTab === 'paint'
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Pixel Touch-Up</span>
                </button>
              </div>

              {editorTab === 'paint' ? (
                <PixelTouchUpPad key={editorRevision} buffer={buffer} onChangeBuffer={editBitmap} />
              ) : (
                <div className="space-y-5">
                  {/* 1-Click Tuning Presets */}
                  <div>
                    <span className="block text-xs text-zinc-500 mb-1.5">Quick 1-Click Presets</span>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next: ProcessingOptions = {
                            ...options,
                            conversion: 'threshold',
                            threshold: 128,
                            contrast: 120,
                            invert: false,
                          };
                          setOptions(next);
                          reprocessCurrentSource(next);
                        }}
                        disabled={!sourceMediaRef.current}
                        className="px-2.5 py-2 rounded-lg border border-zinc-200 bg-zinc-50 hover:border-zinc-400 text-[11px] font-medium text-zinc-800 disabled:opacity-45 cursor-pointer"
                      >
                        Crisp Silhouette
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next: ProcessingOptions = {
                            ...options,
                            conversion: 'dither',
                            threshold: 124,
                            contrast: 115,
                            invert: false,
                          };
                          setOptions(next);
                          reprocessCurrentSource(next);
                        }}
                        disabled={!sourceMediaRef.current}
                        className="px-2.5 py-2 rounded-lg border border-zinc-200 bg-zinc-50 hover:border-zinc-400 text-[11px] font-medium text-zinc-800 disabled:opacity-45 cursor-pointer"
                      >
                        Photo Dither
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next: ProcessingOptions = {
                            ...options,
                            conversion: 'threshold',
                            threshold: 108,
                            contrast: 165,
                            invert: false,
                          };
                          setOptions(next);
                          reprocessCurrentSource(next);
                        }}
                        disabled={!sourceMediaRef.current}
                        className="px-2.5 py-2 rounded-lg border border-zinc-200 bg-zinc-50 hover:border-zinc-400 text-[11px] font-medium text-zinc-800 disabled:opacity-45 cursor-pointer"
                      >
                        High Contrast
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="block text-xs text-zinc-500 mb-1.5">Conversion Mode</span>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-lg">
                        {(['dither', 'threshold'] as ConversionMode[]).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => updateOption('conversion', mode)}
                            className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                              options.conversion === mode
                                ? 'bg-white text-zinc-900 shadow-xs'
                                : 'text-zinc-600 hover:text-zinc-900'
                            }`}
                          >
                            {mode === 'dither' ? 'Dither' : 'Threshold'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs text-zinc-500 mb-1.5">Framing</span>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-lg">
                        {(['contain', 'cover'] as FitMode[]).map((fit) => (
                          <button
                            key={fit}
                            type="button"
                            onClick={() => updateOption('fit', fit)}
                            className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                              options.fit === fit
                                ? 'bg-white text-zinc-900 shadow-xs'
                                : 'text-zinc-600 hover:text-zinc-900'
                            }`}
                          >
                            {fit === 'contain' ? 'Fit' : 'Fill'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-2">
                      <label htmlFor="threshold-slider" className="text-zinc-600 font-medium">
                        {options.conversion === 'dither' ? 'Luminance Bias' : 'Cutoff Threshold'}
                      </label>
                      <span className="font-mono tabular-nums text-zinc-900 font-medium">
                        {options.threshold} / 255
                      </span>
                    </div>
                    <input
                      id="threshold-slider"
                      type="range"
                      min={32}
                      max={224}
                      step={2}
                      value={options.threshold}
                      onChange={(e) => updateOption('threshold', Number(e.target.value))}
                      disabled={!sourceMediaRef.current}
                      className="studio-slider w-full disabled:opacity-40"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <label htmlFor="contrast-slider" className="text-zinc-600">
                          Contrast
                        </label>
                        <span className="font-mono tabular-nums text-zinc-800">
                          {options.contrast ?? 100}%
                        </span>
                      </div>
                      <input
                        id="contrast-slider"
                        type="range"
                        min={50}
                        max={200}
                        step={5}
                        value={options.contrast ?? 100}
                        onChange={(e) => updateOption('contrast', Number(e.target.value))}
                        disabled={!sourceMediaRef.current}
                        className="studio-slider w-full disabled:opacity-40"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <label htmlFor="zoom-slider" className="text-zinc-600">
                          Zoom
                        </label>
                        <span className="font-mono tabular-nums text-zinc-800">
                          {(options.zoom ?? 1).toFixed(1)}×
                        </span>
                      </div>
                      <input
                        id="zoom-slider"
                        type="range"
                        min={0.6}
                        max={2.4}
                        step={0.1}
                        value={options.zoom ?? 1}
                        onChange={(e) => updateOption('zoom', Number(e.target.value))}
                        disabled={!sourceMediaRef.current}
                        className="studio-slider w-full disabled:opacity-40"
                      />
                    </div>
                  </div>

                  {!sourceMediaRef.current && (
                    <p className="text-xs text-zinc-500">
                      Loaded from a shared bitmap · switch to Pixel Touch-Up to edit pixels directly or go back to Character to upload a new image.
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => updateOption('invert', !options.invert)}
                aria-pressed={options.invert}
                className={`w-full h-10 px-3.5 rounded-xl border text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  options.invert
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                }`}
              >
                <span>Invert OLED Pixels</span>
                <span className="font-mono">{options.invert ? 'ON' : 'OFF'}</span>
              </button>
            </section>
          </motion.div>
        )}

        {/* PAGE 3: SHELL DESIGNER, BENCH, AR HAND VIEW & FINAL CIRCUIT */}
        {currentPage === 'stage' && (
          <motion.div
            key="page-stage"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
          >
            {sharedPostCaption && (
              <aside aria-label="Shared design caption" className="lg:col-span-12 rounded-xl border border-zinc-200 bg-white p-4">
                <p className="text-xs font-semibold text-zinc-500">From the gallery post</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-zinc-800">{sharedPostCaption}</p>
              </aside>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Interactive Bench / AR / Final Wired Circuit Stage (8 cols) */}
              <div className="lg:col-span-7">
                <OledKeychainStage
                  buffer={buffer}
                  animation={animation}
                  enclosure={enclosure}
                  onToggleAnimation={() =>
                    setAnimation((prev) => (prev === 'drift' ? 'bounce' : 'drift'))
                  }
                  charmLabel={charmLabel}
                  stageMode={stageMode}
                  onStageModeChange={setStageMode}
                />
              </div>

              {/* Right Sidebar: Animation + End-to-End Enclosure Designer (4 cols) */}
              <aside className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-5 space-y-5">
                {submittedDesign && (
                  <section aria-label="Maker export" className="space-y-2 border-b border-zinc-300 pb-4">
                    <h2 className="font-semibold">Maker export</h2>
                    <p className="text-sm text-zinc-700">Download the original saved artwork and motion preset for a 128 × 64 I²C SSD1306. Edits here won’t change this export. This is Arduino source, not a precompiled binary.</p>
                    <button type="button" onClick={downloadSubmittedSketch} className="fm-next min-h-11 bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700">Download ESP32 sketch (.ino)</button>
                  </section>
                )}
                <section aria-labelledby="trace-edit-art" className="space-y-3 border-b border-zinc-200 pb-5">
                  <h2 id="trace-edit-art" className="font-semibold">Edit artwork</h2>
                  <div className="flex justify-between gap-2">
                    <label htmlFor="trace-contrast" className="text-sm font-medium">Contrast</label>
                    <output htmlFor="trace-contrast" className="font-mono text-sm">{options.contrast ?? 100}%</output>
                  </div>
                  <input id="trace-contrast" type="range" min={50} max={200} step={5}
                    value={options.contrast ?? 100} onChange={e => updateOption('contrast', Number(e.target.value))}
                    disabled={!sourceMediaRef.current} className="w-full min-h-8 accent-zinc-900"
                    aria-describedby="trace-contrast-help" />
                  <p id="trace-contrast-help" className="text-xs text-zinc-600">{sourceMediaRef.current ? 'Adjust the image, then draw or erase individual pixels below. Contrast changes keep your pixel edits.' : 'This saved design is already monochrome. You can edit its pixels; contrast needs the original image.'}</p>
                  <PixelTouchUpPad key={editorRevision} buffer={buffer} onChangeBuffer={editBitmap} />
                </section>
                <div>
                  <label htmlFor="trace-engraving" className="block text-sm font-semibold">Engraving (optional)</label>
                  <input id="trace-engraving" maxLength={14} value={enclosure.engraving}
                    onChange={event => setEnclosure(prev => ({ ...prev, engraving: event.target.value }))}
                    aria-describedby="trace-engraving-help"
                    className="mt-2 min-h-11 w-full border border-zinc-300 px-3 text-base font-mono" />
                  <p id="trace-engraving-help" className="mt-1 text-xs text-zinc-600">{enclosure.engraving.length}/14 characters</p>
                </div>
                <button type="button" onClick={() => navigateToPage('tune')} className="min-h-11 text-sm font-semibold underline underline-offset-4">More artwork controls</button>
                <button type="button" onClick={() => navigateToPage('save')} className="fm-next min-h-11 w-full bg-zinc-900 px-4 py-2 font-semibold text-white hover:bg-zinc-700">Next: Send a request</button>
                <details className="border-t border-zinc-200">
                  <summary>Advanced: motion, shells &amp; circuit</summary>
                  <div className="space-y-3 px-1 pb-2">

                <div>
                  <span className="block text-xs font-medium text-zinc-600 mb-2">
                    Keychain Animation
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAnimation('drift')}
                      className={`px-3 py-2 rounded-xl border text-xs font-medium text-left transition-colors cursor-pointer ${
                        animation === 'drift'
                          ? 'border-orange-600 bg-orange-50/80 text-zinc-900'
                          : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'
                      }`}
                    >
                      <div className="font-semibold">01 · Drift</div>
                      <div className="text-[10px] text-zinc-500">Float &amp; sparkle</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnimation('bounce')}
                      className={`px-3 py-2 rounded-xl border text-xs font-medium text-left transition-colors cursor-pointer ${
                        animation === 'bounce'
                          ? 'border-orange-600 bg-orange-50/80 text-zinc-900'
                          : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'
                      }`}
                    >
                      <div className="font-semibold">02 · Bounce</div>
                      <div className="text-[10px] text-zinc-500">Arcade hop</div>
                    </button>
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-100">
                  <EnclosureDesignerPanel
                    enclosure={enclosure}
                    onChange={setEnclosure}
                    compact={true}
                  />
                </div>

                <div className="pt-4 border-t border-zinc-100 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setStageMode('ar')}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      stageMode === 'ar'
                        ? 'border-zinc-900 bg-zinc-900 text-white'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    <Hand className="w-3.5 h-3.5" />
                    <span>AR Hand</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageMode('circuit')}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      stageMode === 'circuit'
                        ? 'border-orange-600 bg-orange-600 text-white'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-orange-50'
                    }`}
                  >
                    <CircuitBoard className="w-3.5 h-3.5" />
                    <span>Final Circuit</span>
                  </button>
                </div>
                  </div>
                </details>
              </aside>
            </div>

            <button type="button" onClick={() => navigateToPage('character')} className="min-h-11 inline-flex items-center gap-2 text-sm underline underline-offset-4"><ArrowLeft size={14} aria-hidden="true" />Back to artwork</button>
          </motion.div>
        )}

        {/* PAGE 4: SAVE, HARDWARE SYNC & ORDER PHYSICAL DELIVERY */}
        {currentPage === 'save' && (
          <motion.div
            key="page-save"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            {/* Left Column: Final Custom Enclosure Snapshot + Digital Export + Hardware Sync */}
            <div className="order-2 lg:order-1 lg:col-span-5 space-y-6">
              <section className="studio-dot-mat border border-zinc-200 rounded-2xl overflow-hidden">
                <div className="flex items-center justify-between text-xs font-mono text-zinc-600 px-5 py-3.5 bg-white border-b border-zinc-200">
                  <span className="font-semibold text-zinc-900">
                    {charmLabel || 'Supa Pixel'}
                  </span>
                  <span>
                    Trace / 001 · Digital preview
                  </span>
                </div>

                <Keychain3DStage
                  buffer={buffer}
                  animation={animation}
                  enclosure={LIVE_ORDERS ? enclosure : { ...enclosure, ...TRACE_APPEARANCE }}
                  isPaused={false}
                  osdUntil={0}
                  pulseBurstUntil={previewBurstUntil}
                  onToggleAnimation={() => {
                    playSwitchClick(true);
                    setAnimation((prev) => (prev === 'drift' ? 'bounce' : 'drift'));
                  }}
                  onTriggerWake={handle3dWake}
                  compact={true}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-zinc-200 bg-white">
                  <button
                    type="button"
                    onClick={() => navigateToPage('stage', 'circuit')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-orange-600 transition-colors cursor-pointer"
                  >
                    <CircuitBoard className="w-3.5 h-3.5" />
                    <span>Inspect Final Circuit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateToPage('stage', 'bench')}
                    className="inline-flex items-center gap-1 text-xs text-zinc-600 hover:text-zinc-900 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Edit Shell Design</span>
                  </button>
                </div>
              </section>

              <details className="bg-white border border-zinc-200 rounded-2xl px-5 pb-3">
                <summary>Digital exports, private saves &amp; DIY tools</summary>
                <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-zinc-900">
                    Download, Save &amp; DIY Tools
                  </h2>
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700">
                    <Lock className="w-3 h-3" />
                    <span>{saveAsPublic ? 'Public Link' : 'Private Vault'}</span>
                  </span>
                </div>

                {/* Explicit Private-by-Default Toggle */}
                {cloudUser && (
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-zinc-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setSaveAsPublic(false)}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        !saveAsPublic
                          ? 'bg-zinc-900 text-white shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Private (Only You)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSaveAsPublic(true)}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        saveAsPublic
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Publish to Gallery</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleOpenPngPreview}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-zinc-900 hover:bg-orange-600 rounded-xl cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Preview &amp; download PNG
                </button>

                <button
                  type="button"
                  onClick={handleSaveShareablePreview}
                  disabled={cloudSaving}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-zinc-900 hover:bg-orange-600 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {cloudSaving
                      ? 'Saving...'
                      : cloudUser
                        ? saveAsPublic
                          ? 'Publish to Gallery'
                          : 'Save Privately'
                        : 'Save Preview on This Device'}
                  </span>
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer"
                  >
                    {linkCopied ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span>Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copy Share Link</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setHardwareModalOpen(true)}
                    className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      activeBlueprint.primarySaveAction === 'flash'
                        ? 'bg-orange-600 text-white hover:bg-orange-700'
                        : 'text-zinc-800 bg-white border border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50'
                    }`}
                  >
                    <Cpu className="w-4 h-4" />
                    <span>Send to DIY receiver</span>
                  </button>
                </div>

                {!cloudUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthInitialMode('signin');
                      setAuthModalOpen(true);
                    }}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-zinc-200 hover:border-zinc-300 text-xs text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Cloud className="w-3.5 h-3.5 text-orange-600" />
                      <span>
                        {isSupabaseConfigured
                          ? 'Sign in for Private Cloud Vault'
                          : 'Connect Supabase for Private Cloud Sync'}
                      </span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />
                  </button>
                )}

                {/* Data Privacy & Shared Device Cleanup */}
                <div className="pt-3 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>RLS isolated · Memory-only tokens</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleClearLocalBrowserData}
                    className="text-zinc-500 hover:text-red-600 underline cursor-pointer"
                  >
                    Clear local device data
                  </button>
                </div>
              </div>
              </details>

              {/* Signed-In User's Private Order History (strictly RLS filtered to auth.uid()) */}
              {cloudUser && cloudOrders.length > 0 && (
                <section className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-zinc-900">Your Private Orders</h3>
                    <span className="text-[11px] font-mono text-emerald-700">Account-Only RLS</span>
                  </div>
                  <div className="space-y-2">
                    {cloudOrders.slice(0, 3).map((ord) => (
                      <div
                        key={ord.orderCode}
                        className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-zinc-50 border border-zinc-200/80"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-zinc-900">
                            {ord.orderCode} · {ord.charmLabel}
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate">
                            ×{ord.quantity}
                          </div>
                        </div>
                        <span className="font-mono font-medium text-zinc-900 shrink-0">
                          {formatUsd(ord.totalCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* Right Column: Physical Keychain Delivery Checkout */}
            <div className="order-1 lg:order-2 lg:col-span-7">
              {LIVE_ORDERS ? <DeliveryCheckoutPanel
                buffer={buffer}
                animation={animation}
                charmLabel={charmLabel}
                enclosure={enclosure}
                useCase={activeUseCase}
                onChangeEnclosure={setEnclosure}
                onEditEnclosureClick={() => navigateToPage('stage', 'bench')}
                defaultEmail={cloudUser?.email}
                localDataVersion={localDataVersion}
                onOrderConfirmed={() => {
                  if (cloudUser) refreshCloudCharms();
                }}
              /> : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-300 pb-2">
                    <p className="text-sm text-zinc-700"><strong>Trace / 001</strong> · {charmLabel || 'Custom Charm'}{enclosure.engraving && ` · Engraving: ${enclosure.engraving}`}</p>
                    <button type="button" onClick={() => navigateToPage('stage', 'bench')} className="min-h-11 text-sm underline underline-offset-4">Back to preview</button>
                  </div>
                  <FirstBatchRequest bitmap={buffer} animation={animation} label={charmLabel} enclosure={{ ...enclosure, ...TRACE_APPEARANCE }} price={formatUsd(UNIT_PRICE_CENTS)} />
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* GALLERY PAGE */}
        {currentPage === 'gallery' && (
          <motion.section
            key="page-gallery"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div>
                <div className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-lg inline-flex">
                  <button
                    type="button"
                    onClick={() => setShelfTab('mine')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      shelfTab === 'mine'
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    My Designs
                  </button>
                  <button
                    type="button"
                    onClick={() => setShelfTab('community')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      shelfTab === 'community'
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    Community Gallery
                  </button>
                </div>
                <p className="text-sm text-zinc-600 mt-2">
                  {shelfTab === 'community'
                    ? 'Browse public designs, open a share link, or make your own version.'
                    : cloudUser
                      ? `Synced for ${cloudUser.email} · Click a preview to load or toggle public sharing.`
                      : 'Recent snapshots saved locally. Sign in with Supabase to sync across devices.'}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-mono tabular-nums text-zinc-500">
                  {displayedCharms.length}{' '}
                  {shelfTab === 'community'
                    ? 'public'
                    : cloudUser
                      ? '/ 50 cloud'
                      : '/ 8 local'}
                </span>

                {cloudUser ? (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 hover:bg-zinc-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthInitialMode('signin');
                      setAuthModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-900 bg-white border border-zinc-300 hover:border-zinc-400 hover:bg-zinc-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Cloud className="w-3.5 h-3.5 text-orange-600" />
                    <span>{isSupabaseConfigured ? 'Cloud Sign In' : 'Connect Supabase'}</span>
                  </button>
                )}
              </div>
            </div>

            {cloudNotice && (
              <p className="mb-4 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2">
                {cloudNotice}
              </p>
            )}

            {(shelfTab === 'community' ? galleryReadError : cloudUser && cloudReadError) && (
              <div className="mb-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm" role="status">
                {shelfTab === 'community' ? galleryReadError : cloudReadError}
                <button type="button" className="ml-3 min-h-11 underline" onClick={() => shelfTab === 'community' ? void refreshPublicGallery() : void refreshCloudCharms()}>Retry</button>
              </div>
            )}
            {shelfTab === 'community' && (
              <div className="mb-5 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
                <h3 className="text-base font-semibold text-zinc-900">Share a design with the community</h3>
                <p className="mt-1 text-sm text-zinc-600">Post your current design, or choose a saved design from My Designs. Posting makes a public copy and does not change a private original.</p>
                {!galleryDraft && (
                  <button type="button" disabled={!isSupabaseConfigured} onClick={() => beginGalleryPost()}
                    className="mt-3 min-h-11 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white disabled:bg-zinc-400">
                    Post current design
                  </button>
                )}
                {!isSupabaseConfigured && <p className="mt-2 text-sm">Online posting is unavailable until sign-in is configured.</p>}
                {galleryDraft && (
                  <form onSubmit={publishGalleryPost} className="mt-4 space-y-3">
                    <p className="break-words text-sm font-medium">Design: {galleryDraft.label}</p>
                    <label htmlFor="gallery-caption" className="block text-sm font-medium">Caption (optional)</label>
                    <textarea id="gallery-caption" disabled={gallerySubmitting} maxLength={280} rows={3} value={galleryCaption}
                      aria-describedby="gallery-caption-help" onChange={event => setGalleryCaption(event.target.value)}
                      className="block w-full resize-y rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
                    <p id="gallery-caption-help" className="text-xs text-zinc-600">{galleryCaption.length}/280. Your design, label, engraving, and caption will be public.</p>
                    <div className="flex flex-wrap items-center gap-3">
                      {!cloudUser ? (
                        <button type="button" onClick={() => { setAuthInitialMode('signin'); setAuthModalOpen(true); }}
                          className="min-h-11 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white">Sign in to post</button>
                      ) : (
                        <button type="submit" disabled={gallerySubmitting}
                          className="min-h-11 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white disabled:bg-zinc-400">
                          {gallerySubmitting ? 'Publishing…' : 'Publish publicly'}
                        </button>
                      )}
                      <button type="button" disabled={gallerySubmitting} onClick={() => { setGalleryDraft(null); setGalleryCaption(''); }}
                        className="min-h-11 px-2 text-sm underline">Cancel</button>
                    </div>
                  </form>
                )}
                <p role="status" className="mt-2 text-sm text-zinc-700">{galleryPostStatus}</p>
                {galleryManualLink && <input aria-label="Public design link" readOnly value={galleryManualLink}
                  onFocus={event => event.currentTarget.select()} className="mt-2 w-full rounded border border-zinc-300 p-2 text-sm" />}
              </div>
            )}
            {displayedCharms.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 bg-white/70 px-6 py-12 text-center">
                <p className="text-sm font-medium text-zinc-700">
                  {shelfTab === 'community'
                    ? (galleryReadError ? 'Gallery unavailable' : 'No public community charms yet')
                    : 'No saved previews yet'}
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  {shelfTab === 'community'
                    ? 'Publish a charm to appear in the community showcase.'
                    : 'Click "Save Preview" to generate a framed keychain card and store it here.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {displayedCharms.map((item) => (
                  <div
                    key={item.id}
                    className="group rounded-xl bg-white border border-zinc-200 overflow-hidden transition-transform duration-150 hover:-translate-y-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadSaved(item)}
                      className="block w-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-orange-600"
                    >
                      <div className="aspect-[4/3] bg-zinc-100 overflow-hidden">
                        {item.previewDataUrl ? (
                          <img
                            src={item.previewDataUrl}
                            alt={`${item.label} saved preview`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400 font-mono">
                            128 × 64 Preview
                          </div>
                        )}
                      </div>
                    </button>
                    {shelfTab === 'community' && item.caption && (
                      <p className="whitespace-pre-wrap break-words px-4 pt-3 text-sm text-zinc-700">
                        {item.caption}
                      </p>
                    )}
                    {shelfTab === 'community' && galleryPublicLink(item) && (
                      <div className="flex flex-wrap gap-2 px-4 pt-2 text-xs">
                        <a href={galleryPublicLink(item)} className="inline-flex min-h-11 items-center underline">Open design</a>
                        <button type="button" onClick={() => void copyGalleryLink(item)} className="min-h-11 underline">Copy public link</button>
                      </div>
                    )}
                    {shelfTab === 'mine' && (
                      <button type="button" disabled={!isSupabaseConfigured} onClick={() => beginGalleryPost(item)}
                        className="mx-4 mt-2 min-h-11 text-xs underline disabled:opacity-50" aria-label={`Post ${item.label} to gallery`}>Post to gallery</button>
                    )}
                    <div className="px-4 py-3 flex items-center justify-between gap-2 border-t border-zinc-100">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-zinc-900 truncate">
                          {item.label}
                        </div>
                        <div className="text-xs text-zinc-500 font-mono truncate">
                          {item.animation === 'drift' ? '01 · Drift' : '02 · Bounce'}
                          {item.enclosure
                            ? ` · ${ENCLOSURE_FINISHES[item.enclosure.finish].name}`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.source === 'community' ? (
                          <button
                            type="button"
                            onClick={() => handleLoadSaved(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-zinc-100 hover:bg-zinc-200 text-zinc-800 transition-colors cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3 text-orange-600" />
                            <span>Remix</span>
                          </button>
                        ) : (
                          <>
                            {item.source === 'cloud' && (
                              <button
                                type="button"
                                onClick={() => handleToggleCloudVisibility(item)}
                                title={
                                  item.isPublic
                                    ? 'Public share link active'
                                    : 'Private to your account'
                                }
                                aria-label={item.isPublic ? 'Make private' : 'Make public'}
                                className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
                              >
                                {item.isPublic ? (
                                  <Globe className="w-4 h-4 text-emerald-600" />
                                ) : (
                                  <Lock className="w-4 h-4 text-zinc-400" />
                                )}
                              </button>
                            )}
                            {item.previewDataUrl && (
                              <a
                                href={item.previewDataUrl}
                                download={`${item.label.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'charm'}.png`}
                                aria-label={`Download ${item.label} PNG`}
                                className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
                              >
                                <Download className="w-4 h-4" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteSaved(item)}
                              aria-label={`Remove ${item.label}`}
                              className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.section>
        )}
      </main>
      )}

      <footer className="border-t border-zinc-300 mt-12">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
          <span>Supa Pixel · Handmade OLED charms</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigateToPage('stage', 'circuit')}
              className="hover:text-zinc-900 transition-colors cursor-pointer"
            >
              Final Circuit
            </button>
            <button
              type="button"
              onClick={() => navigateToPage('stage', 'bench')}
              className="hover:text-zinc-900 transition-colors cursor-pointer"
            >
              Enclosure Designer
            </button>
            <button
              type="button"
              onClick={() => navigateToPage('save')}
              className="hover:text-zinc-900 transition-colors cursor-pointer"
            >
              Save Your Charm
            </button>
            <button
              type="button"
              onClick={() => navigateToPage('gallery')}
              className="hover:text-zinc-900 transition-colors cursor-pointer"
            >
              Gallery
            </button>
          </div>
        </div>
      </footer>

      {shareOpenError && (
        <div className="fixed inset-x-3 bottom-20 z-40 mx-auto flex max-w-lg items-center gap-3 rounded border border-amber-300 bg-white px-4 py-3 text-sm text-zinc-900" role="status">
          <span>{shareOpenError}</span>
          <button type="button" className="min-h-11 shrink-0 underline" onClick={() => setShareOpenError('')}>Dismiss</button>
        </div>
      )}
      {openingSharedCharm && <div className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-lg rounded border border-zinc-300 bg-white p-4 text-sm" role="status">Opening shared charm…</div>}
      <PreviewExportModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        previewDataUrl={modalPreviewUrl}
        shareUrl={modalShareUrl}
        shareStatus={modalShareStatus}
        charmLabel={charmLabel}
        animation={animation}
      />

      <CloudAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={refreshCloudCharms}
        initialMode={authInitialMode}
      />

      <HardwareSyncModal
        isOpen={hardwareModalOpen}
        onClose={() => setHardwareModalOpen(false)}
        buffer={buffer}
        animation={animation}
        charmLabel={charmLabel}
        onRemoteButtonPress={() =>
          setAnimation((prev) => (prev === 'drift' ? 'bounce' : 'drift'))
        }
      />

      <StudioGuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        activeUseCase={activeUseCase}
        onSelectUseCase={(id) => {
          applyUseCaseBlueprint(id);
          navigateToPage('character');
        }}
      />
    </div>
  );
}
