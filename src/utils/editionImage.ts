export const editionImage = (edition: 'trace' | 'veil' | 'offset') =>
  `${import.meta.env.BASE_URL}assets/editions/${edition}.webp`;
