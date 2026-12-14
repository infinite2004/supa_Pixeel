import { AnimationMode } from '../types/charm';
import { OLED_HEIGHT, OLED_WIDTH } from '../utils/oledProcessor';

/**
 * Packs the 128x64 1-bit pixel buffer (8192 bytes) into 1024 SSD1306-compatible bytes (MSB first).
 */
export function packBufferTo1024Bytes(buffer: Uint8Array): Uint8Array {
  const packed = new Uint8Array((OLED_WIDTH * OLED_HEIGHT) / 8); // 1024 bytes
  for (let i = 0; i < packed.length; i++) {
    let byte = 0;
    for (let bit = 0; bit < 8; bit++) {
      if (buffer[i * 8 + bit]) {
        byte |= 1 << (7 - bit);
      }
    }
    packed[i] = byte;
  }
  return packed;
}

/**
 * Builds the framed hardware packet:
 * [0xAA, 0x55, animId (1 or 2), ...1024 bitmap bytes, checksumXor]
 */
export function buildKeychainPacket(buffer: Uint8Array, animation: AnimationMode): Uint8Array {
  const payload = packBufferTo1024Bytes(buffer);
  const packet = new Uint8Array(4 + payload.length);
  packet[0] = 0xaa;
  packet[1] = 0x55;
  packet[2] = animation === 'drift' ? 0x01 : 0x02;
  packet.set(payload, 3);

  let xor = packet[2];
  for (let i = 0; i < payload.length; i++) {
    xor ^= payload[i];
  }
  packet[packet.length - 1] = xor;
  return packet;
}

/**
 * Generates an Arduino / ESP32 C++ PROGMEM header snippet for direct firmware use.
 */
