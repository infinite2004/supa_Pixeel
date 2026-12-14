import React from 'react';
import { AnimationMode, EnclosureDesign } from '../types/charm';
import {
  BUTTON_ACCENT_META,
  ENCLOSURE_FINISHES,
  sanitizeEnclosureDesign,
  SILHOUETTE_META,
} from '../utils/enclosurePresets';
import { OledMatrixCanvas } from './OledMatrixCanvas';

interface KeychainHardwareModelProps {
  buffer: Uint8Array;
  animation: AnimationMode;
  enclosure: EnclosureDesign;
  charmLabel?: string;
  isPaused?: boolean;
  osdUntil?: number;
  pulseBurstUntil?: number;
  isPressed?: boolean;
  showKeyring?: boolean;
  onTapKeychain?: () => void;
  size?: 'compact' | 'bench' | 'ar' | 'responsive';
}

export const KeychainHardwareModel: React.FC<KeychainHardwareModelProps> = ({
  buffer,
  animation,
  enclosure: rawEnclosure,
  charmLabel,
  isPaused = false,
  osdUntil = 0,
  pulseBurstUntil = 0,
  isPressed = false,
  showKeyring = true,
  onTapKeychain,
  size = 'bench',
}) => {
  const enclosure = sanitizeEnclosureDesign(rawEnclosure);
  const finish = ENCLOSURE_FINISHES[enclosure.finish];
  const silhouette = SILHOUETTE_META[enclosure.silhouette];
  const accent = BUTTON_ACCENT_META[enclosure.buttonAccent];

  const fluid = size === 'responsive';
  const canvasSizeClass =
    fluid ? 'block w-full aspect-[2/1] rounded-[2px]' :
    size === 'compact'
      ? 'block w-[240px] sm:w-[290px] aspect-[2/1] rounded-[2px]'
      : size === 'ar'
        ? 'block w-[276px] sm:w-[320px] aspect-[2/1] rounded-[2px]'
        : 'block w-[264px] sm:w-[380px] md:w-[420px] aspect-[2/1] rounded-[2px]';

  return (
    <div className={`relative inline-flex flex-col items-center select-none ${fluid ? 'w-full max-w-[470px]' : ''}`}>
      {/* Top or Corner Split-Ring */}
      {showKeyring && enclosure.lanyardMount !== 'side-lug' && (
        <div
          className={`w-full flex ${
            enclosure.lanyardMount === 'corner-eyelet' ? 'justify-start pl-8 sm:pl-11' : 'justify-center'
          }`}
        >
          <svg
            width="104"
            height="82"
            viewBox="0 0 116 96"
            fill="none"
            aria-hidden="true"
            className="-mb-3 relative z-0 drop-shadow-sm select-none"
          >
            <circle cx="58" cy="40" r="30" stroke="#71717A" strokeWidth="8.5" />
            <path
              d="M 33 24 A 30 30 0 0 1 82 22"
              stroke="#E4E4E7"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <circle cx="58" cy="40" r="27" stroke="#3F3F46" strokeWidth="1.2" strokeDasharray="70 28" />
            <rect x="46" y="64" width="24" height="28" rx="6" fill="#52525B" />
            <rect x="51" y="67" width="14" height="22" rx="3.5" fill="#A1A1AA" />
          </svg>
        </div>
      )}

      <div className={`relative flex items-center ${fluid ? 'w-full min-w-0' : ''}`}>
        {/* Optional Side Split-Ring Mount */}
        {showKeyring && enclosure.lanyardMount === 'side-lug' && (
          <svg
            width="64"
            height="72"
            viewBox="0 0 74 84"
            fill="none"
            aria-hidden="true"
            className="-mr-2 relative z-0 drop-shadow-sm select-none shrink-0"
          >
            <circle cx="28" cy="42" r="22" stroke="#71717A" strokeWidth="7" />
            <path
              d="M 13 28 A 22 22 0 0 1 42 26"
              stroke="#E4E4E7"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <rect x="44" y="31" width="26" height="22" rx="5" fill="#52525B" />
            <rect x="48" y="35" width="18" height="14" rx="3" fill="#A1A1AA" />
          </svg>
        )}

        {/* Keychain Body */}
        <div
          onClick={onTapKeychain}
          role={onTapKeychain ? 'button' : undefined}
          tabIndex={onTapKeychain ? 0 : undefined}
          onKeyDown={
            onTapKeychain
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onTapKeychain();
                  }
                }
              : undefined
          }
          aria-label={
            onTapKeychain
              ? `OLED Keychain Display (${finish.name}, ${silhouette.label}). Active animation: ${
                  animation === 'drift' ? '01 Drift and Sparkle' : '02 Bounce and Wave'
                }. Tap to switch animation.`
              : undefined
          }
          style={{
            transform: isPressed ? 'translateY(2px) scale(0.988)' : 'translateY(0) scale(1)',
          }}
          className={`group relative z-10 ${fluid ? 'min-w-0 flex-1 p-3 sm:p-5' : 'p-4 sm:p-5'} ${
            onTapKeychain ? 'cursor-pointer' : ''
          } ${silhouette.radiusClass} ${finish.shellGradientCss} shadow-[0_24px_48px_-14px_rgba(9,9,11,0.42),0_2px_6px_rgba(9,9,11,0.2)] ring-1 ${
            finish.ringColorCss
          } transition-all duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-600`}
        >
          {/* Eyelet Boss when Top or Corner Loop */}
          {showKeyring && enclosure.lanyardMount !== 'side-lug' && (
            <div
              aria-hidden="true"
              className={`absolute -top-3.5 ${
                enclosure.lanyardMount === 'corner-eyelet'
                  ? 'left-11 sm:left-14'
                  : 'left-1/2 -translate-x-1/2'
              } w-12 h-5 rounded-t-xl ${finish.eyeletBgCss} ring-1 flex items-center justify-center`}
            >
              <span className="w-3.5 h-3.5 rounded-full bg-zinc-100 ring-2 ring-zinc-600" />
            </div>
          )}

          {/* Visible PCB Traces inside Clear Dev Shell */}
          {finish.isTranslucent && (
            <svg
              aria-hidden="true"
              viewBox="0 0 200 100"
              className={`pointer-events-none absolute inset-0 w-full h-full opacity-35 overflow-hidden ${silhouette.radiusClass}`}
            >
              <path
                d="M12 18 H46 L58 30 M188 18 H150 L138 30 M16 84 H62 M140 84 H184"
                stroke="#D4AF37"
                strokeWidth="1.2"
                fill="none"
              />
              <circle cx="12" cy="18" r="2" fill="#D4AF37" />
              <circle cx="188" cy="18" r="2" fill="#D4AF37" />
            </svg>
          )}

          {/* Optional Corner M1.4 Torx Micro-Screws */}
          {enclosure.showScrews && (
            <>
              <span
                aria-hidden="true"
                className={`absolute ${
                  enclosure.silhouette === 'pill' ? 'top-3.5 left-3.5' : 'top-2.5 left-2.5'
                } w-2 h-2 rounded-full ring-1 ${finish.screwColorCss}`}
              />
              <span
                aria-hidden="true"
                className={`absolute ${
                  enclosure.silhouette === 'pill' ? 'top-3.5 right-3.5' : 'top-2.5 right-2.5'
                } w-2 h-2 rounded-full ring-1 ${finish.screwColorCss}`}
              />
              <span
                aria-hidden="true"
                className={`absolute ${
                  enclosure.silhouette === 'pill' ? 'bottom-3.5 left-3.5' : 'bottom-2.5 left-2.5'
                } w-2 h-2 rounded-full ring-1 ${finish.screwColorCss}`}
              />
              <span
                aria-hidden="true"
                className={`absolute ${
                  enclosure.silhouette === 'pill' ? 'bottom-3.5 right-3.5' : 'bottom-2.5 right-2.5'
                } w-2 h-2 rounded-full ring-1 ${finish.screwColorCss}`}
              />
            </>
          )}

          {/* Smoked Glass OLED Window */}
          <div className="relative overflow-hidden rounded-xl bg-[#030508] p-2.5 sm:p-3.5 ring-1 ring-zinc-800/90 shadow-inner">
            <OledMatrixCanvas
              buffer={buffer}
              animation={animation}
              isPaused={isPaused}
              osdUntil={osdUntil}
              pulseBurstUntil={pulseBurstUntil}
              className={canvasSizeClass}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(118deg,rgba(255,255,255,0.08)_0%,rgba(255,255,255,0.02)_36%,transparent_38%)]"
            />
          </div>

          {/* Bezel Footer + Optional Laser Engraving */}
          <div
            className={`mt-2.5 flex items-center justify-between gap-2 px-1 text-[10px] font-mono tracking-wider ${finish.textColorCss}`}
          >
            <span className="truncate">
              {enclosure.engraving.trim()
                ? enclosure.engraving.trim().toUpperCase()
                : charmLabel
                  ? charmLabel.slice(0, 14).toUpperCase()
                  : 'SSD1306 · 0.96"'}
            </span>
            <span className={`${finish.accentLabelCss} whitespace-nowrap`}>
              {animation === 'drift' ? 'ANIM 01 / DRIFT' : 'ANIM 02 / BOUNCE'}
            </span>
          </div>
        </div>

        {/* Physical Side Tactile Button SW1 */}
        {onTapKeychain ? (
          <button
            type="button"
            onClick={onTapKeychain}
            title="Press hardware button to switch animation"
            aria-label="Hardware side button: switch animation"
            style={{
              transform: isPressed ? 'translateX(-3px)' : 'translateX(0)',
            }}
            className={`-ml-1 z-0 h-14 w-3 rounded-r-md bg-gradient-to-b ${accent.btnCss} shadow-md ring-1 transition-transform duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600`}
          />
        ) : (
          <span
            aria-hidden="true"
            className={`-ml-1 z-0 h-12 w-2.5 rounded-r-md bg-gradient-to-b ${accent.btnCss} shadow-sm ring-1`}
          />
        )}
      </div>
    </div>
  );
};
