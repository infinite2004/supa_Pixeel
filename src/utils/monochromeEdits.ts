// An override is -1 (use converted source), 0 (off), or 1 (on).
export function newPixelOverrides(size: number): Int8Array {
  return new Int8Array(size).fill(-1);
}

export function applyPixelOverrides(base: Uint8Array, overrides: Int8Array): Uint8Array {
  return base.map((value, i) => overrides[i] === 0 || overrides[i] === 1 ? overrides[i] : value);
}

export function recordPixelChanges(base: Uint8Array, overrides: Int8Array, next: Uint8Array): void {
  const before = applyPixelOverrides(base, overrides);
  for (let i = 0; i < base.length; i += 1) {
    const pixel = next[i] ? 1 : 0;
    if (before[i] !== pixel) overrides[i] = base[i] === pixel ? -1 : pixel;
  }
}
