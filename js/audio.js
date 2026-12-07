/**
 * 効果音バス。
 * assets/audio/se/<name>.mp3 があればそれを優先し、無ければ合成音を鳴らす。
 * フィールド上の音、システム音、フィーバー音は別ゲイン。
 * 連打で割れないよう、種類ごとに最短間隔と同時発音数を持つ。
 */

/** 元のSEに重ねる鋸の歯の層。無いときは元の音だけ鳴る。 */
const LAYERS = {
  hit: "hit_grind",
  death: "death_grind",
  wall: "wall_grind",
  clash: "clash_grind",
};

const FIELD = new Set([
  "hit",
  "death",
  "wall",
  "clash",
  "boss",
  "bossDead",
  "hit_grind",
  "death_grind",
  "wall_grind",
  "clash_grind",
]);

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
  fever_hit: { gap: 1.2, voices: 1 },
  fever_super: { gap: 1.2, voices: 1 },
  fever_atari: { gap: 0.4, voices: 1 },
  fever_super_atari: { gap: 0.4, voices: 1 },
  slot_rain: { gap: 0.4, voices: 1 },
  slot_spin: { gap: 0.2, voices: 1 },
  slot_go: { gap: 0.2, voices: 1 },
  slot_stop: { gap: 0.08, voices: 3 },
  slot_reach: { gap: 0.4, voices: 1 },
  slot_miss: { gap: 0.3, voices: 1 },
};

const TAIL = {
  fever_hit: 4.4,
  fever_super: 8,
  fever_atari: 0.7,
  fever_super_atari: 1.6,
  slot_rain: 0.9,
  boss: 0.5,
  bossDead: 0.5,
  slot_reach: 1.5,
  slot_miss: 0.55,
  slot_stop: 0.28,
  slot_go: 0.4,
};

/** スライダー最大でも、以前の最大音量の半分に収める。 */
const OUTPUT = 0.5;

