import {
  PHYSICS,
  isBossWave,
  maxAlive,
  sawNumber,
  gruntGold,
  sawPower,
  sawSpeed,
  spawnInterval,
  upgradeCost,
  upgradeMax,
  waveKillNeed,
} from "./balance.js";
import { GOBLINS, goblinStats, rollGoblin } from "./content.js";
import { bounceCircles, clampSpeed, collideWalls, separateCircles, setSpeed } from "./physics.js";

/** 画面の縦横で難易度が変わらないよう、部屋はこの論理ピクセルで固定し、描画時に画面へ収める。 */
export const ROOM_SIZE = 560;

const BLOOD = ["#6e1018", "#9d1820", "#d3222c", "#ff5a62"];
const SPARK = ["#fff4cc", "#ffd56a", "#ffe9a8", "#ffffff"];
const EMBER = ["#fff4c4", "#ffd24a", "#ff8a1a", "#ff4d12"];
const CHAIN = [10, 25, 50, 100];
const DUST = ["#4a3e34", "#6b5a48", "#3a312a", "#7d6a56"];
const EMERGE = 0.36;

function cruise(world) {
  const base = sawSpeed(world.upgrades.sawSpeed);
  return world.burstT > 0 ? base * PHYSICS.burstSpeed : base;
}

export function createWorld(bus) {
  const world = {
    bus,
    w: 0,
    h: 0,
    room: { l: 0, t: 0, r: 0, b: 0 },
    gold: 0,
    totalKills: 0,
    wave: 1,
    waveKills: 0,
    combo: 0,
    comboTimer: 0,
    bestCombo: 0,
    haul: 0,
    bosses: 0,
    energy: 100,
    burstT: 0,
    burstUsed: false,
    slowMo: 0,
    shake: 0,
    hitstop: 0,
    banner: "",
    bannerT: 0,
    denyT: 0,
    paused: false,
    started: false,
    time: 0,
    spawnAcc: 0,
    stainAcc: 0,
    nextId: 1,
    upgrades: { sawCount: 0, sawSpeed: 0, sawPower: 0, spawnRate: 0 },
    settings: { volume: 0.85, shake: true, muted: false },
    saws: [],
    goblins: [],
    particles: [],
    floaters: [],
    stains: [],
    boss: null,
  };

  world.setSize = () => {
    const prev = world.started ? { ...world.room } : null;
    world.w = ROOM_SIZE;
    world.h = ROOM_SIZE;
    world.room = { l: 0, t: 0, r: ROOM_SIZE, b: ROOM_SIZE };
    if (prev && prev.r > prev.l) rescale(world, prev);
    if (!world.started) {
      world.started = true;
      openRoom(world);
    }
  };

  world.tryBurst = () => {
    if (world.paused || !world.started) return;
    if (world.burstT > 0) return;
    if (world.energy < 100) {
      world.denyT = 0.22;
      world.bus.emit("deny");
      return;
    }
    world.energy = 0;
    world.burstT = PHYSICS.burstDuration;
    world.burstUsed = true;
    world.comboTimer = Math.max(world.comboTimer, PHYSICS.comboWindow);
    world.banner = "フィーバー";
    world.bannerT = 0.85;
    world.shake = Math.min(1, world.shake + 0.12);
    world.bus.emit("burst");
  };

  world.buy = (id) => {
    const level = world.upgrades[id];
    if (level == null || level >= upgradeMax(id)) return false;
    const cost = upgradeCost(id, level);
    if (world.gold < cost) {
      world.denyT = 0.18;
      world.bus.emit("deny");
      return false;
    }
    world.gold -= cost;
    world.upgrades[id] += 1;
    if (id === "sawCount") {
      spawnSaw(world);
      world.banner = "鋸が増えた";
      world.bannerT = 0.9;
      world.slowMo = Math.max(world.slowMo, 0.16);
      world.shake = Math.min(1, world.shake + 0.2);
    } else {
      world.shake = Math.min(1, world.shake + 0.06);
    }
    world.bus.emit("upgrade", { id, level: world.upgrades[id] });
    return true;
  };

  world.update = (dt) => {
    if (!world.started || world.paused) return;
    world.time += dt;
    world.denyT = Math.max(0, world.denyT - dt);
    world.bannerT = Math.max(0, world.bannerT - dt);
    world.shake *= Math.exp(-3.2 * dt);
    if (world.hitstop > 0) {
      world.hitstop -= dt;
      return;
    }

    if (world.burstT > 0) world.comboTimer = PHYSICS.comboWindow;
    else {
      world.comboTimer = Math.max(0, world.comboTimer - dt);
      if (world.comboTimer === 0) world.combo = 0;
    }
    world.burstT = Math.max(0, world.burstT - dt);
    if (world.burstT <= 0) {
      world.energy = Math.min(100, world.energy + PHYSICS.energyRegen * dt);
    }

    const speed = cruise(world);
    for (const saw of world.saws) {
      saw.x += saw.vx * dt;
      saw.y += saw.vy * dt;
      saw.spin += (speed / saw.radius) * dt;
      saw.born = Math.max(0, saw.born - dt);
      if (world.burstT > 0) {
        saw.trail.push({ x: saw.x, y: saw.y });
        if (saw.trail.length > 7) saw.trail.shift();
      } else if (saw.trail.length) {
        saw.trail.shift();
      }
      saw.spark -= dt;
      if (saw.spark <= 0) {
        saw.spark = world.saws.length > 8 ? 0.22 : 0.09;
        emitSpark(world, saw);
      }
    }

    for (const g of world.goblins) {
      g.flash = Math.max(0, g.flash - dt);
      g.anim += dt;
      if (!g.alive) {
        g.deathT -= dt;
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        g.vx *= Math.exp(-6 * dt);
        g.vy *= Math.exp(-6 * dt);
        continue;
      }
      g.spawn = Math.max(0, g.spawn - dt);
      g.knock = Math.max(0, g.knock - dt);
      if (g.spawn > 0 && g.knock <= 0) {
        g.vx *= Math.exp(-10 * dt);
        g.vy *= Math.exp(-10 * dt);
      } else if (g.knock <= 0) {
        steer(world, g, dt);
      }
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.facing = facing(g.vx, g.vy);
    }

    collide(world, speed);
    stepFx(world, dt);
    trySpawn(world, dt);

    world.stainAcc += dt;
    if (world.stainAcc > 14) {
      world.stainAcc = 0;
      world.stains.push({ fade: true });
    }

    world.goblins = world.goblins.filter((g) => g.alive || g.deathT > 0);
  };

  return world;
}

