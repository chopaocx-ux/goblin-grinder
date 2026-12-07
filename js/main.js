import { createAudio } from "./audio.js";
import { loadAssets } from "./assets.js";
import { clearSave, loadSave, writeSave } from "./save.js";
import { createRenderer } from "./render.js";
import { createUi } from "./ui.js";
import { applySave, createWorld, ROOM_SIZE, snapshot } from "./world.js";

const frame = document.querySelector("#frame");
const arena = document.querySelector("#arena");
const view = document.querySelector("#view");
const stain = document.querySelector("#stain");

const bus = createBus();
const world = createWorld(bus);
const audio = createAudio();
const renderer = createRenderer(view, stain);

const saved = loadSave();
if (saved) applySave(world, saved);
audio.setVolume(world.settings.volume);
audio.setMuted(world.settings.muted);

const ui = createUi(world, audio);

bus.on("hit", (e) => audio.play("hit", e.boss ? 0.82 : 0.96 + Math.random() * 0.1));
bus.on("kill", (e) => {
  audio.play(e.boss ? "bossDead" : "death", 0.94 + Math.random() * 0.12);
  if (e.coin) audio.play("combo", 0.86);
  else if (!e.boss && e.combo >= 5 && (e.combo % 5 === 0 || e.combo === 5)) audio.play("combo");
});
bus.on("chain", () => audio.play("combo", 1.08));
bus.on("haul", () => {
  audio.play("combo", 0.82);
  audio.play("wave", 1.08);
});
bus.on("upgrade", () => audio.play("upgrade"));
bus.on("burst", () => audio.play("burst"));
bus.on("boss", () => audio.play("boss"));
bus.on("wave", () => audio.play("wave"));
bus.on("deny", () => audio.play("deny"));
bus.on("wall", () => audio.play("wall", 0.94 + Math.random() * 0.1));
bus.on("clash", () => audio.play("clash", 0.92 + Math.random() * 0.12));

let saveEnabled = true;

function persist() {
  if (!saveEnabled || !world.started) return;
  writeSave(snapshot(world));
}

document.querySelector("#reset-yes").addEventListener("click", () => {
  saveEnabled = false;
  clearSave();
  location.reload();
});

arena.addEventListener("pointerdown", () => {
  audio.unlock();
  world.tryBurst();
});
arena.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("pointerdown", () => audio.unlock(), { once: true });

window.addEventListener("keydown", (e) => {
  if (e.code === "Escape") {
    ui.setPaused(!world.paused);
    return;
  }
  if (e.code !== "Space" && e.code !== "Enter") return;
  const tag = document.activeElement?.tagName;
  if (tag === "BUTTON" || tag === "INPUT") return;
  if (e.code === "Enter") return;
  e.preventDefault();
  audio.unlock();
  world.tryBurst();
});

function layout() {
  const rect = arena.getBoundingClientRect();
  const burst = document.querySelector("#burst").getBoundingClientRect();
  const exp = document.querySelector("#exp").getBoundingClientRect();
  const stats = document.querySelector("#stats").getBoundingClientRect();
  const wave = document.querySelector("#wave").getBoundingClientRect();
  let topUi = 18;
  let bottomUi = 16;
  if (exp.bottom > rect.top && exp.top < rect.bottom) topUi = Math.max(topUi, exp.bottom - rect.top + 6);
  if (stats.bottom > rect.top && stats.right > rect.left && stats.left < rect.right) {
    topUi = Math.max(topUi, stats.bottom - rect.top + 8);
  }
  if (wave.bottom > rect.top && wave.top < rect.bottom && wave.left < rect.right) {
    topUi = Math.max(topUi, wave.bottom - rect.top + 4);
  }
  if (burst.top < rect.bottom && burst.bottom > rect.top && burst.left < rect.right) {
    bottomUi = Math.max(bottomUi, rect.bottom - burst.top + 8);
  }
  const side = Math.min(rect.width - 16, rect.height - topUi - bottomUi);
  if (side < 64) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  renderer.resize(rect.width, rect.height, dpr);
  renderer.setView((rect.width - side) / 2, topUi + (rect.height - topUi - bottomUi - side) / 2, side / ROOM_SIZE);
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
