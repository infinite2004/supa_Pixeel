import React, { useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  CircuitBoard,
  Cpu,
  Layers,
  Monitor,
  Shield,
  Usb,
  Zap,
} from 'lucide-react';
import { AnimationMode, EnclosureDesign } from '../types/charm';
import {
  BUTTON_ACCENT_META,
  DEFAULT_ENCLOSURE_DESIGN,
  ENCLOSURE_FINISHES,
  sanitizeEnclosureDesign,
  SILHOUETTE_META,
} from '../utils/enclosurePresets';
import { estimateOledPowerStats } from '../utils/pixelTextStamp';
import { OledMatrixCanvas } from './OledMatrixCanvas';

interface CircuitBreakdownViewProps {
  buffer: Uint8Array;
  animation: AnimationMode;
  enclosure?: EnclosureDesign;
  isPaused: boolean;
  osdUntil: number;
  pulseBurstUntil: number;
  onToggleAnimation: () => void;
  onTriggerWake: (e: React.MouseEvent) => void;
}

type CircuitPartId = 'bezel' | 'oled' | 'mcu' | 'sw1' | 'touch' | 'power' | 'chassis';
type CircuitViewTab = 'final' | 'exploded';

interface PartSpec {
  id: CircuitPartId;
  code: string;
  name: string;
  layer: string;
  spec: string;
  pins: string;
  description: string;
}

const PART_SPECS: Record<CircuitPartId, PartSpec> = {
  bezel: {
    id: 'bezel',
    code: 'L1 · OPTICS & BEZEL',
    name: 'Smoked Glass Lens & CNC Top Frame',
    layer: 'Layer 1 — Top Optical Seal',
    spec: '1.2 mm Tempered Lens · IP54 Gasket · M1.4 Bosses',
    pins: 'Mechanical clearance: 38 × 24 × 8.5 mm envelope',
    description:
      'Protects the delicate glass OLED substrate from pocket scratches while filtering daytime glare so monochrome pixels pop cleanly.',
  },
  oled: {
    id: 'oled',
    code: 'U2 · DISPLAY MODULE',
    name: '0.96" 128 × 64 Monochrome OLED',
    layer: 'Layer 2 — Display & FPC Ribbon',
    spec: 'SSD1306 Driver · I²C 0x3C (400 kHz) · 3.3V',
    pins: 'SDA -> GPIO4 (R1 4.7kΩ) · SCL -> GPIO5 (R2 4.7kΩ)',
    description:
      'Self-emissive organic pixel matrix soldered via a 14-pin 0.5 mm FPC ribbon. Pure-black pixels stay off to conserve LiPo runtime.',
  },
  mcu: {
    id: 'mcu',
    code: 'U1 · MICROCONTROLLER',
    name: 'ESP32-C3-FN4 + 2.4 GHz BLE Antenna',
    layer: 'Layer 3 — Mainboard PCB',
    spec: 'RISC-V 160 MHz · 4 MB Flash · BLE 5.0',
    pins: 'GPIO4/5 I²C · GPIO9 SW1 · GPIO2 TOUCH · UART USB-C',
    description:
      'Stores your 1,024-byte custom bitmap in flash memory, renders 60 fps Drift & Bounce frames over I²C, and receives USB/BLE updates.',
  },
  sw1: {
    id: 'sw1',
    code: 'SW1 · TACTILE INPUT',
    name: 'Side Tactile Micro-Switch',
    layer: 'Layer 3 — Right Shell Edge',
    spec: 'GPIO9 Active-Low Interrupt · 160 gf Actuator',
    pins: 'GPIO9 -> SW1 Pin 1 · GND -> SW1 Pin 2 (10kΩ Pull-up R3)',
    description:
      'Physical side push-button seated inside the enclosure actuator slot. Press to immediately toggle Drift & Sparkle or Bounce & Wave.',
  },
  touch: {
    id: 'touch',
    code: 'PAD1 · CAPACITIVE SENSE',
    name: 'ENIG Gold Touch Electrode',
    layer: 'Layer 3 — Top PCB Edge',
    spec: 'GPIO2 Capacitive ADC · Wake Interrupt',
    pins: 'GPIO2 -> Gold Pad · 1MΩ Bleed Resistor',
    description:
      'Detects fingertip capacitance through the shell window or exposed PCB to wake the display from deep sleep and trigger a sparkle burst.',
  },
  power: {
    id: 'power',
    code: 'J1 / U3 · POWER STAGE',
    name: 'USB-C Port, TP4054 Charger & 3.3V LDO',
    layer: 'Layer 3 — Left Edge & Power Rail',
    spec: '5V VBUS -> 4.2V LiPo Charge (150 mA) -> 3.3V ME6211',
    pins: 'VBUS 5V -> TP4054 -> VBAT 3.7V -> 3.3V Logic Rail',
    description:
      'Manages safe LiPo charging over any USB-C cable while regulating clean 3.3V logic power and exposing USB D+/D- for browser flashing.',
  },
  chassis: {
    id: 'chassis',
    code: 'BT1 / L4 · BATTERY & SHELL',
    name: '120 mAh LiPo Cell & Custom Enclosure',
    layer: 'Layer 4 — Power & Lower Housing',
    spec: '3.7V 120 mAh Pouch Cell · ~18 hrs Continuous',
    pins: 'VBAT+ / GND -> BT1 Pads beneath FR-4 PCB',
    description:
      'Nests the rechargeable pouch battery under the PCB inside your custom CNC/polycarbonate housing with integrated keyring mount.',
  },
};

