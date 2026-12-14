import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Layers, RotateCcw } from 'lucide-react';
import {
  buildKeychainAssembly,
  createGroundFloorGroup,
  disposeObject3D,
  KeychainAssembly,
  syncAssemblyWithEnclosure,
  applyExplodeLayout,
} from '../three/keychainSceneBuilder';
import { AnimationMode, EnclosureDesign } from '../types/charm';
import { renderOledMatrixFrame } from '../utils/oledCanvasRenderer';
import { OLED_HEIGHT, OLED_WIDTH } from '../utils/oledProcessor';
import { KeychainHardwareModel } from './KeychainHardwareModel';

type CameraPreset = 'hero' | 'front' | 'circuit';

interface Keychain3DStageProps {
  buffer: Uint8Array;
  animation: AnimationMode;
  enclosure: EnclosureDesign;
  isPaused: boolean;
  osdUntil: number;
  pulseBurstUntil: number;
  onToggleAnimation: () => void;
  onTriggerWake: () => void;
  compact?: boolean;
}

const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _camGoal = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();

function isSoftwareContext(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return !!ext && /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || ''));
  } catch { return false; }
}

const framingFov = (aspect: number) => THREE.MathUtils.radToDeg(
  2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(22)) * Math.max(1, 1.3 / aspect))
);

function getPresetPose(preset: CameraPreset): { pos: [number, number, number]; target: [number, number, number] } {
  if (preset === 'front') {
    return { pos: [0, 0.28, 6.2], target: [0, 0.15, 0] };
  }
  if (preset === 'circuit') {
    return { pos: [3.9, 1.85, 5.2], target: [0, 0.1, 0] };
  }
  return { pos: [2.15, 1.35, 5.95], target: [0, 0.18, 0] };
}

