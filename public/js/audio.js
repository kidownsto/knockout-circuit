/**
 * 16-bit Retro Chiptune BGM Sequencer + Rich Multi-Layer SFX Synthesizer.
 * Zero external audio assets needed — crisp NES/SNES arcade sound in pure Web Audio API!
 */

const NOTE_FREQ = {
  C3: 130.81, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Fs3: 185.0, G3: 196.0, Ab3: 207.65, A3: 220.0, Bb3: 233.08, B3: 246.94,
  C4: 261.63, Cs4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.0, Ab4: 415.3, A4: 440.0, Bb4: 466.16, B4: 493.88,
  C5: 523.25, Cs5: 554.37, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, Ab5: 830.61, A5: 880.0, Bb5: 932.33, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51,
};

// 16-step / 32-step retro chiptune tracks (lead melody + triangle bass + drum pattern)
const BGM_TRACKS = {
  lobby: {
    bpm: 126,
    lead: [
      "E5", null, "G5", null, "A5", null, "G5", "E5",
      "D5", null, "E5", null, "C5", null, null, null,
      "F5", null, "A5", null, "G5", null, "E5", "C5",
      "D5", "E5", "D5", null, "G4", null, null, null,
    ],
    bass: [
      "C3", null, "G3", null, "A3", null, "E3", null,
      "F3", null, "C3", null, "G3", null, "G3", null,
      "F3", null, "C3", null, "E3", null, "A3", null,
      "D3", null, "G3", null, "G3", null, "B3", null,
    ],
    drum: [1, 0, 2, 0, 1, 0, 2, 0, 1, 0, 2, 0, 1, 0, 2, 2],
  },
  action: {
    bpm: 146,
    lead: [
      "C5", "E5", "G5", null, "A5", "G5", "E5", "C5",
      "D5", "F5", "A5", null, "G5", null, "E5", null,
      "C5", "E5", "G5", "C6", "B5", "A5", "G5", "E5",
      "F5", "D5", "G5", "B4", "C5", null, null, null,
    ],
    bass: [
      "C3", "C3", "G3", "C3", "A3", "A3", "E3", "A3",
      "F3", "F3", "C3", "F3", "G3", "G3", "D3", "G3",
      "C3", "C3", "E3", "G3", "A3", "G3", "F3", "E3",
      "D3", "F3", "G3", "G3", "C3", null, "G3", null,
    ],
    drum: [1, 2, 3, 2, 1, 2, 3, 2, 1, 2, 3, 2, 1, 1, 3, 2],
  },
  intense: {
    bpm: 156,
    lead: [
      "A4", "C5", "E5", "A5", "G5", "E5", "D5", "C5",
      "B4", "D5", "F5", "E5", "D5", null, "B4", null,
      "A4", "C5", "E5", "A5", "C6", "B5", "A5", "G5",
      "Fs5", "E5", "Eb5", "E5", "A5", null, null, null,
    ],
    bass: [
      "A3", "A3", "E3", "A3", "A3", "A3", "G3", "E3",
      "F3", "F3", "D3", "F3", "E3", "E3", "Ab3", "E3",
      "A3", "A3", "C3", "E3", "F3", "F3", "E3", "D3",
      "D3", "E3", "E3", "Ab3", "A3", null, "E3", null,
    ],
    drum: [1, 2, 3, 1, 1, 2, 3, 2, 1, 2, 3, 1, 1, 3, 3, 2],
  },
  party: {
    // Upbeat musical-chairs / red-light groove
    bpm: 138,
    lead: [
      "G5", null, "E5", "G5", "A5", null, "G5", null,
      "F5", "E5", "D5", "E5", "C5", null, "G4", null,
      "C5", "D5", "E5", "G5", "A5", "G5", "E5", "C5",
      "D5", null, "G5", null, "C5", null, null, null,
    ],
    bass: [
      "C3", null, "G3", null, "F3", null, "C3", null,
      "D3", null, "G3", null, "C3", null, "G3", null,
      "C3", null, "E3", null, "F3", null, "A3", null,
      "G3", null, "G3", null, "C3", null, null, null,
    ],
    drum: [1, 0, 3, 2, 1, 0, 3, 2, 1, 2, 3, 2, 1, 0, 3, 0],
  },
};

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this._noiseBuf = null;
    this.muted = localStorage.getItem("kc_muted") === "1";
    this.bgmMuted = localStorage.getItem("kc_bgm_muted") === "1";

    // BGM scheduler state
    this._bgmTrack = null;
    this._bgmPaused = false;
    this._bgmFast = false;
    this._bgmStep = 0;
    this._bgmTimer = null;

    const unlock = () => {
      if (!this.muted) {
        this._ensure();
        if (this._bgmTrack && !this.bgmMuted && !this._bgmPaused) {
          this._startBgmLoop();
        }
      }
    };
    window.addEventListener("touchstart", unlock, { passive: true });
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this._stopBgmLoop();
      } else if (!this.muted && !this.bgmMuted && this._bgmTrack && !this._bgmPaused) {
        this._ensure();
        this._startBgmLoop();
      }
    });
  }

  _ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (!this._noiseBuf && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this._noiseBuf = buf;
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem("kc_muted", this.muted ? "1" : "0");
    if (this.muted) {
      this._stopBgmLoop();
    } else {
      this._ensure();
      if (this._bgmTrack && !this.bgmMuted && !this._bgmPaused) {
        this._startBgmLoop();
      }
    }
    return this.muted;
  }

  toggleBgm() {
    this.bgmMuted = !this.bgmMuted;
    localStorage.setItem("kc_bgm_muted", this.bgmMuted ? "1" : "0");
    if (this.bgmMuted) {
      this._stopBgmLoop();
    } else if (!this.muted && this._bgmTrack && !this._bgmPaused) {
      this._ensure();
      this._startBgmLoop();
    }
    return this.bgmMuted;
  }

  // ==================== 16-BIT BGM SEQUENCER ====================

  setBgm(trackName, { fast = false, paused = false } = {}) {
    const trackChanged = this._bgmTrack !== trackName;
    const speedChanged = this._bgmFast !== fast;
    this._bgmTrack = trackName;
    this._bgmFast = fast;
    this._bgmPaused = paused;

    if (!trackName || paused || this.muted || this.bgmMuted || document.hidden) {
      this._stopBgmLoop();
      return;
    }
    if (trackChanged || speedChanged || !this._bgmTimer) {
      if (trackChanged) this._bgmStep = 0;
      this._startBgmLoop();
    }
  }

  stopBgm() {
    this._bgmTrack = null;
    this._stopBgmLoop();
  }

  _stopBgmLoop() {
    if (this._bgmTimer) {
      clearInterval(this._bgmTimer);
      this._bgmTimer = null;
    }
  }

  _startBgmLoop() {
    this._stopBgmLoop();
    if (!this._bgmTrack || this.muted || this.bgmMuted || this._bgmPaused) return;
    const track = BGM_TRACKS[this._bgmTrack];
    if (!track) return;

    const bpm = track.bpm * (this._bgmFast ? 1.14 : 1.0);
    const stepMs = Math.round((60 / bpm / 2) * 1000); // 8th-note steps

    this._bgmTimer = setInterval(() => {
      if (this.muted || this.bgmMuted || this._bgmPaused) {
        this._stopBgmLoop();
        return;
      }
      if (!this.ctx || this.ctx.state !== "running") return;
      this._playBgmStep(track, this._bgmStep, stepMs / 1000);
      this._bgmStep = (this._bgmStep + 1) % track.lead.length;
    }, stepMs);
  }

  _playBgmStep(track, idx, stepSec) {
    const leadNote = track.lead[idx];
    const bassNote = track.bass[idx];
    const drumHit = track.drum[idx % track.drum.length];

    if (leadNote && NOTE_FREQ[leadNote]) {
      this._tone(NOTE_FREQ[leadNote], NOTE_FREQ[leadNote], stepSec * 0.82, "square", 0.032, 0);
    }
    if (bassNote && NOTE_FREQ[bassNote]) {
      this._tone(NOTE_FREQ[bassNote], NOTE_FREQ[bassNote], stepSec * 0.9, "triangle", 0.055, 0);
    }
    if (drumHit === 1) {
      // Crisp 8-bit kick
      this._tone(135, 42, 0.075, "triangle", 0.06, 0);
    } else if (drumHit === 2) {
      // Soft hi-hat tick
      this._noise(0.025, 0.016, 5200, "highpass", 0);
    } else if (drumHit === 3) {
      // Retro snare snap
      this._noise(0.06, 0.026, 2200, "bandpass", 0);
      this._tone(210, 110, 0.04, "triangle", 0.03, 0);
    }
  }

  // ==================== LOW-LEVEL SYNTH PRIMITIVES ====================

  _tone(freq, endFreq, duration, type = "square", gainVal = 0.09, delay = 0) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainVal, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  _noise(duration, gainVal = 0.08, cutoff = 1800, filterType = "lowpass", delay = 0) {
    const ctx = this._ensure();
    if (!ctx || !this._noiseBuf) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(cutoff, t0);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainVal, t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  // ==================== RICH MULTI-LAYER ARCADE SFX ====================

  uiClick() {
    this._tone(660, 880, 0.045, "square", 0.055, 0);
  }

  emotePop() {
    this._tone(440, 880, 0.06, "triangle", 0.09, 0);
    this._tone(880, 1175, 0.05, "sine", 0.06, 0.04);
  }

  dash() {
    // Whoosh noise + crisp rising chiptune zip
    this._noise(0.11, 0.085, 2400, "bandpass", 0);
    this._tone(260, 740, 0.11, "square", 0.085, 0);
    this._tone(520, 1046, 0.08, "triangle", 0.08, 0.03);
  }

  bump(heavy = false) {
    if (heavy) {
      this._noise(0.14, 0.16, 1100, "lowpass", 0);
      this._tone(210, 48, 0.15, "sawtooth", 0.14, 0);
      this._tone(520, 180, 0.09, "square", 0.085, 0.01);
    } else {
      this._noise(0.06, 0.07, 1400, "lowpass", 0);
      this._tone(160, 68, 0.08, "triangle", 0.11, 0);
    }
  }

  tileBreak() {
    this._noise(0.08, 0.055, 1900, "bandpass", 0);
    this._tone(310, 140, 0.07, "square", 0.045, 0);
  }

  ko() {
    this._noise(0.24, 0.14, 900, "lowpass", 0);
    this._tone(480, 340, 0.08, "square", 0.09, 0);
    this._tone(340, 220, 0.1, "square", 0.09, 0.07);
    this._tone(220, 75, 0.28, "sawtooth", 0.11, 0.16);
    this._tone(110, 45, 0.3, "triangle", 0.12, 0.16);
  }

  powerup() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => {
      this._tone(f, f * 1.03, 0.08, "square", 0.075, i * 0.042);
      this._tone(f * 0.5, f * 0.5, 0.08, "triangle", 0.07, i * 0.042);
    });
  }

  portal() {
    [330, 494, 659, 988, 1318, 880].forEach((f, i) => {
      this._tone(f, f * 1.12, 0.07, "triangle", 0.095, i * 0.032);
      this._tone(f * 0.5, f * 0.6, 0.06, "sine", 0.06, i * 0.032);
    });
    this._noise(0.14, 0.05, 3600, "bandpass", 0.02);
  }

  crown() {
    [659, 880, 1046, 1318].forEach((f, i) => {
      this._tone(f, f, i === 3 ? 0.22 : 0.07, "square", 0.085, i * 0.055);
      this._tone(f * 1.5, f * 1.5, 0.06, "triangle", 0.05, i * 0.055);
    });
  }

  light(state) {
    if (state === "GREEN") {
      this._tone(587, 587, 0.07, "square", 0.09, 0);
      this._tone(880, 1046, 0.16, "square", 0.095, 0.065);
    } else if (state === "YELLOW") {
      this._tone(587, 587, 0.065, "square", 0.09, 0);
      this._tone(587, 587, 0.065, "square", 0.09, 0.1);
    } else if (state === "RED") {
      this._noise(0.12, 0.09, 1200, "lowpass", 0);
      this._tone(220, 130, 0.24, "sawtooth", 0.12, 0);
      this._tone(165, 98, 0.24, "square", 0.08, 0);
    }
  }

  zap() {
    this._noise(0.16, 0.12, 3200, "bandpass", 0);
    this._tone(1100, 160, 0.2, "sawtooth", 0.11, 0);
    this._tone(550, 110, 0.18, "square", 0.08, 0.02);
  }

  laser() {
    this._noise(0.15, 0.08, 2800, "highpass", 0);
    this._tone(820, 210, 0.18, "sawtooth", 0.085, 0);
    this._tone(410, 120, 0.16, "square", 0.065, 0.01);
  }

  meteor() {
    this._noise(0.28, 0.19, 750, "lowpass", 0);
    this._tone(170, 38, 0.26, "triangle", 0.18, 0);
    this._tone(110, 34, 0.22, "sawtooth", 0.09, 0.02);
  }

  shieldBreak() {
    this._noise(0.12, 0.1, 4200, "highpass", 0);
    [1046, 784, 523, 330].forEach((f, i) => {
      this._tone(f, f * 0.85, 0.07, "square", 0.085, i * 0.03);
    });
  }

  chairsOpen() {
    [523, 659, 784, 1046].forEach((f, i) => {
      this._tone(f, f, 0.09, "square", 0.085, i * 0.05);
      this._tone(f * 0.5, f * 0.5, 0.09, "triangle", 0.08, i * 0.05);
    });
  }

  judgeZap() {
    this._noise(0.26, 0.15, 1300, "lowpass", 0);
    this._tone(210, 52, 0.3, "sawtooth", 0.13, 0);
    this._tone(440, 110, 0.24, "square", 0.09, 0.04);
  }

  monsterRoar() {
    this._noise(0.32, 0.14, 650, "lowpass", 0);
    this._tone(195, 68, 0.32, "sawtooth", 0.13, 0);
    this._tone(145, 52, 0.34, "square", 0.095, 0.04);
    this._tone(98, 44, 0.36, "triangle", 0.14, 0.02);
  }

  monsterCrash() {
    this._noise(0.26, 0.18, 950, "lowpass", 0);
    this._tone(160, 38, 0.28, "triangle", 0.18, 0);
    // Comic dizzy chirp trill after boss bonks pillar!
    [988, 1175, 988, 1175].forEach((f, i) => {
      this._tone(f, f * 1.05, 0.05, "sine", 0.06, 0.12 + i * 0.06);
    });
  }

  countdown(finalGo = false) {
    if (finalGo) {
      this._tone(1046, 1046, 0.22, "square", 0.11, 0);
      this._tone(1318, 1318, 0.24, "triangle", 0.1, 0.02);
      this._tone(523, 523, 0.22, "triangle", 0.1, 0);
    } else {
      this._tone(587, 587, 0.09, "square", 0.085, 0);
      this._tone(293, 293, 0.09, "triangle", 0.07, 0);
    }
  }

  finish() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => {
      this._tone(f, f, i === 4 ? 0.26 : 0.08, "square", 0.085, i * 0.06);
      this._tone(f * 0.5, f * 0.5, 0.1, "triangle", 0.08, i * 0.06);
    });
  }

  fanfare() {
    const notes = [
      [523, 0.1, 0],
      [659, 0.1, 0.1],
      [784, 0.1, 0.2],
      [1046, 0.16, 0.3],
      [784, 0.1, 0.48],
      [1046, 0.42, 0.59],
    ];
    notes.forEach(([f, dur, d]) => {
      this._tone(f, f, dur, "square", 0.085, d);
      this._tone(f * 0.5, f * 0.5, dur, "triangle", 0.085, d);
    });
  }

  shameFanfare() {
    // Rich comic 8-bit "wah-wah-wah-waaaah" sad trombone + bass wobble!
    const notes = [
      [311, 293, 0.26, 0.0],
      [293, 277, 0.26, 0.30],
      [277, 261, 0.26, 0.60],
      [246, 210, 0.78, 0.90],
    ];
    notes.forEach(([f1, f2, dur, d]) => {
      this._tone(f1, f2, dur, "sawtooth", 0.095, d);
      this._tone(f1 * 0.5, f2 * 0.5, dur, "triangle", 0.1, d);
      this._tone(f1 * 1.5, f2 * 1.5, dur * 0.6, "square", 0.03, d);
    });
  }
}
