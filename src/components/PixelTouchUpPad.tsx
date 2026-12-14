import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Trash2, Undo2 } from 'lucide-react';
import { OLED_HEIGHT, OLED_WIDTH } from '../utils/oledProcessor';

interface PixelTouchUpPadProps {
  buffer: Uint8Array;
  onChangeBuffer: (nextBuffer: Uint8Array) => void;
}

export const PixelTouchUpPad: React.FC<PixelTouchUpPadProps> = ({
  buffer,
  onChangeBuffer,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<'draw' | 'erase'>('draw');
  const [brushSize, setBrushSize] = useState<1 | 2>(1);
  const [hoverCoord, setHoverCoord] = useState<{ x: number; y: number } | null>(null);
  const [keyCoord, setKeyCoord] = useState({x: 0, y: 0});
  const [undoStack, setUndoStack] = useState<Uint8Array[]>([]);

  const isDrawingRef = useRef(false);
  const lastCoordRef = useRef<{ x: number; y: number } | null>(null);
  const workingBufferRef = useRef<Uint8Array>(buffer);

  useEffect(() => {
    workingBufferRef.current = buffer;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const SCALE = 4;
    ctx.fillStyle = '#030508';
    ctx.fillRect(0, 0, OLED_WIDTH * SCALE, OLED_HEIGHT * SCALE);

    // Subtle 1px OLED pixel grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= OLED_WIDTH; x++) {
      ctx.moveTo(x * SCALE + 0.5, 0);
      ctx.lineTo(x * SCALE + 0.5, OLED_HEIGHT * SCALE);
    }
    for (let y = 0; y <= OLED_HEIGHT; y++) {
      ctx.moveTo(0, y * SCALE + 0.5);
      ctx.lineTo(OLED_WIDTH * SCALE, y * SCALE + 0.5);
    }
    ctx.stroke();

    // Lit pixels
    ctx.fillStyle = '#ffffff';
    for (let y = 0; y < OLED_HEIGHT; y++) {
      for (let x = 0; x < OLED_WIDTH; x++) {
        if (buffer[y * OLED_WIDTH + x]) {
          ctx.fillRect(x * SCALE + 0.5, y * SCALE + 0.5, SCALE - 1, SCALE - 1);
        }
      }
    }
    if (hoverCoord) {
      ctx.strokeStyle = '#d89962';
      ctx.strokeRect(hoverCoord.x * SCALE + 0.5, hoverCoord.y * SCALE + 0.5, SCALE - 1, SCALE - 1);
    }
  }, [buffer, hoverCoord]);

  const getPixelCoord = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * OLED_WIDTH);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * OLED_HEIGHT);
    return {
      x: Math.max(0, Math.min(OLED_WIDTH - 1, x)),
      y: Math.max(0, Math.min(OLED_HEIGHT - 1, y)),
    };
  };

  const paintLine = (
    target: Uint8Array,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    val: 0 | 1
  ) => {
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    let cx = x0;
    let cy = y0;

    while (true) {
      for (let oy = 0; oy < brushSize; oy++) {
        for (let ox = 0; ox < brushSize; ox++) {
          const px = cx + ox;
          const py = cy + oy;
          if (px >= 0 && px < OLED_WIDTH && py >= 0 && py < OLED_HEIGHT) {
            target[py * OLED_WIDTH + px] = val;
          }
        }
      }

      if (cx === x1 && cy === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        cx += sx;
      }
      if (e2 < dx) {
        err += dx;
        cy += sy;
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setUndoStack((prev) => [new Uint8Array(workingBufferRef.current), ...prev].slice(0, 20));
    isDrawingRef.current = true;
    const coord = getPixelCoord(e);
    lastCoordRef.current = coord;
    setHoverCoord(coord);

    const next = new Uint8Array(workingBufferRef.current);
    const val: 0 | 1 = tool === 'draw' ? 1 : 0;
    paintLine(next, coord.x, coord.y, coord.x, coord.y, val);
    workingBufferRef.current = next;
    onChangeBuffer(next);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const coord = getPixelCoord(e);
    setHoverCoord(coord);
    if (!isDrawingRef.current) return;

    const prev = lastCoordRef.current ?? coord;
    lastCoordRef.current = coord;
    const next = new Uint8Array(workingBufferRef.current);
    const val: 0 | 1 = tool === 'draw' ? 1 : 0;
    paintLine(next, prev.x, prev.y, coord.x, coord.y, val);
    workingBufferRef.current = next;
    onChangeBuffer(next);
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastCoordRef.current = null;
  };

  const handleGridKey = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const delta = arrows[event.key];
    if (delta) {
      event.preventDefault();
      const next = { x: Math.max(0, Math.min(OLED_WIDTH - 1, keyCoord.x + delta[0])), y: Math.max(0, Math.min(OLED_HEIGHT - 1, keyCoord.y + delta[1])) };
      setKeyCoord(next);
      setHoverCoord(next);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      const old = workingBufferRef.current;
      const next = old.slice();
      paintLine(next, keyCoord.x, keyCoord.y, keyCoord.x, keyCoord.y, tool === 'draw' ? 1 : 0);
      setUndoStack(prev => [old.slice(), ...prev].slice(0, 20));
      workingBufferRef.current = next;
      onChangeBuffer(next);
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const [latest, ...rest] = undoStack;
    setUndoStack(rest);
    workingBufferRef.current = latest;
    onChangeBuffer(latest);
  };

  const handleClear = () => {
    setUndoStack((prev) => [new Uint8Array(workingBufferRef.current), ...prev].slice(0, 20));
    const next = new Uint8Array(OLED_WIDTH * OLED_HEIGHT);
    workingBufferRef.current = next;
    onChangeBuffer(next);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTool('draw')}
            aria-pressed={tool === 'draw'}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tool === 'draw' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
            }`}
          >
            <PenTool className="w-3 h-3" />
            <span>Draw</span>
          </button>
          <button
            type="button"
            onClick={() => setTool('erase')}
            aria-pressed={tool === 'erase'}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tool === 'erase' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
            }`}
          >
            <Eraser className="w-3 h-3" />
            <span>Erase</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-lg">
            {([1, 2] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setBrushSize(sz)}
                aria-pressed={brushSize === sz}
                className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                  brushSize === sz ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500'
                }`}
              >
                {sz}px
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="Undo last stroke"
            title="Undo last stroke"
            className="p-1.5 rounded-lg border border-zinc-200 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear all pixels"
            title="Clear all pixels"
            className="p-1.5 rounded-lg border border-zinc-200 text-zinc-600 hover:text-red-600 hover:bg-red-50 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="rounded-xl overflow-hidden border border-zinc-800 bg-[#030508]">
        <canvas
          ref={canvasRef}
          width={OLED_WIDTH * 4}
          height={OLED_HEIGHT * 4}
          tabIndex={0}
          onFocus={() => setHoverCoord(keyCoord)}
          onBlur={() => setHoverCoord(null)}
          onKeyDown={handleGridKey}
          aria-label="Pixel grid. Arrow keys move; Space or Enter uses the selected drawing tool."
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            setHoverCoord(null);
            handlePointerUp();
          }}
          className="block w-full aspect-[2/1] cursor-crosshair touch-none"
        />
      </div>

      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-500">
        <span>Draw or erase · arrow keys and Space also work</span>
        <span>
          {hoverCoord
            ? `X:${String(hoverCoord.x).padStart(3, '0')} Y:${String(hoverCoord.y).padStart(2, '0')}`
            : '128 × 64 grid'}
        </span>
      </div>
    </div>
  );
};
