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
import { port, SIDES } from "./machines.js";
import { PHASES } from "./phases.js";
import { applyWorks, createWorks, feedCorpse, snapshotWorks, stackBands, stepWorks, thronePoint } from "./works.js";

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
  if (world.burstT <= 0) return base;
  return base * (world.feverMode === "super" ? PHYSICS.superSpeed : PHYSICS.burstSpeed);
}

const TRAITS = ["pierce", "steady", "plunder"];
const FACE_SEVEN = 0;
const FACE_BLADE = 1;
const FACE_COIN = 2;

export function createWorld(bus) {
  const world = {
    bus,
    w: 0,
    h: 0,
    room: { l: 0, t: 0, r: 0, b: 0 },
    gold: upgradeCost("sawCount", 0),
    totalKills: 0,
    wave: 1,
    waveKills: 0,
    combo: 0,
    comboTimer: 0,
    bestCombo: 0,
    bosses: 0,
    burstT: 0,
    feverMode: "",
    feverMark: 0,
    trait: "",
    phase: 1,
    hearts: 0,
    mode: "home",
    kingSlain: false,
    hero: false,
    heroFly: false,
    finale: false,
    superMark: 0,
    flyY0: 0,
    flyY1: 0,
    flyX: 0,
    kingGone: false,
    boomT: 0,
    boomMax: 1.45,
    wallBroke: false,
    cleared: false,
    clearTime: 0,
    cam: 0,
    rubble: null,
    works: createWorks(),
    slowMo: 0,
    shake: 0,
    hitstop: 0,
    banner: "",
    bannerT: 0,
    ports: { north: 0, east: 0, south: 0, west: 0 },
    portTurn: 0,
    denyT: 0,
    paused: false,
    started: false,
    time: 0,
    spawnAcc: 0,
    stainAcc: 0,
    nextId: 1,
    upgrades: { sawCount: 0, sawSpeed: 0, sawPower: 0, spawnRate: 0 },
    settings: { field: 0.85, system: 0.85, fever: 0.85, bgm: 0.7, shake: true, muted: false },
    slot: {
      wait: 0,
      phase: "idle",
      timer: 0,
      lock: 3,
      face: [0, 1, 2],
      result: [0, 1, 2],
      reach: false,
      spin: 0,
      charge: 0,
      misses: 0,
      fevers: 0,
    },
    saws: [],
    goblins: [],
    particles: [],
    floaters: [],
    stains: [],
    boss: null,
  };

  world.setSize = () => {
    const prev = world.started ? { ...world.room } : null;
    const above = stackBands(world.phase).above;
    world.w = ROOM_SIZE;
    world.h = ROOM_SIZE + above;
    world.room = { l: 0, t: -above, r: ROOM_SIZE, b: ROOM_SIZE };
    if (prev && prev.r > prev.l) rescale(world, prev);
    if (!world.started) {
      world.started = true;
      openRoom(world);
    }
  };

  world.buy = (id) => {
    const level = world.upgrades[id];
    if (level == null || level >= upgradeMax(id, world.phase)) return false;
    if (id !== "sawCount" && world.upgrades.sawCount < 1) {
      world.denyT = 0.18;
      world.bus.emit("deny");
      return false;
    }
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
    } else {
      world.shake = Math.min(1, world.shake + 0.06);
    }
    world.bus.emit("upgrade", { id, level: world.upgrades[id] });
    return true;
  };

  world.chooseTrait = (id) => {
    if (world.upgrades.sawCount < 1) {
      world.denyT = 0.18;
      world.bus.emit("deny");
      return false;
    }
    if (world.trait || !TRAITS.includes(id)) return false;
    if (world.gold < PHYSICS.traitCost) {
      world.denyT = 0.18;
      world.bus.emit("deny");
      return false;
    }
    world.gold -= PHYSICS.traitCost;
    world.trait = id;
    world.shake = Math.min(1, world.shake + 0.08);
    world.bus.emit("upgrade", { id: "trait", level: 1 });
    return true;
  };

  world.buyPhase = () => {
    const next = PHASES[world.phase];
    if (!next || next.cost == null) return false;
    if (world.hearts < next.cost) {
      world.denyT = 0.18;
      world.bus.emit("deny");
      return false;
    }
    world.hearts -= next.cost;
    world.phase += 1;
    world.shake = Math.min(1, world.shake + 0.1);
    world.bus.emit("upgrade", { id: "phase", level: world.phase });
    world.bus.emit("phase", { phase: world.phase });
    return true;
  };

  world.buyHero = () => {
    if (world.phase < 6 || world.hero) return false;
    if (world.gold < PHYSICS.heroCost) {
      world.denyT = 0.18;
      world.bus.emit("deny");
      return false;
    }
    world.gold -= PHYSICS.heroCost;
    grantHero(world);
    world.shake = Math.min(1, world.shake + 0.16);
    world.bus.emit("upgrade", { id: "hero", level: 1 });
    return true;
  };

  world.update = (dt) => {
    if (!world.started || world.paused) return;
    if (world.cleared) {
      world.shake *= Math.exp(-4 * dt);
      return;
    }
    if (world.boomT > 0) {
      world.time += dt;
      world.boomT -= dt;
      world.shake = Math.max(0.2, world.shake * Math.exp(-1.6 * dt));
      const seat = thronePoint(world.room);
      if (world.boomMax - world.boomT < 0.55) {
        burst(world, seat.x, seat.y, 5, ["#fff6d0", "#ffe08a", "#ff5a32", "#ffffff", "#7dff6a"], 460, "spark");
      }
      stepFx(world, dt);
      if (world.boomT <= 0) finishClear(world);
      return;
    }
    if (world.finale && !world.heroFly && !world.kingGone) {
      const elapsed = (performance.now() - world.superMark) / 1000;
      if (elapsed >= PHYSICS.feverDuration) beginFly(world);
    }
    if (world.heroFly) {
      world.time += dt;
      world.shake *= Math.exp(-3.2 * dt);
      const hero = world.saws.find((s) => s.hero);
      if (hero) flyHero(world, hero, dt);
      else finishClear(world);
      stepFx(world, dt);
      return;
    }
    world.time += dt;
    world.denyT = Math.max(0, world.denyT - dt);
    world.bannerT = Math.max(0, world.bannerT - dt);
    for (const side of SIDES) world.ports[side] = Math.max(0, world.ports[side] - dt);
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
    const feverWas = world.burstT > 0;
    if (world.feverMode === "fever" && world.feverMark) {
      world.burstT = Math.max(0, PHYSICS.feverCut + 1 - (performance.now() - world.feverMark) / 1000);
    } else {
      world.burstT = Math.max(0, world.burstT - dt);
    }
    if (world.banner === "フィーバータイム" || world.banner === "スーパーフィーバー") world.bannerT = world.burstT;
    if (feverWas && world.burstT === 0) {
      world.feverMode = "";
      world.feverMark = 0;
      coolSlot(world);
      world.bus.emit("feverEnd");
    }
    stepSlot(world, dt);

    const speed = cruise(world);
    for (const saw of world.saws) {
      if (saw.fly) continue;
      if (saw.launch > 0.34) {
        saw.launch -= dt;
        saw.spin += (speed / saw.radius) * 2.6 * dt;
        if (saw.launch <= 0.34) muzzleBlast(world, saw);
      } else {
        saw.x += saw.vx * dt;
        saw.y += saw.vy * dt;
        saw.spin += (speed / saw.radius) * dt;
        if (saw.launch > 0) saw.launch = Math.max(0, saw.launch - dt);
      }
      saw.born = Math.max(0, saw.born - dt);
      if (world.burstT > 0) {
        saw.trail.push({ x: saw.x, y: saw.y });
        if (saw.trail.length > 8) saw.trail.shift();
      } else if (saw.trail.length) {
        saw.trail.shift();
      }
      saw.spark -= dt;
      if (saw.launch <= 0.34 && saw.spark <= 0) {
        const busy = world.saws.length > 8 ? 0.22 : 0.09;
        saw.spark = world.burstT > 0 ? busy * 0.75 : busy;
        emitSpark(world, saw);
      }
    }

    for (const g of world.goblins) {
      g.flash = Math.max(0, g.flash - dt);
      g.guard = Math.max(0, (g.guard || 0) - dt);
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
    stepWorks(world, dt);
    while (world.works.spawn > 0) {
      world.works.spawn -= 1;
      spawnTunnelGoblin(world);
    }
  };

  return world;
}

