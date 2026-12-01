// All sound is synthesized with WebAudio — no audio files, no network.
// Every effect is a tiny oscillator/noise recipe; the fire crackle is a
// looping filtered-noise bed with random pops scheduled on the fly.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.crackleTimer = null;
    this.crackleGain = null;
  }

  // Must be called from a user gesture at least once.
  unlock() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.crackleGain) this.crackleGain.gain.value = muted ? 0 : 0.05;
  }

  _tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise(dur, vol, filterFreq, type = 'lowpass') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.ctx.destination);
    src.start(t);
  }

  // SFX variation (audio-design): repeated sounds get a pitch wobble of
  // ±1 semitone and a volume wobble of ±2 dB, so no two chops sound alike.
  _vary() {
    return {
      pitch: Math.pow(2, (Math.random() * 2 - 1) / 12),
      vol: Math.pow(10, (Math.random() * 4 - 2) / 20),
    };
  }

  chop() {
    const v = this._vary();
    this._noise(0.09, 0.25 * v.vol, 900 * v.pitch);
    this._tone(140 * v.pitch, 0.08, 'triangle', 0.2 * v.vol, 70 * v.pitch);
  }

  pickup() {
    this._tone(660, 0.09, 'sine', 0.16, 990);
  }

  eat() {
    this._tone(320, 0.12, 'sine', 0.16, 240);
    this._tone(480, 0.1, 'sine', 0.1, 360);
  }

  craft() {
    this._tone(392, 0.12, 'triangle', 0.18);
    setTimeout(() => this._tone(523, 0.14, 'triangle', 0.18), 90);
    setTimeout(() => this._tone(659, 0.18, 'triangle', 0.18), 180);
  }

  denied() {
    this._tone(180, 0.16, 'square', 0.08, 120);
  }

  swing() {
    const v = this._vary();
    this._noise(0.12, 0.1 * v.vol, 2400 * v.pitch, 'bandpass');
  }

  hit() {
    const v = this._vary();
    this._noise(0.1, 0.22 * v.vol, 700 * v.pitch);
    this._tone(110 * v.pitch, 0.1, 'sawtooth', 0.14 * v.vol, 60 * v.pitch);
  }

  bite() {
    this._tone(220, 0.22, 'sawtooth', 0.2, 55);
    this._noise(0.18, 0.2, 500);
  }

  growl() {
    this._tone(65, 0.7, 'sawtooth', 0.12, 48);
    this._noise(0.6, 0.06, 300);
  }

  wolfDie() {
    this._tone(300, 0.4, 'sawtooth', 0.14, 60);
  }

  fireIgnite() {
    this._noise(0.5, 0.2, 1600, 'bandpass');
    this._tone(220, 0.3, 'triangle', 0.1, 440);
  }

  dawnChime() {
    this._tone(523, 0.5, 'sine', 0.12);
    setTimeout(() => this._tone(784, 0.6, 'sine', 0.1), 160);
  }

  duskChime() {
    this._tone(392, 0.5, 'sine', 0.12);
    setTimeout(() => this._tone(262, 0.7, 'sine', 0.1), 160);
  }

  thunder() {
    this._noise(1.4, 0.3, 140);
  }

  winFanfare() {
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => this._tone(f, 0.5, 'triangle', 0.16), i * 150);
    });
  }

  loseDrone() {
    this._tone(110, 1.2, 'sawtooth', 0.12, 55);
  }

  // Looping fire crackle bed; call when near a lit fire, stop otherwise.
  startCrackle() {
    if (!this.ctx || this.crackleTimer) return;
    const g = this.ctx.createGain();
    g.gain.value = this.muted ? 0 : 0.05;
    g.connect(this.ctx.destination);
    this.crackleGain = g;
    const pop = () => {
      if (!this.ctx) return;
      const len = Math.floor(this.ctx.sampleRate * 0.05);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1200 + Math.random() * 1800;
      src.connect(f).connect(g);
      src.start();
      this.crackleTimer = setTimeout(pop, 90 + Math.random() * 320);
    };
    pop();
  }

  stopCrackle() {
    if (this.crackleTimer) clearTimeout(this.crackleTimer);
    this.crackleTimer = null;
    if (this.crackleGain) {
      try { this.crackleGain.disconnect(); } catch { /* already gone */ }
      this.crackleGain = null;
    }
  }
}
