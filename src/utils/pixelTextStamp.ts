import { OLED_HEIGHT, OLED_WIDTH } from './oledProcessor';

export type BadgeStampStyle = 'name-badge' | 'pet-tag' | 'desk-banner';

/**
 * Renders a crisp high-contrast 160x80 source canvas with custom headline & subtitle
 * for instant Smart Event Badges, Pet Collar ID Tags, and Desk Nameplates.
 */
export function renderPixelBadgeCanvas(params: {
  headline: string;
  subtitle: string;
  style: BadgeStampStyle;
}): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const title = (params.headline.trim() || 'SUPA PIXEL').toUpperCase().slice(0, 14);
  const sub = params.subtitle.trim().toUpperCase().slice(0, 22);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#FFFFFF';
  ctx.fillStyle = '#FFFFFF';

  if (params.style === 'pet-tag') {
    // Rounded collar tag outline + paw/heart emblem
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(6, 6, 148, 68, 18);
    ctx.stroke();

    // Small pixel heart icon on top center
    const hx = 80;
    const hy = 15;
    ctx.fillRect(hx - 6, hy, 4, 4);
    ctx.fillRect(hx + 2, hy, 4, 4);
    ctx.fillRect(hx - 8, hy + 3, 16, 4);
    ctx.fillRect(hx - 4, hy + 7, 8, 3);
    ctx.fillRect(hx - 2, hy + 10, 4, 2);

    ctx.textAlign = 'center';
    ctx.font = 'bold 20px "IBM Plex Mono", monospace';
    ctx.fillText(title, 80, 46);

    if (sub) {
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText(sub, 80, 63);
    }
  } else if (params.style === 'name-badge') {
    // Bold top header strip + clean large handle
    ctx.fillRect(6, 6, 148, 16);
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HELLO · SUPA PIXEL', 80, 17);

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(6, 6, 148, 68);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = title.length > 8 ? 'bold 17px "IBM Plex Mono", monospace' : 'bold 22px "IBM Plex Mono", monospace';
    ctx.fillText(title, 80, 47);

    if (sub) {
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText(sub, 80, 64);
    }
  } else {
    // Technical terminal / desk banner with corner brackets
    const b = 12;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(8, 8 + b);
    ctx.lineTo(8, 8);
    ctx.lineTo(8 + b, 8);

    ctx.moveTo(152 - b, 8);
    ctx.lineTo(152, 8);
    ctx.lineTo(152, 8 + b);

    ctx.moveTo(8, 72 - b);
    ctx.lineTo(8, 72);
    ctx.lineTo(8 + b, 72);

    ctx.moveTo(152 - b, 72);
    ctx.lineTo(152, 72);
    ctx.lineTo(152, 72 - b);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = title.length > 9 ? 'bold 18px "IBM Plex Mono", monospace' : 'bold 22px "IBM Plex Mono", monospace';
    ctx.fillText(title, 80, 40);

    ctx.fillRect(24, 48, 112, 2);

    if (sub) {
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText(sub, 80, 63);
    }
  }

  return canvas;
}

/**
 * Calculates lit pixel density on the 128x64 OLED buffer and estimates
 * real SSD1306 + ESP32-C3 current draw and 120mAh LiPo battery life.
 */
export function estimateOledPowerStats(buffer: Uint8Array): {
  litPixels: number;
  totalPixels: number;
  litPercent: number;
  estimatedMa: number;
  estimatedHours: number;
} {
  const totalPixels = OLED_WIDTH * OLED_HEIGHT;
  let litPixels = 0;
  for (let i = 0; i < buffer.length && i < totalPixels; i++) {
    if (buffer[i]) litPixels++;
  }
  const litRatio = litPixels / totalPixels;
  // Base ESP32-C3 idle+I2C (~4.6mA in light-sleep frame loop) + OLED pixel drive (up to ~14mA)
  const estimatedMa = Number((4.6 + litRatio * 14.2).toFixed(1));
  const estimatedHours = Math.max(6, Math.min(25, Math.round(120 / estimatedMa)));

  return {
    litPixels,
    totalPixels,
    litPercent: Math.round(litRatio * 100),
    estimatedMa,
    estimatedHours,
  };
}
