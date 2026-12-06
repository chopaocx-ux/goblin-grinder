/** スプライトは後から足せる。無い間は描画側が図形で代用する。 */

const DIRS = ["south", "west", "north", "east"];

export const assets = {
  saw: null,
  floor: null,
  blood: [],
  frames: {
    grunt: null,
    runner: null,
    brute: null,
    boss: null,
  },
};

function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function loadDirFrames(kind, dir) {
  const first = await loadImage(`assets/sprites/${kind}/${dir}_0.png`);
  if (first) {
    const frames = [first];
    for (let i = 1; i < 16; i++) {
      const frame = await loadImage(`assets/sprites/${kind}/${dir}_${i}.png`);
      if (!frame) break;
      frames.push(frame);
    }
    return frames;
  }
  const still = await loadImage(`assets/sprites/${kind}/${dir}.png`);
  return still ? [still] : null;
}

async function loadKind(kind) {
  const pack = {};
  let any = false;
  for (const dir of DIRS) {
    const frames = await loadDirFrames(kind, dir);
    if (frames) {
      pack[dir] = frames;
      any = true;
    }
  }
  return any ? pack : null;
}

export async function loadAssets() {
  const [saw, floor, b0, b1, b2, grunt, runner, brute, boss] = await Promise.all([
    loadImage("assets/sprites/saw.png"),
    loadImage("assets/sprites/floor.png"),
    loadImage("assets/sprites/blood_0.png"),
    loadImage("assets/sprites/blood_1.png"),
    loadImage("assets/sprites/blood_2.png"),
    loadKind("grunt"),
    loadKind("runner"),
    loadKind("brute"),
    loadKind("boss"),
  ]);
  assets.saw = saw;
  assets.floor = floor;
  assets.blood = [b0, b1, b2].filter(Boolean);
  assets.frames.grunt = grunt;
  assets.frames.runner = runner;
  assets.frames.brute = brute;
  assets.frames.boss = boss;
  return assets;
}

export function facingOf(vx, vy) {
  if (Math.abs(vx) > Math.abs(vy) * 0.75) return vx >= 0 ? "east" : "west";
  return vy >= 0 ? "south" : "north";
}
