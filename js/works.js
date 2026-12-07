import { gruntGold, sawPower, sawSpeed } from "./balance.js";
import { formatGold } from "./format.js";
import { FRAME } from "./machines.js";

/** 数値はここだけ触る。 */
const TUNE = {
  kingNeed: 30,
  kingSuper: 48,
  kingRetreat: 90,
  kingGoods: 5,
  kingWindow: 150,
  threatHold: 80,
  threatFight: 45,
  defendKills: 6,
  trickle: 0.22,
  spawnEvery: 6.5,
  pitEvery: 3.4,
  pitTake: 0.04,
  pitMin: 12,
  choEvery: 6.4,
  choTake: 0.12,
  choMin: 40,
  pinPay: 1.25,
  pinGap: 0.28,
  boneNeed: 24,
  ingotNeed: 10,
  midNeed: 8,
  goodsNeed: 4,
};

const STOCK = 999;

/** 討伐解放後、最奥の壁の外に置く王室の高さ。 */
export const CHAMBER = 280;

export function chamberOf(phase) {
  return phase >= 6 ? CHAMBER : 0;
}

/** 玉座に座るキングの胸元。壁の外側。 */
export function thronePoint(room) {
  return {
    x: (room.l + room.r) / 2,
    y: room.t - FRAME - 118,
  };
}

const BAND = {
  roulette: 210,
  slot: 170,
  pachinko: 230,
  chohan: 230,
  king: 210,
};

/** 部屋の上に続く床。壁は外枠だけで、中は鋸もゴブリンも通る。 */
export function stackBands(phase) {
  const roulette = phase >= 2 ? BAND.roulette : 0;
  const slot = phase >= 3 ? BAND.slot : 0;
  const pachinko = phase >= 4 ? BAND.pachinko : 0;
  const chohan = phase >= 5 ? BAND.chohan : 0;
  const king = phase >= 6 ? BAND.king : 0;
  let y = 0;
  y -= roulette;
  const rouletteTop = y;
  y -= slot;
  const slotTop = y;
  y -= pachinko;
  const pachinkoTop = y;
  y -= chohan;
  const chohanTop = y;
  y -= king;
  const kingTop = y;
  return {
    roulette, slot, pachinko, chohan, king,
    rouletteTop, slotTop, pachinkoTop, chohanTop, kingTop,
    above: roulette + slot + pachinko + chohan + king,
  };
}

export function pachinkoPins(phase) {
  const b = stackBands(phase);
  if (b.pachinko <= 0) return [];
  const pts = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      pts.push({
        x: 78 + (r % 2) * 58 + c * 112,
        y: b.pachinkoTop + 46 + r * 64,
      });
    }
  }
  return pts;
}

