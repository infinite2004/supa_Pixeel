import type { ShellStudyKey } from './shellStudies';

export const editionImage = (edition: ShellStudyKey) =>
  `${import.meta.env.BASE_URL}assets/editions/${edition}.webp`;
