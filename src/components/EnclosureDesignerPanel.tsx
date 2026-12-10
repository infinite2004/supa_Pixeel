import React from 'react';
import { RotateCcw } from 'lucide-react';
import {
  EnclosureButtonAccent,
  EnclosureDesign,
  EnclosureFinish,
  EnclosureMount,
  EnclosureSilhouette,
} from '../types/charm';
import {
  BUTTON_ACCENT_META,
  DEFAULT_ENCLOSURE_DESIGN,
  ENCLOSURE_FINISHES,
  MOUNT_META,
  SILHOUETTE_META,
} from '../utils/enclosurePresets';

interface EnclosureDesignerPanelProps {
  enclosure: EnclosureDesign;
  onChange: (next: EnclosureDesign) => void;
  compact?: boolean;
}

const FINISH_LIST = Object.values(ENCLOSURE_FINISHES);
const SILHOUETTE_LIST = Object.values(SILHOUETTE_META);
const MOUNT_LIST = Object.values(MOUNT_META);
const ACCENT_LIST = Object.values(BUTTON_ACCENT_META);

export const EnclosureDesignerPanel: React.FC<EnclosureDesignerPanelProps> = ({
  enclosure,
  onChange,
  compact = false,
}) => {
  const update = <K extends keyof EnclosureDesign>(key: K, value: EnclosureDesign[K]) => {
    onChange({ ...enclosure, [key]: value });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900">Enclosure Designer</h3>
          <p className="text-xs text-zinc-500">
            Syncs to live preview, PNG card, and physical order
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_ENCLOSURE_DESIGN })}
          className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      {/* Material & Colorway */}
      <div>
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-medium text-zinc-700">Shell Material</span>
          <span className="font-mono text-zinc-500">
            {ENCLOSURE_FINISHES[enclosure.finish].name}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {FINISH_LIST.map((item) => {
            const active = enclosure.finish === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => update('finish', item.id as EnclosureFinish)}
                title={`${item.name} — ${item.material}`}
                aria-label={`${item.name} shell finish`}
                className={`p-2 rounded-xl border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  active
                    ? 'border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900'
                    : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                <span className={`w-6 h-6 rounded-full border ${item.swatchBg}`} />
                <span className="text-[10px] font-medium text-zinc-700 truncate max-w-full">
                  {item.name.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Corner Silhouette & Keyring Mount */}
      <div className={compact ? 'space-y-3' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
        <div>
          <span className="block text-xs font-medium text-zinc-700 mb-1.5">Case Profile</span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-100 rounded-lg">
            {SILHOUETTE_LIST.map((item) => {
              const active = enclosure.silhouette === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => update('silhouette', item.id as EnclosureSilhouette)}
                  className={`py-1.5 px-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-zinc-700 mb-1.5">Keyring Mount</span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-100 rounded-lg">
            {MOUNT_LIST.map((item) => {
              const active = enclosure.lanyardMount === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => update('lanyardMount', item.id as EnclosureMount)}
                  className={`py-1.5 px-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {item.label.split(' ')[0]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tactile Side Button Accent & Fasteners */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
        <div>
          <span className="block text-xs font-medium text-zinc-700 mb-1.5">SW1 Button Accent</span>
          <div className="grid grid-cols-4 gap-1.5">
            {ACCENT_LIST.map((item) => {
              const active = enclosure.buttonAccent === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => update('buttonAccent', item.id as EnclosureButtonAccent)}
                  title={item.label}
                  aria-label={`${item.label} button color`}
                  className={`h-8 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                    active
                      ? 'border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900'
                      : 'border-zinc-200 bg-white hover:border-zinc-300'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded bg-gradient-to-b ${item.btnCss}`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => update('showScrews', !enclosure.showScrews)}
          aria-pressed={enclosure.showScrews}
          className={`h-8 px-3 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
            enclosure.showScrews
              ? 'border-zinc-900 bg-zinc-900 text-white'
              : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
          }`}
        >
          <span>M1.4 Torx Screws</span>
          <span className="font-mono">{enclosure.showScrews ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Laser Engraving */}
      <div>
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="enclosure-engraving" className="font-medium text-zinc-700">
            Bezel Laser Engraving
          </label>
          <span className="font-mono text-zinc-400 tabular-nums">
            {enclosure.engraving.length}/14
          </span>
        </div>
        <input
          id="enclosure-engraving"
          type="text"
          maxLength={14}
          value={enclosure.engraving}
          onChange={(e) => update('engraving', e.target.value)}
          placeholder="Optional text (e.g. MK-II)"
          className="w-full px-3 py-2 text-xs font-mono uppercase bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900 focus:bg-white"
        />
      </div>
    </div>
  );
};
