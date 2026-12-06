'use strict';
// ─────────────────────────────────────────────────────────────
//  Procedural audio: every sound effect and the music are synthesized
//  with WebAudio at runtime. No audio files.
// ─────────────────────────────────────────────────────────────

const Sound = {
  ctx: null, master: null, sfx: null, music: null, noiseBuf: null,
  sfxOn: true, musicOn: true,
  lastBounce: 0,

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.7; this.master.connect(comp);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.sfxOn ? 1 : 0; this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = this.musicOn ? 0.32 : 0; this.music.connect(this.master);
    const len = ctx.sampleRate * 1.5;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    Music.start();
  },

  setSfx(on) { this.sfxOn = on; if (this.sfx) this.sfx.gain.value = on ? 1 : 0; },
  setMusic(on) { this.musicOn = on; if (this.music) this.music.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.05); },

  tone(freq, dur, o = {}) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t + dur);
    const v = o.vol ?? 0.15;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); node = f; }
    node.connect(g); g.connect(o.dest || this.sfx);
    osc.start(t); osc.stop(t + dur + 0.02);
  },

  noise(dur, o = {}) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = o.ftype || 'lowpass';
    f.frequency.setValueAtTime(o.f0 || 3000, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const g = ctx.createGain(); const v = o.vol ?? 0.2;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(o.dest || this.sfx);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  },

  play(name, arg) {
    if (!this.ctx || !this.sfxOn) return;
    switch (name) {
      case 'build': this.tone(330, 0.09, { slide: 990, vol: 0.09 }); break;
      case 'complete': this.tone(160, 0.18, { type: 'sine', slide: 70, vol: 0.3 }); this.noise(0.08, { f0: 1800, vol: 0.12 }); break;
      case 'capture': {
        const notes = [523.3, 659.3, 784, 1046.5, 1318.5, 1568];
        const n = Math.min(notes.length, 2 + Math.floor((arg || 0) / 60));
        for (let i = 0; i < n; i++) this.tone(notes[i] * (1 + (Sound.chainPitch || 0)), 0.22, { type: 'triangle', vol: 0.12, delay: i * 0.045 });
        break;
      }
      case 'break':
        this.noise(0.45, { f0: 2400, f1: 150, vol: 0.35 });
        this.tone(220, 0.4, { type: 'sawtooth', slide: 50, vol: 0.18, lp: 1200 });
        break;
      case 'shield': this.tone(900, 0.3, { type: 'sine', slide: 300, vol: 0.2 }); this.noise(0.2, { ftype: 'highpass', f0: 3000, vol: 0.08 }); break;
      case 'pickup': [880, 1320, 1760].forEach((f, i) => this.tone(f, 0.12, { type: 'triangle', vol: 0.12, delay: i * 0.05 })); break;
      case 'coin': this.tone(1046, 0.08, { vol: 0.1 }); this.tone(1568, 0.25, { vol: 0.1, delay: 0.07 }); break;
      case 'badcoin': this.tone(330, 0.35, { type: 'sawtooth', slide: 110, vol: 0.14, lp: 1500 }); break;
      case 'bounce': {
        const now = this.ctx.currentTime; if (now - this.lastBounce < 0.05) return; this.lastBounce = now;
        this.tone(arg || 600, 0.03, { type: 'sine', vol: 0.025 }); break;
      }
      case 'fuse': this.tone(1400, 0.05, { vol: 0.07 }); break;
      case 'explode':
        this.noise(0.9, { f0: 4000, f1: 80, vol: 0.45 });
        this.tone(110, 0.7, { type: 'sine', slide: 28, vol: 0.4 });
        break;
      case 'split': this.tone(500, 0.15, { type: 'sine', slide: 1200, vol: 0.12 }); this.tone(500, 0.15, { type: 'sine', slide: 250, vol: 0.12 }); break;
      case 'skitter': this.tone(1800, 0.05, { type: 'triangle', slide: 2600, vol: 0.05 }); break;
      case 'lockdown': [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.18, { type: 'square', vol: 0.06, delay: i * 0.06, lp: 2500 })); break;
      case 'spark': this.tone(700, 0.2, { type: 'sawtooth', slide: 180, vol: 0.08, lp: 2000 }); break;
      case 'roar':
        this.tone(70, 1.0, { type: 'sawtooth', slide: 40, vol: 0.3, lp: 600 });
        this.noise(1.0, { f0: 800, f1: 100, vol: 0.25 });
        break;
      case 'hatch': this.tone(200, 0.2, { type: 'square', slide: 600, vol: 0.07, lp: 1500 }); break;
      case 'clear': [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.25, { type: 'triangle', vol: 0.14, delay: i * 0.08 })); break;
      case 'gameover': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.45, { type: 'sawtooth', vol: 0.12, delay: i * 0.22, lp: 1200 })); break;
      case 'victory':
        [523, 659, 784, 1046, 1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.5, { type: 'triangle', vol: 0.12, delay: i * 0.1 }));
        break;
      case 'menu': this.tone(660, 0.05, { vol: 0.06 }); break;
      case 'select': this.tone(660, 0.06, { vol: 0.08 }); this.tone(990, 0.1, { vol: 0.08, delay: 0.05 }); break;
      case 'deny': this.tone(140, 0.12, { type: 'square', vol: 0.08, lp: 800 }); break;
      case 'rotate': this.tone(1200, 0.025, { type: 'sine', vol: 0.05 }); break;
    }
  },
};

