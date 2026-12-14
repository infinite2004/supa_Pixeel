import {
  EnclosureButtonAccent,
  EnclosureDesign,
  EnclosureFinish,
  EnclosureMount,
  EnclosureSilhouette,
} from '../types/charm';

export const DEFAULT_ENCLOSURE_DESIGN: EnclosureDesign = {
  finish: 'matte-black',
  silhouette: 'beveled',
  lanyardMount: 'top-loop',
  buttonAccent: 'orange',
  showScrews: true,
  engraving: '',
};

export interface FinishStyleMeta {
  id: EnclosureFinish;
  name: string;
  material: string;
  swatchBg: string;
  shellGradientCss: string;
  ringColorCss: string;
  textColorCss: string;
  accentLabelCss: string;
  screwColorCss: string;
  eyeletBgCss: string;
  canvasStops: [string, string, string];
  canvasStroke: string;
  canvasLabelColor: string;
  canvasScrewFill: string;
  isTranslucent?: boolean;
}

export const ENCLOSURE_FINISHES: Record<EnclosureFinish, FinishStyleMeta> = {
  'matte-black': {
    id: 'matte-black',
    name: 'Matte Black',
    material: 'Anodized 6061 Alloy',
    swatchBg: 'bg-zinc-900 border-zinc-700',
    shellGradientCss: 'bg-gradient-to-b from-zinc-700 via-zinc-900 to-zinc-950',
    ringColorCss: 'ring-white/15',
    textColorCss: 'text-zinc-400',
    accentLabelCss: 'text-zinc-300',
    screwColorCss: 'bg-zinc-700 ring-zinc-950',
    eyeletBgCss: 'bg-zinc-800 ring-white/10',
    canvasStops: ['#27272A', '#18181B', '#09090B'],
    canvasStroke: 'rgba(255, 255, 255, 0.14)',
    canvasLabelColor: '#A1A1AA',
    canvasScrewFill: '#3F3F46',
  },
  'brushed-alu': {
    id: 'brushed-alu',
    name: 'Brushed Silver',
    material: 'Bead-Blasted Aluminum',
    swatchBg: 'bg-zinc-300 border-zinc-400',
    shellGradientCss: 'bg-gradient-to-b from-zinc-100 via-zinc-300 to-zinc-400',
    ringColorCss: 'ring-zinc-900/15',
    textColorCss: 'text-zinc-700',
    accentLabelCss: 'text-zinc-800',
    screwColorCss: 'bg-zinc-500 ring-zinc-700/60',
    eyeletBgCss: 'bg-zinc-300 ring-zinc-500/40',
    canvasStops: ['#F4F4F5', '#D4D4D8', '#A1A1AA'],
    canvasStroke: 'rgba(24, 24, 27, 0.2)',
    canvasLabelColor: '#3F3F46',
    canvasScrewFill: '#71717A',
  },
  'clear-dev': {
    id: 'clear-dev',
    name: 'Clear Dev Shell',
    material: 'Smoked Polycarbonate + PCB',
    swatchBg: 'bg-emerald-900/90 border-amber-400',
    shellGradientCss:
      'bg-gradient-to-b from-emerald-950/90 via-[#0d2218]/95 to-zinc-950/95 border border-[#d4af37]/50',
    ringColorCss: 'ring-[#d4af37]/50',
    textColorCss: 'text-[#d4af37]',
    accentLabelCss: 'text-[#facc15]',
    screwColorCss: 'bg-[#d4af37] ring-zinc-950',
    eyeletBgCss: 'bg-[#0d1f16] ring-[#d4af37]/60',
    canvasStops: ['#122B1E', '#0B1D14', '#06110B'],
    canvasStroke: 'rgba(212, 175, 55, 0.55)',
    canvasLabelColor: '#EAB308',
    canvasScrewFill: '#D4AF37',
    isTranslucent: true,
  },
  'frosted-clear': {
    id: 'frosted-clear',
    name: 'Frosted Clear',
    material: 'Translucent neutral shell study',
    swatchBg: 'bg-zinc-200 border-zinc-400',
    shellGradientCss: 'bg-gradient-to-b from-white/90 via-zinc-200/90 to-zinc-400/70 border border-zinc-500/40',
    ringColorCss: 'ring-zinc-500/40',
    textColorCss: 'text-zinc-800',
    accentLabelCss: 'text-zinc-900',
    screwColorCss: 'bg-zinc-500 ring-zinc-700/60',
    eyeletBgCss: 'bg-zinc-300 ring-zinc-500/40',
    canvasStops: ['#F9F9FA', '#DEE0E3', '#A7A9AD'],
    canvasStroke: 'rgba(63, 63, 70, 0.44)',
    canvasLabelColor: '#27272A',
    canvasScrewFill: '#71717A',
  },
  terracotta: {
    id: 'terracotta',
    name: 'Studio Orange',
    material: 'Cerakote Matte Coral',
    swatchBg: 'bg-orange-600 border-orange-400',
    shellGradientCss: 'bg-gradient-to-b from-orange-500 via-orange-600 to-orange-800',
    ringColorCss: 'ring-white/25',
    textColorCss: 'text-orange-100',
    accentLabelCss: 'text-white',
    screwColorCss: 'bg-zinc-900 ring-orange-950',
    eyeletBgCss: 'bg-orange-700 ring-white/20',
    canvasStops: ['#F97316', '#EA580C', '#9A3412'],
    canvasStroke: 'rgba(255, 255, 255, 0.24)',
    canvasLabelColor: '#FFEDD5',
    canvasScrewFill: '#27272A',
  },
  cobalt: {
    id: 'cobalt',
    name: 'Deep Cobalt',
    material: 'Anodized Slate Blue',
    swatchBg: 'bg-sky-800 border-sky-500',
    shellGradientCss: 'bg-gradient-to-b from-sky-700 via-sky-900 to-slate-950',
    ringColorCss: 'ring-sky-300/20',
    textColorCss: 'text-sky-200/80',
    accentLabelCss: 'text-sky-100',
    screwColorCss: 'bg-slate-300 ring-slate-900',
    eyeletBgCss: 'bg-sky-900 ring-sky-300/25',
    canvasStops: ['#0369A1', '#0C4A6E', '#082F49'],
    canvasStroke: 'rgba(125, 211, 252, 0.28)',
    canvasLabelColor: '#BAE6FD',
    canvasScrewFill: '#CBD5E1',
  },
};