export function applySave(world, data) {
  world.gold = Math.max(0, data.gold || 0);
  world.totalKills = Math.max(0, data.totalKills || 0);
  world.wave = Math.max(1, data.wave || 1);
  world.waveKills = Math.max(0, data.waveKills || 0);
  world.bestCombo = Math.max(0, data.bestCombo || 0);
  world.haul = Math.max(0, Math.min(PHYSICS.haulNeed, data.haul || 0));
  world.bosses = Math.max(0, data.bosses || 0);
  const up = data.upgrades || {};
  for (const id of Object.keys(world.upgrades)) {
    const max = upgradeMax(id);
    const level = Math.max(0, Math.min(max, up[id] | 0));
    world.upgrades[id] = level;
  }
  if (data.settings) {
    world.settings.volume = clamp01(data.settings.volume ?? world.settings.volume);
    world.settings.shake = data.settings.shake !== false;
    world.settings.muted = !!data.settings.muted;
  }
  if (isBossWave(world.wave)) world.pendingBoss = true;
}

export function snapshot(world) {
  return {
    gold: world.gold,
    totalKills: world.totalKills,
    wave: world.wave,
    waveKills: world.waveKills,
    bestCombo: world.bestCombo,
    haul: world.haul,
    bosses: world.bosses,
    upgrades: { ...world.upgrades },
    settings: { ...world.settings },
  };
}

function clamp01(v) {
  return Math.max(0, Math.min(1, Number(v) || 0));
}

function rescale(world, prev) {
  const pw = prev.r - prev.l || 1;
  const ph = prev.b - prev.t || 1;
  const room = world.room;
  const map = (e) => {
    e.x = room.l + ((e.x - prev.l) / pw) * (room.r - room.l);
    e.y = room.t + ((e.y - prev.t) / ph) * (room.b - room.t);
  };
  world.saws.forEach(map);
  world.goblins.forEach(map);
}

