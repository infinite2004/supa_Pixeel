import { AnimationMode } from '../types/charm';
import { OLED_HEIGHT, OLED_WIDTH } from './oledProcessor';

const MINI_FONT: Record<string, number[]> = {
  A: [0b010, 0b101, 0b111, 0b101, 0b101],
  N: [0b101, 0b111, 0b111, 0b111, 0b101],
  I: [0b111, 0b010, 0b010, 0b010, 0b111],
  M: [0b101, 0b111, 0b101, 0b101, 0b101],
  D: [0b110, 0b101, 0b101, 0b101, 0b110],
  R: [0b110, 0b101, 0b110, 0b101, 0b101],
  F: [0b111, 0b100, 0b110, 0b100, 0b100],
  T: [0b111, 0b010, 0b010, 0b010, 0b010],
  B: [0b110, 0b101, 0b110, 0b101, 0b110],
  O: [0b111, 0b101, 0b101, 0b101, 0b111],
  U: [0b101, 0b101, 0b101, 0b101, 0b111],
  C: [0b111, 0b100, 0b100, 0b100, 0b111],
  E: [0b111, 0b100, 0b110, 0b100, 0b111],
  W: [0b101, 0b101, 0b111, 0b111, 0b101],
  K: [0b101, 0b101, 0b110, 0b101, 0b101],
  P: [0b111, 0b101, 0b111, 0b100, 0b100],
  '0': [0b111, 0b101, 0b101, 0b101, 0b111],
  '1': [0b010, 0b110, 0b010, 0b010, 0b111],
  '2': [0b111, 0b001, 0b111, 0b100, 0b111],
  ' ': [0b000, 0b000, 0b000, 0b000, 0b000],
};

function drawMiniText(frame: Uint8Array, text: string, startX: number, startY: number) {
  const paddingX = 2;
  const paddingY = 2;
  const boxW = text.length * 4 - 1 + paddingX * 2;
  const boxH = 5 + paddingY * 2;

  for (let y = startY; y < startY + boxH; y++) {
    for (let x = startX; x < startX + boxW; x++) {
      if (x < 0 || x >= OLED_WIDTH || y < 0 || y >= OLED_HEIGHT) continue;
      const isBorder =
        x === startX || x === startX + boxW - 1 || y === startY || y === startY + boxH - 1;
      frame[y * OLED_WIDTH + x] = isBorder ? 1 : 0;
    }
  }

  for (let c = 0; c < text.length; c++) {
    const glyph = MINI_FONT[text[c]] || MINI_FONT[' '];
    const gx = startX + paddingX + c * 4;
    const gy = startY + paddingY;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 3; col++) {
        if ((glyph[row] >> (2 - col)) & 1) {
          const px = gx + col;
          const py = gy + row;
          if (px >= 0 && px < OLED_WIDTH && py >= 0 && py < OLED_HEIGHT) {
            frame[py * OLED_WIDTH + px] = 1;
          }
        }
      }
    }
  }
}

export interface OledFrameRenderOptions {
  buffer: Uint8Array;
  animation: AnimationMode;
  elapsed: number;
  isPaused: boolean;
  isBurstActive: boolean;
  showOsd: boolean;
  pixelStep?: number;
  glowBlur?: number;
  scratchFrame?: Uint8Array;
  monochrome?: boolean;
}

/**
 * Renders one 128x64 OLED matrix frame onto a 2D canvas context.
 * Shared by both the 2D HUD canvas and the 3D Three.js CanvasTexture display.
 */