export const SILHOUETTE_META: Record<
  EnclosureSilhouette,
  { id: EnclosureSilhouette; label: string; detail: string; radiusClass: string; canvasRadius: number }
> = {
  beveled: {
    id: 'beveled',
    label: 'Rounded',
    detail: '24px Studio Corner',
    radiusClass: 'rounded-[28px]',
    canvasRadius: 36,
  },
  pill: {
    id: 'pill',
    label: 'Capsule',
    detail: 'Smooth Pill Cut',
    radiusClass: 'rounded-[44px]',
    canvasRadius: 68,
  },
  chamfered: {
    id: 'chamfered',
    label: 'Chamfer',
    detail: 'Machined Technical Edge',
    radiusClass: 'rounded-xl',
    canvasRadius: 16,
  },
};

export const MOUNT_META: Record<
  EnclosureMount,
  { id: EnclosureMount; label: string; detail: string }
> = {
  'top-loop': { id: 'top-loop', label: 'Top Center', detail: 'Classic upright hang' },
  'corner-eyelet': { id: 'corner-eyelet', label: 'Corner Lug', detail: 'Diagonal charm hang' },
  'side-lug': { id: 'side-lug', label: 'Side Strap', detail: 'Lanyard loop left' },
};

export const BUTTON_ACCENT_META: Record<
  EnclosureButtonAccent,
  { id: EnclosureButtonAccent; label: string; btnCss: string; canvasColor: string }
> = {
  orange: {
    id: 'orange',
    label: 'Studio Orange',
    btnCss: 'from-orange-500 to-orange-700 ring-orange-400/30 hover:from-orange-400 hover:to-orange-600',
    canvasColor: '#EA580C',
  },
  brass: {
    id: 'brass',
    label: 'Machined Brass',
    btnCss: 'from-amber-400 to-amber-600 ring-amber-300/40 hover:from-amber-300 hover:to-amber-500',
    canvasColor: '#D97706',
  },
  silver: {
    id: 'silver',
    label: 'Brushed Steel',
    btnCss: 'from-zinc-200 to-zinc-400 ring-white/40 hover:from-zinc-100 hover:to-zinc-300',
    canvasColor: '#D4D4D8',
  },
  stealth: {
    id: 'stealth',
    label: 'Stealth Black',
    btnCss: 'from-zinc-700 to-zinc-900 ring-zinc-600/40 hover:from-zinc-600 hover:to-zinc-800',
    canvasColor: '#27272A',
  },
};

export function sanitizeEnclosureDesign(input?: Partial<EnclosureDesign> | null): EnclosureDesign {
  const finish: EnclosureFinish =
    input?.finish && Object.hasOwn(ENCLOSURE_FINISHES, input.finish) ? input.finish : DEFAULT_ENCLOSURE_DESIGN.finish;
  const silhouette: EnclosureSilhouette =
    input?.silhouette && Object.hasOwn(SILHOUETTE_META, input.silhouette)
      ? input.silhouette
      : DEFAULT_ENCLOSURE_DESIGN.silhouette;
  const lanyardMount: EnclosureMount =
    input?.lanyardMount && Object.hasOwn(MOUNT_META, input.lanyardMount)
      ? input.lanyardMount
      : DEFAULT_ENCLOSURE_DESIGN.lanyardMount;
  const buttonAccent: EnclosureButtonAccent =
    input?.buttonAccent && Object.hasOwn(BUTTON_ACCENT_META, input.buttonAccent)
      ? input.buttonAccent
      : DEFAULT_ENCLOSURE_DESIGN.buttonAccent;

  return {
    finish,
    silhouette,
    lanyardMount,
    buttonAccent,
    showScrews: typeof input?.showScrews === 'boolean' ? input.showScrews : true,
    engraving: typeof input?.engraving === 'string' ? input.engraving.slice(0, 14) : '',
  };
}
