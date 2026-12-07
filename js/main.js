import { createAudio } from "./audio.js";
import { loadAssets } from "./assets.js";
import { clearSave, loadSave, writeSave } from "./save.js";
import { createRenderer } from "./render.js";
import { createUi } from "./ui.js";
import { PHYSICS } from "./balance.js";
import { MACHINE } from "./machines.js";
import { applySave, createWorld, ROOM_SIZE, snapshot } from "./world.js";
import { stackBands, chamberOf } from "./works.js";

const frame = document.querySelector("#frame");
const arena = document.querySelector("#arena");
const view = document.querySelector("#view");
const stain = document.querySelector("#stain");
let drag = null;

const bus = createBus();
const world = createWorld(bus);
const audio = createAudio();
const renderer = createRenderer(view, stain);

const saved = loadSave();
if (saved) applySave(world, saved);
audio.setFieldVolume(world.settings.field);
audio.setSystemVolume(world.settings.system);
audio.setFeverVolume(world.settings.fever);
audio.setBgmVolume(world.settings.bgm);
audio.setMuted(world.settings.muted);

const ui = createUi(world, audio);

bus.on("hit", (e) => audio.play("hit", e.boss ? 0.82 : 0.96 + Math.random() * 0.1));
bus.on("kill", (e) => {
  audio.play(e.boss ? "bossDead" : "death", 0.94 + Math.random() * 0.12);
  if (e.coin) audio.play("combo", 0.86);
  else if (!e.boss && e.combo >= 5 && (e.combo % 5 === 0 || e.combo === 5)) audio.play("combo");
});
bus.on("chain", () => audio.play("combo", 1.08));
bus.on("fever", (e) => {
  audio.duckBgm(true);
  if (e && e.super) {
    audio.play("fever_super_atari");
    audio.play("fever_super");
  } else {
    audio.play("fever_atari");
    audio.play("fever_hit", 1, PHYSICS.feverLead);
  }
});
bus.on("slot", (e) => {
  if (e.kind === "reach") audio.play("slot_reach");
  else if (e.kind === "miss") audio.play("slot_miss");
  else if (e.kind === "rain") audio.play("slot_rain");
  else if (e.kind === "spin") audio.play("slot_go");
  else if (e.kind === "stop") audio.play("slot_stop");
});
bus.on("upgrade", () => audio.play("upgrade"));
bus.on("phase", () => layout());
bus.on("boss", () => audio.play("boss"));
bus.on("wave", () => audio.play("wave"));
bus.on("deny", () => audio.play("deny"));
bus.on("pit", (e) => {
  if (e.mult >= 20) audio.play("upgrade");
  else if (e.mult >= 5) audio.play("combo", 1.15);
  else if (e.mult >= 2) audio.play("combo", 0.92);
  else audio.play("slot_miss", 0.7);
});
bus.on("feverEnd", () => audio.duckBgm(false));
bus.on("cho", (e) => {
  if (e.kind === "pin") audio.play("upgrade", 1.15);
  else if (e.kind === "zoro") audio.play("combo", 1.2);
  else if (e.kind === "shigoro") audio.play("combo", 1.05);
  else if (e.kind === "push") audio.play("slot_stop", 0.75);
  else audio.play("slot_miss", 0.7);
});
bus.on("boom", () => audio.play("bossDead"));
bus.on("clear", () => audio.play("upgrade", 1.05));
bus.on("wall", () => audio.play("wall", 0.94 + Math.random() * 0.1));
bus.on("clash", () => audio.play("clash", 0.92 + Math.random() * 0.12));

let saveEnabled = true;

function persist() {
  if (!saveEnabled || !world.started) return;
  writeSave(snapshot(world));
}

function restart() {
  saveEnabled = false;
  clearSave();
  location.reload();
}

document.querySelector("#reset-yes").addEventListener("click", restart);
document.querySelector("#result-reset").addEventListener("click", () => {
  document.querySelector("#result-confirm").hidden = false;
});
document.querySelector("#result-reset-no").addEventListener("click", () => {
  document.querySelector("#result-confirm").hidden = true;
});
document.querySelector("#result-reset-yes").addEventListener("click", restart);

arena.addEventListener("pointerdown", (e) => {
  audio.unlock();
  if (e.button !== 0 || world.heroFly || world.boomT > 0 || world.cleared || world.phase < 2) return;
  if (e.target.closest("button, #slot")) return;
  drag = { y: e.clientY, cam: world.cam, id: e.pointerId };
});
arena.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.id || world.heroFly || world.boomT > 0 || world.cleared) return;
  world.cam = drag.cam + (e.clientY - drag.y) / renderer.getScale();
  layout();
});
arena.addEventListener("pointerup", (e) => {
  if (drag && e.pointerId === drag.id) drag = null;
});
arena.addEventListener("pointercancel", () => {
  drag = null;
});
arena.addEventListener(
  "wheel",
  (e) => {
    if (world.phase < 2 || world.heroFly || world.boomT > 0 || world.cleared) return;
    e.preventDefault();
    world.cam -= e.deltaY / renderer.getScale();
    layout();
  },
  { passive: false },
);
arena.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("pointerdown", () => audio.unlock(), { once: true });

window.addEventListener("keydown", (e) => {
  if (e.code === "Escape") {
    ui.setPaused(!world.paused);
    return;
  }
});

