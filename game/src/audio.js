// Procedural Web Audio: low-passed metal thuds scaled to impact speed,
// steel/timber snaps, glass shatter, sub-bass quake rumble, barrel booms.
// Zero external files. Silent until the first click or keypress, as browsers
// require — screenshots never gesture, so they stay silent and deterministic.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
  }

  unlock() {
    if (this.unlocked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.unlocked = true;
    } catch {
      this.ctx = null;
    }
  }

  playQueued(sounds) {
    if (!this.ctx || !sounds || sounds.length === 0) return;
    for (const s of sounds.splice(0, sounds.length)) this.play(s.name, s.gain ?? 0.8);
  }

  play(name, gain) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (name === 'thud') this.thud(t, gain);
    else if (name === 'snap') this.noiseBurst(t, 900, 0.12, gain * 0.7);
    else if (name === 'shatter') this.noiseBurst(t, 4200, 0.22, gain * 0.6);
    else if (name === 'cut') this.noiseBurst(t, 2600, 0.08, gain * 0.5);
    else if (name === 'boom') this.boom(t, gain);
    else if (name === 'quake') this.rumble(t, gain);
  }

  thud(t, gain) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.55 * gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.2);
  }

  noiseBurst(t, freq, dur, gain) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.ctx.destination);
    src.start(t);
  }

  boom(t, gain) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.5);
    g.gain.setValueAtTime(0.9 * gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.65);
    this.noiseBurst(t, 320, 0.4, gain * 0.8);
  }

  rumble(t, gain) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(34, t);
    o.frequency.linearRampToValueAtTime(26, t + 2.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * gain, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, t + 3.0);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + 3.1);
  }
}
