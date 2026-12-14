import { StarterCharm } from '../types/charm';

export const STARTER_CHARMS: StarterCharm[] = [
  {
    id: 'cat-loaf',
    name: 'Cat Loaf',
    subtitle: 'Crisp pixel pet silhouette',
    defaultConversion: 'threshold',
    draw: (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2 + 4;
      ctx.fillStyle = '#FFFFFF';

      // Body loaf
      ctx.beginPath();
      ctx.roundRect(cx - 28, cy - 8, 56, 26, 13);
      ctx.fill();

      // Head
      ctx.beginPath();
      ctx.arc(cx - 12, cy - 12, 15, 0, Math.PI * 2);
      ctx.fill();

      // Ears
      ctx.beginPath();
      ctx.moveTo(cx - 25, cy - 18);
      ctx.lineTo(cx - 23, cy - 32);
      ctx.lineTo(cx - 13, cy - 24);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx - 9, cy - 24);
      ctx.lineTo(cx - 1, cy - 32);
      ctx.lineTo(cx + 1, cy - 18);
      ctx.closePath();
      ctx.fill();

      // Curled tail
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx + 26, cy + 4, 10, -Math.PI * 0.4, Math.PI * 0.7);
      ctx.stroke();

      // Cute eyes & nose (cut out)
      ctx.fillStyle = '#000000';
      ctx.fillRect(cx - 20, cy - 15, 4, 4);
      ctx.fillRect(cx - 9, cy - 15, 4, 4);
      ctx.fillRect(cx - 15, cy - 9, 5, 3);

      // Tiny whiskers
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 28, cy - 11);
      ctx.lineTo(cx - 36, cy - 13);
      ctx.moveTo(cx - 28, cy - 7);
      ctx.lineTo(cx - 36, cy - 6);
      ctx.stroke();
    },
  },
  {
    id: 'pocket-bot',
    name: 'Pocket Bot',
    subtitle: 'Retro desk companion',
    defaultConversion: 'threshold',
    draw: (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2 + 2;

      // Antenna
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 22);
      ctx.lineTo(cx, cy - 31);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx, cy - 33, 4, 0, Math.PI * 2);
      ctx.fill();

      // Head chassis
      ctx.beginPath();
      ctx.roundRect(cx - 26, cy - 22, 52, 38, 8);
      ctx.fill();

      // Side ear bolts
      ctx.fillRect(cx - 32, cy - 8, 6, 12);
      ctx.fillRect(cx + 26, cy - 8, 6, 12);

      // Inner visor screen
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.roundRect(cx - 20, cy - 16, 40, 22, 4);
      ctx.fill();

      // Glowing eyes & smile inside visor
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx - 9, cy - 7, 3.5, 0, Math.PI * 2);
      ctx.arc(cx + 9, cy - 7, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy - 3, 6, 0.2, Math.PI - 0.2);
      ctx.stroke();

      // Collar base
      ctx.fillRect(cx - 14, cy + 18, 28, 6);
    },
  },
  {
    id: 'espresso-cup',
    name: 'Morning Cup',
    subtitle: 'Dithered café shading',
    defaultConversion: 'dither',
    draw: (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2 - 4;
      const cy = h / 2 + 8;

      // Soft steam plumes (gradient for dithering demo!)
      for (let s = -1; s <= 1; s++) {
        const grad = ctx.createLinearGradient(0, cy - 42, 0, cy - 16);
        grad.addColorStop(0, 'rgba(255,255,255,0.2)');
        grad.addColorStop(1, 'rgba(255,255,255,0.95)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + s * 11, cy - 18);
        ctx.quadraticCurveTo(cx + s * 11 - 5, cy - 28, cx + s * 11 + 3, cy - 38);
        ctx.stroke();
      }

      // Cup body with shaded gradient
      const cupGrad = ctx.createLinearGradient(cx - 22, 0, cx + 22, 0);
      cupGrad.addColorStop(0, '#FFFFFF');
      cupGrad.addColorStop(0.6, '#D4D4D8');
      cupGrad.addColorStop(1, '#52525B');
      ctx.fillStyle = cupGrad;
      ctx.beginPath();
      ctx.roundRect(cx - 22, cy - 14, 44, 30, [4, 4, 16, 16]);
      ctx.fill();

      // Handle
      ctx.strokeStyle = '#E4E4E7';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(cx + 23, cy - 1, 9, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();

      // Saucer
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 19, 30, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    },
  },
  {
    id: 'saturn-orbit',
    name: 'Saturn Orbit',
    subtitle: 'Shaded planet & ring',
    defaultConversion: 'dither',
    draw: (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;

      // Tiny background stars
      ctx.fillStyle = '#FFFFFF';
      const stars = [
        [24, 18],
        [40, 50],
        [108, 16],
        [124, 48],
        [18, 42],
        [136, 26],
      ];
      for (const [sx, sy] of stars) {
        ctx.fillRect(sx, sy, 2, 2);
      }

      // Shaded planet sphere
      const sphereGrad = ctx.createRadialGradient(cx - 8, cy - 8, 3, cx, cy, 24);
      sphereGrad.addColorStop(0, '#FFFFFF');
      sphereGrad.addColorStop(0.6, '#A1A1AA');
      sphereGrad.addColorStop(1, '#27272A');
      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 20, 0, Math.PI * 2);
      ctx.fill();

      // Tilted ring passing in front
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.32);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 38, 10, 0, -0.2, Math.PI + 0.2);
      ctx.stroke();

      ctx.strokeStyle = '#A1A1AA';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 38, 10, 0, Math.PI + 0.25, Math.PI * 2 - 0.25);
      ctx.stroke();
      ctx.restore();
    },
  },
];

export function renderStarterCharmCanvas(charm: StarterCharm): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    charm.draw(ctx, canvas.width, canvas.height);
  }
  return canvas;
}

// Separate, elective Artist Edition companion. Never replace imported art on shell selection.
export const ARTIST_STARTER: StarterCharm = {
  id: 'artist-paper-steps', name: 'Paper Steps', subtitle: 'Monochrome geometric study',
  defaultConversion: 'threshold',
  draw: (ctx, width, height) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.scale(width / 128, height / 64);
    ctx.fillStyle = '#fff';
    for (const [x, y, w, h] of [[13, 16, 28, 3], [40, 19, 4, 7], [44, 25, 28, 3], [70, 28, 5, 8], [74, 35, 26, 3], [98, 38, 13, 4], [109, 42, 6, 4], [13, 36, 19, 18], [32, 40, 10, 14], [42, 46, 23, 8], [65, 51, 27, 3], [98, 13, 12, 12], [100, 11, 8, 16], [96, 15, 16, 8]]) {
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
  },
};
