import { assets } from "./assets.js";
import { GOBLINS } from "./content.js";
import { FRAME, HOUSING, portAngle, SIDES } from "./machines.js";
import { ROOM_SIZE } from "./world.js";
import { formatGold } from "./format.js";
import { pachinkoPins, stackBands, chamberOf, thronePoint, CHAMBER } from "./works.js";

/** 南向き静止画の不透明部分がキャンバス幅に占める割合。当たり円の直径に体の幅を合わせる。 */
const BODY = {
  grunt: 31 / 92,
  runner: 24 / 80,
  brute: 40 / 104,
  boss: 33 / 112,
  coin: 31 / 92,
  shield: 40 / 104,
  split: 31 / 92,
  bit: 24 / 80,
  jam: 24 / 80,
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
    const above = stackBands(world.phase).above;
    const midY = (room.b - above) / 2;
    paintMargin(ctx, cssW, cssH, viewX + roomScreen / 2, viewY + midY * viewS);
    ctx.translate(viewX, viewY);
    ctx.scale(viewS, viewS);
    paintFloor(ctx, room);
    drawDecals(ctx, world);
    drawChamber(ctx, world);
    if (world.burstT > 0) paintFeverWash(ctx, room, world);
    consumeStains(world);
    ctx.save();
    ctx.beginPath();
    ctx.rect(room.l, room.t, room.r - room.l, room.b - room.t);
    ctx.clip();
    drawSlotMachine(ctx, world);
    ctx.drawImage(
      stainCanvas,
      0,
      0,
      stainCanvas.width,
      stainCanvas.height,
      0,
      0,
      ROOM_SIZE,
      ROOM_SIZE,
    );
    for (const p of world.particles) if (p.kind === "dust") drawParticle(ctx, p);
    for (const g of world.goblins) drawGoblin(ctx, g);
    for (const saw of world.saws) {
      if (saw.launch > 0) continue;
      if (saw.hero && world.kingGone) continue;
      drawSaw(ctx, saw, world);
    }
    for (const p of world.particles) if (p.kind !== "dust" && p.kind !== "ember") drawParticle(ctx, p);
    drawOverSlot(ctx, world);
    ctx.restore();
    paintWall(ctx, room, world);
    drawRubble(ctx, world);
    const feverHue = world.burstT > 0 ? (world.time * 160) % 360 : null;
    for (const side of SIDES) {
      if (side === "north" && world.wallBroke) continue;
      cutMouth(ctx, room, side, portOpen(world, side), feverHue);
    }
    for (const saw of world.saws) if (saw.launch > 0) drawSaw(ctx, saw, world);
    for (const side of SIDES) {
      if (side === "north" && world.wallBroke) continue;
      paintHousing(ctx, room, side, portOpen(world, side), feverHue);
    }
    drawCalls(ctx, world);
    drawSacred(ctx, world);
    drawBoom(ctx, world);
    ctx.save();
    ctx.beginPath();
    ctx.rect(room.l, room.t, room.r - room.l, room.b - room.t);
    ctx.clip();
    for (const p of world.particles) if (p.kind === "ember") drawEmber(ctx, p);
    ctx.restore();
    for (const f of world.floaters) drawFloater(ctx, f);
  }

  function drawDecals(ctx, world) {
    const bands = stackBands(world.phase);
    if (bands.above <= 0) return;
    const room = world.room;
    const span = room.r - room.l;
    const lines = [0];
    if (bands.roulette) lines.push(bands.rouletteTop);
    if (bands.slot) lines.push(bands.slotTop);
    if (bands.pachinko) lines.push(bands.pachinkoTop);
    if (bands.chohan) lines.push(bands.chohanTop);
    if (bands.king) lines.push(bands.kingTop);
    ctx.fillStyle = "rgba(230, 179, 77, 0.5)";
    for (const y of lines) ctx.fillRect(room.l, y - 1, span, 3);
    if (bands.roulette) {
      ctx.fillStyle = "#0e6232";
      ctx.fillRect(room.l + 16, bands.rouletteTop + 28, span - 32, bands.roulette - 44);
    }
    if (bands.pachinko) {
      ctx.fillStyle = "#140e0c";
      ctx.fillRect(room.l + 16, bands.pachinkoTop + 28, span - 32, bands.pachinko - 44);
      const cd = world.works.pinCd || [];
      pachinkoPins(world.phase).forEach((p, i) => {
        const hot = (cd[i] || 0) > 0.28;
        if (ready(PIN)) {
          const s = hot ? 22 : 16;
          if (hot) {
            ctx.fillStyle = "rgba(255, 224, 138, 0.55)";
            ctx.beginPath();
            ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.drawImage(PIN, p.x - s / 2, p.y - s / 2, s, s);
        } else {
          ctx.fillStyle = hot ? "#fff0a0" : "#e6b34d";
          ctx.beginPath();
          ctx.arc(p.x, p.y, hot ? 11 : 7, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }
    if (bands.chohan) {
      ctx.fillStyle = "#3a2414";
      ctx.fillRect(room.l + 16, bands.chohanTop + 28, span - 32, bands.chohan - 44);
    }
    if (bands.king) {
      ctx.fillStyle = "#1a1218";
      ctx.fillRect(room.l + 16, bands.kingTop + 28, span - 32, bands.king - 44);
    }
  }

  function drawChamber(ctx, world) {
    if (chamberOf(world.phase) <= 0) return;
    const room = world.room;
    const span = room.r - room.l;
    const top = room.t - FRAME - CHAMBER;
    const seat = thronePoint(room);
    ctx.fillStyle = "#140c10";
    ctx.fillRect(room.l, top, span, CHAMBER);
    ctx.fillStyle = "#3a1420";
    ctx.fillRect(room.l + span * 0.3, top + 18, span * 0.4, CHAMBER - 28);
    ctx.fillStyle = "#e6b34d";
    ctx.fillRect(room.l + 26, top + 14, 14, CHAMBER - 28);
    ctx.fillRect(room.r - 40, top + 14, 14, CHAMBER - 28);
    if (!ready(KING)) {
      ctx.fillStyle = "#8a6a28";
      ctx.fillRect(seat.x - 48, seat.y - 78, 96, 108);
      ctx.fillStyle = "#6a1020";
      ctx.fillRect(seat.x - 34, seat.y - 28, 68, 36);
      ctx.fillStyle = "#e6b34d";
      ctx.fillRect(seat.x - 54, seat.y - 86, 108, 12);
      ctx.fillRect(seat.x - 8, seat.y - 104, 16, 20);
    }
    drawSeatedKing(ctx, world, seat.x, seat.y);
    if (!ready(KING)) {
      ctx.font = "16px DotGothic16, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#c4a24a";
      ctx.fillText("王室", seat.x, top + 16);
    }
  }

  function drawCalls(ctx, world) {
    const bands = stackBands(world.phase);
    if (bands.above <= 0) return;
    const room = world.room;
    const w = world.works;
    const cx = (room.l + room.r) / 2;
    const plate = (text, y) => {
      ctx.font = "18px DotGothic16, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#e6b34d";
      ctx.fillText(text, room.l + 10, y + 16);
    };
    if (bands.roulette) {
      plate("ルーレット", bands.rouletteTop);
      drawRouletteWheel(ctx, world, bands);
      drawRouletteWord(ctx, world, cx, bands.rouletteTop + bands.roulette * 0.9, bands.roulette);
    }
    if (bands.pachinko) plate("パチンコ", bands.pachinkoTop);
    if (bands.chohan) {
      plate("チンチロ", bands.chohanTop);
      drawChohanWord(ctx, world, cx, bands.chohanTop + bands.chohan * 0.56, bands.chohan);
    }
    if (bands.king) plate("討伐", bands.kingTop);
    for (const c of w.chips) {
      const u = Math.max(0, Math.min(1, c.t));
      const x = c.x + (c.tx - c.x) * u;
      const y = c.y + (c.ty - c.y) * u - Math.sin(u * Math.PI) * 36;
      if (ready(CHIP)) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(u * 5);
        ctx.drawImage(CHIP, -11, -11, 22, 22);
        ctx.restore();
      } else {
        ctx.fillStyle = "#e6b34d";
        ctx.beginPath();
        ctx.ellipse(x, y, 12, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawRouletteWheel(ctx, world, bands) {
    if (!ready(WHEEL)) return;
    const room = world.room;
    const h = bands.roulette;
    const cx = (room.l + room.r) / 2;
    const size = Math.min(h * 0.58, (room.r - room.l) * 0.46);
    const cy = bands.rouletteTop + h * 0.5;
    const wk = world.works;
    const spin = wk.pitShow > 0;
    const u = spin ? 1 - Math.min(1, wk.pitShow / 1.25) : 1;
    const ease = 1 - (1 - u) ** 3;
    const angle = ease * Math.PI * 8;
    ctx.save();
    ctx.translate(cx, cy);
    if (spin && u < 0.84) {
      ctx.save();
      ctx.rotate(angle - 0.28);
      ctx.globalAlpha = 0.35;
      ctx.drawImage(WHEEL, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
    ctx.rotate(angle);
    ctx.drawImage(WHEEL, -size / 2, -size / 2, size, size);
    ctx.restore();
    if (ready(POINTER)) {
      const pw = size * 0.16;
      const ph = pw * (POINTER.naturalHeight / POINTER.naturalWidth);
      const tip = cy - size / 2 + 6;
      ctx.drawImage(POINTER, cx - pw / 2, tip - ph, pw, ph);
    }
  }

  function drawRouletteWord(ctx, world, cx, cy, h) {
    const wk = world.works;
    const spin = wk.pitShow > 0;
    const faces = ["ハズレ", "×2", "×5", "×20"];
    let face = wk.pitText || "−";
    if (spin) {
      const t = 1 - Math.min(1, wk.pitShow / 1.25);
      const steps = Math.floor((1 - (1 - t) ** 3) * 16);
      face = faces[steps % faces.length];
    }
    const miss = face === "ハズレ";
    const win = face === "×20" || face === "×5";
    const word = Math.floor(h * (ready(WHEEL) ? 0.14 : spin ? 0.34 : 0.42));
    ctx.save();
    ctx.translate(cx, cy);
    if (wk.pitFlash > 0) {
      const pop = 1 + Math.min(0.25, wk.pitFlash) * 0.3;
      ctx.scale(pop, pop);
    }
    ctx.font = `700 ${word}px DotGothic16, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = Math.max(6, word * 0.08);
    ctx.strokeStyle = "#06140c";
    ctx.strokeText(face, 0, 0);
    ctx.fillStyle = miss ? "#ff6a6a" : win ? "#ffe08a" : face === "−" ? "#8a9a84" : "#fff6c8";
    ctx.fillText(face, 0, 0);
    ctx.restore();
    if (spin && wk.pot > 0 && !ready(WHEEL)) {
      ctx.font = `700 ${Math.floor(h * 0.16)}px DotGothic16, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffe08a";
      ctx.fillText(formatGold(wk.pot), cx, cy - h * 0.28);
    }
  }

  function drawChohanWord(ctx, world, cx, cy, h) {
    const wk = world.works;
    const spinning = wk.choShow > 0;
    const faces = ["ハズレ", "目", "シゴロ", "ゾロ目", "ピンゾロ"];
    let face = wk.choText || "−";
    if (spinning) {
      const t = 1 - Math.min(1, wk.choShow / 1.45);
      const steps = Math.floor((1 - (1 - t) ** 3) * 18);
      face = faces[steps % faces.length];
    }
    const hot = face === "ピンゾロ" || face === "ゾロ目";
    const word = Math.floor(h * (face.length > 3 ? 0.28 : 0.4));
    ctx.save();
    ctx.translate(cx, cy - h * 0.06);
    if (wk.choFlash > 0 && hot) {
      const pop = 1 + Math.min(0.3, wk.choFlash) * 0.35;
      ctx.scale(pop, pop);
    }
    ctx.font = `700 ${word}px DotGothic16, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = Math.max(6, word * 0.08);
    ctx.strokeStyle = "#1a1008";
    ctx.strokeText(face, 0, 0);
    ctx.fillStyle = face === "ハズレ" ? "#ff6a6a"
      : face === "ピンゾロ" ? "#ffe08a"
      : face === "ゾロ目" ? "#fff6c8"
      : face === "シゴロ" ? "#ffb0a0"
      : face === "−" ? "#8a9a84"
      : "#f4eadc";
    ctx.fillText(face, 0, 0);
    ctx.restore();
    const dice = spinning
      ? [0, 1, 2].map((i) => 1 + Math.floor((world.time * 14 + i * 1.7) % 6))
      : (wk.choDice || [1, 1, 1]);
    const die = Math.floor(h * 0.2);
    dice.forEach((n, i) => {
      const face = spinning ? 1 + Math.floor((world.time * 14 + i * 1.7) % 6) : n;
      const img = DICE[(Math.max(1, face) - 1) % 6];
      const x = cx + (i - 1) * (die + 16);
      const y = cy + h * 0.24;
      ctx.save();
      ctx.translate(x, y);
      if (spinning) {
        ctx.rotate(Math.sin(world.time * 22 + i * 1.4) * 0.7);
        ctx.translate(0, -Math.abs(Math.sin(world.time * 16 + i * 2.1)) * die * 0.32);
      } else if (wk.choFlash > 0) {
        const pop = 1 + Math.min(0.25, wk.choFlash) * 0.2;
        ctx.scale(pop, pop);
      }
      if (ready(img)) {
        ctx.drawImage(img, -die / 2, -die / 2, die, die);
      } else {
        ctx.fillStyle = "#f4eadc";
        ctx.fillRect(-die / 2, -die / 2, die, die);
        ctx.strokeStyle = "#1a1008";
        ctx.lineWidth = 3;
        ctx.strokeRect(-die / 2, -die / 2, die, die);
        ctx.fillStyle = "#1a1008";
        ctx.font = `700 ${Math.floor(die * 0.62)}px DotGothic16, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(face), 0, 1);
      }
      ctx.restore();
    });
    if (spinning && wk.choPot > 0) {
      ctx.font = `700 ${Math.floor(h * 0.14)}px DotGothic16, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffe08a";
      ctx.fillText(formatGold(wk.choPot), cx, cy - h * 0.34);
    }
  }

  function drawStack(ctx, world) {
    return;
    if (world.phase < 3) return;
    const bands = stackBands(world.phase);
    const room = world.room;
    const span = room.r - room.l;
    const cx = (room.l + room.r) / 2;
    const w = world.works;
    const top = -bands.above;
    const l = room.l;
    const pat = pattern();
    const sections = [
      { y: bands.huntTop, h: bands.hunt, tint: w.fallen ? "rgba(70,16,16,0.4)" : "rgba(0,0,0,0.12)" },
    ];
    if (bands.front) sections.push({ y: bands.frontTop, h: bands.front, tint: w.fallen ? "rgba(90,16,16,0.45)" : "rgba(80,24,28,0.28)" });
    if (bands.mill) sections.push({ y: bands.millTop, h: bands.mill, tint: "rgba(48,28,12,0.22)" });
    if (bands.king) sections.push({ y: bands.kingTop, h: bands.king, tint: "rgba(48,8,16,0.4)" });
    for (const s of sections) {
      ctx.fillStyle = pat || "#2a221c";
      ctx.fillRect(l, s.y, span, s.h);
      ctx.fillStyle = s.tint;
      ctx.fillRect(l, s.y, span, s.h);
    }
    const foot = -(bands.gap || 0);
    const wallTop = top - FRAME;
    ctx.fillStyle = "#4e463e";
    ctx.fillRect(l - FRAME, wallTop, FRAME, foot - wallTop);
    ctx.fillRect(room.r, wallTop, FRAME, foot - wallTop);
    ctx.fillRect(l - FRAME, wallTop, span + FRAME * 2, FRAME);
    ctx.fillStyle = "#6e6458";
    ctx.fillRect(l - FRAME, wallTop, span + FRAME * 2, 3);
    ctx.fillRect(l - FRAME, top, 3, foot - top);
    ctx.fillRect(room.r + FRAME - 3, top, 3, foot - top);
    ctx.fillStyle = "#a48462";
    ctx.fillRect(l - 3, top - 3, span + 6, 3);
    drawPit(ctx, world, bands);

    if (bands.front) {
      const y = bands.frontTop;
      ctx.fillStyle = w.fallen ? "#3a1414" : "#2a1814";
      ctx.fillRect(room.l, y, span, bands.front);
      ctx.fillStyle = "#1a100c";
      ctx.fillRect(room.l + 36, y + bands.front - 18, span - 72, 8);
      ctx.fillStyle = w.fallen ? "#6a1818" : "#d4282e";
      const threat = w.fallen ? 1 : Math.max(0, Math.min(1, w.threat));
      ctx.fillRect(room.l + 36, y + bands.front - 18, (span - 72) * threat, 8);
      ctx.fillStyle = "#ffb0a8";
      ctx.font = "16px DotGothic16, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(w.fallen ? "崩壊" : "戦線", cx, y + 22);
    }

    if (bands.mill) {
      const y = bands.millTop;
      ctx.fillStyle = "#201610";
      ctx.fillRect(room.l, y, span, bands.mill);
      ctx.fillStyle = w.burn ? "#ff8a1a" : "#6a4030";
      ctx.fillRect(room.l, y + bands.mill - 4, span, 4);
      const names = ["解体", "炉", "加工", "組立", "分岐"];
      const gap = 8;
      const boxW = (span - 48 - gap * 4) / 5;
      ctx.font = "14px DotGothic16, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < names.length; i++) {
        const x = room.l + 24 + i * (boxW + gap);
        const stage = i + 1;
        const on = w.stage === stage;
        const lock = w.stage < stage;
        ctx.fillStyle = lock ? "#140e0c" : on ? "#3a2814" : "#2a1c14";
        ctx.fillRect(x, y + 28, boxW, 36);
        ctx.strokeStyle = stage === 2 && w.burn ? "#ff8a1a" : on ? "#e6b34d" : "#5a4030";
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y + 28, boxW, 36);
        ctx.fillStyle = lock ? "#6a5048" : "#f4eadc";
        ctx.fillText(names[i], x + boxW / 2, y + 46);
      }
      ctx.fillStyle = "#f4eadc";
      ctx.font = "13px DotGothic16, sans-serif";
      ctx.fillText(`死体${w.body} 骨${w.bone} 皮${w.hide} 鋼${w.ingot} 材${w.mid} 規格${w.goods}`, cx, y + 82);
    }

    if (bands.king) {
      const y = bands.kingTop;
      ctx.fillStyle = "#140c10";
      ctx.fillRect(room.l, y, span, bands.king);
      const glow = world.kingSlain ? 0.12 : world.burstT > 0 ? 0.9 : 0.28;
      ctx.fillStyle = world.kingSlain
        ? `rgba(80, 70, 60, ${glow})`
        : world.feverMode === "super" && world.burstT > 0
          ? `rgba(255, 214, 90, ${glow})`
          : `rgba(168, 36, 48, ${glow})`;
      ctx.beginPath();
      ctx.arc(cx, y + 62, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = world.kingSlain ? "#6a5840" : "#c4a24a";
      ctx.fillRect(cx - 18, y + 28, 36, 7);
      ctx.fillRect(cx - 6, y + 18, 12, 12);
      ctx.fillStyle = "#f4eadc";
      ctx.font = "16px DotGothic16, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(world.kingSlain ? "討伐" : "キング", cx, y + 108);
      if (w.king && w.pushing) {
        const t = Math.max(0, Math.min(1, w.line / Math.max(1, w.depth)));
        ctx.fillStyle = "#1a100c";
        ctx.fillRect(room.l + 40, y + bands.king - 16, span - 80, 8);
        ctx.fillStyle = "#d4282e";
        ctx.fillRect(room.l + 40, y + bands.king - 16, (span - 80) * t, 8);
      }
    }

    for (const c of w.chips) {
      const u = Math.max(0, Math.min(1, c.t));
      const x = c.x + (c.tx - c.x) * u;
      const y = c.y + (c.ty - c.y) * u - Math.sin(u * Math.PI) * 36;
      ctx.fillStyle = "#e6b34d";
      ctx.beginPath();
      ctx.ellipse(x, y, 12, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff0b0";
      ctx.fillRect(x - 2, y - 1, 4, 2);
    }
  }

  function drawPit(ctx, world, bands) {
    const w = world.works;
    const room = world.room;
    const span = room.r - room.l;
    const cx = (room.l + room.r) / 2;
    const y0 = bands.huntTop;
    const h = bands.hunt;
    const x = room.l + 16;
    const tw = span - 32;
    const ty = y0 + 8;
    const th = h - 16;
    const spin = w.pitShow > 0;
    const flash = w.pitFlash > 0 && !!w.pitText;
    const fever = world.burstT > 0;
    ctx.fillStyle = w.fallen ? "#4a1418" : fever ? "#12783c" : "#0e6232";
    ctx.fillRect(x, ty, tw, th);
    ctx.strokeStyle = w.fallen ? "#8a2428" : flash && w.pitMult >= 20 ? "#fff0a0" : "#e6b34d";
    ctx.lineWidth = flash || fever ? 7 : 4;
    ctx.strokeRect(x, ty, tw, th);
    ctx.strokeStyle = "#6a4018";
    ctx.lineWidth = 10;
    ctx.strokeRect(x - 8, ty - 8, tw + 16, th + 16);

    const faces = ["ハズレ", "×2", "×5", "×20"];
    let face = w.pitText || "−";
    if (spin) {
      const t = 1 - Math.min(1, w.pitShow / 1.25);
      const steps = Math.floor((1 - (1 - t) ** 3) * 16);
      face = faces[steps % faces.length];
    }
    const win = face === "×20" || face === "×5";
    const miss = face === "ハズレ";
    const word = Math.floor(th * (spin ? 0.5 : 0.62));
    ctx.save();
    ctx.translate(cx, ty + th * (spin ? 0.62 : 0.56));
    if (flash) {
      const pop = 1 + Math.min(0.25, w.pitFlash) * 0.35;
      ctx.scale(pop, pop);
    }
    ctx.font = `700 ${word}px DotGothic16, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = Math.max(6, word * 0.08);
    ctx.strokeStyle = "#06140c";
    ctx.strokeText(face, 0, 0);
    ctx.fillStyle = miss ? "#ff6a6a" : win ? "#ffe08a" : face === "−" ? "#8a9a84" : "#fff6c8";
    ctx.fillText(face, 0, 0);
    ctx.restore();
    if (spin && w.pot > 0) {
      ctx.font = `700 ${Math.floor(th * 0.2)}px DotGothic16, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffe08a";
      ctx.fillText(formatGold(w.pot), cx, ty + th * 0.18);
    }
  }

  function paintDenMouth(ctx, world) {
    if (world.phase < 3) return;
    const room = world.room;
    const w = world.works;
    const held = w.held && !w.fallen;
    const cx = (room.l + room.r) / 2;
    ctx.save();
    ctx.translate(cx, room.t);
    ctx.fillStyle = "#070605";
    ctx.fillRect(-36, -4, 72, 48);
    ctx.fillStyle = held ? "#e6b34d" : w.fallen ? "#8a2424" : "#3a3028";
    ctx.fillRect(-32, 0, 7, 40);
    ctx.fillRect(25, 0, 7, 40);
    ctx.fillRect(-32, 0, 64, 6);
    if (held) {
      ctx.fillStyle = "rgba(255, 196, 90, 0.38)";
      ctx.fillRect(-22, 8, 44, 26);
    }
    if (w.fallen) {
      ctx.strokeStyle = "#ff5a62";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-16, 12);
      ctx.lineTo(16, 34);
      ctx.moveTo(16, 12);
      ctx.lineTo(-16, 34);
      ctx.stroke();
    }
    if (world.phase >= 4 && (held || w.fallen)) {
      ctx.fillStyle = "#1a100c";
      ctx.fillRect(-22, 36, 44, 4);
      ctx.fillStyle = w.fallen ? "#6a1818" : "#d4282e";
      ctx.fillRect(-22, 36, 44 * Math.max(0, Math.min(1, w.threat)), 4);
    }
    ctx.restore();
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

  return { resize, setView, draw, getScale };

  function getScale() {
    return viewS;
  }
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

function portOpen(world, side) {
  const t = world.ports?.[side] || 0;
  if (t <= 0) return 0;
  return Math.min(1, t > 0.18 ? 1 : t / 0.18);
}

function withPort(ctx, room, side, draw) {
  const geom = geomPort(room, side);
  ctx.save();
  ctx.translate(geom.x, geom.y);
  ctx.rotate(portAngle(side, room));
  draw();
  ctx.restore();
}

function geomPort(room, side) {
  const cx = (room.l + room.r) / 2;
  const h = room.b - room.t;
  const cy = room.b - Math.min(280, h / 2);
  if (side === "north") return { x: cx, y: room.t };
  if (side === "east") return { x: room.r, y: cy };
  if (side === "west") return { x: room.l, y: cy };
  return { x: cx, y: room.b };
}

function mouthWidth(open) {
  return 16 + open * 22;
}

function cutMouth(ctx, room, side, open, hue) {
  const mouth = mouthWidth(open);
  withPort(ctx, room, side, () => {
    ctx.fillStyle = "#070605";
    ctx.fillRect(-mouth / 2, 0, mouth, FRAME + 4);
    if (open > 0) {
      ctx.fillStyle = hue == null
        ? `rgba(255, 214, 120, ${0.45 * open})`
        : `hsla(${hue}, 100%, 64%, ${0.35 + 0.55 * open})`;
      ctx.fillRect(-mouth / 2 + 2, 1, mouth - 4, 10);
    }
  });
}

function paintHousing(ctx, room, side, open, hue) {
  const mouth = mouthWidth(open);
  const hw = 40;
  const cheek = hw - mouth / 2;
  const depth = HOUSING;
  withPort(ctx, room, side, () => {
    ctx.fillStyle = "#1c1612";
    ctx.fillRect(-hw - 3, 0, cheek + 3, depth + 3);
    ctx.fillRect(mouth / 2, 0, cheek + 3, depth + 3);
    ctx.fillRect(-mouth / 2, depth - 4, mouth, 7);
    ctx.fillStyle = "#5c534a";
    ctx.fillRect(-hw, 0, cheek, depth);
    ctx.fillRect(mouth / 2, 0, cheek, depth);
    ctx.fillStyle = "#8a7b68";
    ctx.fillRect(-hw, 0, cheek, 3);
    ctx.fillRect(mouth / 2, 0, cheek, 3);
    ctx.fillStyle = "#2a241e";
    ctx.fillRect(-hw, depth - 5, hw * 2, 5);
    ctx.strokeStyle = hue == null ? "#e6b34d" : `hsl(${hue} 100% 62%)`;
    ctx.lineWidth = 2;
    ctx.strokeRect(-hw + 0.5, 0.5, cheek - 1, depth - 1);
    ctx.strokeRect(mouth / 2 + 0.5, 0.5, cheek - 1, depth - 1);
    ctx.fillStyle = hue == null ? "#e6b34d" : `hsl(${(hue + 48) % 360} 100% 66%)`;
    ctx.fillRect(-hw + 5, 6, 3, 3);
    ctx.fillRect(hw - 8, 6, 3, 3);
    ctx.fillRect(-hw + 5, depth - 12, 3, 3);
    ctx.fillRect(hw - 8, depth - 12, 3, 3);
  });
}

function fillSpan(ctx, x, y, w, h, broke, room) {
  if (!broke) {
    ctx.fillRect(x, y, w, h);
    return;
  }
  const gapL = (room.l + room.r) / 2 - 110;
  const gapR = gapL + 220;
  const a = x;
  const b = x + w;
  if (a < gapL) ctx.fillRect(a, y, Math.min(b, gapL) - a, h);
  if (b > gapR) ctx.fillRect(Math.max(a, gapR), y, b - Math.max(a, gapR), h);
}

function paintWall(ctx, room, world) {
  const l = room.l;
  const t = room.t;
  const r = room.r;
  const b = room.b;
  const w = r - l;
  const h = b - t;
  const broke = world.wallBroke;
  const hot = world.burstT > 0;
  ctx.fillStyle = "#100c0a";
  fillSpan(ctx, l - FRAME - 6, t - FRAME - 6, w + (FRAME + 6) * 2, FRAME + 6, broke, room);
  ctx.fillRect(l - FRAME - 6, b, w + (FRAME + 6) * 2, FRAME + 6);
  ctx.fillRect(l - FRAME - 6, t, FRAME + 6, h);
  ctx.fillRect(r, t, FRAME + 6, h);
  ctx.fillStyle = "#4e463e";
  fillSpan(ctx, l - FRAME, t - FRAME, w + FRAME * 2, FRAME, broke, room);
  ctx.fillRect(l - FRAME, b, w + FRAME * 2, FRAME);
  ctx.fillRect(l - FRAME, t, FRAME, h);
  ctx.fillRect(r, t, FRAME, h);
  ctx.fillStyle = "#6e6458";
  fillSpan(ctx, l - FRAME, t - FRAME, w + FRAME * 2, 3, broke, room);
  ctx.fillRect(l - FRAME, b + FRAME - 3, w + FRAME * 2, 3);
  ctx.fillRect(l - FRAME, t, 3, h);
  ctx.fillRect(r + FRAME - 3, t, 3, h);
  ctx.fillStyle = "#241c16";
  fillSpan(ctx, l - FRAME + 7, t - FRAME + 8, w + (FRAME - 7) * 2, 2, broke, room);
  ctx.fillRect(l - FRAME + 7, b + 8, w + (FRAME - 7) * 2, 2);
  ctx.fillRect(l - FRAME + 8, t, 2, h);
  ctx.fillRect(r + 8, t, 2, h);
  ctx.fillStyle = hot ? `hsl(${(world.time * 140) % 360} 100% 58%)` : "#a48462";
  fillSpan(ctx, l - 3, t - 3, w + 6, 3, broke, room);
  ctx.fillRect(l - 3, b, w + 6, 3);
  ctx.fillRect(l - 3, t, 3, h);
  ctx.fillRect(r, t, 3, h);
  ctx.fillStyle = "#c9a15a";
  const step = 46;
  const midX = (l + r) / 2;
  const midY = (t + b) / 2;
  for (let x = l + 18; x < r - 18; x += step) {
    if (Math.abs(x - midX) < (world.wallBroke ? 120 : 30)) continue;
    ctx.fillRect(x, t - FRAME + 5, 3, 3);
    ctx.fillRect(x, b + FRAME - 8, 3, 3);
  }
  for (let y = t + 18; y < b - 18; y += step) {
    if (Math.abs(y - midY) < 30) continue;
    ctx.fillRect(l - FRAME + 5, y, 3, 3);
    ctx.fillRect(r + FRAME - 8, y, 3, 3);
  }
  ctx.fillStyle = "#1a1410";
  for (const [bx, by] of [[l, t], [r, t], [l, b], [r, b]]) {
    ctx.fillRect(bx < r ? bx - FRAME : bx + FRAME - 10, by < b ? by - FRAME : by + FRAME - 10, 10, 10);
    ctx.fillStyle = "#e6b34d";
    ctx.fillRect(bx < r ? bx - FRAME + 3 : bx + FRAME - 7, by < b ? by - FRAME + 3 : by + FRAME - 7, 4, 4);
    ctx.fillStyle = "#1a1410";
  }
}

function drawSeatedKing(ctx, world, x, y) {
  ctx.save();
  ctx.translate(x, y);
  if (world.kingGone) {
    ctx.fillStyle = "#140808";
    ctx.beginPath();
    ctx.ellipse(0, 8, 40, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a120c";
    ctx.beginPath();
    ctx.ellipse(4, 6, 18, 8, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  const img = ready(KING) ? KING : assets.frames.boss?.south?.[0] || assets.frames.boss?.north?.[0];
  if (img) {
    const dh = ready(KING) ? CHAMBER - 8 : 92 * (img.height / img.width);
    const dw = ready(KING) ? dh * (img.width / img.height) : 92;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -dw / 2, ready(KING) ? 114 - dh : -dh * 0.45, dw, dh);
  } else {
    ctx.fillStyle = "#2f7a32";
    ctx.beginPath();
    ctx.arc(0, -16, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  if (world.cleared) {
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(255, 246, 210, 0.55)";
    ctx.beginPath();
    ctx.arc(0, -8, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRubble(ctx, world) {
  if (!world.wallBroke || !world.rubble) return;
  ctx.fillStyle = "#4e463e";
  for (const b of world.rubble) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.rot);
    ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    ctx.fillStyle = "#6e6458";
    ctx.fillRect(-b.w / 2, -b.h / 2, b.w, 3);
    ctx.restore();
    ctx.fillStyle = "#4e463e";
  }
}

function drawSacred(ctx, world) {
  const saw = world.saws.find((s) => s.hero);
  if (!saw || !world.heroFly) return;
  ctx.save();
  ctx.translate(saw.x, saw.y);
  if (ready(SACRED)) {
    const frame = Math.floor(world.time * 12) % SACRED_FRAMES;
    const dw = 340;
    const dh = dw * (SACRED_FH / SACRED_FW);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      SACRED,
      (frame % SACRED_COLS) * SACRED_FW,
      Math.floor(frame / SACRED_COLS) * SACRED_FH,
      SACRED_FW,
      SACRED_FH,
      -dw / 2,
      -dh * 0.705,
      dw,
      dh
    );
  } else {
    ctx.rotate(world.time * 2.4);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(255, 246, 210, 0.42)";
    ctx.fillRect(-7, -110, 14, 220);
    ctx.fillRect(-110, -7, 220, 14);
  }
  ctx.restore();
  if (!world.kingGone) drawSaw(ctx, saw, world);
  for (const p of world.particles) {
    if (p.y < world.room.t + 20) drawParticle(ctx, p);
  }
}

function drawBoom(ctx, world) {
  if (!(world.boomT > 0)) return;
  const seat = thronePoint(world.room);
  const age = 1 - world.boomT / Math.max(0.001, world.boomMax);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = `rgba(255, 252, 236, ${Math.max(0, 0.9 - age * 1.35)})`;
  ctx.beginPath();
  ctx.arc(seat.x, seat.y, 18 + age * 70, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const p = Math.min(1, age * 1.15 - i * 0.07);
    if (p <= 0) continue;
    ctx.strokeStyle = i % 2 === 0 ? `rgba(255, 246, 210, ${0.85 * (1 - p)})` : `rgba(255, 90, 40, ${0.75 * (1 - p)})`;
    ctx.lineWidth = Math.max(1, 10 * (1 - p));
    ctx.beginPath();
    ctx.arc(seat.x, seat.y, 16 + p * (160 + i * 36), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  for (const p of world.particles) {
    if (p.y < world.room.t + 24) drawParticle(ctx, p);
  }
}

const SLOT_FRAME = loadUi("assets/ui/slot-frame.png");
const SLOT_SYMS = [
  loadUi("assets/ui/sym-7.png"),
  loadUi("assets/ui/sym-blade.png"),
  loadUi("assets/ui/sym-coin.png"),
  loadUi("assets/ui/sym-gob.png"),
];
const SLOT_GLYPH = ["7", "刃", "貨", "鬼"];
const KING = loadUi("assets/sprites/king.png");
const SACRED = loadUi("assets/vfx/hero-sacred.png");
const SACRED_FW = 366;
const SACRED_FH = 254;
const SACRED_COLS = 5;
const SACRED_FRAMES = 24;
const WHEEL = loadUi("assets/ui/roulette-wheel.png");
const POINTER = loadUi("assets/ui/roulette-pointer.png");
const CHIP = loadUi("assets/ui/chip.png");
const PIN = loadUi("assets/ui/pin.png");
const DICE = [1, 2, 3, 4, 5, 6].map((n) => loadUi(`assets/ui/die-${n}.png`));

function loadUi(url) {
  const img = new Image();
  img.src = url;
  return img;
}

function slotBox(world) {
  const bands = stackBands(world.phase);
  if (!bands.slot) return null;
  const room = world.room;
  const span = room.r - room.l;
  let w = bands.slot * 0.9 * (458 / 256);
  if (w > span * 0.9) w = span * 0.9;
  const h = w * (256 / 458);
  return {
    x: (room.l + room.r) / 2 - w / 2,
    y: bands.slotTop + bands.slot - h,
    w,
    h,
  };
}

function ready(img) {
  return img && img.complete && img.naturalWidth > 0;
}

function drawSlotMachine(ctx, world) {
  const box = slotBox(world);
  if (!box) return;
  const { x, y, w, h } = box;
  if (ready(SLOT_FRAME)) ctx.drawImage(SLOT_FRAME, x, y, w, h);
  else {
    ctx.fillStyle = "#24140e";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#e6b34d";
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  }
  const slot = world.slot;
  const spinning = slot.phase === "spin" || slot.phase === "lock" || slot.phase === "reach";
  const windows = [0.102, 0.4, 0.696];
  windows.forEach((left, i) => {
    const rx = x + w * left;
    const ry = y + h * 0.23;
    const rw = w * 0.2;
    const rh = h * 0.54;
    const img = SLOT_SYMS[slot.face[i]];
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.clip();
    const roll = spinning && i >= slot.lock;
    const bob = roll ? Math.sin(world.time * 46 + i * 1.7) * rh * 0.35 : 0;
    ctx.globalAlpha = roll ? 0.72 : 1;
    if (ready(img)) ctx.drawImage(img, rx, ry + bob, rw, rh);
    else {
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#ffe08a";
      ctx.font = `${Math.floor(rh * 0.62)}px DotGothic16, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(SLOT_GLYPH[slot.face[i]] || "7", rx + rw / 2, ry + rh / 2 + bob);
    }
    ctx.restore();
  });
  if (slot.phase === "reach") {
    ctx.save();
    ctx.globalAlpha = 0.45 + Math.sin(world.time * 28) * 0.35;
    ctx.strokeStyle = "#ffb020";
    ctx.lineWidth = 3;
    ctx.strokeRect(x + w * 0.68, y + h * 0.2, w * 0.24, h * 0.6);
    ctx.restore();
  }
}

function drawOverSlot(ctx, world) {
  if (!(world.bannerT > 0) || !world.banner || world.banner.startsWith("WAVE ")) return;
  const box = slotBox(world);
  if (!box) return;
  const fever = world.banner === "フィーバータイム" || world.banner === "スーパーフィーバー";
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h * 0.5;
  const size = Math.max(16, box.h * (world.banner.length > 7 ? 0.2 : 0.28));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.font = `${Math.floor(size)}px DotGothic16, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  if (fever) {
    const split = size * 0.08;
    ctx.lineWidth = Math.max(4, size * 0.18);
    ctx.strokeStyle = "#14060c";
    ctx.strokeText(world.banner, 0, 0);
    ctx.fillStyle = "#00e5ff";
    ctx.fillText(world.banner, split, 0);
    ctx.fillStyle = "#ff2bd6";
    ctx.fillText(world.banner, -split, 0);
    const palette = ["#ff1744", "#ff9100", "#ffea00", "#76ff03", "#00e5ff", "#2979ff", "#e040fb"];
    const g = ctx.createLinearGradient(-box.w * 0.46, 0, box.w * 0.46, 0);
    const scroll = world.time * 1.6;
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      const idx = Math.floor(((u + scroll) % 1) * palette.length) % palette.length;
      g.addColorStop(u, palette[idx]);
    }
    ctx.fillStyle = g;
    ctx.fillText(world.banner, 0, 0);
  } else {
    ctx.lineWidth = Math.max(3, size * 0.14);
    ctx.strokeStyle = "#3a1014";
    ctx.strokeText(world.banner, 0, 0);
    ctx.fillStyle = "#fff6d0";
    ctx.fillText(world.banner, 0, 0);
  }
  ctx.restore();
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

  if (g.alive && g.shield > 0) {
    ctx.strokeStyle = "#d7e2ef";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 2, g.radius * 1.05, -2.4, 0.6);
    ctx.stroke();
    ctx.strokeStyle = "#8aa4c4";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 2, g.radius * 0.92, -2.2, 0.4);
    ctx.stroke();
  }
  if (g.alive && g.type === "split") {
    ctx.strokeStyle = "#ffd0dc";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-g.radius * 0.2, -g.radius * 0.55);
    ctx.lineTo(g.radius * 0.15, g.radius * 0.45);
    ctx.stroke();
  }
  if (g.alive && g.type === "jam") {
    ctx.strokeStyle = "#c9a6ff";
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(0, 2, g.radius * 1.12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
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
    ctx.fillStyle = g.type === "coin" ? "#ffe08a" : g.type === "shield" ? "#9eb6d4" : g.type === "brute" ? "#e6b34d" : "#d4282e";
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
  const fever = world.burstT > 0;
  const superOn = fever && world.feverMode === "super";
  ctx.save();
  ctx.translate(saw.x, saw.y);
  if (fever && saw.trail.length > 1) {
    const pts = saw.trail;
    const h = (world.time * (superOn ? 380 : 240) + saw.id * 36) % 360;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = `hsla(${h}, 100%, 62%, 0.7)`;
    ctx.lineWidth = superOn ? 7 : 5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x - saw.x, pts[0].y - saw.y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x - saw.x, pts[i].y - saw.y);
    ctx.stroke();
  }
  const pop = saw.born > 0 ? 0.4 + (1 - saw.born / 0.28) * 0.6 : 1;
  ctx.scale(pop, pop);
  ctx.rotate(saw.spin);
  paintBlade(ctx, saw.radius, fever);
  if (saw.hero) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#ffe08a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, saw.radius * 1.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ffe08a";
    ctx.fillRect(-4, -saw.radius * 1.42, 8, 10);
  }
  if (fever) {
    const h = (world.time * (superOn ? 340 : 220) + saw.id * 55) % 360;
    ctx.strokeStyle = `hsla(${h}, 100%, 72%, 0.95)`;
    ctx.lineWidth = superOn ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, saw.radius * 1.08, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function paintFeverWash(ctx, room, world) {
  const x = room.l;
  const y = room.t;
  const w = room.r - room.l;
  const h = room.b - room.t;
  const superOn = world.feverMode === "super";
  const hue = (world.time * (superOn ? 150 : 90)) % 360;
  const pulse = 0.55 + Math.sin(world.time * (superOn ? 14 : 9)) * 0.45;
  ctx.save();
  ctx.fillStyle = `hsla(${hue}, 100%, 58%, ${superOn ? 0.12 : 0.07})`;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = `hsla(${hue}, 100%, 66%, ${0.28 + pulse * 0.35})`;
  ctx.lineWidth = 4;
  ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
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
