'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Sound = require('../public/js/soundscape.js');

test('soundscape module loads in Node without window or AudioContext side effects', () => {
  assert.ok(Sound && typeof Sound === 'object');
  assert.equal(typeof Sound.noteForStep, 'function');
  assert.equal(typeof Sound.buildNoiseSamples, 'function');
  assert.equal(typeof Sound.createController, 'function');
});

test('noteForStep is deterministic, in the D harmonic minor palette, and varies by step', () => {
  const scaleSet = new Set(Sound.MELODY_SCALE.map((f) => Number(f.toFixed(2))));
  const seen = new Set();
  for (let scene = 0; scene < 7; scene++) {
    for (let step = 0; step < 5; step++) {
      const f = Sound.noteForStep(scene, step);
      assert.ok(Number.isFinite(f) && f >= 200 && f <= 900, `note freq in audible chime range: ${f}`);
      assert.ok(scaleSet.has(Number(f.toFixed(2))), `note ${f} belongs to mystery scale`);
      seen.add(Number(f.toFixed(2)));
      assert.equal(Sound.noteForStep(scene, step), f, 'deterministic');
    }
  }
  assert.ok(seen.size >= 6, 'melody contour uses varied notes, not one repeated beep');
  assert.ok(Sound.noteForStep(-3, -9) > 0, 'handles negative or out-of-range indices');
  assert.ok(Sound.noteForStep(99, 999) > 0, 'handles large indices');
});

test('drone voices form a D-rooted minor sonority with D, A, and Bb intervals', () => {
  const freqs = Sound.DRONE_VOICES.map((v) => v.freq);
  assert.ok(freqs.includes(73.42), 'D2 root present');
  assert.ok(freqs.some((f) => Math.abs(f - 110) < 0.01), 'A2 fifth present');
  assert.ok(freqs.some((f) => Math.abs(f - 116.54) < 0.01), 'Bb2 flattened sixth present for mystery color');
  assert.ok(Sound.DRONE_VOICES.every((v) => v.gain > 0 && v.gain <= 0.25), 'drone gains stay gentle');
});

test('buildNoiseSamples produces finite bounded loopable air texture without external files', () => {
  const a = Sound.buildNoiseSamples(4096);
  const b = Sound.buildNoiseSamples(4096);
  assert.ok(a instanceof Float32Array && a.length === 4096);
  let energy = 0;
  let maxAbs = 0;
  for (let i = 0; i < a.length; i++) {
    assert.ok(Number.isFinite(a[i]));
    maxAbs = Math.max(maxAbs, Math.abs(a[i]));
    energy += a[i] * a[i];
  }
  assert.ok(energy > 1, 'noise buffer is not silent');
  assert.ok(maxAbs <= 1, 'noise amplitude stays within [-1, 1]');
  assert.deepEqual(Array.from(a.slice(0, 64)), Array.from(b.slice(0, 64)), 'seeded generator is deterministic');
});

test('createController before start never touches AudioContext (autoplay safe) and toggles state cleanly', async () => {
  const calls = { contexts: 0 };
  function FakeAudioContext() { calls.contexts++; }
  const c = Sound.createController({ AudioContext: FakeAudioContext });
  assert.equal(c.enabled, false);
  assert.equal(c.context, null);
  assert.equal(calls.contexts, 0, 'no AudioContext created on load before user gesture');
  assert.equal(c.chime(0, 0), false, 'chime before sound enabled is a safe no-op');
});