function openRoom(world) {
  const n = sawNumber(world.upgrades.sawCount);
  const room = world.room;
  const cx = (room.l + room.r) / 2;
  const cy = (room.t + room.b) / 2;
  const span = room.r - room.l;
  for (let i = 0; i < n; i++) {
    const a = -0.35 + (n === 1 ? 0 : (i / (n - 1)) * 0.7 - 0.35);
    world.saws.push(
      makeSaw(world, cx - span * 0.08, cy + (i - (n - 1) / 2) * 26, Math.cos(a), Math.sin(a), false),
    );
  }
  const starters = world.totalKills === 0 ? 4 : Math.min(6, 2 + world.wave);
  for (let i = 0; i < starters; i++) spawnGoblin(world, true);
  if (world.pendingBoss) {
    world.pendingBoss = false;
    spawnBoss(world);
  }
}

function makeSaw(world, x, y, dx, dy, pop) {
  const speed = cruise(world);
  const m = Math.hypot(dx, dy) || 1;
  return {
    id: world.nextId++,
    x,
    y,
    vx: (dx / m) * speed,
    vy: (dy / m) * speed,
    radius: PHYSICS.sawRadius,
    mass: PHYSICS.sawMass,
    spin: Math.random() * Math.PI * 2,
    trail: [],
    spark: Math.random() * 0.15,
    born: pop ? 0.28 : 0,
  };
}

function spawnSaw(world) {
  const room = world.room;
  const x = room.l + (room.r - room.l) * (0.3 + Math.random() * 0.4);
  const y = room.t + (room.b - room.t) * (0.3 + Math.random() * 0.4);
  const a = Math.random() * Math.PI * 2;
  world.saws.push(makeSaw(world, x, y, Math.cos(a), Math.sin(a), true));
}

function makeGoblin(world, type, x, y) {
  const def = GOBLINS[type];
  const stats = goblinStats(type, world.wave);
  const radius = def.boss ? Math.min(def.radius, (world.room.r - world.room.l) * 0.12) : def.radius;
  return {
    id: world.nextId++,
    type,
    x,
    y,
    vx: (Math.random() - 0.5) * def.speed,
    vy: (Math.random() - 0.5) * def.speed,
    tx: Math.random() * 2 - 1,
    ty: Math.random() * 2 - 1,
    wander: Math.random() * 0.4,
    hp: stats.hp,
    maxHp: stats.hp,
    gold: stats.gold,
    radius,
    mass: def.mass,
    speed: def.speed,
    alive: true,
    spawn: EMERGE,
    spawnMax: EMERGE,
    deathT: 0,
    flash: 0,
    knock: 0,
    anim: Math.random() * 8,
    facing: "south",
    boss: !!def.boss,
    hitAt: new Map(),
  };
}

function spawnGoblin(world, type) {
  const room = world.room;
  const w = room.r - room.l;
  const h = room.b - room.t;
  const margin = 0.1;
  const span = 1 - margin * 2;
  let u = margin + Math.random() * span;
  let v = margin + Math.random() * span;
  if (Math.random() < 0.3) {
    u = u * 0.85 + 0.075;
    v = v * 0.85 + 0.075;
  }
  const x = room.l + w * u;
  const y = room.t + h * v;
  const kind = typeof type === "string" ? type : rollGoblin(world.wave, Math.random);
  const g = makeGoblin(world, kind, x, y);
  const a = Math.random() * Math.PI * 2;
  g.tx = Math.cos(a);
  g.ty = Math.sin(a);
  g.vx = 0;
  g.vy = 0;
  world.goblins.push(g);
  emergeDust(world, g);
}

function spawnBoss(world) {
  const room = world.room;
  const g = makeGoblin(world, "boss", (room.l + room.r) / 2, (room.t + room.b) / 2);
  g.spawn = 0.46;
  g.spawnMax = 0.46;
  world.goblins.push(g);
  emergeDust(world, g);
  world.boss = g;
  world.banner = "巨大ゴブリン";
  world.bannerT = 1.7;
  world.slowMo = 0.28;
  world.shake = Math.min(1, world.shake + 0.32);
  world.bus.emit("boss");
}

function trySpawn(world, dt) {
  world.spawnAcc += dt;
  const interval = spawnInterval(world.wave, world.upgrades.spawnRate);
  if (world.spawnAcc < interval) return;
  world.spawnAcc = 0;
  const cap = world.boss
    ? Math.min(8, maxAlive(world.wave, world.upgrades.spawnRate))
    : maxAlive(world.wave, world.upgrades.spawnRate);
  const living = world.goblins.reduce((n, g) => n + (g.alive && !g.boss ? 1 : 0), 0);
  if (living >= cap) return;
  spawnGoblin(world, false);
}

