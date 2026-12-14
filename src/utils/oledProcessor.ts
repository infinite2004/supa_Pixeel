import { AnimationMode, EnclosureDesign, ProcessingOptions } from '../types/charm';
import {
  BUTTON_ACCENT_META,
  DEFAULT_ENCLOSURE_DESIGN,
  ENCLOSURE_FINISHES,
  sanitizeEnclosureDesign,
  SILHOUETTE_META,
} from './enclosurePresets';

export const OLED_WIDTH = 128;
export const OLED_HEIGHT = 64;

/**
 * Converts any HTMLImageElement or HTMLCanvasElement into a 128x64 1-bit pixel buffer (0 or 1 per pixel).
 */
export function imageToOledBuffer(
  source: HTMLImageElement | HTMLCanvasElement,
  options: ProcessingOptions
): Uint8Array {
  const offscreen = document.createElement('canvas');
  offscreen.width = OLED_WIDTH;
  offscreen.height = OLED_HEIGHT;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return new Uint8Array(OLED_WIDTH * OLED_HEIGHT);
  }

  // Start transparent first so we can distinguish transparent backdrop from dark ink strokes
  ctx.clearRect(0, 0, OLED_WIDTH, OLED_HEIGHT);

  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  if (srcW === 0 || srcH === 0) {
    return new Uint8Array(OLED_WIDTH * OLED_HEIGHT);
  }

  const zoom = options.zoom ?? 1;
  const offsetX = options.offsetX ?? 0;
  const offsetY = options.offsetY ?? 0;
  const contrastFactor = (options.contrast ?? 100) / 100;

  // Leave a subtle 4px vertical breathing margin in contain mode so animations have crisp travel
  const targetW = options.fit === 'contain' ? OLED_WIDTH - 12 : OLED_WIDTH;
  const targetH = options.fit === 'contain' ? OLED_HEIGHT - 8 : OLED_HEIGHT;

  const baseScale =
    options.fit === 'contain'
      ? Math.min(targetW / srcW, targetH / srcH)
      : Math.max(OLED_WIDTH / srcW, OLED_HEIGHT / srcH);

  const scale = baseScale * zoom;
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const drawX = (OLED_WIDTH - drawW) / 2 + offsetX;
  const drawY = (OLED_HEIGHT - drawH) / 2 + offsetY;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, drawX, drawY, drawW, drawH);

  const imgData = ctx.getImageData(0, 0, OLED_WIDTH, OLED_HEIGHT);
  const data = imgData.data;

  // Detect predominantly black-ink artwork with transparent backdrop so vector icons don't vanish
  let transparentCount = 0;
  let darkOpaqueCount = 0;
  let brightOpaqueCount = 0;
  for (let i = 0; i < OLED_WIDTH * OLED_HEIGHT; i++) {
    const idx = i * 4;
    const a = data[idx + 3];
    if (a < 24) {
      transparentCount++;
    } else {
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (lum < 85) darkOpaqueCount++;
      else if (lum > 140) brightOpaqueCount++;
    }
  }
  const invertDarkTransparentInk =
    transparentCount > OLED_WIDTH * OLED_HEIGHT * 0.12 &&
    darkOpaqueCount > brightOpaqueCount * 3;

  // Build grayscale luminance buffer (0..255) with contrast adjustment
  const gray = new Float32Array(OLED_WIDTH * OLED_HEIGHT);
  for (let i = 0; i < OLED_WIDTH * OLED_HEIGHT; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3] / 255;
    const baseLum = 0.299 * r + 0.587 * g + 0.114 * b;
    const rawLum = (invertDarkTransparentInk ? 255 - baseLum : baseLum) * a;
    const contrasted = (rawLum - 128) * contrastFactor + 128;
    gray[i] = Math.max(0, Math.min(255, contrasted));
  }

  const output = new Uint8Array(OLED_WIDTH * OLED_HEIGHT);
  const cutoff = options.threshold;

  if (options.conversion === 'threshold') {
    for (let i = 0; i < gray.length; i++) {
      const lit = gray[i] >= cutoff ? 1 : 0;
      output[i] = options.invert ? 1 - lit : lit;
    }
    return output;
  }

  // Floyd-Steinberg dithering with threshold bias
  const biasOffset = 128 - cutoff;
  for (let y = 0; y < OLED_HEIGHT; y++) {
    for (let x = 0; x < OLED_WIDTH; x++) {
      const idx = y * OLED_WIDTH + x;
      const oldPixel = Math.max(0, Math.min(255, gray[idx] + biasOffset));
      const newPixel = oldPixel >= 128 ? 255 : 0;
      const err = oldPixel - newPixel;

      const lit = newPixel === 255 ? 1 : 0;
      output[idx] = options.invert ? 1 - lit : lit;

      if (x + 1 < OLED_WIDTH) {
        gray[idx + 1] += (err * 7) / 16;
      }
      if (x - 1 >= 0 && y + 1 < OLED_HEIGHT) {
        gray[idx + OLED_WIDTH - 1] += (err * 3) / 16;
      }
      if (y + 1 < OLED_HEIGHT) {
        gray[idx + OLED_WIDTH] += (err * 5) / 16;
      }
      if (x + 1 < OLED_WIDTH && y + 1 < OLED_HEIGHT) {
        gray[idx + OLED_WIDTH + 1] += (err * 1) / 16;
      }
    }
  }

  return output;
}