export const Keychain3DStage: React.FC<Keychain3DStageProps> = ({
  buffer,
  animation,
  enclosure,
  isPaused,
  osdUntil,
  pulseBurstUntil,
  onToggleAnimation,
  onTriggerWake,
  compact = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [explodePct, setExplodePct] = useState(0);
  const [activePreset, setActivePreset] = useState<CameraPreset>('hero');
  const [hudCollapsed, setHudCollapsed] = useState(compact);
  const [hoverAction, setHoverAction] = useState<'toggle' | 'wake' | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [firstFrame, setFirstFrame] = useState(false);

  // Mutable refs synchronized into WebGL loop without rebuilding renderer
  const stateRef = useRef({
    buffer,
    animation,
    enclosure,
    isPaused,
    osdUntil,
    pulseBurstUntil,
    explodeTarget: 0,
    presetRequest: null as CameraPreset | null,
    pressPulseUntil: 0,
    onToggleAnimation,
    onTriggerWake,
  });

  stateRef.current.buffer = buffer;
  stateRef.current.animation = animation;
  stateRef.current.enclosure = enclosure;
  stateRef.current.isPaused = isPaused;
  stateRef.current.osdUntil = osdUntil;
  stateRef.current.pulseBurstUntil = pulseBurstUntil;
  stateRef.current.explodeTarget = explodePct / 100;
  stateRef.current.onToggleAnimation = onToggleAnimation;
  stateRef.current.onTriggerWake = onTriggerWake;

  const assemblyRef = useRef<KeychainAssembly | null>(null);

  // Sync enclosure appearance immediately whenever user edits shell material/shape/mount/engraving
  useEffect(() => {
    if (assemblyRef.current) {
      try { syncAssemblyWithEnclosure(assemblyRef.current, enclosure); } catch { setWebglFailed(true); }
    }
  }, [enclosure]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || webglFailed) return;

    const stopWork: (() => void)[] = [];
    const release = () => { for (const dispose of stopWork.reverse()) { try { dispose(); } catch { /* continue cleanup */ } } stopWork.length = 0; };
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: 'default',
        alpha: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const contextLost = () => setWebglFailed(true);
    renderer.domElement.addEventListener('webglcontextlost', contextLost);
    stopWork.push(() => {
      renderer.domElement.removeEventListener('webglcontextlost', contextLost);
      renderer.domElement.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    });

    try {
    const isSoftwareGl = isSoftwareContext(renderer.getContext());
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 440;
    renderer.setSize(width, height, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f4f4f5');
    scene.fog = new THREE.Fog('#f4f4f5', 14, 28);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    stopWork.push(() => roomEnv.dispose(), () => pmrem.dispose());
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    stopWork.push(() => envTarget.dispose());
    scene.environment = envTarget.texture;

    const camera = new THREE.PerspectiveCamera(framingFov(width / height), width / height, 0.1, 60);
    const initialPose = getPresetPose('hero');
    camera.position.set(...initialPose.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPose.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 3.2;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.minPolarAngle = Math.PI * 0.16;

    // Cancel camera glide immediately if user drags or scrolls
    const cancelPresetGlide = () => {
      stateRef.current.presetRequest = null;
    };
    controls.addEventListener('start', cancelPresetGlide);

    // Three-point Studio Lighting
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0xd4d4d8, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff8ed, 2.2);
    keyLight.position.set(4.5, 6.2, 5.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -4.2;
    keyLight.shadow.camera.right = 4.2;
    keyLight.shadow.camera.top = 4.2;
    keyLight.shadow.camera.bottom = -4.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    keyLight.shadow.radius = 2.5;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.85);
    rimLight.position.set(-5.0, 2.5, -4.0);
    scene.add(rimLight);

    // Grounded Floor & Soft Contact Shadow
    const groundGroup = createGroundFloorGroup();
    scene.add(groundGroup);

    // Live 128x64 OLED CanvasTexture
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const oledCanvas = document.createElement('canvas');
    oledCanvas.width = OLED_WIDTH * 4;
    oledCanvas.height = OLED_HEIGHT * 4;
    const oledCtx = oledCanvas.getContext('2d');
    const oledTexture = new THREE.CanvasTexture(oledCanvas);
    oledTexture.colorSpace = THREE.SRGBColorSpace;
    oledTexture.magFilter = THREE.NearestFilter;
    oledTexture.minFilter = THREE.LinearFilter;
    oledTexture.anisotropy = maxAnisotropy;
    oledTexture.generateMipmaps = false;

    const assembly = buildKeychainAssembly(
      stateRef.current.enclosure,
      oledTexture,
      isSoftwareGl,
      maxAnisotropy
    );
    assemblyRef.current = assembly;
    scene.add(assembly.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ResizeObserver for responsive canvas framing
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(100, Math.round(entry.contentRect.width));
      const h = Math.max(100, Math.round(entry.contentRect.height));
      camera.aspect = w / h;
      camera.fov = framingFov(camera.aspect);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    // Raycast Click & Hover Logic (distinguish clean clicks from camera orbit drags)
    let downX = 0;
    let downY = 0;

    const getInteractiveHit = (clientX: number, clientY: number): 'toggle' | 'wake' | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObject(assembly.root, true);
      for (const hit of hits) {
        const action = hit.object.userData?.interactiveAction;
        if (action === 'toggle' || action === 'wake') {
          return action;
        }
      }
      return null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    let lastHoverCheck = 0;
    const handlePointerMove = (e: PointerEvent) => {
      if (e.buttons !== 0) {
        setHoverAction((prev) => (prev === null ? prev : null));
        return;
      }
      const now = performance.now();
      if (now - lastHoverCheck < 45) return;
      lastHoverCheck = now;
      const action = getInteractiveHit(e.clientX, e.clientY);
      setHoverAction((prev) => (prev === action ? prev : action));
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return;
      const action = getInteractiveHit(e.clientX, e.clientY);
      if (action === 'toggle') {
        stateRef.current.pressPulseUntil = performance.now() + 180;
        stateRef.current.onToggleAnimation();
      } else if (action === 'wake') {
        stateRef.current.pressPulseUntil = performance.now() + 260;
        stateRef.current.onTriggerWake();
      }
    };

    const handlePointerLeave = () => {
      setHoverAction((prev) => (prev === null ? prev : null));
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    // Continuous Animation Loop (with software-GL afterDraw GPU fence throttle)
    const scratchFrame = new Uint8Array(OLED_WIDTH * OLED_HEIGHT);
    const startTime = performance.now();
    let prevTime = startTime;
    let currentExplode = 0;
    let currentSwPress = 0;
    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let painted = false;
    let pendingFence: WebGLSync | null = null;
    const deadline = window.setTimeout(() => { if (!painted) setWebglFailed(true); }, 2400);


    const rawGl = isSoftwareGl ? (renderer.getContext() as WebGL2RenderingContext | null) : null;

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      if (rawGl && typeof rawGl.fenceSync === 'function') {
        const sync = rawGl.fenceSync(rawGl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          pendingFence = sync;
          const started = performance.now();
          rawGl.flush();
          const poll = () => {
            if (disposed) {
              rawGl.deleteSync(sync);
              return;
            }
            const state = rawGl.getSyncParameter(sync, rawGl.SYNC_STATUS);
            if (state === rawGl.UNSIGNALED && performance.now() - started > 1800) {
              rawGl.deleteSync(sync); pendingFence = null; setWebglFailed(true); return;
            }
            if (state === rawGl.UNSIGNALED) {
              timerId = window.setTimeout(poll, 5);
            } else {
              rawGl.deleteSync(sync);
              pendingFence = null;
              timerId = window.setTimeout(cb, 80);
            }
          };
          timerId = window.setTimeout(poll, 5);
          return;
        }
      }
      timerId = window.setTimeout(cb, 80);
    };

    const scheduleNext = (cb: (t: number) => void) => {
      if (disposed) return;
      if (isSoftwareGl) {
        afterDraw(() => {
          if (!disposed) {
            rafId = requestAnimationFrame(cb);
          }
        });
      } else {
        rafId = requestAnimationFrame(cb);
      }
    };

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      const s = stateRef.current;
      const pausedOrReduced = s.isPaused || prefersReducedMotion;
      const elapsed = pausedOrReduced ? 0 : (now - startTime) / 1000;

      // 1. Update Live 128x64 OLED CanvasTexture
      if (oledCtx) {
        renderOledMatrixFrame(oledCtx, {
          buffer: s.buffer,
          animation: s.animation,
          elapsed,
          isPaused: pausedOrReduced,
          isBurstActive: now < s.pulseBurstUntil,
          showOsd: now < s.osdUntil,
          pixelStep: 4,
          glowBlur: isSoftwareGl ? 0 : 7,
          scratchFrame,
        });
        oledTexture.needsUpdate = true;
      }

      // 2. Smooth Damped Explode Stack
      currentExplode = THREE.MathUtils.damp(currentExplode, s.explodeTarget, 9, dt);
      applyExplodeLayout(assembly, currentExplode);

      // 3. Tactile Switch Depression & LED1 Amber Glow
      const isDepressed = now < s.pressPulseUntil;
      currentSwPress = THREE.MathUtils.damp(currentSwPress, isDepressed ? 0.08 : 0, 22, dt);
      assembly.sw1ButtonMesh.position.x = assembly.sw1RestX - currentSwPress;

      const ledGoal = isDepressed || now < s.pulseBurstUntil ? 2.4 : 0.22;
      assembly.ledMat.emissiveIntensity = THREE.MathUtils.damp(
        assembly.ledMat.emissiveIntensity,
        ledGoal,
        14,
        dt
      );

      // 4. Gentle physical poise when mounted upright (never floating off floor)
      if (!pausedOrReduced) {
        assembly.root.rotation.y = Math.sin(elapsed * 0.55) * 0.055;
        assembly.root.position.y = Math.sin(elapsed * 1.1) * 0.025;
      }

      // 5. Damped Camera Preset Transition
      if (s.presetRequest) {
        const pose = getPresetPose(s.presetRequest);
        _camGoal.set(...pose.pos);
        _targetGoal.set(...pose.target);

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 7, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 7, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 7, dt);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetGoal.x, 7, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetGoal.y, 7, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetGoal.z, 7, dt);

        if (camera.position.distanceTo(_camGoal) < 0.02) {
          camera.position.copy(_camGoal);
          controls.target.copy(_targetGoal);
          s.presetRequest = null;
        }
      }

      controls.update();
      try {
        if (renderer.getContext().isContextLost()) { setWebglFailed(true); return; }
        renderer.render(scene, camera);
      } catch { setWebglFailed(true); return; }
      if (!painted) { painted = true; window.clearTimeout(deadline); setFirstFrame(true); }
      scheduleNext(tick);
    };

    rafId = requestAnimationFrame(tick);

    stopWork.push(() => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.clearTimeout(deadline);
      if (pendingFence) rawGl?.deleteSync(pendingFence);
      resizeObserver.disconnect();
      controls.removeEventListener('start', cancelPresetGlide);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      controls.dispose();

      disposeObject3D(assembly.root);
      disposeObject3D(groundGroup);
      oledTexture.dispose();
      assemblyRef.current = null;
    });
    return release;
    } catch {
      release();
      setWebglFailed(true);
      return;
    }
  }, [webglFailed]);

  const handleSelectPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    stateRef.current.presetRequest = preset;
    if (preset === 'circuit' && explodePct < 50) {
      setExplodePct(82);
    } else if (preset === 'front' && explodePct > 0) {
      setExplodePct(0);
    }
  };

  const fallback = (
    <div className="grid place-items-center min-h-[285px] w-full gap-3 px-4 py-6" aria-label="2D shell preview">
      <KeychainHardwareModel buffer={buffer} animation={animation} enclosure={enclosure}
        isPaused={isPaused} size="responsive" onTapKeychain={onToggleAnimation} />
      <p className="text-sm text-zinc-700" role="status">{webglFailed ? '3D is unavailable. Your live artwork preview still works.' : 'Starting 3D preview…'}</p>
    </div>
  );

  if (webglFailed) return fallback;

  return (
    <div
      className={`relative flex-1 w-full select-none overflow-hidden ${
        compact ? 'min-h-[300px] sm:min-h-[330px]' : 'min-h-[460px]'
      }`}
    >
      {/* Isolated WebGL Canvas Host */}
      <div
        ref={mountRef}
        aria-label="Interactive 3D Supa Pixel hardware render"
        className={`w-full h-full touch-none ${
          compact ? 'min-h-[300px] sm:min-h-[330px]' : 'min-h-[460px]'
        } ${hoverAction ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
      />

      {!firstFrame && <div className="absolute inset-0 z-20 grid place-items-center bg-zinc-100">{fallback}</div>}
      {/* Quick Subtle Hint Tag */}
      {hoverAction && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-md bg-zinc-900 text-white text-[11px] font-mono">
          {hoverAction === 'toggle'
            ? 'Click to toggle 01 Drift / 02 Bounce'
            : 'Click PAD1 gold sensor to WAKE'}
        </div>
      )}

      {/* Single Collapsible Bottom Controls Dock (No backdrop-filter over WebGL) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 max-w-[calc(100%-24px)]">
        {hudCollapsed ? (
          <button
            type="button"
            onClick={() => setHudCollapsed(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 border border-zinc-200 shadow-sm text-xs font-medium text-zinc-800 hover:bg-white cursor-pointer whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 text-orange-600" />
            <span>3D Controls</span>
            <ChevronUp className="w-3.5 h-3.5 text-zinc-500" />
          </button>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-3 py-2 rounded-2xl bg-white/95 border border-zinc-200 shadow-sm">
            {/* Camera Presets */}
            <div className="flex items-center gap-1 p-0.5 bg-zinc-100 rounded-lg border border-zinc-200/70">
              {(
                [
                  ['hero', '3/4 Hero'],
                  ['front', 'Front'],
                  ['circuit', 'Circuit Stack'],
                ] as const
              ).map(([presetId, label]) => (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => handleSelectPreset(presetId)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    activePreset === presetId
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Explode Hardware Stack Slider */}
            <label className="flex items-center gap-2 text-[11px] text-zinc-700 font-medium whitespace-nowrap">
              <span>Explode</span>
              <input
                type="range"
                min={0}
                max={100}
                step={2}
                value={explodePct}
                onChange={(e) => setExplodePct(Number(e.target.value))}
                className="studio-slider w-20 sm:w-24"
              />
              <span className="font-mono tabular-nums w-8 text-zinc-900">{explodePct}%</span>
            </label>

            {/* Quick Reset + Collapse */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setExplodePct(0);
                  handleSelectPreset('hero');
                }}
                title="Reset 3D camera"
                aria-label="Reset 3D camera"
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setHudCollapsed(true)}
                title="Hide 3D controls"
                aria-label="Hide 3D controls"
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
