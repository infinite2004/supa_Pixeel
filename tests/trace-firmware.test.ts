import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTraceSketch, traceSketchFileName } from '../src/services/traceFirmware';
import { applyPixelOverrides, newPixelOverrides, recordPixelChanges } from '../src/utils/monochromeEdits';
import { encodeCharmPayload, decodeCharmPayload } from '../src/utils/oledProcessor';

test('firmware uses the exact saved bitmap, row order and animation', () => {
  const pixels = new Uint8Array(128 * 64);
  for (const position of [0, 2, 7, 127, 128, 8191]) pixels[position] = 1;
  const saved = decodeCharmPayload(encodeCharmPayload(pixels, 'bounce', 'Synthetic'));
  assert.ok(saved);
  const sketch = formatTraceSketch(saved.buffer, saved.animation);
  const array = sketch.match(/ART_BITMAP\[1024\] PROGMEM = \{([\s\S]+?)\};/)?.[1];
  assert.ok(array);
  const bytes = [...array.matchAll(/0x([a-f0-9]{2})/g)].map(match => Number.parseInt(match[1],16));
  assert.equal(bytes.length, 1024);
  const decoded = bytes.flatMap(byte => Array.from({length: 8}, (_, bit) => (byte >> (7 - bit)) & 1));
  assert.deepEqual(decoded, [...pixels]);
  assert.match(sketch, /SAVED_MOTION = 2/);
  assert.match(sketch, /void setup\(/);
  assert.match(sketch, /void loop\(/);
  assert.doesNotMatch(sketch, /Synthetic|https?:\/\/|@/);
  assert.equal(traceSketchFileName('../../x = % 🍎'), 'Trace_x.ino');
  assert.throws(() => formatTraceSketch(new Uint8Array(10), 'drift'));
});

test('contrast recomposition preserves both drawn and erased pixels', () => {
  const base = Uint8Array.from([0, 1, 0, 1]);
  const marks = newPixelOverrides(base.length);
  recordPixelChanges(base, marks, Uint8Array.from([1, 0, 0, 1]));
  const converted = Uint8Array.from([0, 1, 1, 0]);
  assert.deepEqual([...applyPixelOverrides(converted, marks)], [1, 0, 1, 0]);
  recordPixelChanges(converted, marks, Uint8Array.from([0, 1, 1, 0]));
  assert.deepEqual([...marks], [-1, -1, -1, -1]);
});