function steer(world, g, dt) {
  g.wander -= dt;
  if (g.wander <= 0) {
    g.wander = 0.55 + Math.random() * 1.3;
    const a = Math.random() * Math.PI * 2;
    g.tx = Math.cos(a);
    g.ty = Math.sin(a);
  }
  const room = world.room;
  if (g.boss) {
    const cx = (room.l + room.r) / 2;
    const cy = (room.t + room.b) / 2;
    const dx = cx - g.x;
    const dy = cy - g.y;
    if (Math.hypot(dx, dy) > (room.r - room.l) * 0.16) {
      const m = Math.hypot(dx, dy) || 1;
      g.tx = dx / m;
      g.ty = dy / m;
    }
  } else {
    const edge = 52;
    if (g.x < room.l + edge) g.tx = 0.9;
    else if (g.x > room.r - edge) g.tx = -0.9;
    if (g.y < room.t + edge) g.ty = 0.9;
    else if (g.y > room.b - edge) g.ty = -0.9;
  }
  const m = Math.hypot(g.tx, g.ty) || 1;
  const accel = g.boss ? 1.8 : 4.2;
  g.vx += ((g.tx / m) * g.speed - g.vx) * accel * dt;
  g.vy += ((g.ty / m) * g.speed - g.vy) * accel * dt;
}

/** 鋸はゴブリンを動かさず貫通する。当たったとき true。 */
function cutThrough(saw, g) {
  const dx = g.x - saw.x;
  const dy = g.y - saw.y;
  return Math.hypot(dx, dy) < saw.radius + g.radius;
}

function facing(vx, vy) {
  if (Math.abs(vx) > Math.abs(vy) * 0.75) return vx >= 0 ? "east" : "west";
  return vy >= 0 ? "south" : "north";
}

function collide(world, speed) {
  const saws = world.saws;
  const room = world.room;
  for (let i = 0; i < saws.length; i++) {
    for (let j = i + 1; j < saws.length; j++) {
      if (!bounceCircles(saws[i], saws[j], 1)) continue;
      const last = Math.max(saws[i].clashAt ?? -999, saws[j].clashAt ?? -999);
      if (world.time - last < 0.22) continue;
      saws[i].clashAt = world.time;
      saws[j].clashAt = world.time;
      world.bus.emit("clash");
    }
  }
  for (const saw of saws) {
    const dirx = saw.vx;
    const diry = saw.vy;
    for (const g of world.goblins) {
      if (!g.alive) continue;
      if (!cutThrough(saw, g)) continue;
      saw.vx = dirx;
      saw.vy = diry;
      const last = g.hitAt.get(saw.id) ?? -999;
      if (world.time - last < PHYSICS.hitInterval) continue;
      g.hitAt.set(saw.id, world.time);
      damage(world, g);
    }
  }
  for (const saw of saws) {
    if (collideWalls(saw, room) && world.time - (saw.wallAt ?? -999) >= 0.16) {
      saw.wallAt = world.time;
      world.bus.emit("wall");
      wallSparks(world, saw);
    }
    setSpeed(saw, speed);
  }
  const alive = [];
  for (const g of world.goblins) {
    if (!g.alive) continue;
    collideWalls(g, room);
    clampSpeed(g, g.speed * 1.6);
    alive.push(g);
  }
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) separateCircles(alive[i], alive[j], 0.82);
  }
}

function damage(world, g) {
  const crit = !g.boss && Math.random() < (world.burstT > 0 ? PHYSICS.critBurst : PHYSICS.critChance);
  g.crit = crit;
  const mul = (world.burstT > 0 ? PHYSICS.burstDamage : 1) * (crit ? PHYSICS.critHit : 1);
  const amount = sawPower(world.upgrades.sawPower) * mul;
  g.hp -= amount;
  g.flash = crit ? 0.12 : 0.09;
  world.bus.emit("hit", { boss: g.boss, crit });
  burst(world, g.x, g.y, g.boss ? 10 : 6, BLOOD, g.boss ? 160 : 110, "blood");
  if (crit) burst(world, g.x, g.y, 5, EMBER, 120, "spark");
  if (Math.random() < 0.45) {
    world.stains.push({
      x: g.x + (Math.random() - 0.5) * 10,
      y: g.y + (Math.random() - 0.5) * 10,
      size: 10 + Math.random() * 16,
      rot: Math.random() * Math.PI,
      kind: Math.floor(Math.random() * 3),
    });
  }
  world.floaters.push({
    x: g.x,
    y: g.y - g.radius,
    text: Math.max(1, Math.round(amount)).toString(),
    life: 0.35,
    max: 0.35,
    color: crit ? "#ffe08a" : "#ffd0d0",
    scale: crit ? 1.15 : 0.7,
  });
  if (crit && g.hp > 0) {
    const tick = Math.max(1, Math.round(gruntGold(world.wave) * PHYSICS.critTick));
    world.gold += tick;
    world.floaters.push({
      x: g.x + 10,
      y: g.y - g.radius - 8,
      text: `+${tick}`,
      life: 0.45,
      max: 0.45,
      color: "#ffe08a",
      scale: 0.95,
    });
    addHaul(world, PHYSICS.haulPerCrit);
  }
  world.shake = Math.min(1, world.shake + (g.boss ? 0.03 : crit ? 0.04 : 0.01));
  if (g.hp <= 0) kill(world, g);
}

