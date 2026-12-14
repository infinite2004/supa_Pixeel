import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Compass,
  Cpu,
  Hand,
  Layers,
  MousePointerClick,
  Pause,
  Play,
  RotateCcw,
  ScanFace,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { AnimationMode, EnclosureDesign, StageMode } from '../types/charm';
import { DEFAULT_ENCLOSURE_DESIGN } from '../utils/enclosurePresets';
import { estimateOledPowerStats } from '../utils/pixelTextStamp';
import { playSwitchClick, playWakeChirp } from '../utils/tactileAudio';
import { CircuitBreakdownView } from './CircuitBreakdownView';
import { Keychain3DStage } from './Keychain3DStage';
import { KeychainHardwareModel } from './KeychainHardwareModel';
import { OledMatrixCanvas } from './OledMatrixCanvas';

interface OledKeychainStageProps {
  buffer: Uint8Array;
  animation: AnimationMode;
  enclosure?: EnclosureDesign;
  onToggleAnimation: () => void;
  charmLabel: string;
  stageMode?: StageMode;
  initialBenchView?: 'live' | '3d';
  onStageModeChange?: (mode: StageMode) => void;
}

export const OledKeychainStage: React.FC<OledKeychainStageProps> = ({
  buffer,
  animation,
  enclosure = DEFAULT_ENCLOSURE_DESIGN,
  onToggleAnimation,
  charmLabel,
  stageMode: controlledStageMode,
  initialBenchView = 'live',
  onStageModeChange,
}) => {
  const [benchView, setBenchView] = useState<'live' | '3d'>(initialBenchView);
  const [internalStageMode, setInternalStageMode] = useState<StageMode>('bench');
  const stageMode = controlledStageMode ?? internalStageMode;
  const setStageMode = (next: StageMode) => {
    setInternalStageMode(next);
    onStageModeChange?.(next);
  };
  const [isPressed, setIsPressed] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [osdUntil, setOsdUntil] = useState(0);
  const [pulseBurstUntil, setPulseBurstUntil] = useState(0);
  const [tracePulseActive, setTracePulseActive] = useState(false);
  const prevAnimRef = useRef<AnimationMode>(animation);

  // Live AR State
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestGeneration = useRef(0);
  const trackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraState, setCameraState] = useState<'idle' | 'requesting' | 'active' | 'fallback'>('idle');
  const [showExposedPcb, setShowExposedPcb] = useState(true);
  const [autoTrackPalm, setAutoTrackPalm] = useState(true);
  const [gyroEnabled, setGyroEnabled] = useState(false);
  const [arScale, setArScale] = useState(95);
  const [arTilt, setArTilt] = useState(6);
  const [arYaw, setArYaw] = useState(0);
  const [arPos, setArPos] = useState({ x: 0, y: 0 });
  const dragOriginRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const traceTimerRef = useRef<number | null>(null);
  const pressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (traceTimerRef.current !== null) window.clearTimeout(traceTimerRef.current);
      if (pressTimerRef.current !== null) window.clearTimeout(pressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (prevAnimRef.current !== animation) {
      prevAnimRef.current = animation;
      setOsdUntil(performance.now() + 950);
    }
  }, [animation]);

  const stopCamera = () => {
    requestGeneration.current++;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const startCamera = async () => {
    const request = ++requestGeneration.current;
    const isCancelled = () => request !== requestGeneration.current;
    setCameraState('requesting');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (!isCancelled()) setCameraState('fallback');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (isCancelled()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      if (!isCancelled()) setCameraState('active');
    } catch {
      if (!isCancelled()) setCameraState('fallback');
    }
  };

  useEffect(() => {
    setCameraState('idle');
    return stopCamera;
  }, [stageMode]);

  // Lightweight YCbCr skin-region palm centroid tracker (zero external WASM/CDN dependencies)
  useEffect(() => {
    if (stageMode !== 'ar' || cameraState !== 'active' || !autoTrackPalm) return;

    if (!trackCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 80;
      c.height = 60;
      trackCanvasRef.current = c;
    }

    const canvas = trackCanvasRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    let smoothX = 0;
    let smoothY = 0;
    const intervalId = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || dragOriginRef.current) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

      let sumX = 0;
      let sumY = 0;
      let count = 0;

      for (let y = 4; y < canvas.height - 4; y++) {
        for (let x = 4; x < canvas.width - 4; x++) {
          const i = (y * canvas.width + x) * 4;
          const r = pixels[i];
          const g = pixels[i + 1];
          const b = pixels[i + 2];

          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

          if (lum > 55 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173) {
            sumX += x;
            sumY += y;
            count++;
          }
        }
      }

      // Update smoothly if enough skin pixels are detected (avoid jumping on noise)
      if (count > 85 && count < canvas.width * canvas.height * 0.72) {
        const normX = (sumX / count / canvas.width - 0.5) * 260;
        const normY = (sumY / count / canvas.height - 0.5) * 180;
        smoothX = smoothX * 0.72 + normX * 0.28;
        smoothY = smoothY * 0.72 + normY * 0.28;
        setArPos({
          x: Math.max(-160, Math.min(160, Math.round(smoothX))),
          y: Math.max(-110, Math.min(110, Math.round(smoothY))),
        });
      }
    }, 90);

    return () => window.clearInterval(intervalId);
  }, [stageMode, cameraState, autoTrackPalm]);

  // Mobile Gyroscope Tilt Sync
  useEffect(() => {
    if (stageMode !== 'ar' || !gyroEnabled) {
      setArYaw(0);
      return;
    }

    const onOrient = (ev: DeviceOrientationEvent) => {
      if (typeof ev.beta === 'number') {
        const clampedBeta = Math.max(-20, Math.min(20, Math.round(ev.beta - 45)));
        setArTilt(clampedBeta);
      }
      if (typeof ev.gamma === 'number') {
        const clampedGamma = Math.max(-18, Math.min(18, Math.round(ev.gamma * 0.6)));
        setArYaw(clampedGamma);
      }
    };

    window.addEventListener('deviceorientation', onOrient);
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, [stageMode, gyroEnabled]);

  const handleToggleGyro = async () => {
    if (gyroEnabled) {
      setGyroEnabled(false);
      return;
    }

    const devOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (devOrient && typeof devOrient.requestPermission === 'function') {
      try {
        const res = await devOrient.requestPermission();
        if (res !== 'granted') return;
      } catch {
        return;
      }
    }
    setGyroEnabled(true);
  };

  const triggerTracePulse = () => {
    if (traceTimerRef.current !== null) window.clearTimeout(traceTimerRef.current);
    setTracePulseActive(true);
    traceTimerRef.current = window.setTimeout(() => setTracePulseActive(false), 600);
  };

  const handleKeychainTap = () => {
    playSwitchClick(soundEnabled);
    if (pressTimerRef.current !== null) window.clearTimeout(pressTimerRef.current);
    setIsPressed(true);
    pressTimerRef.current = window.setTimeout(() => setIsPressed(false), 150);
    triggerTracePulse();
    onToggleAnimation();
  };

  const handleTouchPadWake = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    playWakeChirp(soundEnabled);
    setPulseBurstUntil(performance.now() + 1100);
    triggerTracePulse();
  };

  const handleArPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: arPos.x,
      origY: arPos.y,
    };
  };

  const handleArPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragOriginRef.current) {
      const dx = e.clientX - dragOriginRef.current.startX;
      const dy = e.clientY - dragOriginRef.current.startY;
      setArPos({
        x: Math.max(-180, Math.min(180, dragOriginRef.current.origX + dx)),
        y: Math.max(-120, Math.min(120, dragOriginRef.current.origY + dy)),
      });
      return;
    }

    // Subtle pointer tilt parallax on desktop when gyro tilt mode is active
    if (gyroEnabled) {
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width - 0.5;
      const relY = (e.clientY - rect.top) / rect.height - 0.5;
      setArYaw(Math.round(relX * 22));
      setArTilt(Math.round(-relY * 22));
    }
  };

  const handleArPointerUp = () => {
    dragOriginRef.current = null;
  };

  return (
    <section
      aria-label="Simulated 128 by 64 OLED Keychain Stage"
      className="studio-dot-mat relative flex flex-col justify-between rounded-2xl border border-zinc-200 overflow-hidden min-h-[390px] sm:min-h-[540px]"
    >
      {/* Top Stage Header & View Switch */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-white border-b border-zinc-200">
        <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-zinc-500">
          <span className="font-medium text-zinc-900">{charmLabel || 'Supa Pixel'}</span>
          <span aria-hidden="true">·</span>
          <span>128 × 64</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 rounded-lg border border-zinc-200/80">
            <button
              type="button"
              onClick={() => { setBenchView('live'); setStageMode('bench'); }}
              aria-pressed={stageMode === 'bench' && benchView === 'live'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                stageMode === 'bench' && benchView === 'live'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Live preview
            </button>
            <button type="button" onClick={() => { setBenchView('3d'); setStageMode('bench'); }}
              aria-pressed={stageMode === 'bench' && benchView === '3d'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${stageMode === 'bench' && benchView === '3d' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'}`}>
              3D Studio
            </button>
            <button
              type="button"
              onClick={() => setStageMode('ar')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                stageMode === 'ar'
                  ? 'bg-zinc-900 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              <span>AR Hand View</span>
            </button>
            <button
              type="button"
              onClick={() => setStageMode('circuit')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                stageMode === 'circuit'
                  ? 'bg-orange-600 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Final Circuit</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            aria-label={soundEnabled ? 'Mute tactile sound' : 'Enable tactile sound'}
            title={soundEnabled ? 'Tactile sound ON' : 'Tactile sound OFF'}
            className="inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 rounded-lg hover:bg-zinc-200/70 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-zinc-400" />}
          </button>

          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            aria-label={isPaused ? 'Resume animation' : 'Pause animation'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 rounded-lg hover:bg-zinc-200/70 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isPaused ? 'Resume' : 'Pause'}</span>
          </button>
        </div>
      </div>

      {/* Mode 1: Interactive 3D Hardware & Exploded PCB Studio */}
      {stageMode === 'bench' && benchView === 'live' ? (
        <div className="flex flex-1 min-h-[285px] items-center justify-center px-4 py-7 sm:px-8" aria-label="Live shell and artwork preview">
          <KeychainHardwareModel buffer={buffer} animation={animation} enclosure={enclosure} charmLabel={charmLabel}
            size="responsive" isPaused={isPaused} osdUntil={osdUntil} pulseBurstUntil={pulseBurstUntil}
            isPressed={isPressed} onTapKeychain={handleKeychainTap} />
        </div>
      ) : stageMode === 'bench' ? (
        <Keychain3DStage
          buffer={buffer}
          animation={animation}
          enclosure={enclosure}
          isPaused={isPaused}
          osdUntil={osdUntil}
          pulseBurstUntil={pulseBurstUntil}
          onToggleAnimation={handleKeychainTap}
          onTriggerWake={() => handleTouchPadWake()}
        />
      ) : stageMode === 'circuit' ? (
        <CircuitBreakdownView
          buffer={buffer}
          animation={animation}
          enclosure={enclosure}
          isPaused={isPaused}
          osdUntil={osdUntil}
          pulseBurstUntil={pulseBurstUntil}
          onToggleAnimation={handleKeychainTap}
          onTriggerWake={handleTouchPadWake}
        />
      ) : (
        /* Mode 2: Live AR Circuit-in-Hand Simulator with Auto-Palm Tracking & Gyro Tilt */
        <div
          onPointerDown={handleArPointerDown}
          onPointerMove={handleArPointerMove}
          onPointerUp={handleArPointerUp}
          onPointerCancel={handleArPointerUp}
          className="relative flex-1 min-h-[430px] bg-zinc-950 overflow-hidden flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing"
        >
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
              cameraState === 'active' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          />

          {cameraState !== 'active' && (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 flex items-center justify-center"
            >
              <svg
                viewBox="0 0 600 440"
                className="w-full h-full opacity-90"
                preserveAspectRatio="xMidYMid slice"
              >
                <defs>
                  <radialGradient id="palmLight" cx="50%" cy="55%" r="50%">
                    <stop offset="0%" stopColor="#d6a584" stopOpacity="0.45" />
                    <stop offset="65%" stopColor="#8c6248" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#18181b" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <rect width="600" height="440" fill="#18181b" />
                <path
                  d="M0 110 H600 M0 220 H600 M0 330 H600 M150 0 V440 M300 0 V440 M450 0 V440"
                  stroke="rgba(255,255,255,0.04)"
                  strokeWidth="1"
                />
                <path
                  d="M210 440 L195 315 C180 285 130 245 142 222 C154 202 186 232 204 252 L205 155 C205 138 225 136 230 155 L236 226 L248 125 C250 107 272 108 274 127 L276 220 L294 132 C297 114 319 116 320 135 L318 228 L338 158 C343 142 363 147 360 165 L344 268 C342 308 332 340 326 440 Z"
                  fill="url(#palmLight)"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="1.5"
                />
              </svg>
            </div>
          )}

          <div aria-hidden="true" className="pointer-events-none absolute inset-4 border border-white/10 rounded-xl" />

          {/* Top AR Controls Bar */}
          <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={cameraState === 'requesting'}
              onClick={() => {
                if (cameraState === 'active') {
                  stopCamera();
                  setCameraState('idle');
                } else {
                  void startCamera();
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900/80 backdrop-blur-xs border border-white/15 text-xs text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              {cameraState === 'active' ? (
                <>
                  <Camera className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Turn camera off</span>
                </>
              ) : (
                <>
                  <CameraOff className="w-3.5 h-3.5 text-amber-400" />
                  <span>{cameraState === 'requesting' ? 'Waiting for camera…' : cameraState === 'fallback' ? 'Camera unavailable · Retry' : 'Enable camera'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowExposedPcb((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900/80 backdrop-blur-xs border border-white/15 text-xs text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Cpu className="w-3.5 h-3.5 text-orange-400" />
              <span>{showExposedPcb ? 'Exposed PCB' : 'Custom Shell'}</span>
            </button>

            {cameraState === 'active' && (
              <button
                type="button"
                onClick={() => setAutoTrackPalm((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                  autoTrackPalm
                    ? 'bg-orange-600/90 border-orange-400/50 text-white'
                    : 'bg-zinc-900/80 border-white/15 text-zinc-300'
                }`}
              >
                <ScanFace className="w-3.5 h-3.5" />
                <span>{autoTrackPalm ? 'Palm Lock ON' : 'Palm Lock OFF'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleGyro}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                gyroEnabled
                  ? 'bg-orange-600/90 border-orange-400/50 text-white'
                  : 'bg-zinc-900/80 border-white/15 text-zinc-300'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{gyroEnabled ? 'Tilt Sync ON' : 'Tilt Sync'}</span>
            </button>
          </div>

          {/* Draggable / Tracked 3D-Tilted Keychain Assembly */}
          <div
            style={{
              transform: `translate(${arPos.x}px, ${arPos.y}px) scale(${arScale / 100}) perspective(900px) rotateX(${arTilt}deg) rotateY(${arYaw}deg)`,
            }}
            className="relative z-10 transition-transform duration-100 ease-out"
          >
            {showExposedPcb ? (
              <div className="relative rounded-2xl bg-[#0d1f16] border-2 border-[#d4af37]/75 p-4 shadow-[0_28px_60px_rgba(0,0,0,0.65)] w-[340px] sm:w-[390px]">
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-10 h-6 rounded-t-xl bg-[#0d1f16] border-2 border-b-0 border-[#d4af37]/80 flex items-center justify-center">
                  <span className="w-3.5 h-3.5 rounded-full bg-zinc-900 ring-2 ring-[#d4af37]" />
                </div>

                <div
                  title="USB-C 5V Charge & Data Port"
                  className="absolute -left-2 top-1/2 -translate-y-1/2 w-3 h-10 rounded-l bg-zinc-300 border border-zinc-500 shadow"
                />

                <div className="flex items-center justify-between gap-2 mb-3 px-1">
                  <div className="flex items-center gap-2">
                    <div className="w-10 h-10 rounded bg-zinc-900 border border-zinc-600 flex flex-col items-center justify-center shadow-inner">
                      <span className="text-[7px] font-mono text-zinc-300 leading-none">ESP32</span>
                      <span className="text-[6px] font-mono text-zinc-500 mt-0.5">C3-FN4</span>
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-1">
                        <span
                          className={`h-0.5 w-10 rounded transition-colors duration-200 ${
                            tracePulseActive ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' : 'bg-[#d4af37]/60'
                          }`}
                        />
                        <span className="text-[8px] font-mono text-[#d4af37]/80">SDA</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span
                          className={`h-0.5 w-10 rounded transition-colors duration-200 ${
                            tracePulseActive ? 'bg-cyan-300 shadow-[0_0_8px_#67e8f9]' : 'bg-[#d4af37]/60'
                          }`}
                        />
                        <span className="text-[8px] font-mono text-[#d4af37]/80">SCL</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex flex-col items-center">
                      <span
                        className={`w-2.5 h-2.5 rounded-full transition-all duration-150 ${
                          tracePulseActive
                            ? 'bg-orange-400 shadow-[0_0_12px_#fb923c]'
                            : 'bg-orange-950 border border-orange-700/60'
                        }`}
                      />
                      <span className="text-[7px] font-mono text-zinc-400 mt-0.5">LED1</span>
                    </div>

                    <button
                      type="button"
                      onClick={handleTouchPadWake}
                      className="px-2 py-1.5 rounded border border-[#d4af37]/80 bg-[#d4af37]/15 hover:bg-[#d4af37]/30 text-[9px] font-mono text-[#facc15] flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Zap className="w-2.5 h-2.5" />
                      <span>TOUCH</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleKeychainTap}
                      className="px-2 py-1.5 rounded bg-zinc-800 border border-zinc-500 hover:border-orange-500 text-[9px] font-mono text-white shadow active:scale-95 transition-all cursor-pointer"
                    >
                      SW1
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleKeychainTap}
                  className="block w-full rounded-lg bg-[#030508] p-2.5 border border-zinc-700 shadow-inner cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-orange-500"
                >
                  <OledMatrixCanvas
                    buffer={buffer}
                    animation={animation}
                    isPaused={isPaused}
                    osdUntil={osdUntil}
                    pulseBurstUntil={pulseBurstUntil}
                    className="block w-full aspect-[2/1] rounded-[2px]"
                  />
                </button>

                <div className="mt-2.5 flex items-center justify-between text-[9px] font-mono text-[#d4af37]/80 px-0.5">
                  <span>SUPA-PIXEL REV 1.2 · I²C 0x3C</span>
                  <span>
                    {tracePulseActive
                      ? 'TX 400kHz'
                      : `${estimateOledPowerStats(buffer).estimatedMa} mA ACTIVE`}
                  </span>
                </div>
              </div>
            ) : (
              <KeychainHardwareModel
                buffer={buffer}
                animation={animation}
                enclosure={enclosure}
                charmLabel={charmLabel}
                isPaused={isPaused}
                osdUntil={osdUntil}
                pulseBurstUntil={pulseBurstUntil}
                isPressed={isPressed}
                showKeyring={false}
                onTapKeychain={handleKeychainTap}
                size="ar"
              />
            )}
          </div>

          <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-zinc-900/85 backdrop-blur-xs border border-white/10 text-xs text-zinc-200">
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2">
                <span className="text-zinc-400">Size</span>
                <input
                  type="range"
                  min={65}
                  max={130}
                  value={arScale}
                  onChange={(e) => setArScale(Number(e.target.value))}
                  className="w-20 accent-orange-500"
                />
                <span className="font-mono tabular-nums w-9">{arScale}%</span>
              </label>

              <label className="hidden sm:flex items-center gap-2">
                <span className="text-zinc-400">Tilt</span>
                <input
                  type="range"
                  min={-20}
                  max={20}
                  value={arTilt}
                  onChange={(e) => setArTilt(Number(e.target.value))}
                  className="w-20 accent-orange-500"
                />
                <span className="font-mono tabular-nums w-8">{arTilt}°</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => {
                setArPos({ x: 0, y: 0 });
                setArScale(95);
                setArTilt(6);
                setArYaw(0);
              }}
              className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Recenter</span>
            </button>
          </div>
        </div>
      )}

      <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-white/90 border-t border-zinc-200/80 text-xs text-zinc-600">
        <div className="flex items-center gap-2">
          <MousePointerClick className="w-4 h-4 text-orange-600 shrink-0" />
          <span>
            {stageMode === 'bench'
              ? (benchView === 'live' ? 'Your live shell and artwork · Tap the display to change motion' : 'Drag to orbit 3D hardware · Click OLED or SW1 to switch · Slide Explode to reveal PCB')
              : stageMode === 'circuit'
                ? 'Click layers or chips to inspect specs · Tap SW1 or PAD1 to test live OLED signals'
                : 'Drag or enable Palm Lock · Tap SW1 to switch animation or TOUCH to wake'}
          </span>
        </div>
        <span className="font-mono tabular-nums text-zinc-800 font-medium">
          {animation === 'drift' ? '01 · Drift & Sparkle' : '02 · Bounce & Wave'}
        </span>
      </div>
    </section>
  );
};