export function createWorks() {
  return {
    held: false,
    fallen: false,
    pushing: false,
    king: false,
    claim: 0,
    stake: 0,
    depth: 10,
    reach: 10,
    line: 0,
    threat: 0,
    fight: 0,
    turned: false,
    body: 0,
    bone: 0,
    hide: 0,
    ingot: 0,
    mid: 0,
    goods: 0,
    stage: 1,
    burn: false,
    madeBone: 0,
    madeIngot: 0,
    madeMid: 0,
    madeGoods: 0,
    t1: 0,
    t2: 0,
    t3: 0,
    t4: 0,
    pay: 0,
    spawnAcc: 0,
    goodAcc: 0,
    spawn: 0,
    note: "",
    noteT: 0,
    pot: 0,
    pitT: 0,
    pitShow: 0,
    pitFlash: 0,
    pitText: "",
    pitMult: 0,
    chips: [],
    choT: 0,
    choShow: 0,
    choCall: 0,
    choPot: 0,
    choText: "",
    choFlash: 0,
    choDice: [1, 1, 1],
    pinCd: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function huntDepth(stake) {
  const mag = Math.log10(Math.max(1, stake));
  return Math.max(10, Math.min(64, Math.round(8 + mag * 6)));
}

function sawStat(world) {
  const n = Math.max(1, world.saws.length);
  const speed = sawSpeed(world.upgrades.sawSpeed) / 220;
  const power = sawPower(world.upgrades.sawPower) / 6;
  return Math.log2(2 + n * speed * power);
}

function deny(world) {
  world.denyT = 0.18;
  world.bus.emit("deny");
  return false;
}

function note(world, text) {
  world.works.note = text;
  world.works.noteT = 1.6;
}

export function launchPush(world, king) {
  const w = world.works;
  if (!king || world.phase < 6 || w.pushing || world.kingSlain) return deny(world);
  if (w.fallen || w.goods < 1) return deny(world);
  if (world.gold < 1) return deny(world);
  const stake = world.gold;
  world.gold = 0;
  const reach = huntDepth(stake);
  w.stake = stake;
  w.reach = reach;
  w.claim = w.held && !w.fallen ? w.depth : w.claim;
  w.depth = king ? Math.max(TUNE.kingNeed, reach) : reach;
  w.line = 0;
  w.fight = 0;
  w.turned = false;
  w.goodAcc = 0;
  w.pushing = true;
  w.king = !!king;
  return true;
}

export function holdLine(world) {
  const w = world.works;
  if (world.phase < 4 || (w.threat <= 0 && !w.fallen)) return deny(world);
  const cost = Math.max(80, Math.round(gruntGold(world.wave) * TUNE.defendKills));
  if (world.gold < cost) return deny(world);
  world.gold -= cost;
    w.threat = 0;
    w.fallen = false;
    return true;
}

export function defendCost(world) {
  return Math.max(80, Math.round(gruntGold(world.wave) * TUNE.defendKills));
}

export function toggleBurn(world) {
  if (world.phase < 5 || world.works.stage < 2) return deny(world);
  world.works.burn = !world.works.burn;
  return true;
}

export function setWorksMode(world, mode) {
  if (world.works.pushing && mode !== "hunt") return false;
  if (mode === "mill" && world.phase < 5) return false;
  if (mode !== "home" && mode !== "mill" && mode !== "hunt") return false;
  world.mode = mode;
  return true;
}

function endPush(world, win) {
  const w = world.works;
  const king = w.king;
  w.pushing = false;
  w.king = false;
  w.fight = 0;
  if (win) {
    w.held = true;
    w.fallen = false;
    w.threat = 0;
    w.claim = w.depth;
    w.line = w.depth;
    if (king) {
      world.kingSlain = true;
      note(world, "討伐");
    } else {
      note(world, "領地");
    }
  } else {
    if (king && w.threat >= 1) {
      w.fallen = true;
      w.held = false;
    } else if (w.claim > 0 && !w.fallen) {
      w.depth = w.claim;
      w.held = true;
      w.line = w.depth;
    } else {
      w.line = 0;
    }
    note(world, "退却");
  }
  world.shake = Math.min(1, world.shake + (win ? 0.2 : 0.08));
}

function stepPush(world, dt) {
  const w = world.works;
  if (w.king) {
    const road = w.threat < 1;
    const armed = w.goods > 0 && road;
    const fever = world.burstT > 0 && armed;
    if (fever) {
      const mul = world.feverMode === "super" ? 1 : 0.55;
      w.line += (w.depth / TUNE.kingSuper) * mul * dt;
      w.goodAcc += dt;
      if (w.goodAcc >= TUNE.kingGoods) {
        w.goodAcc -= TUNE.kingGoods;
        w.goods = Math.max(0, w.goods - 1);
      }
    } else {
      w.line = Math.max(0, w.line - (w.depth / TUNE.kingRetreat) * dt);
    }
    w.fight += dt;
    if (w.line >= w.depth) endPush(world, true);
    else if (w.reach < w.depth && w.line >= w.reach) endPush(world, false);
    else if (w.line <= 0 && w.fight > 1 && (w.goods <= 0 || w.threat >= 1 || w.fight > TUNE.kingWindow)) {
      endPush(world, false);
    }
    return;
  }

  const drive = sawStat(world) * 0.42;
  const depthK = 0.65 + w.depth / 80;
  const endPressure = (0.35 + world.wave * 0.015) * depthK;
  const pressure = (w.line / Math.max(1, w.depth)) * endPressure;
  let net = drive - pressure;
  if (drive < endPressure) {
    const wall = w.depth * Math.min(0.92, drive / endPressure) * 0.72;
    if (w.line >= wall) w.turned = true;
    if (w.turned) net = -0.55;
  }
  w.line += net * 0.85 * dt;
  if (w.line >= w.depth) endPush(world, true);
  else if (w.line <= 0) endPush(world, false);
}

function stepFront(world, dt) {
  const w = world.works;
  if (world.phase < 4 || w.fallen || world.kingSlain) return;
  const rate = w.king && w.pushing ? 1 / TUNE.threatFight : 1 / TUNE.threatHold;
  w.threat += dt * rate;
  if (w.threat >= 1 && !(w.king && w.pushing)) {
    w.threat = 1;
    w.fallen = true;
    w.held = false;
    note(world, "戦線");
  } else if (w.threat > 1) {
    w.threat = 1;
  }
}

function stepIncome(world, dt) {
  const w = world.works;
  if (world.phase >= 3 || !w.held || w.fallen || w.pushing) return;
  const trickle = gruntGold(world.wave) * TUNE.trickle * (w.depth / 12);
  w.pay += trickle * dt;
  if (w.pay >= 1) {
    const n = Math.floor(w.pay);
    w.pay -= n;
    world.gold += n;
  }
  w.spawnAcc += dt;
  if (w.spawnAcc >= TUNE.spawnEvery) {
    w.spawnAcc -= TUNE.spawnEvery;
    w.spawn += 1;
  }
}

function cap(n) {
  return Math.max(0, Math.min(STOCK, n));
}

function stepMill(world, dt) {
  if (world.phase < 5) return;
  const w = world.works;
  const lines = w.stage >= 5 ? 2 : 1;
  if (w.body > 0) {
    w.t1 += dt * lines;
    let guard = 0;
    while (w.t1 >= 0.45 && w.body > 0 && guard < 12) {
      guard += 1;
      w.t1 -= 0.45;
      w.body -= 1;
      w.bone = cap(w.bone + 1);
      w.hide = cap(w.hide + 1);
      w.madeBone += 1;
    }
  }
  if (w.stage >= 2 && w.burn && w.bone > 0) {
    const cost = Math.max(1, Math.round(gruntGold(world.wave) * 0.15));
    w.t2 += dt * lines;
    let guard = 0;
    while (w.t2 >= 0.7 && w.bone > 0 && world.gold >= cost && guard < 12) {
      guard += 1;
      w.t2 -= 0.7;
      w.bone -= 1;
      world.gold -= cost;
      w.ingot = cap(w.ingot + 1);
      w.madeIngot += 1;
    }
  }
  if (w.stage >= 3 && w.hide > 0 && w.ingot > 0) {
    w.t3 += dt * lines;
    let guard = 0;
    while (w.t3 >= 0.8 && w.hide > 0 && w.ingot > 0 && guard < 12) {
      guard += 1;
      w.t3 -= 0.8;
      w.hide -= 1;
      w.ingot -= 1;
      w.mid = cap(w.mid + 1);
      w.madeMid += 1;
    }
  }
  if (w.stage >= 4 && w.mid > 0) {
    w.t4 += dt * lines;
    let guard = 0;
    while (w.t4 >= 1 && w.mid > 0 && guard < 12) {
      guard += 1;
      w.t4 -= 1;
      w.mid -= 1;
      w.goods = cap(w.goods + 1);
      w.madeGoods += 1;
    }
  }
  if (w.stage < 2 && w.madeBone >= TUNE.boneNeed) w.stage = 2;
  if (w.stage < 3 && w.madeIngot >= TUNE.ingotNeed) w.stage = 3;
  if (w.stage < 4 && w.madeMid >= TUNE.midNeed) w.stage = 4;
  if (w.stage < 5 && w.madeGoods >= TUNE.goodsNeed) w.stage = 5;
}

function stepNote(world, dt) {
  const w = world.works;
  if (!w.note || world.burstT > 0) return;
  world.banner = w.note;
  world.bannerT = Math.max(world.bannerT, 0.9);
  w.noteT -= dt;
  if (w.noteT <= 0) w.note = "";
}

function rollPit(world) {
  const fever = world.burstT > 0;
  const superOn = fever && world.feverMode === "super";
  const rows = superOn
    ? [[0.48, 0, "ハズレ"], [0.28, 2, "×2"], [0.16, 5, "×5"], [0.08, 20, "×20"]]
    : fever
      ? [[0.62, 0, "ハズレ"], [0.22, 2, "×2"], [0.11, 5, "×5"], [0.05, 20, "×20"]]
      : [[0.80, 0, "ハズレ"], [0.13, 2, "×2"], [0.05, 5, "×5"], [0.02, 20, "×20"]];
  let r = Math.random();
  for (const [chance, mult, text] of rows) {
    r -= chance;
    if (r <= 0) return { mult, text };
  }
  return { mult: 0, text: "ハズレ" };
}

function tossChips(world, fromY, toY, n) {
  const w = world.works;
  const room = world.room;
  const cx = ((room.l + room.r) / 2) || 280;
  for (let i = 0; i < n; i++) {
    if (w.chips.length > 20) break;
    w.chips.push({
      x: cx + (Math.random() - 0.5) * 90,
      y: fromY,
      tx: cx + (Math.random() - 0.5) * 120,
      ty: toY,
      t: 0,
      life: 0.45 + i * 0.05,
    });
  }
}

function stepPit(world, dt) {
  if (world.phase < 2) return;
  const w = world.works;
  for (const c of w.chips) c.t += dt / c.life;
  if (w.chips.length) w.chips = w.chips.filter((c) => c.t < 1);
  if (w.pitFlash > 0) w.pitFlash -= dt;
  if (w.pitShow > 0) {
    w.pitShow -= dt;
    if (w.pitShow > 0) return;
    const pot = w.pot;
    const hit = rollPit(world);
    w.pitMult = hit.mult;
    w.pitText = hit.text;
    w.pitFlash = hit.mult >= 20 ? 1.5 : 1.05;
    w.pot = 0;
    if (hit.mult > 0) {
      const gain = pot * hit.mult;
      world.gold += gain;
      world.shake = Math.min(1, world.shake + (hit.mult >= 20 ? 0.45 : hit.mult >= 5 ? 0.22 : 0.08));
      const room = world.room;
      const cx = (room.l + room.r) / 2;
      const cy = (room.t + room.b) / 2;
      world.floaters.push({
        x: cx,
        y: cy - 40,
        text: `+${formatGold(gain)}`,
        life: 0.9,
        max: 0.9,
        color: hit.mult >= 20 ? "#ffe08a" : "#fff0b0",
        scale: hit.mult >= 20 ? 1.7 : 1.25,
      });
      const bands = stackBands(world.phase);
      tossChips(world, bands.rouletteTop + bands.roulette * 0.5, world.room.b - 280, hit.mult >= 20 ? 10 : 6);
    }
    world.bus.emit("pit", { mult: hit.mult, pot });
    return;
  }
  if (w.pot > 0 || world.gold < TUNE.pitMin) return;
  w.pitT += dt;
  if (w.pitT < TUNE.pitEvery) return;
  const bet = Math.min(world.gold, Math.max(TUNE.pitMin, Math.round(world.gold * TUNE.pitTake)));
  world.gold -= bet;
  w.pot = bet;
  w.pitT = 0;
  w.pitShow = 1.25;
  w.pitText = "";
  w.pitMult = 0;
  const bands = stackBands(world.phase);
  const room = world.room;
  tossChips(world, room.b - 280, bands.rouletteTop + bands.roulette * 0.55, 7);
}

function stepPachinko(world, dt) {
  if (world.phase < 4) return;
  const pins = pachinkoPins(world.phase);
  const cd = world.works.pinCd;
  for (let i = 0; i < cd.length; i++) if (cd[i] > 0) cd[i] -= dt;
  const pay = Math.max(1, Math.round(gruntGold(world.wave) * TUNE.pinPay));
  for (const saw of world.saws) {
    if (saw.launch > 0 || saw.fly) continue;
    for (let i = 0; i < pins.length; i++) {
      if (cd[i] > 0) continue;
      const p = pins[i];
      if (Math.hypot(saw.x - p.x, saw.y - p.y) > saw.radius + 14) continue;
      cd[i] = TUNE.pinGap;
      world.gold += pay;
      world.floaters.push({
        x: p.x,
        y: p.y - 10,
        text: `+${pay}`,
        life: 0.45,
        max: 0.45,
        color: "#ffe08a",
        scale: 0.9,
      });
    }
  }
}

function rollCup() {
  const dice = [1, 2, 3].map(() => 1 + Math.floor(Math.random() * 6)).sort((a, b) => a - b);
  const [a, b, c] = dice;
  if (a === 1 && c === 1) return { dice, text: "ピンゾロ", mult: 30, shake: 0.72, kind: "pin" };
  if (a === b && b === c) return { dice, text: "ゾロ目", mult: 12, shake: 0.42, kind: "zoro" };
  if (a === 4 && b === 5 && c === 6) return { dice, text: "シゴロ", mult: 6, shake: 0.24, kind: "shigoro" };
  if (a === b || b === c) return { dice, text: "目", mult: 1, shake: 0.05, kind: "push" };
  return { dice, text: "ハズレ", mult: 0, shake: 0, kind: "miss" };
}

function stepChohan(world, dt) {
  if (world.phase < 5) return;
  const w = world.works;
  if (w.choFlash > 0) w.choFlash -= dt;
  if (w.choShow > 0) {
    w.choShow -= dt;
    if (w.choShow > 0) return;
    const cup = rollCup();
    w.choDice = cup.dice;
    w.choText = cup.text;
    w.choFlash = cup.mult >= 12 ? 1.7 : 1.15;
    const pot = w.choPot;
    w.choPot = 0;
    if (cup.mult > 0) {
      const gain = pot * cup.mult;
      world.gold += gain;
      if (cup.mult > 1) {
        world.shake = Math.min(1, world.shake + cup.shake);
        world.floaters.push({
          x: (world.room.l + world.room.r) / 2,
          y: world.room.b - 320,
          text: `+${formatGold(gain)}`,
          life: 1.1,
          max: 1.1,
          color: cup.mult >= 30 ? "#ffe08a" : "#fff6c8",
          scale: cup.mult >= 12 ? 1.8 : 1.25,
        });
      }
    }
    world.bus.emit("cho", { kind: cup.kind, mult: cup.mult });
    return;
  }
  if (w.choPot > 0 || world.gold < TUNE.choMin) return;
  w.choT += dt;
  if (w.choT < TUNE.choEvery) return;
  const bet = Math.min(world.gold, Math.max(TUNE.choMin, Math.round(world.gold * TUNE.choTake)));
  world.gold -= bet;
  w.choPot = bet;
  w.choT = 0;
  w.choShow = 1.45;
  w.choText = "";
}

export function stepWorks(world, dt) {
  stepPit(world, dt);
  stepPachinko(world, dt);
  stepChohan(world, dt);
  stepNote(world, dt);
}

export function feedCorpse(world) {
  if (world.phase < 5) return;
  world.works.body = cap(world.works.body + 1);
}

export function snapshotWorks(world) {
  const w = world.works;
  return {
    held: w.held,
    fallen: w.fallen,
    claim: w.claim,
    depth: w.depth,
    threat: w.threat,
    body: w.body,
    bone: w.bone,
    hide: w.hide,
    ingot: w.ingot,
    mid: w.mid,
    goods: w.goods,
    stage: w.stage,
    burn: w.burn,
    madeBone: w.madeBone,
    madeIngot: w.madeIngot,
    madeMid: w.madeMid,
    madeGoods: w.madeGoods,
    kingSlain: !!world.kingSlain,
    pot: w.pot,
    choPot: w.choPot,
  };
}

export function applyWorks(world, data) {
  const src = data || {};
  const w = world.works;
  w.held = !!src.held && !src.fallen;
  w.fallen = !!src.fallen;
  w.claim = Math.max(0, src.claim | 0);
  w.depth = Math.max(10, Math.min(64, src.depth | 0 || w.claim || 10));
  w.threat = Math.max(0, Math.min(1, Number(src.threat) || 0));
  w.body = cap(src.body | 0);
  w.bone = cap(src.bone | 0);
  w.hide = cap(src.hide | 0);
  w.ingot = cap(src.ingot | 0);
  w.mid = cap(src.mid | 0);
  w.goods = cap(src.goods | 0);
  w.stage = Math.max(1, Math.min(5, src.stage | 0 || 1));
  w.burn = !!src.burn;
  w.madeBone = Math.max(0, src.madeBone | 0);
  w.madeIngot = Math.max(0, src.madeIngot | 0);
  w.madeMid = Math.max(0, src.madeMid | 0);
  w.madeGoods = Math.max(0, src.madeGoods | 0);
  world.kingSlain = !!src.kingSlain;
  world.gold += Math.max(0, src.pot | 0) + Math.max(0, src.choPot | 0);
  w.pot = 0;
  w.choPot = 0;
  if (!w.pinCd) w.pinCd = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  w.pitShow = 0;
  w.pitFlash = 0;
  w.pitText = "";
  w.pushing = false;
  w.king = false;
  w.line = w.held ? w.depth : 0;
  world.mode = "home";
  if (w.held && w.claim <= 0) w.claim = w.depth;
}
