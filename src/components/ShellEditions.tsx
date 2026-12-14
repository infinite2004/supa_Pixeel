import React, { useEffect, useState } from 'react';
import type { EnclosureDesign } from '../types/charm';
import { editionImage } from '../utils/editionImage';

const FAVORITE_KEY = 'supa-pixel-shell-study-v1';
export type ShellAppearance = Pick<EnclosureDesign, 'finish' | 'silhouette' | 'lanyardMount' | 'buttonAccent' | 'showScrews'>;
export const TRACE_APPEARANCE: ShellAppearance = { finish: 'clear-dev', silhouette: 'chamfered', lanyardMount: 'top-loop', buttonAccent: 'orange', showScrews: true };
const STUDIES: ReadonlyArray<{
  id: string;
  name: string;
  status: string;
  idea: string;
  image: 'trace' | 'veil' | 'offset';
  appearance: ShellAppearance;
}> = [
  { id: '001', name: 'Trace', image: 'trace', status: 'First batch concept', idea: 'A smoked shell with the hardware left visible.', appearance: TRACE_APPEARANCE },
  { id: '002', name: 'Veil', image: 'veil', status: 'Future study', idea: 'A translucent shell with a quieter face.', appearance: { finish: 'clear-dev', silhouette: 'pill', lanyardMount: 'corner-eyelet', buttonAccent: 'orange', showScrews: false } },
  { id: '003', name: 'Offset', image: 'offset', status: 'Future study', idea: 'An off-center clip changes the way it hangs.', appearance: { finish: 'matte-black', silhouette: 'beveled', lanyardMount: 'side-lug', buttonAccent: 'orange', showScrews: true } },
];

export function ShellEditions({ onPreview }: { onPreview: (appearance: ShellAppearance) => void }) {
  const [favorite, setFavorite] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    try {
      const value = localStorage.getItem(FAVORITE_KEY);
      if (value && STUDIES.some((s) => s.id === value)) setFavorite(value);
    } catch {
      // Preview still works when browser storage is unavailable.
    }
  }, []);

  const saveFavorite = (id: string) => {
    const next = favorite === id ? '' : id;
    try {
      if (next) localStorage.setItem(FAVORITE_KEY, next);
      else localStorage.removeItem(FAVORITE_KEY);
      setFavorite(next);
      setNotice(next ? 'Shell saved on this device.' : 'Saved shell removed.');
    } catch {
      setNotice('This browser did not let Supa Pixel save the shell.');
    }
  };

  return (
    <section aria-label="Shell edition studies" className="edition-studies-detail">
        <h2 className="text-xl font-semibold tracking-tight">The shell changes. The core stays.</h2>
        <p className="mt-1 max-w-2xl text-sm text-zinc-600">
          Try these digital shell studies with your own artwork. Trace is the proposed first physical edition. No shell is on sale or reserved by a preview.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {STUDIES.map((study) => (
            <article key={study.id} id={`study-${study.image}`} className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <img src={editionImage(study.image)} alt="" loading="lazy" className="h-36 w-full rounded-lg object-contain bg-[#f3eee8]" />
              <div className="flex-1">
                <p className="font-mono text-xs text-zinc-600">{study.id} / {study.status}</p>
                <h3 className="mt-1 text-lg font-semibold">{study.name}</h3>
                <p className="mt-1 text-sm text-zinc-600">{study.idea}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => onPreview(study.appearance)} className="min-h-11 rounded-lg bg-zinc-900 px-3 text-sm font-semibold text-white hover:bg-zinc-700">
                  Preview {study.name}
                </button>
                <button type="button" aria-pressed={favorite === study.id} onClick={() => saveFavorite(study.id)} className="min-h-11 px-2 text-sm font-medium text-zinc-700 underline">
                  {favorite === study.id ? `Unsave ${study.name}` : `Save ${study.name}`}
                </button>
              </div>
            </article>
          ))}
        </div>
        <p role="status" className="mt-2 text-xs text-zinc-600">{notice || 'Favorites stay on this device. They don’t reserve a piece or sign you up for email.'}</p>
    </section>
  );
}