function layout() {
  const rect = arena.getBoundingClientRect();
  const exp = document.querySelector("#exp").getBoundingClientRect();
  const stats = document.querySelector("#stats").getBoundingClientRect();
  const boss = document.querySelector("#boss").getBoundingClientRect();
  let topUi = 18;
  let bottomUi = 16;
  if (exp.bottom > rect.top && exp.top < rect.bottom) topUi = Math.max(topUi, exp.bottom - rect.top + 6);
  if (stats.bottom > rect.top && stats.right > rect.left && stats.left < rect.right) {
    topUi = Math.max(topUi, stats.bottom - rect.top + 8);
  }
  if (boss.height > 0 && boss.bottom > rect.top && boss.top < rect.bottom && boss.left < rect.right) {
    topUi = Math.max(topUi, boss.bottom - rect.top + 8);
  }
  const availW = Math.max(64, rect.width - 8);
  const roomBudget = Math.max(160, rect.height - topUi - bottomUi);
  const slotOpen = world.phase >= 3;
  const bandsNow = stackBands(world.phase);
  const zoomLock = world.phase >= 2;
  const fieldBudget = Math.max(96, roomBudget);
  const fitPhase = zoomLock ? 2 : world.phase;
  const fitAbove = stackBands(fitPhase).above;
  const fullAbove = bandsNow.above + chamberOf(world.phase);
  const fitH = MACHINE + fitAbove + ROOM_SIZE + MACHINE;
  const outerW = ROOM_SIZE + 2 * MACHINE;
  const scale = Math.min(availW / outerW, fieldBudget / fitH);
  const roomScreen = ROOM_SIZE * scale;
  const stackScreen = fitH * scale;
  const slotLead = slotOpen ? bandsNow.slot : 0;
  const camMin = -slotLead;
  const camMax = Math.max(camMin, fullAbove - fitAbove - slotLead);
  if (world.heroFly || world.boomT > 0 || world.cleared) {
    const saw = world.saws.find((s) => s.hero);
    const focus = world.heroFly && saw && !world.kingGone ? saw.y : world.room.t - 26 - 118;
    world.cam = ROOM_SIZE / 2 - fitAbove / 2 - slotLead - focus;
  }
  world.cam = Math.max(camMin, Math.min(camMax, world.cam || 0));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const top = topUi + Math.max(0, (fieldBudget - stackScreen) / 2);
  const viewX = (rect.width - roomScreen) / 2;
  const viewY = top + (MACHINE + fitAbove + slotLead + world.cam) * scale;
  renderer.resize(rect.width, rect.height, dpr);
  renderer.setView(viewX, viewY, scale);
  let slotH = 0;
  let slotW = 0;
  let slotTop = rect.height;
  if (slotOpen && bandsNow.slot > 0) {
    const bandTop = viewY + bandsNow.slotTop * scale;
    const bandH = bandsNow.slot * scale;
    slotH = bandH * 0.86;
    slotW = slotH * (458 / 256);
    const maxW = roomScreen * 0.88;
    if (slotW > maxW) {
      slotW = maxW;
      slotH = slotW * (256 / 458);
    }
    slotTop = bandTop + Math.max(0, bandH - slotH);
  }
  arena.style.setProperty("--field-cx", `${Math.round(rect.width / 2)}px`);
  arena.style.setProperty("--field-cy", `${Math.round(viewY + roomScreen / 2)}px`);
  arena.style.setProperty("--slot-top", `${Math.round(slotTop)}px`);
  arena.style.setProperty("--slot-h", `${Math.round(slotH)}px`);
  arena.style.setProperty("--slot-w", `${Math.round(slotW)}px`);
  world.setSize();
}

function preventGesture(e) {
  e.preventDefault();
}

document.addEventListener("gesturestart", preventGesture, { passive: false });
document.addEventListener("gesturechange", preventGesture, { passive: false });
document.addEventListener("gestureend", preventGesture, { passive: false });
document.addEventListener(
  "touchmove",
  (e) => {
    if (e.touches.length > 1) e.preventDefault();
  },
  { passive: false },
);

const ro = new ResizeObserver(() => layout());
ro.observe(arena);
layout();

let last = performance.now();
let acc = 0;
const STEP = 1 / 60;

function frameLoop(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  if (!world.paused) {
    if (world.slowMo > 0) world.slowMo -= dt;
    const scale = world.slowMo > 0 ? 0.42 : 1;
    acc += dt * scale;
    let steps = 0;
    while (acc >= STEP && steps < 5) {
      world.update(STEP);
      acc -= STEP;
      steps++;
    }
    if (world.heroFly || world.boomT > 0 || world.cleared) layout();
    if (steps === 5) acc = 0;
  }
  renderer.draw(world);
  ui.sync();
  requestAnimationFrame(frameLoop);
}
requestAnimationFrame(frameLoop);

setInterval(persist, 4000);
window.addEventListener("beforeunload", persist);

loadAssets();
audio.loadDefaults();

function createBus() {
  const map = new Map();
  return {
    on(type, fn) {
      const list = map.get(type) || [];
      list.push(fn);
      map.set(type, list);
    },
    emit(type, payload) {
      const list = map.get(type);
      if (!list) return;
      for (const fn of list) fn(payload);
    },
  };
}
