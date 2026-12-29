// www/hp_audio.js — Happy Ping v3.0 Offline Synthesized Chimes & 4-Layer Ambient Mixer
(function(global) {
// audio_engine.js — 100% Offline Procedural Web Audio Synthesizer
// Zero audio files. Synthesizes 6 ping chimes + 4 continuous ambient soundscapes.

const SOUND_OPTIONS = [
  { id: "chime",   label: "Soft Chime",     desc: "Gentle two-note sine chime" },
  { id: "bowl",    label: "Tibetan Bowl",   desc: "Warm harmonic singing bowl resonance" },
  { id: "water",   label: "Water Drop",     desc: "Organic resonant water droplet" },
  { id: "kalimba", label: "Kalimba Pluck",  desc: "Warm wooden thumb-piano pluck" },
  { id: "chord",   label: "Warm Chord",     desc: "Soft major-7th ambient swell" },
  { id: "silent",  label: "Silent",         desc: "No audio chime" }
];

function safeCreateContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  return new Ctx();
}

async function playPingSound(type = "chime", volume = 0.65) {
  if (!type || type === "silent" || volume <= 0) return;
  let ctx = null;
  try {
    ctx = safeCreateContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }
    const master = ctx.createGain();
    master.gain.value = Math.min(1, Math.max(0.05, Number(volume) || 0.65)) * 0.22;
    master.connect(ctx.destination);

    const now = ctx.currentTime + 0.01;
    let totalDuration = 0.8;

    if (type === "chime") {
      playTone(ctx, master, "sine", 659.25, now, 0.24, 0.9);
      playTone(ctx, master, "sine", 880.0, now + 0.16, 0.36, 1.0);
      totalDuration = 0.7;
    } else if (type === "bowl") {
      // Singing bowl: fundamental + warm slightly detuned overtones
      playTone(ctx, master, "sine", 396, now, 1.8, 0.9, 0.04);
      playTone(ctx, master, "sine", 398.2, now, 1.6, 0.45, 0.04);
      playTone(ctx, master, "sine", 792, now, 1.2, 0.28, 0.02);
      playTone(ctx, master, "triangle", 1188, now, 0.7, 0.1, 0.01);
      totalDuration = 2.0;
    } else if (type === "water") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(1480, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(1.0, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.25);
      totalDuration = 0.4;
    } else if (type === "kalimba") {
      playTone(ctx, master, "triangle", 523.25, now, 0.32, 0.85, 0.006);
      playTone(ctx, master, "sine", 1046.5, now, 0.18, 0.3, 0.004);
      playTone(ctx, master, "triangle", 659.25, now + 0.13, 0.36, 0.75, 0.006);
      totalDuration = 0.7;
    } else if (type === "chord") {
      // Cmaj7 soft swell
      [261.63, 329.63, 392.0, 493.88].forEach((freq, idx) => {
        playTone(ctx, master, "sine", freq, now + idx * 0.035, 1.25, 0.38, 0.18);
      });
      totalDuration = 1.6;
    }

    setTimeout(() => {
      try { ctx.close(); } catch (_) {}
    }, Math.round(totalDuration * 1000) + 250);
  } catch (_) {
    if (ctx) {
      try { ctx.close(); } catch (__) {}
    }
  }
}

function playTone(ctx, dest, wave, freq, start, duration, peak = 1, attack = 0.02) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(start);
  osc.stop(start + duration + 0.03);
}

/**
 * Continuous 4-layer procedural ambient sound mixer for Side Panel.
 * Channels: brown (Brown Noise), rain (Soft Pink Rain), drone (Warm Lo-Fi Pad), binaural (10Hz Alpha).
 */
class AmbientSoundMixer {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.channels = {};
    this.levels = { brown: 0, rain: 0, drone: 0, binaural: 0 };
    this.masterVolume = 0.6;
    this.isRunning = false;
  }

  async ensureStarted() {
    if (this.isRunning && this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume();
      return;
    }
    const ctx = safeCreateContext();
    if (!ctx) return;
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.masterVolume * 0.45;
    this.masterGain.connect(ctx.destination);

    this._buildBrownChannel();
    this._buildRainChannel();
    this._buildDroneChannel();
    this._buildBinauralChannel();

    this.isRunning = true;
    for (const [k, v] of Object.entries(this.levels)) {
      this.setChannelLevel(k, v);
    }
  }

  _createNoiseBuffer(seconds, mode) {
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * seconds;
    const buf = this.ctx.createBuffer(2, len, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      if (mode === "brown") {
        let lastOut = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 3.2;
        }
      } else {
        // Pink noise (Paul Kellet filter)
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.05;
          b6 = w * 0.115926;
        }
      }
    }
    return buf;
  }

  _buildBrownChannel() {
    const src = this.ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(4, "brown");
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    this.channels.brown = { gain, scale: 0.75 };
  }

  _buildRainChannel() {
    const src = this.ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(4, "pink");
    src.loop = true;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 350;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3400;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(hp);
    hp.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    this.channels.rain = { gain, scale: 0.65 };
  }

  _buildDroneChannel() {
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 480;

    // Slow gentle LFO breathing on the pad filter
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    [130.81, 196.0, 246.94].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? "sine" : "triangle";
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.value = i === 0 ? 0.35 : 0.14;
      osc.connect(g);
      g.connect(filter);
      osc.start();
    });

    filter.connect(gain);
    gain.connect(this.masterGain);
    this.channels.drone = { gain, scale: 0.45 };
  }

  _buildBinauralChannel() {
    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    const oscL = this.ctx.createOscillator();
    const oscR = this.ctx.createOscillator();
    oscL.type = "sine";
    oscR.type = "sine";
    oscL.frequency.value = 200;
    oscR.frequency.value = 210; // 10 Hz Alpha relaxation beat

    const panL = this.ctx.createStereoPanner();
    const panR = this.ctx.createStereoPanner();
    panL.pan.value = -1;
    panR.pan.value = 1;

    oscL.connect(panL);
    oscR.connect(panR);
    panL.connect(gain);
    panR.connect(gain);
    gain.connect(this.masterGain);
    oscL.start();
    oscR.start();
    this.channels.binaural = { gain, scale: 0.26 };
  }

  async setChannelLevel(name, level) {
    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    this.levels[name] = clamped;
    const anyActive = Object.values(this.levels).some((v) => v > 0);
    if (anyActive) {
      await this.ensureStarted();
    }
    if (!this.ctx || !this.channels[name]) return;
    const ch = this.channels[name];
    ch.gain.gain.setTargetAtTime(clamped * ch.scale, this.ctx.currentTime, 0.08);
    if (!anyActive && this.ctx.state === "running") {
      setTimeout(() => {
        if (!Object.values(this.levels).some((v) => v > 0) && this.ctx) {
          this.ctx.suspend().catch(() => {});
        }
      }, 260);
    }
  }

  setMasterVolume(vol) {
    this.masterVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume * 0.45, this.ctx.currentTime, 0.06);
    }
  }

  stopAll() {
    for (const k of Object.keys(this.levels)) {
      this.levels[k] = 0;
      if (this.ctx && this.channels[k]) {
        this.channels[k].gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      }
    }
    if (this.ctx && this.ctx.state === "running") {
      setTimeout(() => {
        if (!Object.values(this.levels).some((v) => v > 0) && this.ctx) {
          this.ctx.suspend().catch(() => {});
        }
      }, 220);
    }
  }
}


global.HP_AUDIO = {
  SOUND_OPTIONS,
  playPingSound,
  AmbientSoundMixer
};
})(window);