export function applySave(world, data) {
  world.gold = Math.max(0, data.gold || 0);
  world.totalKills = Math.max(0, data.totalKills || 0);
  world.wave = Math.max(1, data.wave || 1);
  world.waveKills = Math.max(0, data.waveKills || 0);
  world.bestCombo = Math.max(0, data.bestCombo || 0);
  world.bosses = Math.max(0, data.bosses || 0);
  const up = data.upgrades || {};
  for (const id of Object.keys(world.upgrades)) {
    const max = upgradeMax(id);
    const level = Math.max(0, Math.min(max, up[id] | 0));
    world.upgrades[id] = level;
  }
  if (!data.sawOwned) {
    world.upgrades.sawCount = Math.min(upgradeMax("sawCount"), world.upgrades.sawCount + 1);
  }
  if (data.settings) {
    const legacy = data.settings.volume;
    world.settings.field = clamp01(data.settings.field ?? legacy ?? world.settings.field);
    world.settings.system = clamp01(data.settings.system ?? legacy ?? world.settings.system);
    world.settings.fever = clamp01(data.settings.fever ?? data.settings.system ?? legacy ?? world.settings.fever);
    world.settings.bgm = clamp01(data.settings.bgm ?? world.settings.bgm);
    world.settings.shake = data.settings.shake !== false;
    world.settings.muted = !!data.settings.muted;
  }
    world.slot.charge = Math.max(0, Math.min(PHYSICS.slotChargeMax, data.slotCharge | 0));
    world.slot.misses = Math.max(0, data.slotMisses | 0);
    world.slot.fevers = Math.max(0, Math.min(PHYSICS.superChanceCap, data.slotFevers | 0));
    world.trait = TRAITS.includes(data.trait) ? data.trait : "";
    const legacy = data.phaseOrder == null;
    let phase = data.phase == null ? 3 : Math.max(1, Math.min(PHASES.length, data.phase | 0));
    if (legacy && data.phase === 2) phase = 3;
    world.phase = phase;
    world.hero = !!data.hero;
    world.cleared = !!data.cleared;
    world.wallBroke = !!data.wallBroke;
    world.kingGone = !!data.kingGone || !!data.cleared;
    world.clearTime = Number(data.clearTime) || 0;
    world.hearts = Math.max(0, data.hearts | 0);
    applyWorks(world, data.works);
    if (world.kingSlain) {
      world.cleared = true;
      world.wallBroke = true;
      world.kingGone = true;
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
    bosses: world.bosses,
    upgrades: { ...world.upgrades },
    sawOwned: 1,
    settings: { ...world.settings },
    trait: world.trait,
    phase: world.phase,
    phaseOrder: 2,
    hero: !!world.hero,
    cleared: !!world.cleared,
    wallBroke: !!world.wallBroke,
    kingGone: !!world.kingGone,
    clearTime: world.clearTime || 0,
    hearts: world.hearts,
    works: snapshotWorks(world),
    slotCharge: world.slot.charge,
    slotMisses: world.slot.misses,
    slotFevers: world.slot.fevers,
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
  const cy = room.b - 280;
  const span = room.r - room.l;
  for (let i = 0; i < n; i++) {
    const a = -0.35 + (n === 1 ? 0 : (i / (n - 1)) * 0.7 - 0.35);
    world.saws.push(
      makeSaw(world, cx - span * 0.08, cy + (i - (n - 1) / 2) * 26, Math.cos(a), Math.sin(a), false),
    );
  }
  const starters = world.totalKills === 0 ? 4 : Math.min(6, 2 + world.wave);
  for (let i = 0; i < starters; i++) spawnGoblin(world, true);
  if (world.hero) grantHero(world);
  if (world.cleared) {
    world.wallBroke = true;
    world.heroFly = false;
    placeRubble(world);
    const saw = world.saws.find((s) => s.hero);
    if (saw) {
      const seat = thronePoint(world.room);
      saw.x = seat.x;
      saw.y = seat.y;
      saw.vx = 0;
      saw.vy = 0;
      saw.fly = false;
    }
  }
  if (world.pendingBoss) {
    world.pendingBoss = false;
    spawnBoss(world);
  }
}

function grantHero(world) {
  world.hero = true;
  if (world.saws.some((s) => s.hero)) return;
  const room = world.room;
  const saw = makeSaw(world, (room.l + room.r) / 2, room.b - 220, 0.2, -1, true);
  saw.hero = true;
  saw.radius = 24;
  world.saws.push(saw);
}

function beginFly(world) {
  const saw = world.saws.find((s) => s.hero);
  if (!saw) {
    world.finale = false;
    return;
  }
  const seat = thronePoint(world.room);
  saw.fly = true;
  saw.launch = 0;
  saw.vx = 0;
  saw.vy = 0;
  world.heroFly = true;
  world.flyX = seat.x;
  world.flyY0 = saw.y;
  world.flyY1 = seat.y;
  world.banner = "";
  world.bannerT = 0;
  burst(world, saw.x, saw.y, 18, ["#fff6d0", "#ffe08a", "#ffffff"], 220, "spark");
}

function flyHero(world, saw, dt) {
  const elapsed = (performance.now() - world.superMark) / 1000;
  const flyDur = Math.max(0.4, PHYSICS.superSongEnd - PHYSICS.feverDuration);
  const u = Math.max(0, Math.min(1, (elapsed - PHYSICS.feverDuration) / flyDur));
  const dash = 0.38 / flyDur;
  const gate = 1 - dash;
  const wallY = world.room.t + 36;
  saw.x += (world.flyX - saw.x) * Math.min(1, dt * 8);
  if (u < gate) {
    const k = u / gate;
    const e = k * k * (3 - 2 * k);
    saw.y = world.flyY0 + (wallY - world.flyY0) * e;
  } else {
    const k = (u - gate) / dash;
    saw.y = wallY + (world.flyY1 - wallY) * k;
    if (!world.wallBroke && k > 0.18) breakWall(world);
  }
  saw.vx = 0;
  saw.vy = (world.flyY1 - world.flyY0) / flyDur;
  saw.spin += 18 * dt;
  saw.holy = (saw.holy || 0) + dt;
  if (saw.holy > 0.028) {
    saw.holy = 0;
    burst(world, saw.x, saw.y + saw.radius * 0.6, 3, ["#fff6d0", "#ffe08a", "#ffffff"], 160, "spark");
  }
  if (u >= 1) {
    saw.x = world.flyX;
    saw.y = world.flyY1;
    saw.vx = 0;
    saw.vy = 0;
    startBoom(world);
  }
}

function startBoom(world) {
  if (world.kingGone) return;
  world.kingGone = true;
  world.heroFly = false;
  world.finale = false;
  world.boomT = world.boomMax;
  world.wallBroke = true;
  if (!world.rubble) placeRubble(world);
  const saw = world.saws.find((s) => s.hero);
  if (saw) {
    saw.fly = false;
    saw.vx = 0;
    saw.vy = 0;
  }
  world.shake = 1;
  const seat = thronePoint(world.room);
  spray(world, seat.x, seat.y, 70, ["#fff6d0", "#ffffff", "#ffe08a"], 520, 1.15);
  spray(world, seat.x, seat.y, 48, ["#ff5a32", "#ffd0a0", "#ffb020"], 380, 1.05);
  spray(world, seat.x, seat.y, 28, ["#7dff6a", "#d8ffc0", "#e6b34d"], 260, 0.9);
  world.bus.emit("boom");
}

function breakWall(world) {
  world.wallBroke = true;
  world.shake = 1;
  placeRubble(world);
  const cx = (world.room.l + world.room.r) / 2;
  burst(world, cx, world.room.t, 16, ["#6e6458", "#4e463e", "#c9a15a", "#8a7b68"], 280, "spark");
  world.bus.emit("wall");
}

function placeRubble(world) {
  const cx = (world.room.l + world.room.r) / 2;
  const y = world.room.t - 16;
  world.rubble = [
    { x: cx - 78, y, w: 30, h: 14, rot: -0.45 },
    { x: cx - 40, y: y - 18, w: 18, h: 12, rot: 0.3 },
    { x: cx + 24, y: y - 8, w: 26, h: 13, rot: 0.55 },
    { x: cx + 70, y: y - 4, w: 22, h: 11, rot: -0.2 },
    { x: cx - 12, y: y - 28, w: 16, h: 10, rot: 0.8 },
    { x: cx + 48, y: y - 26, w: 14, h: 9, rot: -0.7 },
  ];
}

function finishClear(world) {
  if (world.cleared) return;
  world.kingSlain = true;
  world.cleared = true;
  world.kingGone = true;
  world.heroFly = false;
  world.finale = false;
  world.wallBroke = true;
  world.clearTime = world.time;
  const saw = world.saws.find((s) => s.hero);
  if (saw) {
    saw.fly = false;
    saw.vx = 0;
    saw.vy = 0;
  }
  world.banner = "";
  world.bannerT = 0;
  world.shake = 0;
  world.bus.emit("clear");
  world.bus.emit("feverEnd");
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
    launch: 0,
  };
}

