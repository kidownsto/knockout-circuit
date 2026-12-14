/**
 * 8-bit Chiptune Web Audio Synthesizer (zero external audio files needed).
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem("kc_muted") === "1";
    const unlock = () => {
      if (!this.muted) this._ensure();
    };
    window.addEventListener("touchstart", unlock, { once: true, passive: true });
    window.addEventListener("pointerdown", unlock, { once: true, passive: true });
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
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem("kc_muted", this.muted ? "1" : "0");
    return this.muted;
  }

  _tone(freq, endFreq, duration, type = "square", gainVal = 0.08, delay = 0) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainVal, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  dash() {
    this._tone(260, 680, 0.09, "square", 0.07);
    this._tone(520, 880, 0.06, "triangle", 0.07, 0.04);
  }

  bump(heavy = false) {
    this._tone(heavy ? 170 : 130, 52, heavy ? 0.13 : 0.07, "square", heavy ? 0.11 : 0.06);
  }

  ko() {
    this._tone(440, 330, 0.08, "square", 0.08, 0);
    this._tone(330, 220, 0.1, "square", 0.08, 0.07);
    this._tone(220, 85, 0.24, "square", 0.09, 0.15);
  }

  powerup() {
    [523, 659, 784, 1046].forEach((f, i) => {
      this._tone(f, f, 0.07, "square", 0.065, i * 0.045);
    });
  }

  portal() {
    [330, 494, 659, 988, 659].forEach((f, i) => {
      this._tone(f, f * 1.05, 0.06, "triangle", 0.09, i * 0.035);
    });
  }

  chairsOpen() {
    [523, 659, 784].forEach((f, i) => {
      this._tone(f, f, 0.08, "square", 0.075, i * 0.055);
    });
  }

  judgeZap() {
    this._tone(180, 55, 0.28, "sawtooth", 0.12, 0);
    this._tone(440, 110, 0.22, "square", 0.08, 0.04);
  }

  monsterRoar() {
    this._tone(190, 72, 0.26, "sawtooth", 0.12, 0);
    this._tone(130, 55, 0.3, "square", 0.08, 0.05);
  }

  monsterCrash() {
    this._tone(155, 40, 0.28, "triangle", 0.16, 0);
    this._tone(240, 65, 0.18, "square", 0.09, 0.02);
  }

  crown() {
    this._tone(659, 659, 0.07, "square", 0.075, 0);
    this._tone(880, 880, 0.07, "square", 0.075, 0.06);
    this._tone(1318, 1318, 0.16, "square", 0.08, 0.12);
  }

  light(state) {
    if (state === "GREEN") {
      this._tone(587, 587, 0.06, "square", 0.07, 0);
      this._tone(880, 880, 0.12, "square", 0.075, 0.06);
    } else if (state === "YELLOW") {
      this._tone(523, 523, 0.06, "square", 0.065, 0);
      this._tone(523, 523, 0.06, "square", 0.065, 0.09);
    } else if (state === "RED") {
      this._tone(196, 130, 0.22, "sawtooth", 0.095);
    }
  }

  zap() {
    this._tone(980, 180, 0.18, "square", 0.095);
  }

  laser() {
    this._tone(740, 220, 0.15, "square", 0.065);
  }

  meteor() {
    this._tone(150, 42, 0.22, "triangle", 0.14);
    this._tone(110, 38, 0.18, "square", 0.06, 0.02);
  }

  shieldBreak() {
    this._tone(620, 260, 0.14, "square", 0.08);
  }

  countdown(finalGo = false) {
    if (finalGo) {
      this._tone(1046, 1046, 0.22, "square", 0.09);
    } else {
      this._tone(523, 523, 0.08, "square", 0.07);
    }
  }

  finish() {
    [523, 659, 784, 1046].forEach((f, i) => {
      this._tone(f, f, i === 3 ? 0.2 : 0.08, "square", 0.075, i * 0.07);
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
      this._tone(f, f, dur, "square", 0.075, d);
      this._tone(f * 0.5, f * 0.5, dur, "triangle", 0.07, d);
    });
  }

  shameFanfare() {
    // Classic comic 8-bit "wah-wah-wah-waaaah" sad trombone for last place!
    const notes = [
      [311, 293, 0.24, 0.0],
      [293, 277, 0.24, 0.28],
      [277, 261, 0.24, 0.56],
      [246, 220, 0.65, 0.84],
    ];
    notes.forEach(([f1, f2, dur, d]) => {
      this._tone(f1, f2, dur, "sawtooth", 0.085, d);
      this._tone(f1 * 0.5, f2 * 0.5, dur, "triangle", 0.08, d);
    });
  }
}
