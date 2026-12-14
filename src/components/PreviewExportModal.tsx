import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { dataUrlToPngBlob } from '../utils/oledProcessor';
import { AnimationMode } from '../types/charm';

interface PreviewExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  previewDataUrl: string;
  shareUrl: string;
  shareStatus: string;
  charmLabel: string;
  animation: AnimationMode;
}

export const PreviewExportModal: React.FC<PreviewExportModalProps> = ({
  isOpen,
  onClose,
  previewDataUrl,
  shareUrl,
  shareStatus,
  charmLabel,
  animation,
}) => {
  const [copied, setCopied] = useState(false);
  const [showShareUrl, setShowShareUrl] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen || !previewDataUrl) return;
    let url = '';
    try {
      url = URL.createObjectURL(dataUrlToPngBlob(previewDataUrl));
      setDownloadUrl(url);
    } catch {
      setDownloadUrl('');
    }
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [isOpen, previewDataUrl]);

  useEffect(() => {
    if (!isOpen) {
      setCopied(false);
      setShowShareUrl(false);
      return;
    }
    const previousFocus = document.activeElement;
    closeRef.current?.focus();
    return () => { if (previousFocus instanceof HTMLElement) previousFocus.focus(); };
  }, [isOpen]);

  const handleDialogKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
    if (e.key !== 'Tab') return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input');
    if (!focusable?.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if ((!e.shiftKey && document.activeElement === last) || (e.shiftKey && document.activeElement === first)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  };

  if (!isOpen) return null;

  const safeFileName =
    (charmLabel.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'supa-pixel') +
    '-oled-preview.png';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setShowShareUrl(false);
    } catch {
      setShowShareUrl(true);
    }
  };

  return (
    <div
      ref={dialogRef}
      onKeyDown={handleDialogKey}
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white border border-zinc-200 shadow-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto"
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
            ref={closeRef}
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
            {downloadUrl && (
              <a
                href={downloadUrl}
                download={safeFileName}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-zinc-900 hover:bg-orange-600 rounded-lg whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Download PNG</span>
              </a>
            )}

            <button
              type="button"
              disabled={!shareUrl}
              onClick={handleCopyLink}
              className="disabled:hidden flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-zinc-800 bg-white border border-zinc-300 hover:border-zinc-400 hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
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
          <p className="mt-3 text-xs text-zinc-600">If the embedded preview blocks downloads, press and hold or right-click the image to save it.</p>
          <p className="mt-1 text-xs text-zinc-600" role="status">{shareStatus}{shareUrl && " Links include the design, label, and engraving."}</p>
          {showShareUrl && shareUrl && (
            <p role="status" className="mt-2 text-sm">Clipboard unavailable. Select and copy the link below.</p>
          )}
          {showShareUrl && shareUrl && (
            <input aria-label="Share link to copy manually" readOnly value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="mt-3 w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs" />
          )}
        </div>
      </div>
    </div>
  );
};
