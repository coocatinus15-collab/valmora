// Son entièrement synthétisé : moteur V6, vent, pneus, vibreurs, passages de rapport.
window.Sound = class {
  constructor() { this.on = true; }
  start() {
    if (this.ac) { this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ac = this.ac = new AC(); ac.resume(); const out = this.out = ac.createGain(); out.gain.value = 0;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 8; out.connect(lim).connect(ac.destination);
    const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; }, filt = (t, f, q, to) => { const b = ac.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    // moteur : l'ordre 6 du cycle correspond aux allumages d'un V6
    const re = new Float32Array(40), im = new Float32Array(40); for (let k = 1; k < 40; k++) { im[k] = (k % 6 === 0 ? 1 / (k / 6) ** 0.9 : k % 3 === 0 ? 0.42 / (k / 3) ** 0.7 : 0.07 / k ** 0.3); re[k] = im[k] * Math.sin(k * 1.7) * 0.5; }
    this.eg = gain(0, out); this.lp = filt('lowpass', 1200, 0.8, this.eg);
    const sh = ac.createWaveShaper(), cv = new Float32Array(513); for (let i = 0; i < 513; i++) cv[i] = Math.tanh((i / 256 - 1) * 2.4); sh.curve = cv; sh.connect(this.lp);
    this.osc = [0, 1].map(k => { const o = ac.createOscillator(); o.setPeriodicWave(ac.createPeriodicWave(re, im)); o.detune.value = k * 9; o.connect(gain(0.6, sh)); o.start(); return o; });
    this.tg = gain(0, out); this.turbo = ac.createOscillator(); this.turbo.type = 'sine'; this.turbo.connect(this.tg); this.turbo.start();
    const nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const noise = (g, f) => { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(f); s.start(); return g; };
    this.wg = gain(0, out); this.wf = filt('lowpass', 500, 0.5, this.wg); noise(this.wg, this.wf);
    this.sg = gain(0, out); this.sf = filt('bandpass', 1050, 5, this.sg); noise(this.sg, this.sf);
    this.gg = gain(0, out); noise(this.gg, filt('lowpass', 260, 1, this.gg));
    this.kg = gain(0, out); this.ko = ac.createOscillator(); this.ko.type = 'square'; this.ko.connect(filt('lowpass', 320, 1, this.kg)); this.ko.start();
  }
  set(p, v, t = 0.03) { p.setTargetAtTime(v, this.ac.currentTime, t); }
  update(car, active) {
    if (!this.ac) return; const v = car.speed, thr = car.thr, r = car.rpm / 12200; this.set(this.out.gain, this.on && active ? 0.75 : 0, 0.08);
    for (const o of this.osc) this.set(o.frequency, car.rpm / 120, 0.012);
    this.set(this.lp.frequency, 500 + r * 2600 + thr * 3400 * r, 0.03); this.set(this.eg.gain, car.shift > 0 ? 0.08 : 0.13 + 0.15 * thr + 0.07 * r, 0.012);
    this.set(this.turbo.frequency, 2600 + 5200 * r); this.set(this.tg.gain, 0.012 * r * (0.3 + thr));
    this.set(this.wf.frequency, 250 + v * 14); this.set(this.wg.gain, Math.min(0.32, v * v * 0.00005));
    let sl = 0, g = 0; for (const w of car.w) w.surf > 1 ? g++ : sl = Math.max(sl, w.slide);
    this.set(this.sg.gain, Math.min(0.5, sl * 0.75), 0.05); this.set(this.sf.frequency, 850 + v * 6 + sl * 250);
    this.set(this.gg.gain, g ? Math.min(0.6, 0.05 + v * 0.02) : 0, 0.05); this.set(this.ko.frequency, Math.max(8, v / 0.9)); this.set(this.kg.gain, car.kerb ? Math.min(0.28, 0.05 + v * 0.005) : 0, 0.02);
  }
  blip(f, d = 0.18, g = 0.25, type = 'square') { if (!this.ac || !this.on) return; const o = this.ac.createOscillator(), a = this.ac.createGain(), t = this.ac.currentTime; o.type = type; o.frequency.value = f; a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(a).connect(this.out); o.start(); o.stop(t + d); }
  thud(k) { this.blip(70, 0.25, Math.min(1, k), 'triangle'); this.blip(180, 0.1, Math.min(0.5, k * 0.5), 'sawtooth'); }
};