function spawnSaw(world) {
  const side = SIDES[world.portTurn % SIDES.length];
  world.portTurn = (world.portTurn + 1) % SIDES.length;
  const p = port(world.room, side);
  const spread = (Math.random() - 0.5) * 0.42;
  const cs = Math.cos(spread);
  const sn = Math.sin(spread);
  const inx = -p.nx;
  const iny = -p.ny;
  const saw = makeSaw(
    world,
    p.x + p.nx * 30,
    p.y + p.ny * 30,
    inx * cs - iny * sn,
    inx * sn + iny * cs,
    false,
  );
  saw.launch = 0.56;
  saw.port = side;
  world.saws.push(saw);
  world.ports[side] = 0.72;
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
    shield: def.shield || 0,
    countWave: def.countWave !== false,
    guard: 0,
    hitAt: new Map(),
  };
}

function spawnTunnelGoblin(world) {
  const room = world.room;
  let alive = 0;
  for (const g of world.goblins) if (g.alive) alive += 1;
  if (alive >= 28) return;
  const g = makeGoblin(world, "grunt", (room.l + room.r) / 2, room.t + 42);
  g.tx = 0;
  g.ty = 1;
  g.vx = 0;
  g.vy = 36;
  world.goblins.push(g);
  emergeDust(world, g);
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
  let y = room.t + h * v;
  if (room.t < -40 && Math.random() < 0.45) y = room.t + 36 + Math.random() * Math.max(20, -room.t - 72);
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
  const g = makeGoblin(world, "boss", (room.l + room.r) / 2, room.b - 280);
  g.spawn = 0.46;
  g.spawnMax = 0.46;
  world.goblins.push(g);
  emergeDust(world, g);
  world.boss = g;
  world.slowMo = 0.28;
  world.shake = Math.min(1, world.shake + 0.32);
  world.bus.emit("boss");
}

