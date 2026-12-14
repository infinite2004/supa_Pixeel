import type { EnclosureDesign } from '../types/charm';

export type ShellAppearance = Pick<EnclosureDesign, 'finish' | 'silhouette' | 'lanyardMount' | 'buttonAccent' | 'showScrews'>;
export type ShellStudyKey = 'trace' | 'veil' | 'offset' | 'artist';
export type ShellStudy = { id: string; name: string; status: string; idea: string; image: ShellStudyKey; appearance: ShellAppearance };

export const TRACE_APPEARANCE: ShellAppearance = { finish: 'clear-dev', silhouette: 'chamfered', lanyardMount: 'top-loop', buttonAccent: 'orange', showScrews: true };
export const ARTIST_EDITION: ShellStudy = {
  id: 'AE-01', name: 'Artist Edition', image: 'artist', status: 'Digital concept',
  idea: 'A cobalt shell with a silver switch and a corner loop. The screen is a tiny canvas for your own monochrome artwork.',
  appearance: { finish: 'cobalt', silhouette: 'beveled', lanyardMount: 'corner-eyelet', buttonAccent: 'silver', showScrews: false },
};
export const SHELL_STUDIES: readonly ShellStudy[] = [
  { id: '001', name: 'Trace', image: 'trace', status: 'First batch concept', idea: 'A smoked shell with the hardware left visible.', appearance: TRACE_APPEARANCE },
  { id: '002', name: 'Veil', image: 'veil', status: 'Future study', idea: 'A frosted-clear capsule with a quieter face.', appearance: { finish: 'frosted-clear', silhouette: 'pill', lanyardMount: 'corner-eyelet', buttonAccent: 'orange', showScrews: false } },
  { id: '003', name: 'Offset', image: 'offset', status: 'Future study', idea: 'An off-center clip changes the way it hangs.', appearance: { finish: 'matte-black', silhouette: 'beveled', lanyardMount: 'side-lug', buttonAccent: 'orange', showScrews: true } },
];
export function getShellStudy(design: EnclosureDesign): ShellStudy | undefined {
  return [...SHELL_STUDIES, ARTIST_EDITION].find(({ appearance }) =>
    (Object.keys(appearance) as (keyof ShellAppearance)[]).every(key => appearance[key] === design[key])
  );
}
