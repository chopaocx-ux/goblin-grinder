import { assets } from "./assets.js";
import { GOBLINS } from "./content.js";
import { ROOM_SIZE } from "./world.js";

/** 南向き静止画の不透明部分がキャンバス幅に占める割合。当たり円の直径に体の幅を合わせる。 */
const BODY = {
  grunt: 31 / 92,
  runner: 24 / 80,
  brute: 40 / 104,
  boss: 33 / 112,
  coin: 31 / 92,
};

let floorPattern = null;
let floorSrc = null;

export function createRenderer(canvas, stainCanvas) {
  const ctx = canvas.getContext("2d");
  const stain = stainCanvas.getContext("2d");
  let dpr = 1;
  let cssW = 1;
  let cssH = 1;
  let viewX = 0;
  let viewY = 0;
  let viewS = 1;
  let floorPattern = null;
  let floorSrc = null;

  function resize(w, h, nextDpr) {
    cssW = w;
    cssH = h;
    dpr = nextDpr;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const stainPx = Math.max(1, Math.round(ROOM_SIZE * dpr));
    if (stainCanvas.width !== stainPx || stainCanvas.height !== stainPx) {
      const keep = stainCanvas.width ? document.createElement("canvas") : null;
      if (keep) {
        keep.width = stainCanvas.width;
        keep.height = stainCanvas.height;
        keep.getContext("2d").drawImage(stainCanvas, 0, 0);
      }
      stainCanvas.width = stainPx;
      stainCanvas.height = stainPx;
      stain.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (keep) stain.drawImage(keep, 0, 0, stainPx, stainPx);
    } else {
      stain.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    stain.imageSmoothingEnabled = false;
    floorPattern = null;
  }

  function setView(x, y, scale) {
    viewX = x;
    viewY = y;
    viewS = scale > 0 ? scale : 1;
  }

  function pattern() {
    if (!assets.floor) return null;
    if (floorSrc !== assets.floor) {
      floorSrc = assets.floor;
      floorPattern = ctx.createPattern(assets.floor, "repeat");
    }
    return floorPattern;
  }

  function draw(world) {
    const { room } = world;
    if (cssW < 2 || cssH < 2) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cssW, cssH);

    const mag = world.settings.shake ? world.shake * world.shake * 7 : 0;
    if (mag > 0.2) {
      ctx.translate(Math.sin(world.time * 47) * mag, Math.cos(world.time * 41) * mag);
    }

    const roomScreen = viewS * (room.r - room.l);
    paintMargin(ctx, cssW, cssH, viewX + roomScreen / 2, viewY + roomScreen / 2);
    ctx.translate(viewX, viewY);
    ctx.scale(viewS, viewS);
    paintFloor(ctx, room);
    consumeStains(world);
    ctx.save();
    ctx.beginPath();
    ctx.rect(room.l, room.t, room.r - room.l, room.b - room.t);
    ctx.clip();
    ctx.drawImage(
      stainCanvas,
      0,
      0,
      stainCanvas.width,
      stainCanvas.height,
      room.l,
      room.t,
      room.r - room.l,
      room.b - room.t,
    );
    for (const p of world.particles) if (p.kind === "dust") drawParticle(ctx, p);
    for (const g of world.goblins) drawGoblin(ctx, g);
    for (const saw of world.saws) drawSaw(ctx, saw, world);
    for (const p of world.particles) if (p.kind !== "dust" && p.kind !== "ember") drawParticle(ctx, p);
    ctx.restore();
    paintWall(ctx, room, world);
    ctx.save();
    ctx.beginPath();
    ctx.rect(room.l, room.t, room.r - room.l, room.b - room.t);
    ctx.clip();
    for (const p of world.particles) if (p.kind === "ember") drawEmber(ctx, p);
    ctx.restore();
    for (const f of world.floaters) drawFloater(ctx, f);
  }

  function consumeStains(world) {
    if (!world.stains.length) return;
    for (const s of world.stains) {
      if (s.fade) {
        stain.save();
        stain.globalCompositeOperation = "destination-out";
        stain.fillStyle = "rgba(0,0,0,0.045)";
        stain.fillRect(0, 0, world.w, world.h);
        stain.restore();
        continue;
      }
      stamp(s);
    }
    world.stains.length = 0;
  }

  function stamp(s) {
    stain.save();
    stain.translate(s.x, s.y);
    stain.rotate(s.rot || 0);
    const img = assets.blood[s.kind % Math.max(1, assets.blood.length)] || null;
    if (img && assets.blood.length) {
      stain.globalAlpha = 0.58;
      stain.drawImage(img, -s.size / 2, -s.size / 2, s.size, s.size * (img.height / img.width));
    } else {
      stain.fillStyle = "rgba(110, 12, 18, 0.55)";
      stain.beginPath();
      stain.ellipse(0, 0, s.size * 0.55, s.size * 0.36, 0, 0, Math.PI * 2);
      stain.fill();
      stain.fillStyle = "rgba(180, 24, 32, 0.45)";
      stain.beginPath();
      stain.arc(s.size * 0.15, -s.size * 0.05, s.size * 0.16, 0, Math.PI * 2);
      stain.fill();
    }
    stain.restore();
  }

  return { resize, setView, draw };
}

