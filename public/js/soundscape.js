/*
 * StorySound - generative ambient soundscape for The Invisible Mint.
 * Pure Web Audio synthesis: no audio files, no network requests.
 * AudioContext is only constructed inside start(), which callers invoke from a user click.
 */
(function (root, factory) {
  const lib = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  if (root && typeof window !== 'undefined') {
    root.StorySoundLib = lib;
    root.StorySound = lib.createController({ document: window.document });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // D harmonic minor sonority: D, A (fifth), Bb (minor sixth color), D octave.
  const DRONE_VOICES = [
    { freq: 73.42, type: 'sine', gain: 0.2, detune: 0 },
    { freq: 110.0, type: 'sine', gain: 0.11, detune: -4 },
    { freq: 116.54, type: 'sine', gain: 0.052, detune: 3 },
    { freq: 146.83, type: 'triangle', gain: 0.038, detune: 5 },
  ];

  // Chime notes in D harmonic minor (D4 to A5), all inside 290..880 Hz.
  const MELODY_SCALE = [
    293.66, 329.63, 349.23, 392.0, 440.0, 466.16,
    554.37, 587.33, 659.25, 698.46, 880.0,
  ];

  // Curated contour through indices of MELODY_SCALE: melancholic, unhurried, no predictable loop.
  const MELODY_CONTOUR = [0, 4, 2, 5, 4, 1, 0, 3, 6, 4, 7, 5, 3, 2, 8, 7, 5, 4, 1, 2];

  function wrapIndex(i, length) {
    if (!Number.isFinite(i) || !Number.isFinite(length) || length <= 0) return 0;
    const n = Math.trunc(i);
    return ((n % length) + length) % length;
  }

  function noteForStep(sceneIndex, stepIndex) {
    const contourIndex = wrapIndex(Math.trunc(sceneIndex || 0) * 3 + Math.trunc(stepIndex || 0), MELODY_CONTOUR.length);
    const scaleIndex = wrapIndex(MELODY_CONTOUR[contourIndex], MELODY_SCALE.length);
    return MELODY_SCALE[scaleIndex];
  }

  // Seeded mulberry32 so unit tests and loop texture are deterministic and file-free.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildNoiseSamples(length) {
    const n = Math.max(0, Math.floor(Number(length) || 0));
    const out = new Float32Array(n);
    const rand = mulberry32(0x5eed1234);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) {
      const white = rand() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      const sample = (b0 + b1 + b2 + white * 0.1848) * 0.11;
      out[i] = Math.max(-1, Math.min(1, sample));
    }
    return out;
  }

  function createController(deps) {
    const options = deps || {};
    const doc = options.document || (typeof document !== 'undefined' ? document : null);

    const state = {
      ctx: null,
      master: null,
      echo: null,
      enabled: false,
      notesPlayed: 0,
      lastError: null,
      lastChimeTime: -10,
      suspendTimer: null,
      built: false,
    };

    function audioCtor() {
      if (options.AudioContext) return options.AudioContext;
      if (typeof window !== 'undefined') return window.AudioContext || window.webkitAudioContext;
      return null;
    }

    function buildGraph(ctx) {
      if (state.built) return;
      const master = ctx.createGain();
      master.gain.value = 0;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.ratio.value = 3;
      master.connect(comp);
      comp.connect(ctx.destination);
      state.master = master;

      // Cavernous feedback echo shared by all chimes.
      const delay = ctx.createDelay(2.0);
      delay.delayTime.value = 0.42;
      const fb = ctx.createGain();
      fb.gain.value = 0.36;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 2100;
      delay.connect(damp);
      damp.connect(fb);
      fb.connect(delay);
      const wet = ctx.createGain();
      wet.gain.value = 0.26;
      damp.connect(wet);
      wet.connect(master);
      state.echo = delay;

      // Low-passed drone bus with slow filter sweep.
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 330;
      filter.Q.value = 2.6;
      filter.connect(master);

      const sweep = ctx.createOscillator();
      sweep.type = 'sine';
      sweep.frequency.value = 0.055;
      const sweepAmt = ctx.createGain();
      sweepAmt.gain.value = 150;
      sweep.connect(sweepAmt);
      sweepAmt.connect(filter.frequency);
      sweep.start();

      for (const v of DRONE_VOICES) {
        const osc = ctx.createOscillator();
        osc.type = v.type;
        osc.frequency.value = v.freq;
        osc.detune.value = v.detune;
        const g = ctx.createGain();
        g.gain.value = v.gain;
        osc.connect(g);
        g.connect(filter);
        osc.start();
      }

      // Filtered pink-noise air (wind in an old archive).
      const sampleCount = Math.floor(ctx.sampleRate * 4);
      const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      buf.getChannelData(0).set(buildNoiseSamples(sampleCount));
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 480;
      bp.Q.value = 0.85;
      const airGain = ctx.createGain();
      airGain.gain.value = 0.055;
      src.connect(bp);
      bp.connect(airGain);
      airGain.connect(master);

      const airLfo = ctx.createOscillator();
      airLfo.type = 'sine';
      airLfo.frequency.value = 0.08;
      const airLfoAmt = ctx.createGain();
      airLfoAmt.gain.value = 0.028;
      airLfo.connect(airLfoAmt);
      airLfoAmt.connect(airGain.gain);
      airLfo.start();
      src.start();

      state.built = true;
    }

    function start() {
      const Ctor = audioCtor();
      if (!Ctor) return Promise.resolve(false);
      try {
        if (!state.ctx) state.ctx = new Ctor();
        buildGraph(state.ctx);
        if (state.suspendTimer) {
          clearTimeout(state.suspendTimer);
          state.suspendTimer = null;
        }
        const afterResume = () => {
          state.enabled = true;
          const now = state.ctx.currentTime;
          state.master.gain.cancelScheduledValues(now);
          state.master.gain.setValueAtTime(state.master.gain.value, now);
          state.master.gain.linearRampToValueAtTime(0.24, now + 1.6);
          chime(0, 0, true);
          return true;
        };
        if (state.ctx.state === 'suspended' && typeof state.ctx.resume === 'function') {
          return state.ctx.resume().then(afterResume).catch((err) => {
            state.lastError = String(err && err.message ? err.message : err);
            return false;
          });
        }
        return Promise.resolve(afterResume());
      } catch (err) {
        state.lastError = String(err && err.message ? err.message : err);
        return Promise.resolve(false);
      }
    }

    function stop() {
      state.enabled = false;
      if (state.ctx && state.master) {
        try {
          const now = state.ctx.currentTime;
          state.master.gain.cancelScheduledValues(now);
          state.master.gain.setValueAtTime(state.master.gain.value, now);
          state.master.gain.linearRampToValueAtTime(0, now + 0.45);
          state.suspendTimer = setTimeout(() => {
            state.suspendTimer = null;
            if (!state.enabled && state.ctx && state.ctx.state === 'running') {
              state.ctx.suspend().catch(() => {});
            }
          }, 550);
        } catch (err) {
          state.lastError = String(err && err.message ? err.message : err);
        }
      }
      return Promise.resolve(false);
    }

    function toggle() {
      return state.enabled ? stop() : start();
    }

    function chime(sceneIndex, stepIndex, force) {
      if (!state.enabled || !state.ctx || !state.master) return false;
      try {
        const ctx = state.ctx;
        if (ctx.state === 'suspended') return false;
        const now = ctx.currentTime;
        if (!force && now - state.lastChimeTime < 0.24) return false;
        state.lastChimeTime = now;
        state.notesPlayed++;

        const freq = noteForStep(sceneIndex, stepIndex);
        const partials = [
          { ratio: 1, gain: 0.085, decay: 3.1 },
          { ratio: 2.0, gain: 0.022, decay: 1.8 },
          { ratio: 2.756, gain: 0.007, decay: 0.85 },
        ];
        for (const p of partials) {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq * p.ratio, now);
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, now);
          env.gain.linearRampToValueAtTime(p.gain, now + 0.03);
          env.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);
          osc.connect(env);
          env.connect(state.master);
          if (state.echo) env.connect(state.echo);
          osc.start(now);
          osc.stop(now + p.decay + 0.05);
        }
        return true;
      } catch (err) {
        state.lastError = String(err && err.message ? err.message : err);
        return false;
      }
    }

    // Soft wooden tick for tactile UI actions (stamps, key turns).
    function tick(pitchScale) {
      if (!state.enabled || !state.ctx || !state.master || state.ctx.state !== 'running') return false;
      try {
        const now = state.ctx.currentTime;
        const osc = state.ctx.createOscillator();
        osc.type = 'triangle';
        const base = 220 * (pitchScale || 1);
        osc.frequency.setValueAtTime(base * 1.4, now);
        osc.frequency.exponentialRampToValueAtTime(base, now + 0.09);
        const g = state.ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.05, now + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        osc.connect(g);
        g.connect(state.master);
        osc.start(now);
        osc.stop(now + 0.16);
        return true;
      } catch (_) {
        return false;
      }
    }

    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', () => {
        if (!state.ctx || !state.enabled) return;
        if (doc.hidden) {
          if (state.ctx.state === 'running') state.ctx.suspend().catch(() => {});
        } else if (state.ctx.state === 'suspended') {
          state.ctx.resume().catch(() => {});
        }
      });
    }

    return {
      get enabled() { return state.enabled; },
      get context() { return state.ctx; },
      get notesPlayed() { return state.notesPlayed; },
      get lastError() { return state.lastError; },
      start,
      stop,
      toggle,
      chime,
      tick,
    };
  }

  return {
    DRONE_VOICES,
    MELODY_SCALE,
    noteForStep,
    buildNoiseSamples,
    createController,
  };
});