// Small step sequencer. Two moods: 'calm' for regular stages, 'boss'.
const Music = {
  step: 0, nextTime: 0, timer: null, mood: 'calm', bpm: 112,
  start() {
    if (this.timer) return;
    this.nextTime = Sound.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
  },
  setMood(m) { this.mood = m; this.bpm = m === 'boss' ? 138 : m === 'title' ? 96 : 112; },
  schedule() {
    const ctx = Sound.ctx; if (!ctx) return;
    while (this.nextTime < ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += 60 / this.bpm / 4;
      this.step = (this.step + 1) % 64;
    }
  },
  playStep(s, t) {
    if (!Sound.musicOn) return;
    const bar = Math.floor(s / 16), i = s % 16;
    const boss = this.mood === 'boss';
    // A minor: Am – F – C – G   /  boss: Dm – Bb – Gm – A
    const prog = boss ? [[146.8, 174.6, 220], [116.5, 146.8, 174.6], [98, 116.5, 146.8], [110, 138.6, 164.8]]
                      : [[110, 130.8, 164.8], [87.3, 110, 130.8], [130.8, 164.8, 196], [98, 123.5, 146.8]];
    const ch = prog[bar];
    const dest = Sound.music;
    const tone = (f, d, type, v, lp) => {
      const o = ctx().createOscillator(), g = ctx().createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      let n = o;
      if (lp) { const fl = ctx().createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); n = fl; }
      n.connect(g); g.connect(dest); o.start(t); o.stop(t + d + 0.02);
    };
    const ctx = () => Sound.ctx;
    // bass
    if (i % 4 === 0 || (boss && i % 2 === 0)) tone(ch[0] / 2, 0.22, 'sawtooth', 0.22, 420);
    // arpeggio
    const arp = [0, 1, 2, 1, 2, 0, 1, 2];
    if (this.mood !== 'title' || i % 2 === 0) {
      const f = ch[arp[i % 8]] * (i >= 8 ? 4 : 2);
      tone(f, 0.12, boss ? 'square' : 'triangle', boss ? 0.05 : 0.07, boss ? 1800 : 3000);
    }
    // pad on bar start
    if (i === 0) ch.forEach(f => tone(f * 2, 1.9, 'sine', 0.05));
    // drums
    if (this.mood !== 'title') {
      if (i % 4 === 0) { // kick
        const o = ctx().createOscillator(), g = ctx().createGain();
        o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
        g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
        o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.2);
      }
      if (i % 4 === 2) Sound.noise(0.04, { ftype: 'highpass', f0: 7000, vol: 0.12, dest, delay: t - ctx().currentTime });
      if (i === 4 || i === 12) Sound.noise(0.12, { ftype: 'bandpass', f0: 1800, vol: 0.18, dest, delay: t - ctx().currentTime });
    }
  },
};
