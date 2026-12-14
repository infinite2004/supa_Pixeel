import test from 'node:test';
import assert from 'node:assert/strict';
import { renderOledMatrixFrame } from '../src/utils/oledCanvasRenderer';

test('paused Service Panel render places exact one-bit pixels with no artificial grid gaps', () => {
  const fills: Array<{ color: string; rect: number[] }> = [];
  const ctx = { fillStyle: '', fillRect(...rect: number[]) { fills.push({ color: this.fillStyle, rect }); } };
  const bitmap = new Uint8Array(128 * 64);
  bitmap[0] = 1;
  bitmap[bitmap.length - 1] = 1;
  renderOledMatrixFrame(ctx as unknown as CanvasRenderingContext2D, {
    buffer: bitmap, animation: 'drift', elapsed: 0, isPaused: true, isBurstActive: false, showOsd: false, monochrome: true,
  });
  assert.deepEqual(fills.map(v => v.rect), [[0,0,512,256],[0,0,4,4],[508,252,4,4]]);
  assert.equal(fills[1].color, fills[2].color);
  assert.notEqual(fills[0].color, fills[1].color);
});
