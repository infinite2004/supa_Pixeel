import React, { useEffect } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Layers,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { UseCaseId } from '../types/charm';
import { USE_CASE_LIST } from '../utils/useCaseBlueprints';

interface StudioGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeUseCase: UseCaseId;
  onSelectUseCase: (id: UseCaseId) => void;
}

const STEPS_OVERVIEW = [
  {
    step: '01',
    title: 'Pick Use Case & Artwork',
    detail:
      'Choose a ready-made workflow (Bag/Pet Tag, Desk Companion, Smart Badge, or DIY Dev Kit), upload any PNG/JPG/SVG/WebP, or generate crisp pixel text badges right inside the browser.',
    icon: Upload,
  },
  {
    step: '02',
    title: 'Tune Pixels & Battery Life',
    detail:
      'Apply 1-click dithering/contrast presets or paint individual 128 × 64 pixels while monitoring live SSD1306 pixel draw and 120 mAh battery runtime.',
    icon: SlidersHorizontal,
  },
  {
    step: '03',
    title: '3D Shell, AR & Final Circuit',
    detail:
      'Customize CNC aluminum or Clear Polycarbonate shells, split-ring mounts, and engraving. Orbit the 3D device, slide Explode to view all 5 internal layers, or test scale in AR Hand View.',
    icon: Layers,
  },
  {
    step: '04',
    title: 'Private Save, Flash or Order',
    detail:
      'Store builds in your Private Cloud Vault (never public unless you opt in), flash directly to ESP32-C3 hardware via USB-C/BLE, or order a pre-flashed keychain.',
    icon: Cpu,
  },
];

export const StudioGuideModal: React.FC<StudioGuideModalProps> = ({
  isOpen,
  onClose,
  activeUseCase,
  onSelectUseCase,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-guide-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-zinc-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white border-b border-zinc-100">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-orange-600" />
            <div>
              <h2 id="studio-guide-title" className="text-base font-semibold text-zinc-900">
                How Supa Pixel Works
              </h2>
              <p className="text-xs text-zinc-500">
                4-step end-to-end workflow from pixel art to physical 3D hardware
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* 4-Step Guided Flow */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {STEPS_OVERVIEW.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-semibold text-orange-600">
                      STEP {item.step}
                    </span>
                    <Icon className="w-4 h-4 text-zinc-500" />
                  </div>
                  <h3 className="text-sm font-semibold text-zinc-900">{item.title}</h3>
                  <p className="text-xs text-zinc-600 leading-relaxed">{item.detail}</p>
                </div>
              );
            })}
          </div>

          {/* 4 End-to-End Use Cases */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">
                Start With an End-to-End Blueprint
              </h3>
              <span className="text-xs text-zinc-500">Auto-configures art, case &amp; circuit</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {USE_CASE_LIST.map((uc) => {
                const isSelected = activeUseCase === uc.id;
                return (
                  <button
                    key={uc.id}
                    type="button"
                    onClick={() => {
                      onSelectUseCase(uc.id);
                      onClose();
                    }}
                    className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                      isSelected
                        ? 'border-orange-600 bg-orange-50/60'
                        : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-900">{uc.title}</span>
                        {isSelected ? (
                          <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0" />
                        ) : (
                          <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-600 mt-1 leading-relaxed">
                        {uc.idealFor}
                      </p>
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500">
                      {uc.enclosure.finish} · {uc.enclosure.silhouette} ·{' '}
                      {uc.animation === 'drift' ? 'Drift' : 'Bounce'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Privacy & Data Isolation Guarantee */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
            <div className="flex items-center gap-2 text-emerald-900 font-semibold text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Your Data Stays Private &amp; Protected</span>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-emerald-900/90">
              <li className="flex items-start gap-1.5">
                <Lock className="w-3.5 h-3.5 mt-0.5 text-emerald-700 shrink-0" />
                <span>
                  <strong>Private by Default:</strong> Cloud saves and 1200×900 PNGs are hidden from other users unless you explicitly publish them.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <Lock className="w-3.5 h-3.5 mt-0.5 text-emerald-700 shrink-0" />
                <span>
                  <strong>Strict Row-Level Isolation:</strong> Database rules lock saved charms, private storage URLs, and order addresses to your signed-in account only.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <Lock className="w-3.5 h-3.5 mt-0.5 text-emerald-700 shrink-0" />
                <span>
                  <strong>Memory-Only Session Tokens:</strong> Auth tokens never touch browser <code className="font-mono text-[11px]">localStorage</code>, preventing cross-script token theft.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <Lock className="w-3.5 h-3.5 mt-0.5 text-emerald-700 shrink-0" />
                <span>
                  <strong>Zero Raw Image Uploads:</strong> Only your 1-bit pixel bitmap and rendered card leave your device—original photos stay in your browser.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
