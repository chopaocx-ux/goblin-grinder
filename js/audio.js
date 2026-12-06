/**
 * 効果音バス。
 * assets/audio/se/<name>.mp3 があればそれを優先し、無ければ合成音を鳴らす。
 * 連打で割れないよう、種類ごとに最短間隔と同時発音数を持つ。
 */

/** 元のSEに重ねる鋸の歯の層。無いときは元の音だけ鳴る。 */
const LAYERS = {
  hit: "hit_grind",
  death: "death_grind",
  wall: "wall_grind",
  clash: "clash_grind",
};

const SYNTH = {
  hit: { gap: 0.045, voices: 4 },
  death: { gap: 0.07, voices: 3 },
  upgrade: { gap: 0.08, voices: 2 },
  burst: { gap: 0.2, voices: 1 },
  boss: { gap: 0.3, voices: 1 },
  bossDead: { gap: 0.3, voices: 1 },
  combo: { gap: 0.12, voices: 2 },
  ui: { gap: 0.04, voices: 2 },
  deny: { gap: 0.12, voices: 1 },
  wave: { gap: 0.2, voices: 1 },
  wall: { gap: 0.09, voices: 3 },
  clash: { gap: 0.14, voices: 2 },
};

export function createAudio() {
  const samples = new Map();
  let ctx = null;
  let master = null;
  let comp = null;
  let noise = null;
  const lastAt = new Map();
  const active = new Map();
  let volume = 0.85;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume;
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.003;
    comp.release.value = 0.18;
    master.connect(comp);
    comp.connect(ctx.destination);
    const len = ctx.sampleRate;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return true;
  }

  function unlock() {
    if (!ensure()) return;
    if (ctx.state === "suspended") ctx.resume();
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    if (master && !muted) master.gain.value = volume;
  }

  function setMuted(m) {
    muted = m;
    if (master) master.gain.value = muted ? 0 : volume;
  }

  function canPlay(name) {
    const rule = SYNTH[name] || { gap: 0.05, voices: 2 };
    const now = ctx.currentTime;
    const prev = lastAt.get(name) ?? -999;
    if (now - prev < rule.gap) return false;
    const n = active.get(name) ?? 0;
    if (n >= rule.voices) return false;
    lastAt.set(name, now);
    active.set(name, n + 1);
    return true;
  }

  function voiceDone(name, when) {
    const ms = Math.max(0, (when - ctx.currentTime) * 1000 + 30);
    setTimeout(() => {
      active.set(name, Math.max(0, (active.get(name) ?? 1) - 1));
    }, ms);
  }

  function envGain(duration, peak) {
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    g.connect(master);
    return g;
  }

  function tone(type, freq, duration, peak, slideTo) {
    const o = ctx.createOscillator();
    const g = envGain(duration, peak);
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), ctx.currentTime + duration);
    o.connect(g);
    o.start();
    o.stop(ctx.currentTime + duration + 0.02);
  }

  function noiseBurst(duration, freq, q, peak) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = envGain(duration, peak);
    src.connect(filter);
    filter.connect(g);
    src.start();
    src.stop(ctx.currentTime + duration + 0.02);
  }

  function startBuffer(buf, rate, gain) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(master);
    src.start();
    return buf.duration / rate;
  }

  function playSample(name, rate) {
    const buf = samples.get(name);
    if (!buf) return false;
    let dur = startBuffer(buf, rate, 0.78);
    const layerName = LAYERS[name];
    const layer = layerName ? samples.get(layerName) : null;
    if (layer) dur = Math.max(dur, startBuffer(layer, rate, 0.7));
    voiceDone(name, ctx.currentTime + dur);
    return true;
  }

  function play(name, rate = 1) {
    if (!ensure() || muted || volume <= 0) return;
    if (ctx.state === "suspended") ctx.resume();
    if (!canPlay(name)) return;
    if (playSample(name, rate)) return;
    const jitter = 0.94 + Math.random() * 0.12;
    if (name === "hit") {
      noiseBurst(0.07, 1400 * jitter, 0.8, 0.22);
      tone("square", 680 * jitter, 0.045, 0.06);
      tone("triangle", 180 * jitter, 0.09, 0.12, 70);
    } else if (name === "death") {
      noiseBurst(0.16, 420 * jitter, 0.6, 0.34);
      tone("sine", 240 * jitter, 0.18, 0.16, 70);
    } else if (name === "upgrade") {
      tone("square", 523, 0.09, 0.07);
      tone("square", 659, 0.1, 0.07);
      tone("triangle", 784, 0.16, 0.08);
    } else if (name === "burst") {
      noiseBurst(0.22, 900, 0.5, 0.2);
      tone("sawtooth", 140, 0.28, 0.06, 720);
    } else if (name === "boss") {
      noiseBurst(0.35, 180, 0.7, 0.4);
      tone("sawtooth", 70, 0.4, 0.12, 48);
      tone("square", 110, 0.25, 0.05);
    } else if (name === "bossDead") {
      noiseBurst(0.4, 240, 0.4, 0.4);
      tone("triangle", 180, 0.45, 0.16, 50);
    } else if (name === "combo") {
      tone("square", 880 * jitter, 0.07, 0.06);
      tone("triangle", 1320 * jitter, 0.12, 0.05);
    } else if (name === "wave") {
      tone("triangle", 392, 0.1, 0.07);
      tone("triangle", 523, 0.16, 0.07);
    } else if (name === "deny") {
      tone("square", 140, 0.07, 0.04);
    } else if (name === "ui") {
      tone("square", 990, 0.035, 0.04);
    } else if (name === "wall") {
      noiseBurst(0.09, 1800 * jitter, 1.1, 0.18);
      tone("sawtooth", 220 * jitter, 0.07, 0.08, 90);
    } else if (name === "clash") {
      noiseBurst(0.08, 2400 * jitter, 1.4, 0.2);
      tone("square", 540 * jitter, 0.06, 0.07, 140);
    }
    const dur = name === "boss" || name === "bossDead" ? 0.5 : 0.25;
    voiceDone(name, ctx.currentTime + dur);
  }

  async function loadSample(name, url) {
    try {
      const res = await fetch(url);
      if (!res.ok) return false;
      const raw = await res.arrayBuffer();
      if (!ensure()) return false;
      const buf = await ctx.decodeAudioData(raw.slice(0));
      samples.set(name, buf);
      return true;
    } catch {
      return false;
    }
  }

  async function loadDefaults() {
    const names = [...Object.keys(SYNTH), ...Object.values(LAYERS)];
    await Promise.all(names.map((name) => loadSample(name, `assets/audio/se/${name}.mp3`)));
  }

  return { unlock, play, setVolume, setMuted, loadSample, loadDefaults };
}