function trySpawn(world, dt) {
  if (world.saws.length === 0) return;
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
    const dist = Math.hypot(dx, dy) || 1;
    if (dist > 72) {
      g.tx = dx / dist;
      g.ty = dy / dist;
    } else {
      const a = world.time * 0.4 + g.id;
      g.tx = Math.cos(a) * 0.25;
      g.ty = Math.sin(a) * 0.25;
    }
  } else {
    const edge = 52;
    if (g.x < room.l + edge) g.tx = 0.9;
    else if (g.x > room.r - edge) g.tx = -0.9;
    if (g.y < room.t + edge) g.ty = 0.9;
    else if (g.y > room.b - edge) g.ty = -0.9;
  }
  const m = Math.hypot(g.tx, g.ty) || 1;
  const accel = g.boss ? 3.4 : 4.2;
  g.vx += ((g.tx / m) * g.speed - g.vx) * accel * dt;
  g.vy += ((g.ty / m) * g.speed - g.vy) * accel * dt;
}

/** 鋸は雑魚を動かさず貫通する。当たったとき true。 */
function cutThrough(saw, g) {
  const dx = g.x - saw.x;
  const dy = g.y - saw.y;
  return Math.hypot(dx, dy) < saw.radius + g.radius;
}

/** BOSSには鋸だけが跳ね返る。BOSSの位置と速度はそのまま。 */
function reflectSaw(saw, boss) {
  let dx = saw.x - boss.x;
  let dy = saw.y - boss.y;
  let dist = Math.hypot(dx, dy);
  const min = saw.radius + boss.radius;
  if (dist < 1e-4) {
    dx = saw.vx || 1;
    dy = saw.vy || 0;
    dist = Math.hypot(dx, dy) || 1;
  }
  const nx = dx / dist;
  const ny = dy / dist;
  if (dist < min) {
    saw.x = boss.x + nx * min;
    saw.y = boss.y + ny * min;
  }
  const vn = saw.vx * nx + saw.vy * ny;
  if (vn < 0) {
    saw.vx -= 2 * vn * nx;
    saw.vy -= 2 * vn * ny;
  }
}