function kill(world, g) {
  g.alive = false;
  g.spawn = 0;
  g.deathT = g.boss ? 0.45 : 0.28;
  const combo = world.comboTimer > 0 ? world.combo + 1 : 1;
  world.combo = combo;
  world.comboTimer = PHYSICS.comboWindow;
  if (combo > world.bestCombo) world.bestCombo = combo;
  let mult = 1 + Math.min(combo, PHYSICS.comboCap) * PHYSICS.comboGold;
  if (g.crit) mult *= PHYSICS.critKill;
  const coin = g.type === "coin";
  const gain = Math.max(1, Math.round(g.gold * mult));
  world.gold += gain;
  world.totalKills += 1;
  world.energy = Math.min(100, world.energy + (g.boss ? PHYSICS.energyOnBoss : PHYSICS.energyOnKill));
  burst(world, g.x, g.y, g.boss ? 28 : 14, BLOOD, g.boss ? 260 : 180, "blood");
  burst(world, g.x, g.y, coin ? 10 : g.boss ? 8 : 3, coin ? EMBER : SPARK, coin ? 180 : 140, "spark");
  world.stains.push({
    x: g.x,
    y: g.y,
    size: g.boss ? 86 : 28 + Math.random() * 22,
    rot: Math.random() * Math.PI,
    kind: Math.floor(Math.random() * 3),
  });
  if (g.boss) {
    world.stains.push({ x: g.x - 20, y: g.y + 8, size: 64, rot: 0.4, kind: 1 });
    world.stains.push({ x: g.x + 24, y: g.y - 6, size: 54, rot: 1.2, kind: 0 });
  }
  world.floaters.push({
    x: g.x,
    y: g.y - g.radius,
    text: `+${gain}`,
    life: 0.7,
    max: 0.7,
    color: coin || g.crit ? "#fff0b0" : "#ffd56a",
    scale: coin ? 1.6 : g.crit ? 1.35 : combo >= 10 ? 1.2 : 1,
  });
  world.bus.emit("kill", { combo, boss: !!g.boss, gain, coin, crit: !!g.crit });
  if (world.totalKills < 18) world.hitstop = 0.04;
  world.shake = Math.min(1, world.shake + (coin ? 0.22 : combo > 0 && combo % 10 === 0 ? 0.14 : 0.08));
  if (CHAIN.includes(combo)) {
    const bonus = Math.max(1, Math.round(gruntGold(world.wave) * combo * 0.12));
    world.gold += bonus;
    world.banner = `${combo} コンボ`;
    world.bannerT = 0.85;
    world.shake = Math.min(1, world.shake + (combo >= 50 ? 0.2 : 0.1));
    world.floaters.push({
      x: g.x,
      y: g.y - g.radius - 16,
      text: `+${bonus}`,
      life: 0.8,
      max: 0.8,
      color: "#fff6c8",
      scale: 1.4,
    });
    world.bus.emit("chain", { combo });
  }

  if (g.boss) {
    world.boss = null;
    world.bosses += 1;
    world.hitstop = 0.08;
    world.shake = 0.42;
    world.slowMo = 0.22;
    world.wave += 1;
    world.waveKills = 0;
    world.banner = `WAVE ${world.wave}`;
    world.bannerT = 1.1;
    addHaul(world, 10);
    world.bus.emit("boss-dead");
    world.bus.emit("wave", { wave: world.wave });
    return;
  }

  world.waveKills += 1;
  addHaul(world, (coin ? PHYSICS.haulPerCoin : PHYSICS.haulPerKill) + (g.crit ? PHYSICS.haulPerCrit : 0));
  if (!world.boss && world.waveKills >= waveKillNeed(world.wave)) {
    world.wave += 1;
    world.waveKills = 0;
    world.banner = `WAVE ${world.wave}`;
    world.bannerT = 0.9;
    world.bus.emit("wave", { wave: world.wave });
    if (isBossWave(world.wave)) spawnBoss(world);
  }
}