/**
 * Packs 128x64 1-bit buffer into 1024 bytes, compresses with simple byte RLE, and encodes as URL-safe base64.
 */
export function encodeCharmPayload(
  buffer: Uint8Array,
  animation: AnimationMode,
  label: string,
  enclosure?: EnclosureDesign
): string {
  const byteLen = (OLED_WIDTH * OLED_HEIGHT) / 8; // 1024
  const packed = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      if (buffer[i * 8 + b]) {
        byte |= 1 << (7 - b);
      }
    }
    packed[i] = byte;
  }

  // PackBits-style RLE:
  // [count (1..127), value] for runs, or [128 + len, ...bytes]
  const rle: number[] = [];
  let i = 0;
  while (i < packed.length) {
    let run = 1;
    while (i + run < packed.length && packed[i + run] === packed[i] && run < 127) {
      run++;
    }
    if (run >= 2) {
      rle.push(run, packed[i]);
      i += run;
    } else {
      const literalStart = i;
      let litCount = 0;
      while (i < packed.length && litCount < 127) {
        if (i + 1 < packed.length && packed[i] === packed[i + 1]) {
          break;
        }
        i++;
        litCount++;
      }
      rle.push(128 + litCount);
      for (let j = 0; j < litCount; j++) {
        rle.push(packed[literalStart + j]);
      }
    }
  }

  let binary = '';
  for (let k = 0; k < rle.length; k++) {
    binary += String.fromCharCode(rle[k]);
  }
  const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const animCode = animation === 'drift' ? '1' : '2';
  // Periods are field separators; encodeURIComponent alone leaves them untouched.
  // A UTF-8 round trip also replaces unpaired UTF-16 surrogates from a cut label.
  const labelText = new TextDecoder().decode(new TextEncoder().encode(label.trim().slice(0, 28)));
  const safeLabel = encodeURIComponent(labelText || 'Custom Charm').replace(/[.!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);

  if (!enclosure) {
    return `${animCode}.${safeLabel}.${b64}`;
  }

  const cleanEnc = sanitizeEnclosureDesign(enclosure);
  const encRaw = JSON.stringify([
    cleanEnc.finish,
    cleanEnc.silhouette,
    cleanEnc.lanyardMount,
    cleanEnc.buttonAccent,
    cleanEnc.showScrews ? 1 : 0,
    cleanEnc.engraving,
  ]);
  const encBytes = new TextEncoder().encode(encRaw);
  let encBinary = '';
  for (let i = 0; i < encBytes.length; i++) {
    encBinary += String.fromCharCode(encBytes[i]);
  }
  const encB64 = btoa(encBinary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${animCode}.${safeLabel}.${b64}~${encB64}`;
}

export function decodeCharmPayload(
  payload: string
): { buffer: Uint8Array; animation: AnimationMode; label: string; enclosure: EnclosureDesign } | null {
  try {
    if (payload.length > 4096) return null;
    const first = payload.indexOf('.');
    const last = payload.lastIndexOf('.');
    if (first !== 1 || last <= first) return null;

    const animCode = payload.slice(0, first);
    if (animCode !== '1' && animCode !== '2') return null;
    const animation: AnimationMode = animCode === '2' ? 'bounce' : 'drift';
    // Taking the last separator recovers legacy links that contained literal dots.
    const label = decodeURIComponent(payload.slice(first + 1, last)).slice(0, 28) || 'Shared Charm';
    const sections = payload.slice(last + 1).split('~');
    if (sections.length > 2 || sections.some((section) => !/^[A-Za-z0-9_-]+$/.test(section))) return null;
    const [b64Raw, encB64Raw] = sections;

    const b64 = b64Raw.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const binary = atob(padded);

    const byteLen = (OLED_WIDTH * OLED_HEIGHT) / 8;
    const packed = new Uint8Array(byteLen);
    let outIdx = 0;
    let inIdx = 0;
    while (inIdx < binary.length) {
      const header = binary.charCodeAt(inIdx++);
      const literal = header > 127;
      const count = literal ? header - 128 : header;
      if (!count || outIdx + count > byteLen || inIdx + (literal ? count : 1) > binary.length) return null;
      if (literal) {
        for (let c = 0; c < count; c++) packed[outIdx++] = binary.charCodeAt(inIdx++);
      } else {
        packed.fill(binary.charCodeAt(inIdx++), outIdx, outIdx + count);
        outIdx += count;
      }
    }
    if (outIdx !== byteLen) return null;

    const buffer = new Uint8Array(OLED_WIDTH * OLED_HEIGHT);
    for (let i = 0; i < byteLen; i++) {
      const byte = packed[i];
      for (let b = 0; b < 8; b++) {
        buffer[i * 8 + b] = (byte >> (7 - b)) & 1;
      }
    }

    let enclosure: EnclosureDesign = { ...DEFAULT_ENCLOSURE_DESIGN };
    if (encB64Raw) {
      try {
        const encBase = encB64Raw.replace(/-/g, '+').replace(/_/g, '/');
        const encPadded = encBase + '='.repeat((4 - (encBase.length % 4)) % 4);
        const encBin = atob(encPadded);
        const encBytes = new Uint8Array(encBin.length);
        for (let i = 0; i < encBin.length; i++) {
          encBytes[i] = encBin.charCodeAt(i);
        }
        const encJson = new TextDecoder().decode(encBytes);
        const arr = JSON.parse(encJson) as unknown[];
        if (!Array.isArray(arr) || arr.length !== 6) return null;
        enclosure = sanitizeEnclosureDesign({
          finish: arr[0] as EnclosureDesign['finish'],
          silhouette: arr[1] as EnclosureDesign['silhouette'],
          lanyardMount: arr[2] as EnclosureDesign['lanyardMount'],
          buttonAccent: arr[3] as EnclosureDesign['buttonAccent'],
          showScrews: Boolean(arr[4]),
          engraving: typeof arr[5] === 'string' ? arr[5] : '',
        });
      } catch {
        return null;
      }
    }

    return { buffer, animation, label, enclosure };
  } catch {
    return null;
  }
}

/**
 * Renders a crisp 1200x900 shareable PNG studio card showing the simulated OLED keychain & custom enclosure.
 */
export function renderShareablePng(
  buffer: Uint8Array,
  animation: AnimationMode,
  label: string,
  enclosureInput?: EnclosureDesign
): string {
  const enclosure = sanitizeEnclosureDesign(enclosureInput);
  const finishMeta = ENCLOSURE_FINISHES[enclosure.finish];
  const silhouetteMeta = SILHOUETTE_META[enclosure.silhouette];
  const accentMeta = BUTTON_ACCENT_META[enclosure.buttonAccent];
  const W = 1200;
  const H = 900;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // 1. Studio dot-mat drafting backdrop
  ctx.fillStyle = '#F4F4F5';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#D4D4D8';
  for (let gx = 24; gx < W; gx += 24) {
    for (let gy = 24; gy < H; gy += 24) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Soft floor shadow beneath keychain
  const shadowGrad = ctx.createRadialGradient(W / 2, 590, 40, W / 2, 590, 320);
  shadowGrad.addColorStop(0, 'rgba(9, 9, 11, 0.22)');
  shadowGrad.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(W / 2, 590, 320, 48, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Brushed Steel Split-Ring & Clasp anchored to enclosure lanyardMount
  const bodyW = 700;
  const bodyH = 400;
  const bodyX = (W - bodyW) / 2;
  const bodyY = 232;

  const ringCenterX =
    enclosure.lanyardMount === 'top-loop'
      ? W / 2
      : enclosure.lanyardMount === 'corner-eyelet'
        ? bodyX + 92
        : bodyX - 88;
  const ringCenterY = enclosure.lanyardMount === 'side-lug' ? bodyY + bodyH / 2 : 148;

  ctx.save();
  ctx.strokeStyle = '#71717A';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(ringCenterX, ringCenterY, 56, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#E4E4E7';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(ringCenterX - 2, ringCenterY - 2, 56, Math.PI * 0.85, Math.PI * 1.9);
  ctx.stroke();

  // Inner split-ring double wire line
  ctx.strokeStyle = '#3F3F46';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ringCenterX, ringCenterY, 53, 0.4, Math.PI * 1.6);
  ctx.stroke();

  if (enclosure.lanyardMount === 'side-lug') {
    ctx.fillStyle = '#52525B';
    roundRectPath(ctx, bodyX - 44, ringCenterY - 16, 48, 32, 8);
    ctx.fill();
  } else {
    ctx.fillStyle = '#52525B';
    roundRectPath(ctx, ringCenterX - 18, 196, 36, 48, 8);
    ctx.fill();
    ctx.fillStyle = '#A1A1AA';
    roundRectPath(ctx, ringCenterX - 10, 202, 20, 36, 5);
    ctx.fill();

    // Eyelet tab on chassis
    ctx.fillStyle = finishMeta.canvasStops[0];
    roundRectPath(ctx, ringCenterX - 36, bodyY - 18, 72, 34, 14);
    ctx.fill();
    ctx.fillStyle = '#F4F4F5';
    ctx.beginPath();
    ctx.arc(ringCenterX, bodyY - 2, 11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Physical side tactile push button (right edge)
  ctx.fillStyle = accentMeta.canvasColor;
  roundRectPath(ctx, bodyX + bodyW - 4, bodyY + 148, 18, 88, 6);
  ctx.fill();

  // Outer custom anodized/translucent enclosure gradient
  const bodyGrad = ctx.createLinearGradient(bodyX, bodyY, bodyX, bodyY + bodyH);
  bodyGrad.addColorStop(0, finishMeta.canvasStops[0]);
  bodyGrad.addColorStop(0.5, finishMeta.canvasStops[1]);
  bodyGrad.addColorStop(1, finishMeta.canvasStops[2]);
  ctx.fillStyle = bodyGrad;
  roundRectPath(ctx, bodyX, bodyY, bodyW, bodyH, silhouetteMeta.canvasRadius);
  ctx.fill();

  // Visible gold PCB trace accents inside Translucent Clear Dev Shell
  if (finishMeta.isTranslucent) {
    ctx.save();
    roundRectPath(ctx, bodyX, bodyY, bodyW, bodyH, silhouetteMeta.canvasRadius);
    ctx.clip();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bodyX + 36, bodyY + 56);
    ctx.lineTo(bodyX + 120, bodyY + 56);
    ctx.lineTo(bodyX + 150, bodyY + 86);
    ctx.moveTo(bodyX + bodyW - 36, bodyY + bodyH - 56);
    ctx.lineTo(bodyX + bodyW - 140, bodyY + bodyH - 56);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle chamfer rim highlight
  ctx.strokeStyle = finishMeta.canvasStroke;
  ctx.lineWidth = 2;
  roundRectPath(ctx, bodyX + 1, bodyY + 1, bodyW - 2, bodyH - 2, Math.max(8, silhouetteMeta.canvasRadius - 1));
  ctx.stroke();

  // Optional 4 corner micro hex screws
  if (enclosure.showScrews) {
    const inset = enclosure.silhouette === 'pill' ? 42 : 26;
    const screwOffsets = [
      [bodyX + inset, bodyY + inset],
      [bodyX + bodyW - inset, bodyY + inset],
      [bodyX + inset, bodyY + bodyH - inset],
      [bodyX + bodyW - inset, bodyY + bodyH - inset],
    ];
    for (const [sx, sy] of screwOffsets) {
      ctx.fillStyle = finishMeta.canvasScrewFill;
      ctx.beginPath();
      ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx - 3.2, sy);
      ctx.lineTo(sx + 3.2, sy);
      ctx.stroke();
    }
  }

  // 4. Smoked Glass Display Frame
  const glassW = 592;
  const glassH = 312;
  const glassX = bodyX + (bodyW - glassW) / 2;
  const glassY = bodyY + (bodyH - glassH) / 2;
  ctx.fillStyle = '#030508';
  roundRectPath(ctx, glassX, glassY, glassW, glassH, 16);
  ctx.fill();
  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 2;
  roundRectPath(ctx, glassX, glassY, glassW, glassH, 16);
  ctx.stroke();

  // 5. Crisp 128x64 OLED Pixel Matrix
  const pixelScale = 4; // 128*4 = 512, 64*4 = 256
  const screenW = OLED_WIDTH * pixelScale;
  const screenH = OLED_HEIGHT * pixelScale;
  const screenX = glassX + (glassW - screenW) / 2;
  const screenY = glassY + (glassH - screenH) / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(103, 232, 249, 0.55)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#A5F3FC';

  for (let y = 0; y < OLED_HEIGHT; y++) {
    for (let x = 0; x < OLED_WIDTH; x++) {
      if (buffer[y * OLED_WIDTH + x]) {
        const px = screenX + x * pixelScale;
        const py = screenY + y * pixelScale;
        ctx.fillRect(px + 0.4, py + 0.4, pixelScale - 0.8, pixelScale - 0.8);
      }
    }
  }
  ctx.restore();

  // Subtle diagonal glass specular reflection
  ctx.save();
  roundRectPath(ctx, glassX, glassY, glassW, glassH, 16);
  ctx.clip();
  const glareGrad = ctx.createLinearGradient(glassX, glassY, glassX + 260, glassY + 260);
  glareGrad.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
  glareGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.02)');
  glareGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glareGrad;
  ctx.beginPath();
  ctx.moveTo(glassX, glassY);
  ctx.lineTo(glassX + 340, glassY);
  ctx.lineTo(glassX + 120, glassY + glassH);
  ctx.lineTo(glassX, glassY + glassH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Custom bezel laser engraving
  if (enclosure.engraving.trim()) {
    ctx.save();
    ctx.fillStyle = finishMeta.canvasLabelColor;
    ctx.font = '600 15px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(enclosure.engraving.trim().toUpperCase(), W / 2, bodyY + bodyH - 16);
    ctx.restore();
  }

  // 6. Clean Studio Card Footer Typography
  ctx.fillStyle = '#E4E4E7';
  ctx.fillRect(88, 728, W - 176, 1.5);

  ctx.fillStyle = '#18181B';
  ctx.font = '600 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(label.trim() || 'Supa Pixel', 88, 786);

  const animText = animation === 'drift' ? '01 · Drift & Sparkle' : '02 · Bounce & Wave';
  ctx.fillStyle = '#52525B';
  ctx.font = '500 19px "IBM Plex Mono", monospace';
  ctx.fillText(
    `${finishMeta.name} (${silhouetteMeta.label})  ·  ${animText}`,
    88,
    826
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#71717A';
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Supa Pixel', W - 88, 786);

  ctx.fillStyle = '#EA580C';
  ctx.font = '500 17px "IBM Plex Mono", monospace';
  ctx.fillText('128 × 64 OLED · CUSTOM SHELL', W - 88, 826);

  return canvas.toDataURL('image/png');
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const PNG_MAGIC_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Decodes a data:image/png;base64 URL into a validated PNG Blob in memory without relying on fetch().
 */
export function dataUrlToPngBlob(dataUrl: string): Blob {
  if (!dataUrl.startsWith('data:image/png;base64,')) {
    throw new Error('Preview image must be a PNG.');
  }
  const b64 = dataUrl.slice('data:image/png;base64,'.length);
  const bin = atob(b64);
  if (bin.length > 2 * 1024 * 1024) {
    throw new Error('Preview PNG exceeds 2 MB upload limit.');
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const validMagic =
    bytes.length >= PNG_MAGIC_BYTES.length &&
    PNG_MAGIC_BYTES.every((b, idx) => bytes[idx] === b);
  if (!validMagic) {
    throw new Error('Preview PNG failed signature validation.');
  }
  return new Blob([bytes], { type: 'image/png' });
}