export function formatArduinoHeader(
  buffer: Uint8Array,
  label: string,
  animation: AnimationMode
): string {
  const packed = packBufferTo1024Bytes(buffer);
  const lines: string[] = [];
  for (let i = 0; i < packed.length; i += 16) {
    const slice = Array.from(packed.slice(i, i + 16)).map(
      (b) => `0x${b.toString(16).padStart(2, '0')}`
    );
    lines.push(`  ${slice.join(', ')}`);
  }

  const labelIdent =
    (label.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_') || 'SUPA_PIXEL')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) || 'ART';
  const safeIdent = `SUPA_PIXEL_${labelIdent}`;

  return `// Supa Pixel — 128x64 Monochrome OLED Frame
// Animation Mode: ${animation === 'drift' ? '1 (Drift & Sparkle)' : '2 (Bounce & Wave)'}
#pragma once
#include <pgmspace.h>

const uint8_t ${safeIdent}_ANIM_MODE = ${animation === 'drift' ? 1 : 2};
const uint8_t ${safeIdent}_BITMAP[1024] PROGMEM = {
${lines.join(',\n')}
};
`;
}

/**
 * Generates a complete ESP32 / Arduino SSD1306 USB-C serial receiver sketch
 * compatible with the browser's [0xAA, 0x55, animMode, ...1024B, XOR] frame packet.
 */
export function formatReceiverFirmwareSketch(): string {
  return `// Supa Pixel — ESP32-C3 + 0.96" SSD1306 Receiver Sketch
// Libraries: Adafruit_GFX + Adafruit_SSD1306
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#define SCREEN_W 128
#define SCREEN_H 64
#define SW1_PIN 9

Adafruit_SSD1306 display(SCREEN_W, SCREEN_H, &Wire, -1);
uint8_t frameBuf[1024] = {0};
uint8_t animMode = 1; // 1 = Drift, 2 = Bounce
bool lastBtn = HIGH;

void setup() {
  Serial.begin(115200);
  pinMode(SW1_PIN, INPUT_PULLUP);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
  display.display();
}

void readSerialFrame() {
  // Discard leading noise bytes until [0xAA, 0x55] header sync is aligned
  while (Serial.available() >= 2 && Serial.peek() != 0xAA) {
    Serial.read();
  }
  if (Serial.available() < 1028) return;

  Serial.read(); // Consume 0xAA
  if (Serial.peek() != 0x55) return;
  Serial.read(); // Consume 0x55

  int modeRaw = Serial.read();
  if (modeRaw < 0) return;
  uint8_t mode = (modeRaw == 2) ? 2 : 1;

  uint8_t tmp[1024];
  size_t got = Serial.readBytes(tmp, 1024);
  int checksumRaw = Serial.read();
  if (got != 1024 || checksumRaw < 0) return;

  uint8_t xorCalc = mode;
  for (int i = 0; i < 1024; i++) {
    xorCalc ^= tmp[i];
  }
  if (xorCalc == (uint8_t)checksumRaw) {
    memcpy(frameBuf, tmp, 1024);
    animMode = mode;
  }
}

void loop() {
  readSerialFrame();

  bool btn = digitalRead(SW1_PIN);
  if (lastBtn == HIGH && btn == LOW) {
    animMode = (animMode == 1) ? 2 : 1;
    Serial.println("SW1");
    delay(40);
  }
  lastBtn = btn;

  float t = millis() / 1000.0f;
  int dx = (animMode == 1) ? round(cos(t * 1.2f)) : round(sin(t * 3.2f) * 7.0f);
  int dy = (animMode == 1) ? round(sin(t * 2.4f) * 3.0f) : round((0.5f - fabs(sin(t * 5.0f))) * 6.0f);

  display.clearDisplay();
  display.drawBitmap(dx, dy, frameBuf, SCREEN_W, SCREEN_H, SSD1306_WHITE);
  display.display();
  delay(16);
}
`;
}

export interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export async function connectUsbSerialPort(): Promise<SerialPortLike> {
  const nav = navigator as Navigator & {
    serial?: { requestPort: () => Promise<SerialPortLike> };
  };
  if (!nav.serial) {
    throw new Error('Web Serial is supported in Chrome, Edge, or Opera on desktop.');
  }
  const port = await nav.serial.requestPort();
  await port.open({ baudRate: 115200 });
  return port;
}

export async function sendPacketOverSerial(
  port: SerialPortLike,
  buffer: Uint8Array,
  animation: AnimationMode
): Promise<number> {
  if (!port.writable) {
    throw new Error('Serial port is not writable.');
  }
  const packet = buildKeychainPacket(buffer, animation);
  const writer = port.writable.getWriter();
  try {
    await writer.write(packet);
    return packet.length;
  } finally {
    writer.releaseLock();
  }
}

// Nordic UART Service UUIDs for ESP32-C3 / nRF52 BLE keychains
const NUS_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_RX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_TX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

export interface BleDeviceConnection {
  deviceName: string;
  sendFrame: (buffer: Uint8Array, animation: AnimationMode) => Promise<number>;
  disconnect: () => void;
}

export async function connectBleKeychain(
  onHardwareEvent?: (event: 'SW1' | 'TOUCH') => void,
  onDisconnect?: () => void
): Promise<BleDeviceConnection> {
  const nav = navigator as Navigator & {
    bluetooth?: {
      requestDevice: (opts: {
        filters?: Array<{ services: string[] }>;
        acceptAllDevices?: boolean;
        optionalServices?: string[];
      }) => Promise<{
        name?: string;
        addEventListener?: (event: string, cb: () => void) => void;
        gatt?: {
          connect: () => Promise<{
            disconnect: () => void;
            getPrimaryService: (uuid: string) => Promise<{
              getCharacteristic: (uuid: string) => Promise<{
                writeValue: (value: BufferSource) => Promise<void>;
                startNotifications: () => Promise<void>;
                addEventListener: (
                  event: string,
                  cb: (ev: Event) => void
                ) => void;
              }>;
            }>;
          }>;
        };
      }>;
    };
  };

  if (!nav.bluetooth) {
    throw new Error('Web Bluetooth is not supported in this browser.');
  }

  const device = await nav.bluetooth.requestDevice({
    filters: [{ services: [NUS_SERVICE_UUID] }],
    optionalServices: [NUS_SERVICE_UUID],
  });

  if (!device.gatt) {
    throw new Error('Selected BLE device does not expose GATT.');
  }

  const server = await device.gatt.connect();
  if (onDisconnect && typeof device.addEventListener === 'function') {
    device.addEventListener('gattserverdisconnected', onDisconnect);
  }
  const service = await server.getPrimaryService(NUS_SERVICE_UUID);
  const rxChar = await service.getCharacteristic(NUS_RX_CHAR_UUID);

  try {
    const txChar = await service.getCharacteristic(NUS_TX_CHAR_UUID);
    await txChar.startNotifications();
    txChar.addEventListener('characteristicvaluechanged', (ev) => {
      const target = ev.target as unknown as { value?: DataView };
      if (!target.value) return;
      const msg = new TextDecoder().decode(target.value.buffer).trim();
      if (msg.includes('SW1')) onHardwareEvent?.('SW1');
      if (msg.includes('TOUCH')) onHardwareEvent?.('TOUCH');
    });
  } catch {
    // Optional TX notify characteristic
  }

  return {
    deviceName: device.name || 'Supa Pixel BLE',
    sendFrame: async (buffer, animation) => {
      const packet = buildKeychainPacket(buffer, animation);
      // Chunk into 20-byte BLE MTU frames
      for (let offset = 0; offset < packet.length; offset += 20) {
        const chunk = packet.slice(offset, offset + 20);
        await rxChar.writeValue(chunk);
      }
      return packet.length;
    },
    disconnect: () => server.disconnect(),
  };
}
