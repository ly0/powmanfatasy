'use strict';
(() => {
  // All music and sound effects are synthesized locally after a user gesture.
  class Sound {
    constructor(enabled) {
      this.enabled = enabled;
      this.beat = 0;
      this.next = 0;
      this.strike = 0;
    }
    unlock() {
      if (!this.enabled) return;
      try {
        this.ctx ??= new AudioContext();
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } catch {
        this.enabled = false;
      }
    }
    tone(hz, length, level = 0.08, type = 'sine', delay = 0, end = 0) {
      const ctx = this.ctx;
      if (!this.enabled || !ctx || ctx.state !== 'running' || document.hidden) return;
      const osc = ctx.createOscillator(),
        g = ctx.createGain(),
        t = ctx.currentTime + delay;
      osc.type = type;
      osc.frequency.setValueAtTime(hz, t);
      if (end) osc.frequency.exponentialRampToValueAtTime(end, t + length);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + length + 0.01);
    }
    cue(key) {
      const jingle = {
        win: [392, 494, 587, 784, 988, 1175],
        loss: [392, 330, 294, 196],
        level: [554, 659, 831, 1109],
        revive: [440, 880, 1175],
        learn: [587, 880],
        banner: [587, 784],
        open: [440, 659, 880],
        click: [660],
      }[key];
      if (jingle)
        jingle.forEach((hz, i) => this.tone(hz, key === 'click' ? 0.13 : 0.58, 0.055, 'sine', i * 0.105));
      else if (key === 'hurt') this.tone(157, 0.22, 0.12, 'triangle', 0, 42);
      else if (key === 'cast') {
        this.tone(241, 0.19, 0.12, 'triangle', 0, 70);
        this.tone(520, 0.14, 0.04, 'sine', 0.03, 1080);
      } else if (key === 'dash') this.tone(145, 0.16, 0.07, 'sine', 0, 550);
      else if (key === 'pop' && performance.now() - this.strike > 175) {
        this.strike = performance.now();
        this.tone(394, 0.09, 0.033, 'triangle', 0, 132);
      }
    }
    music(final) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running' || document.hidden) return;
      const t = this.ctx.currentTime;
      if (this.next > t) return;
      const interval = final ? 0.19 : 0.262;
      this.next = Math.max(t, this.next) + interval;
      const i = this.beat++ % 64;
      const chord = [146.83, 116.54, 174.61, 130.81, 146.83, 116.54, 130.81, 110][Math.floor(i / 8)];
      if (i % 4 === 0) {
        this.tone(chord / 2, interval * 4, 0.047, 'triangle');
        this.tone(116, 0.18, 0.065, 'sine', 0, 43);
      }
      if (i % 2 === 0 || final)
        this.tone(chord * [2, 3, 2.5, 3, 4, 3, 3.75, 3][i % 8], interval * 2, 0.021, 'sine');
      if (i % 8 === 0) this.tone(chord * 3, interval * 8, 0.021, 'sine');
    }
  }
  Bell.Sound = Sound;
})();
