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
    label: '1. Character',
    heading: 'Choose or upload your character',
    subheading: 'Drop any PNG, JPG, WebP, or SVG—or pick a built-in charm to start.',
  },
  {
    id: 'tune',
    stepNum: 2,
    label: '2. Tune',
    heading: 'Tune pixels & touch up details',
    subheading: 'Dial in dithering, framing, contrast, or paint individual 128 × 64 pixels.',
  },
  {
    id: 'stage',
    stepNum: 3,
    label: '3. Shell',
    heading: 'Design your enclosure, test AR & inspect the final circuit',
    subheading:
      'Customize shell material, silhouette, keyring mount, and switch accent while inspecting the wired PCB and AR view.',
  },
  {
    id: 'save',
    stepNum: 4,
    label: '4. Save',
    heading: 'Save your charm',
    subheading:
      'Download a PNG of your design or open the tools for a compatible DIY board.',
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

  const [currentPage, setCurrentPage] = useState<StudioPage>('character');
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
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalPreviewUrl, setModalPreviewUrl] = useState('');
  const [modalShareUrl, setModalShareUrl] = useState('');
  const [hardwareModalOpen, setHardwareModalOpen] = useState(false);

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'signin' | 'update_password'>('signin');
  const [cloudCharms, setCloudCharms] = useState<SavedCharm[]>([]);
  const [communityCharms, setCommunityCharms] = useState<SavedCharm[]>([]);
  const [cloudOrders, setCloudOrders] = useState<ConfirmedOrder[]>([]);
  const [saveAsPublic, setSaveAsPublic] = useState(false); // Private by default!
  const [shelfTab, setShelfTab] = useState<'mine' | 'community'>('mine');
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

  const navigateToPage = useCallback((page: StudioPage, nextStageMode?: StageMode) => {
    if (nextStageMode) {
      setStageMode(nextStageMode);
    }
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const refreshCloudCharms = useCallback(async () => {
    if (!supabase) return;
    try {
      const [mine, community, orders] = await Promise.all([
        listUserCloudCharms(),
        listPublicCommunityCharms(),
        fetchUserCloudOrders(),
      ]);
      setCloudCharms(mine);
      setCommunityCharms(community);
      setCloudOrders(orders);
    } catch {
      // Keep local view intact if offline
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getUser().then(({ data }) => {
      setCloudUser(data.user ?? null);
      if (data.user) refreshCloudCharms();
    });

    listPublicCommunityCharms().then(setCommunityCharms).catch(() => {});

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setCloudUser(session?.user ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        setAuthInitialMode('update_password');
        setAuthModalOpen(true);
      }
      if (session?.user) {
        refreshCloudCharms();
      } else {
        setCloudCharms([]);
        setCloudOrders([]);
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [refreshCloudCharms]);

  const reprocessCurrentSource = useCallback((nextOptions: ProcessingOptions) => {
    if (!sourceMediaRef.current) return;
    const nextBuf = imageToOledBuffer(sourceMediaRef.current, nextOptions);
    setBuffer(nextBuf);
  }, []);

  useEffect(() => {
    let active = true;

    const hydrate = async () => {
      const params = new URLSearchParams(window.location.search);
      const slug = params.get('c');

      if (slug && isSupabaseConfigured) {
        const cloudCharm = await fetchPublicCharmBySlug(slug);
        if (active && cloudCharm) {
          const decoded = decodeCharmPayload(cloudCharm.hashData);
          if (decoded) {
            setBuffer(decoded.buffer);
            setAnimation(cloudCharm.animation);
            setCharmLabel(cloudCharm.label);
            setEnclosure(cloudCharm.enclosure ?? decoded.enclosure);
            if (cloudCharm.useCase) setActiveUseCase(cloudCharm.useCase);
            setActivePresetId(null);
            setUploadedFileName('Shared Cloud Charm');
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
        if (active && decoded) {
          setBuffer(decoded.buffer);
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

      if (!active) return;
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
      setBuffer(imageToOledBuffer(canvas, initialOptions));
    };

    hydrate();
    return () => {
      active = false;
    };
  }, []);

  const handleSelectStarter = (charm: StarterCharm) => {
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
    setBuffer(imageToOledBuffer(canvas, nextOptions));
  };

  const processUploadedFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setUploadError('Please choose an image file (PNG, JPG, WebP, or SVG).');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Image exceeds 5 MB limit. Please pick a smaller file.');
      return;
    }
    setUploadError(null);

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      sourceMediaRef.current = img;
      setActivePresetId(null);
      setUploadedFileName(file.name);
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 28);
      setCharmLabel(cleanName || 'Custom Upload');
      const nextBuf = imageToOledBuffer(img, options);
      setBuffer(nextBuf);
      setEditorTab('convert');
      URL.revokeObjectURL(objectUrl);
    };
    img.onerror = () => {
      setUploadError('Unable to read this image. Try another PNG or JPG.');
      URL.revokeObjectURL(objectUrl);
    };
    img.src = objectUrl;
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
      setBuffer((prev) => prev.map((v) => (v ? 0 : 1)));
    }
  };

  const currentShareUrl = useMemo(() => {
    const payload = encodeCharmPayload(buffer, animation, charmLabel, enclosure);
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}#charm=${payload}`;
  }, [buffer, animation, charmLabel, enclosure]);

  const applyUseCaseBlueprint = (useCaseId: UseCaseId) => {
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
    setBuffer(imageToOledBuffer(canvas, nextOpts));
  };

  const applyPixelBadgeStamp = (
    headline = badgeHeadline,
    subtitle = badgeSubtitle,
    style = badgeStyle
  ) => {
    setUploadError(null);
    setActivePresetId(null);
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
    setBuffer(imageToOledBuffer(canvas, nextOptions));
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
    setModalOpen(true);
  };

  const handleSaveShareablePreview = async () => {
    const previewUrl = renderShareablePng(buffer, animation, charmLabel, enclosure);
    const payload = encodeCharmPayload(buffer, animation, charmLabel, enclosure);
    let shareUrl = `${window.location.origin}${window.location.pathname}#charm=${payload}`;

    window.history.replaceState(null, '', `${window.location.pathname}#charm=${payload}`);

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
        if (savedCloud.isPublic) {
          setCommunityCharms((prev) => [savedCloud, ...prev]);
          if (savedCloud.slug) {
            shareUrl = `${window.location.origin}${window.location.pathname}?c=${savedCloud.slug}`;
          }
        }
      } catch (err) {
        setCloudNotice(err instanceof Error ? err.message : 'Cloud save failed. You can still download your preview.');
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
    setModalShareUrl(shareUrl);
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
    const decoded = decodeCharmPayload(saved.hashData);
    if (!decoded) return;
    setBuffer(decoded.buffer);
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
    setCloudUser(null);
    setCloudCharms([]);
    setCloudOrders([]);
    setSaveAsPublic(false);
  };

  const handleResetToDefault = () => {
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
  const currentStepIndex = activePageMeta ? activePageMeta.stepNum : 0;
  const activeBlueprint = USE_CASE_BLUEPRINTS[activeUseCase];
  const powerStats = useMemo(() => estimateOledPowerStats(buffer), [buffer]);

  return (
    <div className="min-h-screen flex flex-col bg-zinc-100 text-zinc-900">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-zinc-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigateToPage('character')}
            className="text-lg font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 cursor-pointer hover:text-orange-600 transition-colors"
          >
            Supa Pixel
          </button>

          <nav
            aria-label="Studio pages"
            className="hidden lg:flex items-center gap-5 text-sm font-medium"
          >
            {STUDIO_PAGES.map((page) => {
              const active = currentPage === page.id;
              return (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => navigateToPage(page.id)}
                  className={`py-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-zinc-900 border-orange-600 font-semibold'
                      : 'text-zinc-500 border-transparent hover:text-zinc-900'
                  }`}
                >
                  {page.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => navigateToPage('gallery')}
              className={`py-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 ${
                currentPage === 'gallery'
                  ? 'text-zinc-900 border-orange-600 font-semibold'
                  : 'text-zinc-500 border-transparent hover:text-zinc-900'
              }`}
            >
              Gallery
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-label="How It Works"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-4 h-4 text-orange-600" />
              <span className="hidden sm:inline">How It Works</span>
            </button>

            <button
              type="button"
              onClick={handleOpenPngPreview}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-zinc-900 hover:bg-orange-600 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
            >
              {cloudUser && !saveAsPublic ? <Lock className="w-3.5 h-3.5" /> : <Share2 className="w-4 h-4" />}
              <span>
                Preview PNG
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Standalone Page Container */}
      <main id="top" className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-7 sm:py-9">
        {/* 4-Step Studio Page Stepper Strip */}
        {currentPage !== 'gallery' ? (
          <div className="mb-8 space-y-5">
            <div className="bg-white border border-zinc-200 rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 basis-full sm:basis-0 sm:flex-1 min-w-0">
                {STUDIO_PAGES.map((page) => {
                  const isActive = currentPage === page.id;
                  const isDone = currentStepIndex > page.stepNum;
                  return (
                    <button
                      key={page.id}
                      type="button"
                      onClick={() => navigateToPage(page.id)}
                      aria-current={isActive ? 'step' : undefined}
                      className={`px-3 py-2.5 rounded-xl text-xs font-medium text-left transition-colors cursor-pointer flex items-center justify-between gap-1 min-h-11 ${
                        isActive
                          ? 'bg-zinc-900 text-white'
                          : isDone
                            ? 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200/70'
                            : 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
                      }`}
                    >
                      <span>{page.label}</span>
                      {isDone && !isActive && (
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pr-1">
                <button
                  type="button"
                  onClick={() => navigateToPage('gallery')}
                  className="lg:hidden px-3 py-2 text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  Gallery
                </button>
                <button
                  type="button"
                  onClick={handleResetToDefault}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 rounded-xl hover:bg-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {activePageMeta && (
              <div className="space-y-3">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono text-orange-600 font-medium">
                      Page {activePageMeta.stepNum} of 4 · {activeBlueprint.title} ·{' '}
                      {charmLabel || 'Supa Pixel'}
                    </p>
                    <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 text-balance">
                      {activePageMeta.heading}
                    </h1>
                    <p className="mt-1.5 text-sm sm:text-base text-zinc-600 max-w-2xl">
                      {activePageMeta.subheading}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-mono text-zinc-500 shrink-0">
                    <span>{ENCLOSURE_FINISHES[enclosure.finish].name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{SILHOUETTE_META[enclosure.silhouette].label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{animation === 'drift' ? '01 Drift' : '02 Bounce'}</span>
                  </div>
                </div>

                {/* Guided Step Advice Bar tailored to the active Use Case */}
                <div className="rounded-xl bg-white border border-zinc-200/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-700">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                    <span>
                      <strong className="font-semibold text-zinc-900">Guided Tip:</strong>{' '}
                      {activeBlueprint.stepGuidance[currentPage as Exclude<StudioPage, 'gallery'>]}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-700 shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Private by default · Zero raw photo uploads</span>
                  </div>
                </div>
              </div>
            )}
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
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900">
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
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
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
                  onClick={() => navigateToPage('tune')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-zinc-900 hover:bg-orange-600 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Next: Tune Artwork</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
            </div>
            {/* End-to-End Use-Case Blueprints Strip */}
            <section className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 space-y-3">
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
            </section>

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
                  <span>Back: Character</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateToPage('stage')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-zinc-900 hover:bg-orange-600 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Next: Shell &amp; Circuit</span>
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
                <PixelTouchUpPad buffer={buffer} onChangeBuffer={setBuffer} />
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
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Interactive Bench / AR / Final Wired Circuit Stage (8 cols) */}
              <div className="lg:col-span-8">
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
              <aside className="lg:col-span-4 bg-white border border-zinc-200 rounded-2xl p-5 space-y-5">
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
              </aside>
            </div>

            {/* Bottom Page Navigation */}
            <div className="bg-white border border-zinc-200 rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => navigateToPage('tune')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back: Tune Pixels</span>
              </button>

              <button
                type="button"
                onClick={() => navigateToPage('save')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-zinc-900 hover:bg-orange-600 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Next: Save Your Charm</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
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
            <div className="lg:col-span-5 space-y-6">
              <section className="studio-dot-mat border border-zinc-200 rounded-2xl overflow-hidden">
                <div className="flex items-center justify-between text-xs font-mono text-zinc-600 px-5 py-3.5 bg-white border-b border-zinc-200">
                  <span className="font-semibold text-zinc-900">
                    {charmLabel || 'Supa Pixel'}
                  </span>
                  <span>
                    {ENCLOSURE_FINISHES[enclosure.finish].name} ·{' '}
                    {SILHOUETTE_META[enclosure.silhouette].label}
                  </span>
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

              <section className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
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
                    <span>Flash DIY Board</span>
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
              </section>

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
            <div className="lg:col-span-7">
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
                <section className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-2">
                  <h2 className="text-base font-semibold">Physical orders aren’t open yet</h2>
                  <p className="text-sm text-zinc-600">You can still design your charm and download a PNG. This preview does not collect payment or shipping details.</p>
                </section>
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
                    {cloudUser ? 'Cloud Library' : 'Saved Previews'}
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
                    ? 'Public charms & enclosures shared via Supabase. Click any charm to remix it.'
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

            {displayedCharms.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 bg-white/70 px-6 py-12 text-center">
                <p className="text-sm font-medium text-zinc-700">
                  {shelfTab === 'community'
                    ? 'No public community charms yet'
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

      <footer className="border-t border-zinc-200 bg-white mt-12">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
          <span>Supa Pixel · 128 × 64 3D OLED Keychain</span>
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

      <PreviewExportModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        previewDataUrl={modalPreviewUrl}
        shareUrl={modalShareUrl || currentShareUrl}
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