export function renderOledMatrixFrame(
  ctx: CanvasRenderingContext2D,
  opts: OledFrameRenderOptions
): void {
  const {
    buffer,
    animation,
    elapsed,
    isPaused,
    isBurstActive,
    showOsd,
    pixelStep = 4,
    glowBlur = 7,
    monochrome = false,
  } = opts;
  const frame = opts.scratchFrame ?? new Uint8Array(OLED_WIDTH * OLED_HEIGHT);
  frame.fill(0);

  if (monochrome && isPaused) {
    frame.set(buffer);
  } else if (animation === 'drift') {
    const dy = Math.round(Math.sin(elapsed * 2.4) * (isBurstActive ? 4 : 3));
    const dx = Math.round(Math.cos(elapsed * 1.2) * 1);

    for (let y = 0; y < OLED_HEIGHT; y++) {
      const srcY = y - dy;
      if (srcY < 0 || srcY >= OLED_HEIGHT) continue;
      for (let x = 0; x < OLED_WIDTH; x++) {
        const srcX = x - dx;
        if (srcX < 0 || srcX >= OLED_WIDTH) continue;
        frame[y * OLED_WIDTH + x] = buffer[srcY * OLED_WIDTH + srcX];
      }
    }

    if (!isPaused) {
      const sparkles = [
        { x: 10, y: 12, phase: 0.2 },
        { x: 117, y: 14, phase: 1.7 },
        { x: 14, y: 50, phase: 3.1 },
        { x: 114, y: 49, phase: 4.4 },
        { x: 64, y: 6, phase: 2.5 },
      ];
      for (const sp of sparkles) {
        const wave = isBurstActive ? 0.9 : Math.sin(elapsed * 3.8 + sp.phase);
        if (wave > 0.35) {
          if (!frame[sp.y * OLED_WIDTH + sp.x]) frame[sp.y * OLED_WIDTH + sp.x] = 1;
          if (wave > 0.72) {
            const arms = [
              [sp.x - 1, sp.y],
              [sp.x + 1, sp.y],
              [sp.x, sp.y - 1],
              [sp.x, sp.y + 1],
            ];
            for (const [ax, ay] of arms) {
              if (
                ax >= 0 &&
                ax < OLED_WIDTH &&
                ay >= 0 &&
                ay < OLED_HEIGHT &&
                !frame[ay * OLED_WIDTH + ax]
              ) {
                frame[ay * OLED_WIDTH + ax] = 1;
              }
            }
          }
        }
      }
    }
  } else {
    const dx = Math.round(Math.sin(elapsed * 3.2) * 7);
    const hop = Math.abs(Math.sin(elapsed * (isBurstActive ? 7.5 : 5.0)));
    const dy = Math.round((0.5 - hop) * 6);
    const scanBandY = Math.floor(((elapsed * 32) % (OLED_HEIGHT + 16)) - 8);

    for (let y = 0; y < OLED_HEIGHT; y++) {
      const srcY = y - dy;
      if (srcY < 0 || srcY >= OLED_HEIGHT) continue;
      const distToBand = Math.abs(y - scanBandY);
      const waveShift =
        !isPaused && distToBand <= 2 ? Math.round(Math.cos(distToBand * 0.8) * 1) : 0;

      for (let x = 0; x < OLED_WIDTH; x++) {
        const srcX = x - dx - waveShift;
        if (srcX < 0 || srcX >= OLED_WIDTH) continue;
        frame[y * OLED_WIDTH + x] = buffer[srcY * OLED_WIDTH + srcX];
      }
    }

    if (!isPaused && (hop < 0.14 || isBurstActive)) {
      const sparkY = OLED_HEIGHT - 4;
      const leftSpark = Math.max(4, Math.min(OLED_WIDTH - 8, 52 + dx));
      const rightSpark = Math.max(8, Math.min(OLED_WIDTH - 4, 76 + dx));
      frame[sparkY * OLED_WIDTH + leftSpark] = 1;
      frame[(sparkY - 1) * OLED_WIDTH + leftSpark - 1] = 1;
      frame[sparkY * OLED_WIDTH + rightSpark] = 1;
      frame[(sparkY - 1) * OLED_WIDTH + rightSpark + 1] = 1;
    }
  }

  if (isBurstActive) {
    drawMiniText(frame, 'WAKE', 3, 3);
  }
  if (showOsd) {
    const tag = animation === 'drift' ? '01 DRIFT' : '02 BOUNCE';
    drawMiniText(frame, tag, OLED_WIDTH - (tag.length * 4 + 5), 3);
  }

  const canvasW = OLED_WIDTH * pixelStep;
  const canvasH = OLED_HEIGHT * pixelStep;

  ctx.fillStyle = monochrome ? '#191b15' : '#030508';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Solid one-bit pixels prevent a checkerboard at non-integer phone scales.
  // The actual pixel editor is where a grid is useful.
  if (monochrome) {
    ctx.fillStyle = '#e4e8d3';
    for (let y = 0; y < OLED_HEIGHT; y += 1) {
      for (let x = 0; x < OLED_WIDTH; x += 1) {
        if (frame[y * OLED_WIDTH + x]) ctx.fillRect(x * pixelStep, y * pixelStep, pixelStep, pixelStep);
      }
    }
    return;
  }

  // Subtle unlit pixel matrix grid
  ctx.fillStyle = 'rgba(255, 255, 255, 0.024)';
  for (let y = 0; y < OLED_HEIGHT; y++) {
    for (let x = 0; x < OLED_WIDTH; x++) {
      if (!frame[y * OLED_WIDTH + x]) {
        ctx.fillRect(
          x * pixelStep + 0.5,
          y * pixelStep + 0.5,
          pixelStep - 1,
          pixelStep - 1
        );
      }
    }
  }

  // Active glowing monochrome cyan OLED pixels
  ctx.save();
  if (glowBlur > 0) {
    ctx.shadowColor = 'rgba(103, 232, 249, 0.62)';
    ctx.shadowBlur = glowBlur;
  }
  ctx.fillStyle = '#9FF3FF';
  for (let y = 0; y < OLED_HEIGHT; y++) {
    for (let x = 0; x < OLED_WIDTH; x++) {
      if (frame[y * OLED_WIDTH + x]) {
        ctx.fillRect(
          x * pixelStep + 0.42,
          y * pixelStep + 0.42,
          pixelStep - 0.84,
          pixelStep - 0.84
        );
      }
    }
  }
  ctx.restore();
}