function facing(vx, vy) {
  if (Math.abs(vx) > Math.abs(vy) * 0.75) return vx >= 0 ? "east" : "west";
  return vy >= 0 ? "south" : "north";
}

function collide(world, speed) {
  const saws = world.saws;
  const room = world.room;
  for (let i = 0; i < saws.length; i++) {
    if (saws[i].launch > 0 || saws[i].fly) continue;
    for (let j = i + 1; j < saws.length; j++) {
      if (saws[j].launch > 0 || saws[j].fly) continue;
      if (!bounceCircles(saws[i], saws[j], 1)) continue;
      const last = Math.max(saws[i].clashAt ?? -999, saws[j].clashAt ?? -999);
      if (world.time - last < 0.22) continue;
      saws[i].clashAt = world.time;
      saws[j].clashAt = world.time;
      world.bus.emit("clash");
    }
  }
  for (const saw of saws) {
    if (saw.launch > 0 || saw.fly) continue;
    const dirx = saw.vx;
    const diry = saw.vy;
    let bounced = null;
    let twist = 0;
    for (const g of world.goblins) {
      if (!g.alive) continue;
      if (!cutThrough(saw, g)) continue;
      const blocked = g.boss || (g.shield > 0 && world.trait !== "pierce");
      if (blocked) bounced = g;
      else {
        saw.vx = dirx;
        saw.vy = diry;
        if (g.type === "jam" && world.trait !== "steady") {
          twist = (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.5);
        }
      }
      const last = g.hitAt.get(saw.id) ?? -999;
      if (world.time - last < PHYSICS.hitInterval) continue;
      g.hitAt.set(saw.id, world.time);
      damage(world, g);
    }
    if (bounced) reflectSaw(saw, bounced);
    else if (twist) {
      const c = Math.cos(twist);
      const s = Math.sin(twist);
      saw.vx = dirx * c - diry * s;
      saw.vy = dirx * s + diry * c;
    }
  }
  for (const saw of saws) {
    if (saw.launch > 0 || saw.fly) continue;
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
  if ((g.guard || 0) > 0) return;
  if (g.shield > 0) {
    const pierce = world.trait === "pierce";
    g.shield = pierce ? 0 : g.shield - 1;
    g.flash = 0.1;
    world.bus.emit("hit", { boss: false, crit: false });
    burst(world, g.x, g.y, 4, SPARK, 90, "spark");
    if (!pierce) return;
  }
  const superOn = world.burstT > 0 && world.feverMode === "super";
  const crit = !g.boss && Math.random() < (superOn ? PHYSICS.superCrit : world.burstT > 0 ? PHYSICS.critBurst : PHYSICS.critChance);
  g.crit = crit;
  const feverMul = world.burstT > 0 ? (world.feverMode === "super" ? PHYSICS.superDamage : PHYSICS.burstDamage) : 1;
  const mul = feverMul * (crit ? PHYSICS.critHit : 1);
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
    color: world.burstT > 0 ? feverColor(world, g.x) : crit ? "#ffe08a" : "#ffd0d0",
    scale: (crit ? 1.15 : 0.7) * (world.burstT > 0 ? 1.2 : 1),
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
  let gain = Math.max(1, Math.round(g.gold * mult));
  if (coin && world.trait === "plunder") gain = Math.max(1, Math.round(gain * PHYSICS.plunderGold));
  world.gold += gain;
  world.totalKills += 1;
  feedCorpse(world);
  burst(world, g.x, g.y, g.boss ? 28 : 14, BLOOD, g.boss ? 260 : 180, "blood");
  burst(world, g.x, g.y, coin ? 10 : g.boss ? 8 : 3, coin ? EMBER : SPARK, coin ? 180 : 140, "spark");
  if (world.burstT > 0) feverPop(world, g.x, g.y, g.boss ? 26 : 12);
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
    color: world.burstT > 0 ? feverColor(world, g.x + gain) : coin || g.crit ? "#fff0b0" : "#ffd56a",
    scale: (coin ? 1.6 : g.crit ? 1.35 : combo >= 10 ? 1.2 : 1) * (world.burstT > 0 ? 1.15 : 1),
  });
  world.bus.emit("kill", { combo, boss: !!g.boss, gain, coin, crit: !!g.crit });
  addSlotCharge(world);
  if (world.totalKills < 18) world.hitstop = 0.04;
  world.shake = Math.min(1, world.shake + (coin ? 0.22 : combo > 0 && combo % 10 === 0 ? 0.14 : 0.08));
  if (CHAIN.includes(combo)) {
    const bonus = Math.max(1, Math.round(gruntGold(world.wave) * combo * 0.12));
    world.gold += bonus;
    putBanner(world, `${combo} コンボ`, 0.85);
    world.shake = Math.min(1, world.shake + (combo >= 50 ? 0.2 : 0.1));
    world.floaters.push({
      x: g.x,
      y: g.y - g.radius - 16,
      text: `+${bonus}`,
      life: 0.8,
      max: 0.8,
      color: world.burstT > 0 ? feverColor(world, g.y) : "#fff6c8",
      scale: world.burstT > 0 ? 1.7 : 1.4,
    });
    world.bus.emit("chain", { combo });
  }

  if (g.type === "split") spawnBits(world, g);

  if (g.boss) {
    world.boss = null;
    world.bosses += 1;
    world.hitstop = 0.08;
    world.shake = 0.42;
    world.slowMo = 0.22;
    world.wave += 1;
    world.waveKills = 0;
    putBanner(world, `WAVE ${world.wave}`, 1.1);
    world.hearts += 1;
    world.floaters.push({
      x: g.x,
      y: g.y - g.radius - 18,
      text: "ハート",
      life: 0.9,
      max: 0.9,
      color: "#ff8aa8",
      scale: 1.4,
    });
    world.bus.emit("boss-dead");
    world.bus.emit("wave", { wave: world.wave });
    return;
  }

  if (g.countWave === false) return;

  world.waveKills += 1;
  if (!world.boss && world.waveKills >= waveKillNeed(world.wave)) {
    world.wave += 1;
    world.waveKills = 0;
    putBanner(world, `WAVE ${world.wave}`, 0.9);
    world.bus.emit("wave", { wave: world.wave });
    if (isBossWave(world.wave)) spawnBoss(world);
  }
}