export function createAudio() {
  const samples = new Map();
  let ctx = null;
  let fieldGain = null;
  let systemGain = null;
  let feverGain = null;
  let bgmGain = null;
  let bgmDuck = null;
  let bgmSrc = null;
  let noise = null;
  const lastAt = new Map();
  const active = new Map();
  const loops = new Map();
  let fieldVol = 0.85;
  let systemVol = 0.85;
  let feverVol = 0.85;
  let bgmVol = 0.7;
  let muted = false;

  function isField(name) {
    return FIELD.has(name);
  }

  function destFor(name) {
    if (name === "fever_hit" || name === "fever_atari" || name === "fever_super" || name === "fever_super_atari") return feverGain;
    return isField(name) ? fieldGain : systemGain;
  }

  function volFor(name) {
    if (name === "fever_hit" || name === "fever_atari" || name === "fever_super" || name === "fever_super_atari") return feverVol;
    return isField(name) ? fieldVol : systemVol;
  }

  function applyGains() {
    if (!fieldGain) return;
    const m = muted ? 0 : OUTPUT;
    fieldGain.gain.value = fieldVol * m;
    systemGain.gain.value = systemVol * m;
    feverGain.gain.value = feverVol * m;
    if (bgmGain) bgmGain.gain.value = bgmVol * m;
  }

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const comp = () => {
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = -16;
      c.knee.value = 18;
      c.ratio.value = 5;
      c.attack.value = 0.003;
      c.release.value = 0.18;
      c.connect(ctx.destination);
      return c;
    };
    fieldGain = ctx.createGain();
    systemGain = ctx.createGain();
    feverGain = ctx.createGain();
    bgmGain = ctx.createGain();
    bgmDuck = ctx.createGain();
    bgmDuck.gain.value = 1;
    fieldGain.connect(comp());
    systemGain.connect(comp());
    feverGain.connect(comp());
    bgmGain.connect(bgmDuck);
    bgmDuck.connect(ctx.destination);
    applyGains();
    const len = ctx.sampleRate;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return true;
  }

  function unlock() {
    if (!ensure()) return;
    if (ctx.state === "suspended") ctx.resume();
    startBgm();
  }

  function setFieldVolume(v) {
    fieldVol = Math.max(0, Math.min(1, v));
    applyGains();
  }

  function setSystemVolume(v) {
    systemVol = Math.max(0, Math.min(1, v));
    applyGains();
  }

  function setFeverVolume(v) {
    feverVol = Math.max(0, Math.min(1, v));
    applyGains();
  }

  function setBgmVolume(v) {
    bgmVol = Math.max(0, Math.min(1, v));
    applyGains();
    if (bgmVol > 0 && !muted) startBgm();
  }

  function duckBgm(down) {
    if (!ensure() || !bgmDuck) return;
    const t = ctx.currentTime;
    const now = Math.max(0.0001, bgmDuck.gain.value);
    bgmDuck.gain.cancelScheduledValues(t);
    bgmDuck.gain.setValueAtTime(now, t);
    bgmDuck.gain.linearRampToValueAtTime(down ? 0.0001 : 1, t + (down ? 1.35 : 2.05));
  }

  function startBgm() {
    if (bgmSrc || !ctx || muted || bgmVol <= 0) return;
    const buf = samples.get("bgm");
    if (!buf) return;
    if (ctx.state === "suspended") ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(bgmGain);
    src.start();
    bgmSrc = src;
  }

  function setMuted(m) {
    muted = m;
    applyGains();
    if (!m) startBgm();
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

  function envGain(duration, peak, dest) {
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    g.connect(dest);
    return g;
  }

  function tone(type, freq, duration, peak, dest, slideTo) {
    const o = ctx.createOscillator();
    const g = envGain(duration, peak, dest);
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), ctx.currentTime + duration);
    o.connect(g);
    o.start();
    o.stop(ctx.currentTime + duration + 0.02);
  }

  function noiseBurst(duration, freq, q, peak, dest) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = envGain(duration, peak, dest);
    src.connect(filter);
    filter.connect(g);
    src.start();
    src.stop(ctx.currentTime + duration + 0.02);
  }

  function startBuffer(buf, rate, gain, dest, delay = 0) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(dest);
    src.start(ctx.currentTime + delay);
    return delay + buf.duration / rate;
  }

  function playSample(name, rate, dest, delay = 0) {
    const buf = samples.get(name);
    if (!buf) return false;
    const peak = name === "slot_reach" ? 0.32
      : name === "fever_super_atari" ? 1.55
      : name === "fever_atari" ? 1.35
      : name === "fever_hit" || name === "fever_super" || name.startsWith("slot_") ? 0.94
      : 0.78;
    let dur = startBuffer(buf, rate, peak, dest, delay);
    const layerName = LAYERS[name];
    const layer = layerName ? samples.get(layerName) : null;
    if (layer) dur = Math.max(dur, startBuffer(layer, rate, 0.7, dest));
    voiceDone(name, ctx.currentTime + dur);
    return true;
  }

  function play(name, rate = 1, delay = 0) {
    if (!ensure() || muted || volFor(name) <= 0) return;
    if (ctx.state === "suspended") ctx.resume();
    if (!canPlay(name)) return;
    const dest = destFor(name);
    if (name === "slot_reach") duckSpin();
    if (playSample(name, rate, dest, delay)) return;
    const jitter = 0.94 + Math.random() * 0.12;
    if (name === "hit") {
      noiseBurst(0.07, 1400 * jitter, 0.8, 0.22, dest);
      tone("square", 680 * jitter, 0.045, 0.06, dest);
      tone("triangle", 180 * jitter, 0.09, 0.12, dest, 70);
    } else if (name === "death") {
      noiseBurst(0.16, 420 * jitter, 0.6, 0.34, dest);
      tone("sine", 240 * jitter, 0.18, 0.16, dest, 70);
    } else if (name === "upgrade") {
      tone("square", 523, 0.09, 0.07, dest);
      tone("square", 659, 0.1, 0.07, dest);
      tone("triangle", 784, 0.16, 0.08, dest);
    } else if (name === "burst") {
      noiseBurst(0.22, 900, 0.5, 0.2, dest);
      tone("sawtooth", 140, 0.28, 0.06, dest, 720);
    } else if (name === "boss") {
      noiseBurst(0.35, 180, 0.7, 0.4, dest);
      tone("sawtooth", 70, 0.4, 0.12, dest, 48);
      tone("square", 110, 0.25, 0.05, dest);
    } else if (name === "bossDead") {
      noiseBurst(0.4, 240, 0.4, 0.4, dest);
      tone("triangle", 180, 0.45, 0.16, dest, 50);
    } else if (name === "combo") {
      tone("square", 880 * jitter, 0.07, 0.06, dest);
      tone("triangle", 1320 * jitter, 0.12, 0.05, dest);
    } else if (name === "wave") {
      tone("triangle", 392, 0.1, 0.07, dest);
      tone("triangle", 523, 0.16, 0.07, dest);
    } else if (name === "deny") {
      tone("square", 140, 0.07, 0.04, dest);
    } else if (name === "ui") {
      tone("square", 990, 0.035, 0.04, dest);
    } else if (name === "wall") {
      noiseBurst(0.09, 1800 * jitter, 1.1, 0.18, dest);
      tone("sawtooth", 220 * jitter, 0.07, 0.08, dest, 90);
    } else if (name === "clash") {
      noiseBurst(0.08, 2400 * jitter, 1.4, 0.2, dest);
      tone("square", 540 * jitter, 0.06, 0.07, dest, 140);
    } else if (name === "slot_go") {
      noiseBurst(0.05, 900, 1.2, 0.2, dest);
      tone("square", 220, 0.04, 0.08, dest, 740);
      tone("square", 880, 0.07, 0.05, dest);
    } else if (name === "slot_stop") {
      noiseBurst(0.04, 2200, 1.6, 0.16, dest);
      tone("square", 1680 * jitter, 0.03, 0.05, dest);
    } else if (name === "slot_reach") {
      tone("square", 880, 0.06, 0.025, dest);
      tone("square", 1174, 0.07, 0.025, dest);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "square";
      o.frequency.setValueAtTime(1318, ctx.currentTime + 0.1);
      o.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.85);
      g.gain.setValueAtTime(0.0001, ctx.currentTime + 0.1);
      g.gain.exponentialRampToValueAtTime(0.028, ctx.currentTime + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + 1.05);
      o.connect(g);
      g.connect(dest);
      o.start(ctx.currentTime + 0.1);
      o.stop(ctx.currentTime + 1.08);
    } else if (name === "slot_rain") {
      for (let i = 0; i < 8; i++) {
        const at = ctx.currentTime + i * 0.065;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "square";
        o.frequency.value = 740 * Math.pow(2, i / 12);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.06, at + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, at + 0.055);
        o.connect(g);
        g.connect(dest);
        o.start(at);
        o.stop(at + 0.06);
      }
    } else if (name === "slot_miss") {
      tone("square", 494, 0.08, 0.06, dest, 196);
      tone("square", 247, 0.1, 0.04, dest);
    } else if (name === "fever_atari") {
      noiseBurst(0.03, 2400, 2.2, 0.08, dest);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t0 = ctx.currentTime;
      o.type = "square";
      o.frequency.setValueAtTime(980, t0);
      o.frequency.exponentialRampToValueAtTime(3120, t0 + 0.16);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.11, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.42);
      o.connect(g);
      g.connect(dest);
      o.start(t0);
      o.stop(t0 + 0.44);
      tone("square", 2480, 0.08, 0.04, dest, 1760);
    } else if (name === "fever_super_atari") {
      const t0 = ctx.currentTime;
      const pips = [1320, 1760, 2210, 2790, 3520];
      pips.forEach((freq, i) => {
        const at = t0 + 0.045 + i * 0.055;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "square";
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.09, at + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0008, at + 0.05);
        o.connect(g);
        g.connect(dest);
        o.start(at);
        o.stop(at + 0.055);
      });
      const ring = ctx.createOscillator();
      const rg = ctx.createGain();
      const rt = t0 + 0.32;
      ring.type = "square";
      ring.frequency.setValueAtTime(3120, rt);
      ring.frequency.exponentialRampToValueAtTime(4180, rt + 0.18);
      rg.gain.setValueAtTime(0.0001, rt);
      rg.gain.exponentialRampToValueAtTime(0.12, rt + 0.012);
      rg.gain.exponentialRampToValueAtTime(0.0008, rt + 0.85);
      ring.connect(rg);
      rg.connect(dest);
      ring.start(rt);
      ring.stop(rt + 0.88);
    } else if (name === "fever_hit") {
      const t0 = ctx.currentTime;
      const lock = [784, 988, 1175];
      lock.forEach((freq, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "square";
        o.frequency.value = freq;
        const at = t0 + i * 0.045;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.09, at + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, at + 0.16);
        o.connect(g);
        g.connect(dest);
        o.start(at);
        o.stop(at + 0.18);
      });
      let cursor = 0.22;
      for (let i = 0; i < 34; i++) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "square";
        o.frequency.value = 740 * Math.pow(2, i / 28);
        const at = t0 + cursor;
        cursor += Math.max(0.042, 0.13 - i * 0.0026);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.07, at + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0008, at + 0.05);
        o.connect(g);
        g.connect(dest);
        o.start(at);
        o.stop(at + 0.06);
      }
    }
    voiceDone(name, ctx.currentTime + (TAIL[name] ?? 0.25));
  }

  function duckSpin() {
    const loop = loops.get("slot_spin");
    if (!loop || !ctx) return;
    const t = ctx.currentTime;
    loop.g.gain.cancelScheduledValues(t);
    loop.g.gain.setValueAtTime(Math.max(0.0001, loop.g.gain.value), t);
    loop.g.gain.linearRampToValueAtTime(0.22, t + 0.04);
    loop.g.gain.setValueAtTime(0.22, t + 1.05);
    loop.g.gain.linearRampToValueAtTime(0.7, t + 1.25);
  }

  function startLoop(name) {
    if (loops.has(name)) return;
    if (!ensure() || muted || volFor(name) <= 0) return;
    if (ctx.state === "suspended") ctx.resume();
    const dest = destFor(name);
    const g = ctx.createGain();
    g.gain.value = 0.7;
    g.connect(dest);
    const buf = samples.get(name);
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(g);
      src.start();
      loops.set(name, { src, g });
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 480;
    filter.Q.value = 0.7;
    const bed = ctx.createGain();
    bed.gain.value = 0.22;
    src.connect(filter);
    filter.connect(bed);
    bed.connect(g);
    src.start();
    const tick = ctx.createOscillator();
    tick.type = "square";
    tick.frequency.value = 72;
    const tg = ctx.createGain();
    tg.gain.value = 0.04;
    tick.connect(tg);
    tg.connect(g);
    tick.start();
    loops.set(name, { src, g, extra: tick });
  }

  function stopLoop(name) {
    const loop = loops.get(name);
    if (!loop || !ctx) return;
    loops.delete(name);
    const t = ctx.currentTime;
    loop.g.gain.cancelScheduledValues(t);
    loop.g.gain.setValueAtTime(Math.max(0.0001, loop.g.gain.value), t);
    loop.g.gain.linearRampToValueAtTime(0.0001, t + 0.05);
    try { loop.src.stop(t + 0.07); } catch { /* already stopped */ }
    if (loop.extra) {
      try { loop.extra.stop(t + 0.07); } catch { /* already stopped */ }
    }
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
    await loadSample("bgm", "assets/audio/bgm/pursuit.mp3");
    startBgm();
  }

  return {
    unlock, play, startLoop, stopLoop,
    setFieldVolume, setSystemVolume, setFeverVolume, setBgmVolume, duckBgm, setMuted,
    loadSample, loadDefaults,
  };
}
