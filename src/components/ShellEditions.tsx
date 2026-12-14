import React, { useEffect, useState } from 'react';
import type { EnclosureDesign } from '../types/charm';

const FAVORITE_KEY = 'supa-pixel-shell-study-v1';
type ShellAppearance = Pick<EnclosureDesign, 'finish' | 'silhouette' | 'lanyardMount' | 'buttonAccent' | 'showScrews'>;
const STUDIES: ReadonlyArray<{
  id: string;
  name: string;
  status: string;
  idea: string;
  body: string;
  edge: string;
  accent: string;
  radius: number;
  appearance: ShellAppearance;
}> = [
  { id: '001', name: 'Trace', status: 'First batch concept', idea: 'A smoked shell with the hardware left visible.', body: '#15342b', edge: '#4e8f77', accent: '#ff5a23', radius: 10,
    appearance: { finish: 'clear-dev', silhouette: 'chamfered', lanyardMount: 'top-loop', buttonAccent: 'orange', showScrews: true } },
  { id: '002', name: 'Veil', status: 'Future study', idea: 'A soft capsule with a quieter face and one silver detail.', body: '#a3a3a3', edge: '#d4d4d4', accent: '#f4f4f5', radius: 23,
    appearance: { finish: 'brushed-alu', silhouette: 'pill', lanyardMount: 'corner-eyelet', buttonAccent: 'silver', showScrews: false } },
  { id: '003', name: 'Offset', status: 'Future study', idea: 'An off-center clip makes the same screen hang at a different angle.', body: '#172554', edge: '#5267a8', accent: '#e5aa4a', radius: 14,
    appearance: { finish: 'cobalt', silhouette: 'beveled', lanyardMount: 'side-lug', buttonAccent: 'brass', showScrews: true } },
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
    <details className="mb-5 overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-orange-600">
        Shell editions <span className="ml-2 font-mono text-xs font-normal text-zinc-600">01 / IN DEVELOPMENT</span>
      </summary>
      <section aria-label="Shell editions" className="border-t border-zinc-200 px-4 py-5">
        <h2 className="text-xl font-semibold tracking-tight">The shell changes. The core stays.</h2>
        <p className="mt-1 max-w-2xl text-sm text-zinc-600">
          Try these digital shell studies with your own artwork. Trace is the proposed first physical edition. No shell is on sale or reserved by a preview.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {STUDIES.map((study) => (
            <article key={study.id} className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <svg viewBox="0 0 148 80" className="h-24 w-full rounded-lg bg-zinc-100" aria-hidden="true" focusable="false">
                <circle cx={study.id === '001' ? 74 : study.id === '002' ? 37 : 123} cy={study.id === '003' ? 37 : 17} r="9" fill="none" stroke="#737373" strokeWidth="3" />
                <rect x="23" y="24" width="100" height="47" rx={study.radius} fill={study.body} stroke={study.edge} strokeWidth="2" />
                <rect x="45" y="35" width="57" height="25" rx="2" fill="#111318" stroke={study.edge} />
                <path d="M59 49h7v-5h8v5h7v3H59Z" fill="#a5f3fc" />
                <rect x="115" y="43" width="8" height="9" rx="2" fill={study.accent} />
              </svg>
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
    </details>
  );
}