function paintMargin(ctx, w, h, cx, cy) {
  ctx.fillStyle = "#14100e";
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(w, h) * 0.7);
  g.addColorStop(0, "#221c18");
  g.addColorStop(1, "#0c0908");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function paintFloor(ctx, room) {
  const x = room.l;
  const y = room.t;
  const w = room.r - room.l;
  const h = room.b - room.t;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (assets.floor) {
    if (floorSrc !== assets.floor) {
      floorSrc = assets.floor;
      floorPattern = ctx.createPattern(assets.floor, "repeat");
    }
    if (floorPattern) {
      ctx.fillStyle = floorPattern;
      ctx.fillRect(x, y, w, h);
      const vg = ctx.createRadialGradient(x + w / 2, y + h / 2, w * 0.15, x + w / 2, y + h / 2, w * 0.72);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, "rgba(0,0,0,0.45)");
      ctx.fillStyle = vg;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
      return;
    }
  }
  ctx.fillStyle = "#3a332c";
  ctx.fillRect(x, y, w, h);
  const tile = 28;
  for (let ty = y; ty < room.b; ty += tile) {
    for (let tx = x; tx < room.r; tx += tile) {
      const n = hash(tx, ty);
      const shade = 48 + (n % 18);
      ctx.fillStyle = `rgb(${shade + 8},${shade},${shade - 6})`;
      ctx.fillRect(tx + 1, ty + 1, tile - 2, tile - 2);
      if (n % 7 === 0) {
        ctx.strokeStyle = "rgba(20,14,12,0.45)";
        ctx.beginPath();
        ctx.moveTo(tx + 6, ty + 10);
        ctx.lineTo(tx + tile - 8, ty + 16);
        ctx.stroke();
      }
    }
  }
  const vg = ctx.createRadialGradient(x + w / 2, y + h / 2, w * 0.2, x + w / 2, y + h / 2, w * 0.72);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.38)");
  ctx.fillStyle = vg;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function paintWall(ctx, room, world) {
  const x = room.l;
  const y = room.t;
  const w = room.r - room.l;
  const h = room.b - room.t;
  ctx.strokeStyle = "#2a211c";
  ctx.lineWidth = 10;
  ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
  ctx.strokeStyle = world.burstT > 0 ? "#e6b34d" : "#6b5344";
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  ctx.strokeStyle = "rgba(255, 220, 180, 0.16)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
  ctx.fillStyle = "#1a1411";
  const bolts = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ];
  for (const [bx, by] of bolts) {
    ctx.fillRect(bx - 4, by - 4, 8, 8);
    ctx.fillStyle = "#8a7048";
    ctx.fillRect(bx - 2, by - 2, 4, 4);
    ctx.fillStyle = "#1a1411";
  }
}