const WIRING_NETLIST = [
  { net: 'VBUS_5V', path: 'USB-C J1 → TP4054 Pin 4 (CHG)' },
  { net: 'VCC_3V3', path: 'ME6211 LDO → ESP32-C3 + OLED VCC' },
  { net: 'I2C_SDA', path: 'ESP32 GPIO4 → R1 (4.7kΩ) → OLED Pin 9' },
  { net: 'I2C_SCL', path: 'ESP32 GPIO5 → R2 (4.7kΩ) → OLED Pin 8' },
  { net: 'BTN_INT', path: 'ESP32 GPIO9 → SW1 Side Tactile Switch' },
  { net: 'CAP_WAKE', path: 'ESP32 GPIO2 → ENIG Gold Pad PAD1' },
];

export const CircuitBreakdownView: React.FC<CircuitBreakdownViewProps> = ({
  buffer,
  animation,
  enclosure: rawEnclosure,
  isPaused,
  osdUntil,
  pulseBurstUntil,
  onToggleAnimation,
  onTriggerWake,
}) => {
  const [viewTab, setViewTab] = useState<CircuitViewTab>('final');
  const [exploded, setExploded] = useState(true);
  const [selectedPart, setSelectedPart] = useState<CircuitPartId>('mcu');
  const [signalActive, setSignalActive] = useState(false);
  const signalTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (signalTimerRef.current !== null) window.clearTimeout(signalTimerRef.current);
    };
  }, []);

  const enclosure = sanitizeEnclosureDesign(rawEnclosure ?? DEFAULT_ENCLOSURE_DESIGN);
  const finishMeta = ENCLOSURE_FINISHES[enclosure.finish];
  const silhouetteMeta = SILHOUETTE_META[enclosure.silhouette];
  const buttonMeta = BUTTON_ACCENT_META[enclosure.buttonAccent];
  const activeSpec = PART_SPECS[selectedPart];
  const powerStats = estimateOledPowerStats(buffer);

  const triggerSignal = () => {
    if (signalTimerRef.current !== null) window.clearTimeout(signalTimerRef.current);
    setSignalActive(true);
    signalTimerRef.current = window.setTimeout(() => setSignalActive(false), 650);
  };

  return (
    <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 gap-5 p-5 sm:p-6 bg-zinc-950 text-zinc-100">
      {/* Left: Final Wired Circuit / Exploded Stack Canvas */}
      <div className="xl:col-span-7 flex flex-col justify-between rounded-xl bg-zinc-900/60 border border-zinc-800 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <div className="text-xs font-mono text-orange-400">
              {viewTab === 'final'
                ? 'PIXEL-CHARM REV 1.2 · Final Wired Circuit & Enclosure Fit'
                : '4-Layer Hardware Stack'}
            </div>
            <div className="text-xs text-zinc-400 mt-0.5">
              Click any chip, trace, or shell layer to inspect electrical nets
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-zinc-950 border border-zinc-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewTab('final')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewTab === 'final'
                  ? 'bg-orange-600 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <CircuitBoard className="w-3.5 h-3.5" />
              <span>Final Circuit</span>
            </button>
            <button
              type="button"
              onClick={() => setViewTab('exploded')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewTab === 'exploded'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>4-Layer Stack</span>
            </button>
          </div>
        </div>

        {viewTab === 'final' ? (
          /* FINAL WIRED CIRCUIT & ENCLOSURE INTEGRATION SCHEMATIC */
          <div className="flex-1 flex flex-col items-center justify-center py-2">
            {/* Outer Custom Enclosure Fit Silhouette */}
            <div
              className={`relative w-full max-w-[490px] ${silhouetteMeta.radiusClass} p-3.5 border-2 border-dashed border-zinc-700 bg-zinc-950/80 transition-all`}
            >
              <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mb-2 px-1">
                <span>
                  SHELL FIT: {finishMeta.name.toUpperCase()} · {silhouetteMeta.label.toUpperCase()}
                </span>
                <span>{enclosure.showScrews ? '4× M1.4 SCREW BOSSES' : 'SNAP-FIT'}</span>
              </div>

              {/* Inner 4-Layer FR-4 Solder-Mask Mainboard PCB */}
              <div className="relative rounded-2xl bg-[#0c2117] border-2 border-[#d4af37]/80 p-3.5 sm:p-4 shadow-[0_20px_50px_rgba(0,0,0,0.65)] overflow-hidden">
                {/* Copper Routing SVG Underlay */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 440 280"
                  className="pointer-events-none absolute inset-0 w-full h-full opacity-90"
                >
                  {/* 5V USB -> TP4054 -> 3V3 Power Bus */}
                  <path
                    d="M 18 118 H 66 V 82 H 124"
                    stroke="#ef4444"
                    strokeWidth="2.5"
                    fill="none"
                    strokeOpacity="0.65"
                  />
                  {/* 3.3V Regulated Rail -> ESP32 & OLED */}
                  <path
                    d="M 140 82 H 210 V 140"
                    stroke="#f59e0b"
                    strokeWidth="2.2"
                    fill="none"
                    strokeOpacity="0.7"
                  />
                  {/* I2C SDA Trace GPIO4 -> OLED */}
                  <path
                    d="M 218 68 V 126 H 264"
                    stroke={signalActive ? '#fde047' : '#d4af37'}
                    strokeWidth={signalActive ? '3' : '2'}
                    fill="none"
                  />
                  {/* I2C SCL Trace GPIO5 -> OLED */}
                  <path
                    d="M 236 68 V 114 H 284"
                    stroke={signalActive ? '#67e8f9' : '#38bdf8'}
                    strokeWidth={signalActive ? '3' : '2'}
                    fill="none"
                    strokeOpacity="0.85"
                  />
                  {/* SW1 Interrupt GPIO9 Trace */}
                  <path
                    d="M 262 56 H 416"
                    stroke={signalActive ? '#fb923c' : '#d4af37'}
                    strokeWidth="2"
                    fill="none"
                    strokeDasharray="4 2"
                  />
                  {/* 2.4 GHz Meander PCB Antenna */}
                  <path
                    d="M 176 20 V 10 H 184 V 20 H 192 V 10 H 200 V 20 H 208 V 10"
                    stroke="#d4af37"
                    strokeWidth="1.8"
                    fill="none"
                  />
                </svg>

                {/* USB-C Port Footprint (Left Edge) */}
                <button
                  type="button"
                  onClick={() => setSelectedPart('power')}
                  title="J1: USB-C 5V & Serial Data"
                  className={`absolute -left-1 top-1/2 -translate-y-1/2 w-4 h-12 rounded-r bg-zinc-300 border-2 text-[7px] font-mono text-zinc-900 flex items-center justify-center cursor-pointer transition-all ${
                    selectedPart === 'power' ? 'border-orange-500 ring-2 ring-orange-500/40' : 'border-zinc-500'
                  }`}
                >
                  <span className="-rotate-90 font-bold tracking-tighter">USB</span>
                </button>

                {/* SW1 Side Tactile Switch Footprint (Right Edge) */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPart('sw1');
                    triggerSignal();
                    onToggleAnimation();
                  }}
                  title="SW1: Physical Side Switch (Click to toggle animation)"
                  className={`absolute -right-1 top-1/2 -translate-y-1/2 w-4 h-12 rounded-l bg-gradient-to-b ${buttonMeta.btnCss} border text-[7px] font-mono text-white flex items-center justify-center cursor-pointer shadow transition-transform active:scale-95`}
                >
                  <span className="rotate-90 font-bold">SW1</span>
                </button>

                {/* Top Subsystem Row: Power/Charger + ESP32-C3 + Touch/LED */}
                <div className="relative z-10 grid grid-cols-12 gap-2.5 mb-3">
                  {/* J1/U3 Charger & 3.3V LDO */}
                  <button
                    type="button"
                    onClick={() => setSelectedPart('power')}
                    className={`col-span-4 p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      selectedPart === 'power'
                        ? 'bg-zinc-900 border-orange-500'
                        : 'bg-zinc-950/90 border-zinc-700 hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[10px] font-mono text-cyan-300">
                      <Usb className="w-3 h-3 shrink-0" />
                      <span>U3 · PWR</span>
                    </div>
                    <div className="text-[9px] text-zinc-400 font-mono mt-0.5 leading-tight">
                      TP4054 + 3.3V
                    </div>
                    <div className="text-[8px] text-emerald-400 font-mono mt-0.5">5V → 3.3V OK</div>
                  </button>

                  {/* U1 ESP32-C3-FN4 MCU */}
                  <button
                    type="button"
                    onClick={() => setSelectedPart('mcu')}
                    className={`col-span-4 p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      selectedPart === 'mcu'
                        ? 'bg-zinc-900 border-orange-500'
                        : 'bg-zinc-950/90 border-zinc-700 hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[10px] font-mono text-white">
                      <Cpu className="w-3 h-3 text-orange-400 shrink-0" />
                      <span>U1 · MCU</span>
                    </div>
                    <div className="text-[9px] text-zinc-400 font-mono mt-0.5 leading-tight">
                      ESP32-C3-FN4
                    </div>
                    <div className="text-[8px] text-[#facc15] font-mono mt-0.5">
                      2.4GHz BLE 5.0
                    </div>
                  </button>

                  {/* PAD1 Capacitive Touch + LED1 */}
                  <button
                    type="button"
                    onClick={(e) => {
                      setSelectedPart('touch');
                      triggerSignal();
                      onTriggerWake(e);
                    }}
                    className={`col-span-4 p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      selectedPart === 'touch'
                        ? 'bg-amber-950/70 border-[#facc15]'
                        : 'bg-[#d4af37]/15 border-[#d4af37]/70 hover:bg-[#d4af37]/25'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#facc15]">
                      <span className="inline-flex items-center gap-1">
                        <Zap className="w-3 h-3" />
                        <span>PAD1</span>
                      </span>
                      <span
                        className={`w-2 h-2 rounded-full ${
                          signalActive
                            ? 'bg-orange-400 shadow-[0_0_8px_#fb923c]'
                            : 'bg-orange-900 border border-orange-600'
                        }`}
                      />
                    </div>
                    <div className="text-[9px] text-zinc-200 font-mono mt-0.5 leading-tight">
                      ENIG Touch Wake
                    </div>
                    <div className="text-[8px] text-amber-300 font-mono mt-0.5">GPIO2 · TAP</div>
                  </button>
                </div>

                {/* Live Signal Bus Bar */}
                <div className="relative z-10 flex items-center justify-between gap-2 px-2.5 py-1 rounded bg-zinc-950/85 border border-zinc-800 mb-2.5 text-[9px] font-mono">
                  <span className="text-[#facc15]">R1/R2 4.7kΩ · I²C BUS (400 kHz)</span>
                  <span className={signalActive ? 'text-cyan-300 font-semibold' : 'text-zinc-400'}>
                    {signalActive ? 'SIGNAL TX PULSE' : 'SDA:4 · SCL:5 · 0x3C'}
                  </span>
                </div>

                {/* U2 14-Pin FPC + Live 128x64 SSD1306 OLED */}
                <div
                  onClick={() => setSelectedPart('oled')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedPart('oled');
                    }
                  }}
                  className={`relative z-10 rounded-xl bg-[#030508] p-2.5 border transition-all cursor-pointer ${
                    selectedPart === 'oled'
                      ? 'border-orange-500 ring-1 ring-orange-500/40'
                      : 'border-zinc-700 hover:border-zinc-500'
                  }`}
                >
                  <OledMatrixCanvas
                    buffer={buffer}
                    animation={animation}
                    isPaused={isPaused}
                    osdUntil={osdUntil}
                    pulseBurstUntil={pulseBurstUntil}
                    className="block w-full aspect-[2/1] rounded-[2px]"
                  />
                </div>

                {/* Bottom PCB Silkscreen & Battery Pad Trigger */}
                <div className="relative z-10 mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[9px] font-mono px-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedPart('chassis')}
                    className="text-[#d4af37] hover:text-amber-300 cursor-pointer"
                  >
                    BT1 · 3.7V 120mAh LIPO UNDER PCB
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPart('sw1');
                      triggerSignal();
                      onToggleAnimation();
                    }}
                    className="text-zinc-300 hover:text-orange-400 cursor-pointer"
                  >
                    {animation === 'drift' ? 'BOOT 01: DRIFT' : 'BOOT 02: BOUNCE'} · TAP TO TEST
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* 4-LAYER EXPLODED STACK DIAGRAM */
          <div className="flex flex-col flex-1 justify-between">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setExploded((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-orange-400" />
                <span>{exploded ? 'Collapse Stack' : 'Explode Layers'}</span>
              </button>
            </div>

            <div
              className={`flex flex-col items-center transition-all duration-300 ${
                exploded ? 'gap-4 py-2' : 'gap-1 py-4'
              }`}
            >
              {/* Layer 1: Optical Glass & Custom Top Frame */}
              <button
                type="button"
                onClick={() => setSelectedPart('bezel')}
                className={`w-full max-w-[360px] rounded-xl px-4 py-2.5 border text-left transition-all cursor-pointer ${
                  selectedPart === 'bezel'
                    ? 'bg-zinc-800/90 border-orange-500 shadow-[0_0_0_1px_rgba(249,115,22,0.4)]'
                    : 'bg-zinc-900/80 border-zinc-700/80 hover:border-zinc-500'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                    <Shield className="w-3.5 h-3.5 text-zinc-400" />
                    1. Smoked Lens + {finishMeta.name} Top Bezel
                  </span>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {enclosure.showScrews ? '4× M1.4' : 'Snap-fit'}
                  </span>
                </div>
              </button>

              {/* Layer 2: Live 128x64 OLED Module */}
              <div
                onClick={() => setSelectedPart('oled')}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedPart('oled');
                  }
                }}
                className={`w-full max-w-[360px] rounded-xl p-3 border transition-all cursor-pointer ${
                  selectedPart === 'oled'
                    ? 'bg-[#05080d] border-orange-500 shadow-[0_0_0_1px_rgba(249,115,22,0.4)]'
                    : 'bg-[#05080d] border-zinc-700 hover:border-zinc-500'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] mb-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-cyan-200">
                    <Monitor className="w-3.5 h-3.5 text-cyan-400" />
                    2. 0.96&quot; SSD1306 OLED (Live Output)
                  </span>
                  <span className="font-mono text-[10px] text-zinc-400">I²C 0x3C</span>
                </div>
                <div className="rounded-lg bg-[#030508] p-2 border border-zinc-800">
                  <OledMatrixCanvas
                    buffer={buffer}
                    animation={animation}
                    isPaused={isPaused}
                    osdUntil={osdUntil}
                    pulseBurstUntil={pulseBurstUntil}
                    className="block w-full aspect-[2/1] rounded-[2px]"
                  />
                </div>
                <div className="mx-auto mt-1.5 h-2 w-20 rounded-b bg-amber-700/70 border border-amber-500/40" />
              </div>

              {/* Layer 3: 4-Layer FR-4 Mainboard PCB */}
              <div className="w-full max-w-[360px] rounded-xl bg-[#0d1f16] border-2 border-[#d4af37]/70 p-3.5 shadow-lg">
                <div className="flex items-center justify-between text-[11px] mb-2.5">
                  <span className="font-mono text-[#facc15]">3. FR-4 MAINBOARD PCB (4-LAYER)</span>
                  <span className="font-mono text-[10px] text-emerald-300/80">3.3V LOGIC</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPart('mcu')}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      selectedPart === 'mcu'
                        ? 'bg-zinc-900 border-orange-500'
                        : 'bg-zinc-900/90 border-zinc-700 hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-white">
                      <Cpu className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                      <span>U1 · ESP32-C3</span>
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">4MB Flash · BLE</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedPart('power')}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      selectedPart === 'power'
                        ? 'bg-zinc-900 border-orange-500'
                        : 'bg-zinc-900/90 border-zinc-700 hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-white">
                      <Usb className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                      <span>J1 · USB-C / PWR</span>
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">TP4054 + 3.3V LDO</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPart('sw1');
                      onToggleAnimation();
                    }}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      selectedPart === 'sw1'
                        ? 'bg-orange-950/60 border-orange-500'
                        : 'bg-zinc-900/90 border-zinc-700 hover:border-orange-500/70'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-white">
                      <span>SW1 · Switch</span>
                      <span className="text-[9px] text-orange-400">TAP</span>
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      Mode: {animation === 'drift' ? '01 Drift' : '02 Bounce'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      setSelectedPart('touch');
                      onTriggerWake(e);
                    }}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      selectedPart === 'touch'
                        ? 'bg-amber-950/50 border-[#facc15]'
                        : 'bg-[#d4af37]/10 border-[#d4af37]/60 hover:bg-[#d4af37]/20'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#facc15]">
                      <span className="inline-flex items-center gap-1">
                        <Zap className="w-3 h-3" />
                        PAD1 · Touch
                      </span>
                      <span className="text-[9px]">WAKE</span>
                    </div>
                    <div className="text-[10px] text-zinc-300 mt-0.5">Tap to pulse I²C</div>
                  </button>
                </div>
              </div>

              {/* Layer 4: LiPo Battery & Custom Lower Housing */}
              <button
                type="button"
                onClick={() => setSelectedPart('chassis')}
                className={`w-full max-w-[360px] rounded-xl px-4 py-2.5 border text-left transition-all cursor-pointer ${
                  selectedPart === 'chassis'
                    ? 'bg-zinc-800 border-orange-500 shadow-[0_0_0_1px_rgba(249,115,22,0.4)]'
                    : 'bg-zinc-900 border-zinc-700/80 hover:border-zinc-500'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                    <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
                    4. 120 mAh LiPo + {finishMeta.name} Lower Case
                  </span>
                  <span className="font-mono text-[10px] text-zinc-400">
                    ~{powerStats.estimatedHours}h · {powerStats.estimatedMa}mA
                  </span>
                </div>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right: Component Inspector & Complete Netlist */}
      <div className="xl:col-span-5 flex flex-col justify-between rounded-xl bg-zinc-900 border border-zinc-800 p-5 space-y-5">
        <div className="space-y-3.5">
          <div className="text-xs font-mono text-orange-400">{activeSpec.code}</div>
          <div>
            <h3 className="text-base font-semibold text-white">{activeSpec.name}</h3>
            <p className="text-xs text-zinc-400 mt-0.5">{activeSpec.layer}</p>
          </div>

          <div className="rounded-lg bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 space-y-1">
            <div className="text-xs font-mono text-cyan-300">{activeSpec.spec}</div>
            <div className="text-[11px] font-mono text-amber-300/90">{activeSpec.pins}</div>
          </div>

          <p className="text-sm text-zinc-300 leading-relaxed">{activeSpec.description}</p>
        </div>

        {/* Complete Pinout & Wiring Netlist */}
        <div className="pt-4 border-t border-zinc-800 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-medium text-zinc-200">Final Circuit Netlist</span>
            <span className="font-mono text-[11px] text-zinc-400">38 × 24 × 8.5 mm</span>
          </div>
          <div className="rounded-lg bg-zinc-950 border border-zinc-800 divide-y divide-zinc-800/80">
            {WIRING_NETLIST.map((item) => (
              <div
                key={item.net}
                className="px-3 py-1.5 flex items-center justify-between gap-2 font-mono text-[10px]"
              >
                <span className="text-orange-400 shrink-0">{item.net}</span>
                <span className="text-zinc-300 truncate">{item.path}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
