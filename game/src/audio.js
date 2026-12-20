// Procedural sound: twin-engine drone pitched by throttle, wind rush by
// airspeed, scoop roar, drop whoosh, fire crackle near cells, warning horn.
// No audio files; everything is oscillators and filtered noise.
export class SoundBank {
  constructor() {
    this.ctx = null; this.muted = false; this.nodes = null;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    const master = ctx.createGain(); master.gain.value = 0.5;
    master.connect(ctx.destination);
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const mkNoise = (type, freq, gain) => {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(filter); filter.connect(g); g.connect(master); src.start();
      return { filter, g };
    };
    const engineOsc = ctx.createOscillator(); engineOsc.type = "sawtooth";
    const engineOsc2 = ctx.createOscillator(); engineOsc2.type = "square";
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass"; engineFilter.frequency.value = 420;
    const engineGain = ctx.createGain(); engineGain.gain.value = 0.0;
    engineOsc.connect(engineFilter); engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain); engineGain.connect(master);
    engineOsc.start(); engineOsc2.start();
    this.nodes = { master, engineOsc, engineOsc2, engineFilter, engineGain,
      wind: mkNoise("bandpass", 700, 0), spray: mkNoise("highpass", 1800, 0),
      fire: mkNoise("lowpass", 300, 0) };
  }
  update(plane, heat) {
    if (!this.ctx || !this.nodes) return;
    const t = this.ctx.currentTime, n = this.nodes;
    const rpm = 52 + plane.throttle * 88;
    n.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    n.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.08);
    n.engineFilter.frequency.setTargetAtTime(300 + plane.throttle * 700, t, 0.1);
    n.engineGain.gain.setTargetAtTime(this.muted ? 0 : 0.028 + plane.throttle * 0.075, t, 0.1);
    n.wind.g.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.16, plane.speed / 620), t, 0.15);
    n.wind.filter.frequency.setTargetAtTime(420 + plane.speed * 9, t, 0.15);
    n.spray.g.gain.setTargetAtTime(this.muted ? 0 : plane.spray * 0.20, t, 0.06);
    n.fire.g.gain.setTargetAtTime(this.muted ? 0 : heat * 0.14, t, 0.2);
  }
  blip(freq, seconds, type = "sine", gain = 0.12) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    osc.connect(g); g.connect(this.nodes.master);
    osc.start(); osc.stop(ctx.currentTime + seconds);
  }
  dropWhoosh() { this.blip(190, 0.7, "triangle", 0.16); this.blip(96, 0.9, "sine", 0.14); }
  cellOut() { [523, 659, 784].forEach((f, i) =>
    setTimeout(() => this.blip(f, 0.34, "sine", 0.11), i * 95)); }
  horn() { this.blip(440, 0.22, "square", 0.05); }
  thud() { this.blip(58, 0.5, "sine", 0.3); }
  toggleMute() { this.muted = !this.muted; return this.muted; }
}
