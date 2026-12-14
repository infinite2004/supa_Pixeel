export type AnimationMode = 'drift' | 'bounce';

export type ConversionMode = 'dither' | 'threshold';

export type FitMode = 'contain' | 'cover';

export type StageMode = 'bench' | 'ar' | 'circuit';

export type StudioPage = 'character' | 'tune' | 'stage' | 'save' | 'gallery';

export type EnclosureFinish =
  | 'matte-black'
  | 'brushed-alu'
  | 'clear-dev'
  | 'frosted-clear'
  | 'terracotta'
  | 'cobalt';

export type EnclosureSilhouette = 'beveled' | 'pill' | 'chamfered';

export type EnclosureMount = 'top-loop' | 'corner-eyelet' | 'side-lug';

export type EnclosureButtonAccent = 'orange' | 'brass' | 'silver' | 'stealth';

export interface EnclosureDesign {
  finish: EnclosureFinish;
  silhouette: EnclosureSilhouette;
  lanyardMount: EnclosureMount;
  buttonAccent: EnclosureButtonAccent;
  showScrews: boolean;
  engraving: string;
}

export type UseCaseId = 'bag-charm' | 'desk-pet' | 'smart-badge' | 'dev-kit';

export type PaymentMethod = 'cod' | 'card';

export interface ProcessingOptions {
  conversion: ConversionMode;
  threshold: number; // 32 - 224
  fit: FitMode;
  invert: boolean;
  zoom?: number; // 0.6 - 2.5
  offsetX?: number; // -40 - 40 OLED px
  offsetY?: number; // -24 - 24 OLED px
  contrast?: number; // 50 - 200 (%)
}

export interface StarterCharm {
  id: string;
  name: string;
  subtitle: string;
  defaultConversion: ConversionMode;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
}

export interface SavedCharm {
  caption?: string;
  id: string;
  slug?: string;
  label: string;
  animation: AnimationMode;
  enclosure?: EnclosureDesign;
  useCase?: UseCaseId;
  createdAt: number;
  hashData: string;
  previewDataUrl: string;
  isPublic?: boolean;
  previewStoragePath?: string | null;
  remixCount?: number;
  source?: 'local' | 'cloud' | 'community';
}

export interface OrderInput {
  charmLabel: string;
  animation: AnimationMode;
  bitmapRle: string;
  enclosure: EnclosureDesign;
  useCase?: UseCaseId;
  quantity: number;
  paymentMethod: PaymentMethod;
  customerName: string;
  customerEmail: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
}

export interface ConfirmedOrder {
  orderCode: string;
  createdAt: number;
  charmLabel: string;
  animation: AnimationMode;
  enclosure: EnclosureDesign;
  useCase?: UseCaseId;
  quantity: number;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  paymentMethod: PaymentMethod;
  customerName: string;
  city: string;
  postalCode: string;
  status: string;
  persistedToCloud: boolean;
}
