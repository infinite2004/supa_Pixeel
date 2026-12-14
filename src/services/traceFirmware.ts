import type { AnimationMode } from '../types/charm';
import { OLED_WIDTH, OLED_HEIGHT } from '../utils/oledProcessor';
import { packBufferTo1024Bytes } from './hardwareBridge';

export function traceSketchFileName(label: string): string {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24).replace(/_+$/, '');
  return `Trace_${slug || 'charm'}.ino`;
}

export function formatTraceSketch(bitmap: Uint8Array, animation: AnimationMode): string {
  if (bitmap.length !== OLED_WIDTH * OLED_HEIGHT || bitmap.some(value => value !== 0 && value !== 1)) {
    throw new Error('The sketch needs a valid 128 x 64 monochrome bitmap.');
  }
  const packed = packBufferTo1024Bytes(bitmap);
  const rows: string[] = [];
  for (let i = 0; i < packed.length; i += 16) {
    rows.push('  ' + [...packed.subarray(i, i + 16)].map(byte => '0x' + byte.toString(16).padStart(2, '0')).join(', '));
  }
  return `/*
 * Supa Pixel Trace — self-contained 128 x 64 artwork sketch
 * Arduino IDE: select your ESP32 board and install Adafruit GFX Library
 * and Adafruit SSD1306. Upload the sketch; no web/serial sync is needed.
 * This targets an I2C SSD1306, not SH1106 or SPI.
 * Verify your module's address and your board's SDA/SCL before upload.
 * Adjust OLED_ADDRESS, OLED_SDA, OLED_SCL, and OLED_RESET if necessary.
 * -1 for SDA/SCL means use the selected Arduino board's defaults.
 * SWITCH_PIN is off by default; only set it if wired to an available GPIO
 * with an active-low switch to GND. Avoid strapping/boot pins.
 * The motion preset is embedded; animations approximate the web preview.
 */
#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <math.h>

constexpr int OLED_SDA = -1;
constexpr int OLED_SCL = -1;
constexpr int OLED_RESET = -1;
constexpr int SWITCH_PIN = -1;
static_assert((OLED_SDA < 0) == (OLED_SCL < 0), "Set both SDA and SCL, or leave both at -1");
constexpr uint8_t OLED_ADDRESS = 0x3C; // Some 128x64 SSD1306 modules use 0x3D.
constexpr int SCREEN_WIDTH = 128;
constexpr int SCREEN_HEIGHT = 64;
constexpr uint8_t SAVED_MOTION = ${animation === 'bounce' ? 2 : 1};

const uint8_t ART_BITMAP[1024] PROGMEM = {
${rows.join(',\n')}
};
static_assert(sizeof(ART_BITMAP) == SCREEN_WIDTH * SCREEN_HEIGHT / 8, "Unexpected bitmap size");

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);
uint8_t motion = SAVED_MOTION;
bool ready = false;
bool lastReading = HIGH;
bool switchState = HIGH;
uint32_t readingSince = 0;
uint32_t lastFrame = 0;

void setup() {
  Serial.begin(115200);
  const bool bus = OLED_SDA >= 0 && OLED_SCL >= 0
    ? Wire.begin(OLED_SDA, OLED_SCL, 100000)
    : Wire.begin();
  if (!bus) {
    Serial.println("I2C init failed. Verify SDA and SCL.");
    return;
  }
  Wire.beginTransmission(OLED_ADDRESS);
  if (Wire.endTransmission() != 0) {
    Serial.println("No device at OLED_ADDRESS. Check wiring and 0x3C / 0x3D.");
    return;
  }
  ready = display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS, true, false);
  if (!ready) {
    Serial.println("SSD1306 init failed.");
    return;
  }
  if (SWITCH_PIN >= 0) pinMode(SWITCH_PIN, INPUT_PULLUP);
  display.clearDisplay();
  display.drawBitmap(0, 0, ART_BITMAP, SCREEN_WIDTH, SCREEN_HEIGHT, SSD1306_WHITE);
  display.display();
  lastFrame = millis();
}

void loop() {
  if (!ready) { delay(250); return; }
  const uint32_t now = millis();
  if (SWITCH_PIN >= 0) {
    const bool sample = digitalRead(SWITCH_PIN);
    if (sample != lastReading) { lastReading = sample; readingSince = now; }
    if (sample != switchState && now - readingSince >= 35) {
      switchState = sample;
      if (switchState == LOW) motion = motion == 1 ? 2 : 1;
    }
  }
  if (now - lastFrame < 45) { delay(1); return; }
  lastFrame = now;
  const float t = now / 1000.0f;
  const int dx = motion == 1 ? lroundf(sinf(t * 1.2f)) : lroundf(sinf(t * 3.2f) * 3.0f);
  const int dy = motion == 1 ? lroundf(sinf(t * 2.4f) * 2.0f) : lroundf((0.5f - fabsf(sinf(t * 5.0f))) * 4.0f);
  display.clearDisplay();
  // Wrap at screen edges so hand-edited border pixels are still visible.
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      const int left = dx + x * SCREEN_WIDTH, top = dy + y * SCREEN_HEIGHT;
      if (left >= SCREEN_WIDTH || left + SCREEN_WIDTH <= 0 ||
          top >= SCREEN_HEIGHT || top + SCREEN_HEIGHT <= 0) continue;
      display.drawBitmap(left, top, ART_BITMAP, SCREEN_WIDTH, SCREEN_HEIGHT, SSD1306_WHITE);
    }
  }
  display.display();
}
`;
}