function drawGoblin(ctx, g) {
  const def = GOBLINS[g.type] || GOBLINS.grunt;
  const ease = emergeEase(g);
  const emerging = ease < 1;
  ctx.save();
  ctx.translate(g.x, g.y);
  if (emerging) {
    ctx.globalAlpha = 0.32 * (1 - ease);
    ctx.fillStyle = "#16110e";
    ctx.beginPath();
    ctx.ellipse(0, g.radius * 0.55, g.radius * (0.5 + (1 - ease) * 0.55), g.radius * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.22 + ease * 0.78;
    ctx.translate(0, (1 - ease) * 4);
    ctx.scale(0.86 + ease * 0.14, 0.86 + ease * 0.14);
  }
  if (g.type === "coin" && g.alive) {
    const pulse = 0.55 + Math.sin(g.anim * 9) * 0.45;
    ctx.save();
    ctx.globalAlpha = 0.55 * pulse * (emerging ? ease : 1);
    ctx.strokeStyle = "#ffe08a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 2, g.radius * 1.15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, g.radius * 0.72, g.radius * 0.8, g.radius * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!g.alive) {
    const k = Math.max(0, g.deathT / (g.boss ? 0.45 : 0.28));
    ctx.globalAlpha = k;
    ctx.rotate((1 - k) * 0.8);
    ctx.scale(1 + (1 - k) * 0.7, Math.max(0.15, k));
  } else if (g.flash > 0) {
    const s = g.flash / 0.09;
    ctx.scale(1 + s * 0.22, 1 - s * 0.16);
  }
  const bob = g.alive ? Math.sin(g.anim * (g.type === "runner" ? 14 : 8)) * 1.4 : 0;
  ctx.translate(0, bob);

  const pack = assets.frames[def.sprite] || assets.frames.grunt;
    const frames = pack && (pack[g.facing] || pack.south);
    if (frames && frames.length) {
      const frame = frames[Math.floor(g.anim * 8) % frames.length];
      const dw = (g.radius * 2.15) / (BODY[g.type] || 0.4);
      const dh = dw * (frame.height / frame.width);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(frame, -dw / 2, -dh * 0.58, dw, dh);
  } else {
    drawFallbackGoblin(ctx, g, def);
  }

  if (g.type === "coin") {
    ctx.fillStyle = "#ffe08a";
    ctx.beginPath();
    ctx.arc(0, -g.radius * 0.95, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#8a5a18";
    ctx.font = "700 8px DotGothic16, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("G", 0, -g.radius * 0.95 + 3);
  }
  if (g.alive && g.flash > 0) {
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = g.type === "coin"
      ? `rgba(255, 210, 80, ${Math.min(0.85, g.flash * 7)})`
      : `rgba(255,230,230,${Math.min(0.8, g.flash * 7)})`;
    ctx.beginPath();
    ctx.arc(0, 0, g.radius * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (g.alive && g.boss) {
    const ratio = Math.max(0, g.hp / g.maxHp);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(g.x - 28, g.y - g.radius - 16, 56, 5);
    ctx.fillStyle = "#d4282e";
    ctx.fillRect(g.x - 28, g.y - g.radius - 16, 56 * ratio, 5);
  } else if (g.alive && g.hp < g.maxHp * 0.999) {
    const ratio = Math.max(0, g.hp / g.maxHp);
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(g.x - 12, g.y - g.radius - 10, 24, 3);
    ctx.fillStyle = g.type === "coin" ? "#ffe08a" : g.type === "brute" ? "#e6b34d" : "#d4282e";
    ctx.fillRect(g.x - 12, g.y - g.radius - 10, 24 * ratio, 3);
  }
}

function drawFallbackGoblin(ctx, g, def) {
  const r = g.radius;
  ctx.fillStyle = def.tint;
  ctx.beginPath();
  ctx.ellipse(0, 6, r * 0.62, r * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -2, r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a120c";
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, -r * 0.35);
  ctx.lineTo(-r * 0.95, -r * 0.85);
  ctx.lineTo(-r * 0.2, -r * 0.45);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(r * 0.55, -r * 0.35);
  ctx.lineTo(r * 0.95, -r * 0.85);
  ctx.lineTo(r * 0.2, -r * 0.45);
  ctx.fill();
  ctx.fillStyle = g.flash > 0 ? "#fff" : "#f2e34a";
  ctx.fillRect(-r * 0.28, -r * 0.18, 4, 4);
  ctx.fillRect(r * 0.1, -r * 0.18, 4, 4);
  ctx.fillStyle = "#6a4228";
  const knife = g.facing === "west" ? -1 : 1;
  ctx.fillRect(knife * r * 0.4, 2, knife * 10, 3);
}

function drawSaw(ctx, saw, world) {
  ctx.save();
  ctx.translate(saw.x, saw.y);
  if (saw.trail.length > 1) {
    ctx.strokeStyle = "rgba(255, 214, 120, 0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    const a = saw.trail[0];
    ctx.moveTo(a.x - saw.x, a.y - saw.y);
    for (const p of saw.trail) ctx.lineTo(p.x - saw.x, p.y - saw.y);
    ctx.lineTo(0, 0);
    ctx.stroke();
  }
  const pop = saw.born > 0 ? 0.4 + (1 - saw.born / 0.28) * 0.6 : 1;
  ctx.scale(pop, pop);
  ctx.rotate(saw.spin);
  if (world.burstT > 0) {
    ctx.globalAlpha = 0.35;
    ctx.rotate(-0.35);
    paintBlade(ctx, saw.radius, true);
    ctx.rotate(0.35);
    ctx.globalAlpha = 1;
  }
  paintBlade(ctx, saw.radius, world.burstT > 0);
  ctx.restore();
}

function paintBlade(ctx, radius, hot) {
  if (assets.saw) {
    const s = radius * 2.55;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(assets.saw, -s / 2, -s / 2, s, s);
    ctx.imageSmoothingEnabled = false;
    return;
  }
  const teeth = 12;
  ctx.fillStyle = hot ? "#f0d48a" : "#c5ccd4";
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.45) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.7) / teeth) * Math.PI * 2;
    ctx.lineTo(Math.cos(a0) * radius * 0.78, Math.sin(a0) * radius * 0.78);
    ctx.lineTo(Math.cos(a1) * radius, Math.sin(a1) * radius);
    ctx.lineTo(Math.cos(a2) * radius * 0.78, Math.sin(a2) * radius * 0.78);
  }
  ctx.closePath();
  ctx.fill();
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, radius * 0.75);
  grad.addColorStop(0, hot ? "#fff6d0" : "#f4f7fb");
  grad.addColorStop(0.55, hot ? "#d7a441" : "#9aa3ad");
  grad.addColorStop(1, "#5c656e");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.48, 0.4, 2.2);
  ctx.stroke();
  ctx.fillStyle = "#1a120e";
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.16, 0, Math.PI * 2);
  ctx.fill();
}

