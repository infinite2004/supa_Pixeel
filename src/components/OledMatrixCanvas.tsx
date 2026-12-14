import React, { useEffect, useRef } from 'react';
import { AnimationMode } from '../types/charm';
import { renderOledMatrixFrame } from '../utils/oledCanvasRenderer';
import { OLED_HEIGHT, OLED_WIDTH } from '../utils/oledProcessor';

interface OledMatrixCanvasProps {
  buffer: Uint8Array;
  animation: AnimationMode;
  isPaused: boolean;
  osdUntil: number;
  pulseBurstUntil?: number;
  className?: string;
  monochrome?: boolean;
}

export const OledMatrixCanvas: React.FC<OledMatrixCanvasProps> = ({
  buffer,
  animation,
  isPaused,
  osdUntil,
  pulseBurstUntil = 0,
  monochrome = false,
  className = 'block w-[272px] sm:w-[384px] md:w-[440px] aspect-[2/1] rounded-[3px]',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const osdUntilRef = useRef(osdUntil);
  const pulseBurstRef = useRef(pulseBurstUntil);

  useEffect(() => {
    osdUntilRef.current = osdUntil;
  }, [osdUntil]);

  useEffect(() => {
    pulseBurstRef.current = pulseBurstUntil;
  }, [pulseBurstUntil]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scratchFrame = new Uint8Array(OLED_WIDTH * OLED_HEIGHT);
    let rafId = 0;
    let expiryTimerId = 0;
    const startTime = performance.now();

    const renderFrame = (now: number) => {
      const pausedOrReduced = isPaused || prefersReducedMotion;
      const elapsed = pausedOrReduced ? 0 : (now - startTime) / 1000;

      renderOledMatrixFrame(ctx, {
        buffer,
        animation,
        elapsed,
        isPaused: pausedOrReduced,
        isBurstActive: now < pulseBurstRef.current,
        showOsd: now < osdUntilRef.current,
        pixelStep: 4,
        glowBlur: monochrome ? 0 : 7,
        monochrome,
        scratchFrame,
      });

      if (!pausedOrReduced) {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        const nextExpiry = Math.max(osdUntilRef.current, pulseBurstRef.current);
        if (nextExpiry > now) {
          expiryTimerId = window.setTimeout(() => {
            rafId = requestAnimationFrame(renderFrame);
          }, Math.ceil(nextExpiry - now) + 16);
        }
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(expiryTimerId);
    };
  }, [buffer, animation, isPaused, osdUntil, pulseBurstUntil, monochrome]);

  return (
    <canvas
      ref={canvasRef}
      width={OLED_WIDTH * 4}
      height={OLED_HEIGHT * 4}
      className={className}
    />
  );
};
