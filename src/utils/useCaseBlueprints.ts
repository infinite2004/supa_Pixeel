import {
  AnimationMode,
  EnclosureDesign,
  ProcessingOptions,
  StageMode,
  UseCaseId,
} from '../types/charm';

export interface UseCaseBlueprint {
  id: UseCaseId;
  title: string;
  tagline: string;
  idealFor: string;
  starterId: string;
  defaultLabel: string;
  animation: AnimationMode;
  recommendedStageMode: StageMode;
  primarySaveAction: 'order' | 'flash' | 'share';
  processing: ProcessingOptions;
  enclosure: EnclosureDesign;
  badgeTemplate: {
    headline: string;
    subtitle: string;
    style: 'pet-tag' | 'name-badge' | 'desk-banner';
  };
  stepGuidance: {
    character: string;
    tune: string;
    stage: string;
    save: string;
  };
}

export const USE_CASE_BLUEPRINTS: Record<UseCaseId, UseCaseBlueprint> = {
  'bag-charm': {
    id: 'bag-charm',
    title: 'Bag Charm & Pet Tag',
    tagline: 'Backpack flair or pet collar ID',
    idealFor: 'Keys, backpacks, luggage, and pet collars with crisp pixel mascots or return info.',
    starterId: 'cat-loaf',
    defaultLabel: 'Miso Tag',
    animation: 'drift',
    recommendedStageMode: 'bench',
    primarySaveAction: 'order',
    processing: {
      conversion: 'threshold',
      threshold: 128,
      fit: 'contain',
      invert: false,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      contrast: 110,
    },
    enclosure: {
      finish: 'terracotta',
      silhouette: 'beveled',
      lanyardMount: 'top-loop',
      buttonAccent: 'silver',
      showScrews: true,
      engraving: 'MISO · HOME',
    },
    badgeTemplate: {
      headline: 'MISO',
      subtitle: 'IF FOUND 555-0192',
      style: 'pet-tag',
    },
    stepGuidance: {
      character: 'Upload a pet photo or stamp a scannable contact tag with the Badge Maker.',
      tune: 'Keep lit pixels under 35% for 20+ hours of collar/bag runtime between USB-C charges.',
      stage: 'Test the top steel split-ring in 3D Studio and check sizing in AR Hand View.',
      save: 'Save privately to your vault or order a weather-sealed Studio Orange keychain delivered pre-flashed.',
    },
  },
  'desk-pet': {
    id: 'desk-pet',
    title: 'Desk Companion',
    tagline: 'Animated pixel buddy via USB-C',
    idealFor: 'Mechanical keyboard desks, monitor risers, and ambient always-on USB-C pixel companions.',
    starterId: 'pocket-bot',
    defaultLabel: 'Desk Bot',
    animation: 'bounce',
    recommendedStageMode: 'bench',
    primarySaveAction: 'flash',
    processing: {
      conversion: 'threshold',
      threshold: 124,
      fit: 'contain',
      invert: false,
      zoom: 1.1,
      offsetX: 0,
      offsetY: 0,
      contrast: 120,
    },
    enclosure: {
      finish: 'brushed-alu',
      silhouette: 'chamfered',
      lanyardMount: 'corner-eyelet',
      buttonAccent: 'brass',
      showScrews: true,
      engraving: 'BOT-01 · USB',
    },
    badgeTemplate: {
      headline: 'FOCUS',
      subtitle: 'DESK BUDDY · V1.2',
      style: 'desk-banner',
    },
    stepGuidance: {
      character: 'Pick Pocket Bot, upload a pixel sprite, or generate a desk status nameplate.',
      tune: 'Choose Bounce & Wave with sharp 1-bit threshold so edges pop cleanly on machined silver.',
      stage: 'Inspect the Chamfered CNC aluminum angle and press Brass SW1 in 3D to switch modes.',
      save: 'Plug in USB-C to flash straight from your browser or order a machined Brushed Silver dock unit.',
    },
  },
  'smart-badge': {
    id: 'smart-badge',
    title: 'Smart Event Badge',
    tagline: 'Interactive conference lanyard ID',
    idealFor: 'Hackathons, maker fairs, and meetups with tap-to-wake OLED handle & project branding.',
    starterId: 'espresso-cup',
    defaultLabel: 'Alex Badge',
    animation: 'drift',
    recommendedStageMode: 'ar',
    primarySaveAction: 'share',
    processing: {
      conversion: 'dither',
      threshold: 128,
      fit: 'contain',
      invert: false,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      contrast: 115,
    },
    enclosure: {
      finish: 'cobalt',
      silhouette: 'pill',
      lanyardMount: 'side-lug',
      buttonAccent: 'silver',
      showScrews: false,
      engraving: '@MAKER · HI',
    },
    badgeTemplate: {
      headline: '@ALEX',
      subtitle: 'HARDWARE + AI',
      style: 'name-badge',
    },
    stepGuidance: {
      character: 'Use the Badge Maker to stamp your handle & role cleanly, or dither your avatar.',
      tune: 'Use Photo Dither or Paint pixels to make your handle ultra-readable across a room.',
      stage: 'Set Side Strap mount for lanyards and test real palm scale in AR Hand View.',
      save: 'Keep drafts private or publish a remixable badge link, and order team lanyard kits.',
    },
  },
  'dev-kit': {
    id: 'dev-kit',
    title: 'DIY Circuit & Dev Kit',
    tagline: 'Exposed PCB & firmware flashing',
    idealFor: 'Engineers & hardware hackers building custom ESP32-C3 + SSD1306 boards over I²C/BLE.',
    starterId: 'saturn-orbit',
    defaultLabel: 'Dev Build',
    animation: 'bounce',
    recommendedStageMode: 'circuit',
    primarySaveAction: 'flash',
    processing: {
      conversion: 'dither',
      threshold: 128,
      fit: 'contain',
      invert: false,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      contrast: 105,
    },
    enclosure: {
      finish: 'clear-dev',
      silhouette: 'beveled',
      lanyardMount: 'corner-eyelet',
      buttonAccent: 'stealth',
      showScrews: true,
      engraving: 'ESP32 · 0X3C',
    },
    badgeTemplate: {
      headline: '0X3C OK',
      subtitle: 'ESP32-C3 · 400KHZ',
      style: 'desk-banner',
    },
    stepGuidance: {
      character: 'Drop any sprite or test pattern—we pack it directly into a 1,024-byte SSD1306 bitmap.',
      tune: 'Inspect individual pixel states on the 128×64 Touch-Up grid before flashing.',
      stage: 'Use 3D Explode to inspect the 5-layer stack and click Final Circuit for full netlist pinout.',
      save: 'Download the C++ PROGMEM header / .ino sketch or flash your ESP32-C3 directly over USB-C/BLE.',
    },
  },
};

export const USE_CASE_LIST: UseCaseBlueprint[] = [
  USE_CASE_BLUEPRINTS['bag-charm'],
  USE_CASE_BLUEPRINTS['desk-pet'],
  USE_CASE_BLUEPRINTS['smart-badge'],
  USE_CASE_BLUEPRINTS['dev-kit'],
];