function putBanner(world, text, time) {
  if (world.burstT > 0) return;
  world.banner = text;
  world.bannerT = time;
}

const SLOT_N = 4;

function rollFace() {
  return (Math.random() * SLOT_N) | 0;
}

function feverChance(misses) {
  const steps = Math.floor(misses / 10);
  return Math.min(1, PHYSICS.slotChance + steps * PHYSICS.slotChanceStep);
}

function superChance(fevers) {
  const steps = Math.max(0, Math.min(PHYSICS.superChanceCap, fevers | 0));
  return PHYSICS.superChance + steps * PHYSICS.superChanceStep;
}

function rollSlot(misses, fevers, heroReady) {
  const roll = Math.random();
  const superAt = superChance(fevers);
  const feverAt = superAt + feverChance(misses);
  const rainAt = feverAt + PHYSICS.rainChance;
  // 勇鋸を持っているあいだは、通常フィーバーの目もスーパーフィーバーで止める。
  if (roll < superAt || (heroReady && roll < feverAt)) return [FACE_SEVEN, FACE_SEVEN, FACE_SEVEN];
  if (roll < feverAt) return [FACE_BLADE, FACE_BLADE, FACE_BLADE];
  if (roll < rainAt) return [FACE_COIN, FACE_COIN, FACE_COIN];
  const a = rollFace();
  const b = rollFace();
  let c = rollFace();
  if (a === b && b === c) c = (c + 1) % SLOT_N;
  return [a, b, c];
}

