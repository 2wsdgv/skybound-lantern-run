// Skybound: Lantern Run — synthesised sound, no audio files.
// A puttering radial engine, slipstream wind, ring chimes and the
// occasional thump, all from WebAudio oscillators and filtered noise.
(function (global) {
  'use strict';

  function create() {
    let ctx = null, master = null;
    let engineOsc = null, engineOsc2 = null, engineGain = null, engineFilter = null;
    let windGain = null, windFilter = null;
    let muted = false;

    function ensure() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.85;
      master.connect(ctx.destination);

      // Engine: two detuned saws through a lowpass, pitch follows RPM.
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 27.5;
      const g2 = ctx.createGain(); g2.gain.value = 0.6;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(g2); g2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start(); engineOsc2.start();

      // Wind: looped noise through a bandpass that opens with speed.
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer; noise.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 600;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      noise.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      noise.start();
      return true;
    }

    // Called every frame with the flight state.
    function update(state, flying) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const rpm = state.engineOut ? 0.12 : 0.35 + state.throttle * 0.85;
      const freq = 42 + rpm * 68;
      engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
      engineOsc2.frequency.setTargetAtTime(freq / 2, t, 0.08);
      engineFilter.frequency.setTargetAtTime(300 + state.throttle * 750, t, 0.1);
      engineGain.gain.setTargetAtTime(flying ? 0.05 + state.throttle * 0.075 : 0, t, 0.15);
      const wind = Math.max(0, (state.speed - 24) / 90);
      windGain.gain.setTargetAtTime(flying ? wind * 0.16 : 0, t, 0.2);
      windFilter.frequency.setTargetAtTime(420 + state.speed * 11, t, 0.2);
    }

    function tone(freq, at, dur, type, vol) {
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      const t = ctx.currentTime + (at || 0);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(vol || 0.16, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain); gain.connect(master);
      osc.start(t); osc.stop(t + dur + 0.05);
    }

    function thump(vol, dur) {
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = ctx.currentTime;
      osc.frequency.setValueAtTime(96, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + (dur || 0.4));
      gain.gain.setValueAtTime(vol || 0.4, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.4));
      osc.connect(gain); gain.connect(master);
      osc.start(t); osc.stop(t + (dur || 0.4) + 0.05);
    }

    function event(type) {
      if (!ensure()) return;
      if (type === 'ring') {
        tone(880, 0, 0.5, 'sine', 0.18);
        tone(1318, 0.09, 0.55, 'sine', 0.16);
        tone(1760, 0.18, 0.7, 'triangle', 0.12);
      } else if (type === 'lantern') {
        tone(1568, 0, 0.35, 'triangle', 0.14);
        tone(2093, 0.07, 0.4, 'sine', 0.1);
      } else if (type === 'miss') {
        tone(392, 0, 0.3, 'triangle', 0.12);
        tone(330, 0.12, 0.4, 'triangle', 0.12);
      } else if (type === 'landed' || type === 'takeoff') {
        thump(0.22, 0.3);
        tone(659, 0.05, 0.4, 'triangle', 0.1);
      } else if (type === 'bounce') {
        thump(0.45, 0.35);
      } else if (type === 'crash') {
        thump(0.7, 0.9);
        tone(110, 0, 0.9, 'sawtooth', 0.14);
      } else if (type === 'win') {
        [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, i * 0.13, 0.8, 'triangle', 0.16));
      } else if (type === 'fuel') {
        tone(740, 0, 0.18, 'square', 0.06);
        tone(740, 0.24, 0.18, 'square', 0.06);
      } else if (type === 'start') {
        tone(523, 0, 0.4, 'triangle', 0.12);
        tone(784, 0.1, 0.5, 'triangle', 0.12);
      }
    }

    function toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.85;
      return muted;
    }

    return { ensure, update, event, toggleMute, isMuted: () => muted };
  }

  const api = { create };
  global.SkyAudio = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