function addHaul(world, amount) {
  world.haul = Math.min(PHYSICS.haulNeed, world.haul + amount);
  if (world.haul < PHYSICS.haulNeed) return;
  world.haul = 0;
  world.banner = "大漁";
  world.bannerT = 1.25;
  world.shake = Math.min(1, world.shake + 0.28);
  world.slowMo = Math.max(world.slowMo, 0.16);
  world.bus.emit("haul");
  for (let i = 0; i < 4; i++) spawnGoblin(world, "coin");
}

function emergeDust(world, g) {
  const n = g.boss ? 7 : 4;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 12 + Math.random() * 22;
    world.particles.push({
      x: g.x + Math.cos(a) * g.radius * 0.15,
      y: g.y + g.radius * 0.42,
      vx: Math.cos(a) * s,
      vy: -6 - Math.random() * 14,
      life: 0.22 + Math.random() * 0.16,
      max: 0.38,
      size: 1 + Math.random() * 1.5,
      color: DUST[i % DUST.length],
      kind: "dust",
    });
  }
}

function wallSparks(world, saw) {
  const room = world.room;
  const faces = [];
  if (saw.x - saw.radius <= room.l + 0.5) faces.push([room.l, saw.y, 1, 0]);
  else if (saw.x + saw.radius >= room.r - 0.5) faces.push([room.r, saw.y, -1, 0]);
  if (saw.y - saw.radius <= room.t + 0.5) faces.push([saw.x, room.t, 0, 1]);
  else if (saw.y + saw.radius >= room.b - 0.5) faces.push([saw.x, room.b, 0, -1]);
  for (const [x, y, nx, ny] of faces) {
    for (let i = 0; i < 5; i++) {
      const side = (Math.random() - 0.5) * 0.7;
      const dx = nx + (ny !== 0 ? side : (Math.random() - 0.5) * 0.25);
      const dy = ny + (nx !== 0 ? side : (Math.random() - 0.5) * 0.25);
      const m = Math.hypot(dx, dy) || 1;
      const s = 90 + Math.random() * 70;
      world.particles.push({
        x: x + nx * 14,
        y: y + ny * 14,
        vx: (dx / m) * s,
        vy: (dy / m) * s,
        life: 0.16 + Math.random() * 0.1,
        max: 0.26,
        size: 1.2 + Math.random() * 0.8,
        color: EMBER[i % EMBER.length],
        kind: "ember",
      });
    }
  }
}

function emitSpark(world, saw) {
  const a = saw.spin;
  const x = saw.x + Math.cos(a) * saw.radius;
  const y = saw.y + Math.sin(a) * saw.radius;
  world.particles.push({
    x,
    y,
    vx: Math.cos(a) * 80 + (Math.random() - 0.5) * 40,
    vy: Math.sin(a) * 80 + (Math.random() - 0.5) * 40,
    life: 0.18,
    max: 0.18,
    size: 2 + Math.random() * 2,
    color: SPARK[Math.floor(Math.random() * SPARK.length)],
    kind: "spark",
  });
}

function burst(world, x, y, count, colors, speed, kind) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.35 + Math.random() * 0.75);
    world.particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: 0.22 + Math.random() * 0.38,
      max: 0.6,
      size: kind === "spark" ? 2 + Math.random() * 2 : 2 + Math.random() * 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      kind,
    });
  }
  if (world.particles.length > 380) {
    world.particles.splice(0, world.particles.length - 380);
  }
}

function stepFx(world, dt) {
  for (const p of world.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-2.4 * dt);
    p.vy *= Math.exp(-2.4 * dt);
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  for (const f of world.floaters) {
    f.life -= dt;
    f.y -= 28 * dt;
  }
  world.floaters = world.floaters.filter((f) => f.life > 0);
  if (world.floaters.length > 48) world.floaters.splice(0, world.floaters.length - 48);
}