function addSlotCharge(world) {
  if (world.phase < 3) return;
  const slot = world.slot;
  if (slot.charge >= PHYSICS.slotChargeMax) return;
  slot.charge += 1;
  if (slot.phase === "idle" && slot.wait <= 0 && world.burstT <= 0) slot.wait = PHYSICS.slotGap;
}

function coolSlot(world) {
  const slot = world.slot;
  slot.phase = "idle";
  slot.wait = slot.charge > 0 ? PHYSICS.slotGap : 0;
  slot.lock = 3;
  slot.reach = false;
  slot.timer = 0;
}

function stepSlot(world, dt) {
  if (world.phase < 3) return;
  const slot = world.slot;
  if (world.burstT > 0) return;
  if (slot.phase === "idle") {
    if (slot.charge <= 0) return;
    slot.wait -= dt;
    if (slot.wait > 0) return;
    slot.charge -= 1;
    slot.result = rollSlot(slot.misses, slot.fevers, world.hero && !world.kingSlain && !world.cleared);
    slot.lock = 0;
    slot.phase = "spin";
    slot.timer = 0.4;
    world.bus.emit("slot", { kind: "spin" });
    slot.reach = false;
    slot.spin = 0;
    return;
  }

  if (slot.phase !== "hold") {
    const rate = slot.phase === "reach" ? 36 : 26;
    slot.spin += dt * rate;
    while (slot.spin >= 1) {
      slot.spin -= 1;
      for (let i = slot.lock; i < 3; i++) slot.face[i] = (slot.face[i] + 1) % SLOT_N;
    }
  }

  slot.timer -= dt;
  if (slot.timer > 0) return;

  if (slot.phase === "spin" || slot.phase === "lock") {
    stopReel(world, slot.lock);
    if (slot.lock < 2) {
      slot.phase = "lock";
      slot.timer = 0.2;
      return;
    }
    if (slot.lock === 2 && slot.result[0] === slot.result[1]) {
      slot.phase = "reach";
      slot.reach = true;
      slot.timer = 0.62;
      world.bus.emit("slot", { kind: "reach" });
      return;
    }
    if (slot.lock === 2) {
      slot.phase = "lock";
      slot.timer = 0.2;
      return;
    }
    finishSpin(world);
    return;
  }

  if (slot.phase === "reach") {
    stopReel(world, 2);
    finishSpin(world);
    return;
  }

  if (slot.phase === "hold") coolSlot(world);
}

function stopReel(world, index) {
  const slot = world.slot;
  slot.face[index] = slot.result[index];
  slot.lock = index + 1;
  world.bus.emit("slot", { kind: "stop" });
}

function finishSpin(world) {
  const slot = world.slot;
  const [a, b, c] = slot.result;
  if (a === b && b === c && a !== 3) {
    if (a === FACE_SEVEN) {
      slot.misses = 0;
      startFeverTime(world, "super");
      return;
    }
    if (a === FACE_BLADE) {
      slot.misses = 0;
      startFeverTime(world, "fever");
      return;
    }
    startRain(world);
    return;
  }
  slot.misses += 1;
  if (slot.reach) world.bus.emit("slot", { kind: "miss" });
  slot.phase = "hold";
  slot.timer = slot.reach ? 0.45 : 0.25;
  slot.reach = false;
}

function startRain(world) {
  const slot = world.slot;
  const bonus = world.trait === "plunder" ? PHYSICS.plunderGold : 1;
  const gain = Math.max(1, Math.round(gruntGold(world.wave) * PHYSICS.rainGold * bonus));
  world.gold += gain;
  const room = world.room;
  const cx = (room.l + room.r) / 2;
  const cy = (room.t + room.b) / 2;
  burst(world, cx, cy, 22, EMBER, 220, "spark");
  world.floaters.push({
    x: cx,
    y: cy - 20,
    text: `+${gain}`,
    life: 1,
    max: 1,
    color: "#ffe08a",
    scale: 1.8,
  });
  slot.phase = "hold";
  slot.timer = 0.85;
  slot.reach = false;
  putBanner(world, "コインの雨", 1.5);
  world.shake = Math.min(1, world.shake + 0.14);
  world.bus.emit("slot", { kind: "rain" });
}