function emergeEase(g) {
  if (!g.alive || !(g.spawn > 0)) return 1;
  const t = 1 - g.spawn / (g.spawnMax || 0.36);
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

function drawEmber(ctx, p) {
  const a = Math.max(0, p.life / p.max);
  const len = 7 + p.size * 4;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx));
  ctx.globalAlpha = a;
  ctx.fillStyle = p.color;
  ctx.fillRect(-len, -1.2, len, 2.4);
  ctx.fillStyle = "#fff6d0";
  ctx.fillRect(-2.4, -1.2, 2.6, 2.4);
  ctx.restore();
}

function drawParticle(ctx, p) {
  const a = Math.max(0, p.life / p.max);
  ctx.fillStyle = p.color;
  if (p.kind === "dust") {
    ctx.globalAlpha = a * 0.42;
    const s = Math.max(1, Math.round(p.size));
    ctx.fillRect(Math.round(p.x), Math.round(p.y), s, s);
  } else if (p.kind === "spark") {
    ctx.globalAlpha = a;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  } else {
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloater(ctx, f) {
  const a = Math.max(0, f.life / f.max);
  ctx.globalAlpha = a;
  ctx.fillStyle = f.color;
  ctx.font = `700 ${Math.round(13 * f.scale)}px DotGothic16, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(f.text, f.x, f.y);
  ctx.globalAlpha = 1;
}

function hash(x, y) {
  const n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  return (n ^ (n >>> 13)) >>> 0;
}
