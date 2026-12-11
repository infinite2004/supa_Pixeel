import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { AnimationMode } from '../types/charm';

interface PreviewExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  previewDataUrl: string;
  shareUrl: string;
  charmLabel: string;
  animation: AnimationMode;
}

export const PreviewExportModal: React.FC<PreviewExportModalProps> = ({
  isOpen,
  onClose,
  previewDataUrl,
  shareUrl,
  charmLabel,
  animation,
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setCopied(false);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const safeFileName =
    (charmLabel.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'supa-pixel') +
    '-oled-preview.png';

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = previewDataUrl;
    link.download = safeFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      try {
        const input = document.createElement('input');
        input.value = shareUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2200);
      } catch {
        // ignore clipboard denial
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <div>
            <h2 id="export-modal-title" className="text-lg font-semibold text-zinc-900">
              Shareable OLED Preview
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              1200 × 900 PNG studio card · {animation === 'drift' ? 'Animation 01 (Drift & Sparkle)' : 'Animation 02 (Bounce & Wave)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview modal"
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 bg-zinc-50">
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
            <img
              src={previewDataUrl}
              alt={`${charmLabel || 'Supa Pixel'} OLED Keychain PNG Preview`}
              referrerPolicy="no-referrer"
              className="w-full h-auto block"
            />
          </div>

          <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              type="button"
              onClick={handleDownload}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-zinc-900 hover:bg-orange-600 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Download PNG</span>
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-zinc-800 bg-white border border-zinc-300 hover:border-zinc-400 hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span>Share Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copy Share Link</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