function startFeverTime(world, mode) {
  const superOn = mode === "super";
  world.slot.fevers = superOn ? 0 : Math.min(PHYSICS.superChanceCap, world.slot.fevers + 1);
  world.feverMode = superOn ? "super" : "fever";
  world.burstT = superOn ? PHYSICS.superDuration : PHYSICS.feverCut + 1;
  world.feverMark = superOn ? 0 : performance.now();
  world.comboTimer = Math.max(world.comboTimer, PHYSICS.comboWindow);
  world.banner = superOn ? "スーパーフィーバー" : "フィーバータイム";
  world.bannerT = world.burstT;
  const saw = world.saws.find((s) => s.hero);
  if (superOn && saw && world.hero && !world.kingSlain && !world.cleared) {
    world.finale = true;
    world.superMark = performance.now();
  }
  feverPop(world, (world.room.l + world.room.r) / 2, (world.room.t + world.room.b) / 2, superOn ? 72 : 48);
  world.shake = Math.min(1, world.shake + (superOn ? 0.32 : 0.18));
  world.slowMo = Math.max(world.slowMo, superOn ? 0.2 : 0.12);
  world.bus.emit("fever", { super: superOn });
}

function spawnBits(world, g) {
  for (let i = 0; i < 2; i++) {
    const a = Math.random() * Math.PI * 2;
    const child = makeGoblin(world, "bit", g.x + Math.cos(a) * 18, g.y + Math.sin(a) * 18);
    child.spawn = 0.16;
    child.spawnMax = 0.16;
    child.guard = 0.35;
    child.vx = Math.cos(a) * child.speed;
    child.vy = Math.sin(a) * child.speed;
    child.tx = Math.cos(a);
    child.ty = Math.sin(a);
    world.goblins.push(child);
  }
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

function muzzleBlast(world, saw) {
  const p = port(world.room, saw.port || "south");
  const inx = -p.nx;
  const iny = -p.ny;
  world.shake = Math.min(1, world.shake + 0.3);
  for (let i = 0; i < 8; i++) {
    const spread = (Math.random() - 0.5) * 0.8;
    const cs = Math.cos(spread);
    const sn = Math.sin(spread);
    const s = 90 + Math.random() * 130;
    world.particles.push({
      x: p.x + inx * 6 + (Math.random() - 0.5) * 10 * Math.abs(p.ny),
      y: p.y + iny * 6 + (Math.random() - 0.5) * 10 * Math.abs(p.nx),
      vx: (inx * cs - iny * sn) * s,
      vy: (inx * sn + iny * cs) * s,
      life: 0.16 + Math.random() * 0.12,
      max: 0.28,
      size: 1.4 + Math.random() * 1.2,
      color: EMBER[i % EMBER.length],
      kind: "ember",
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

function feverColor(world, salt) {
  return `hsl(${(world.time * 210 + salt) % 360} 100% 68%)`;
}

function feverPop(world, x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.25;
    const s = 80 + Math.random() * 170;
    world.particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: 0.4 + Math.random() * 0.22,
      max: 0.62,
      size: 2.6 + Math.random() * 2.8,
      color: `hsl(${(i / n) * 360} 100% 64%)`,
      kind: "spark",
    });
  }
}

function emitSpark(world, saw) {
  const a = saw.spin;
  const x = saw.x + Math.cos(a) * saw.radius;
  const y = saw.y + Math.sin(a) * saw.radius;
  const fever = world.burstT > 0;
  world.particles.push({
    x,
    y,
    vx: Math.cos(a) * (fever ? 120 : 80) + (Math.random() - 0.5) * 40,
    vy: Math.sin(a) * (fever ? 120 : 80) + (Math.random() - 0.5) * 40,
    life: fever ? 0.28 : 0.18,
    max: fever ? 0.28 : 0.18,
    size: fever ? 3 + Math.random() * 2.5 : 2 + Math.random() * 2,
    color: fever ? feverColor(world, saw.spin * 40) : SPARK[Math.floor(Math.random() * SPARK.length)],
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
  if (world.particles.length > (world.boomT > 0 ? 900 : 380)) {
    world.particles.splice(0, world.particles.length - (world.boomT > 0 ? 900 : 380));
  }
}

function spray(world, x, y, count, colors, speed, life) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.25 + Math.random() * 0.85);
    const dur = life * (0.55 + Math.random() * 0.55);
    world.particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: dur,
      max: dur,
      size: 3 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      kind: "spark",
    });
  }
  if (world.particles.length > 900) world.particles.splice(0, world.particles.length - 900);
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
