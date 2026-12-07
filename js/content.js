import {
  bossGold,
  bossHp,
  gruntGold,
  gruntHp,
  sawPower,
  upgradeCost,
  upgradeMax,
} from "./balance.js";

export const UPGRADES = [
  {
    id: "sawSpeed",
    name: "回転速度",
    blurb: "鋸が速く走る",
  },
  {
    id: "sawCount",
    name: "鋸を増やす",
    blurb: "部屋にもう一枚",
  },
  {
    id: "sawPower",
    name: "切断力",
    blurb: "一撃が深くなる",
  },
  {
    id: "spawnRate",
    name: "出現増加",
    blurb: "ゴブリンが湧く",
  },
];

/**
 * hp / gold はウェーブ基準値への倍率。
 * weight(wave) が出現抽選。0 ならまだ出ない。
 * sprite が無いときは tint と scale で雑魚を描き分ける。
 */
export const GOBLINS = {
  grunt: {
    name: "ゴブリン",
    hp: 1,
    gold: 1,
    speed: 36,
    radius: 18,
    mass: 0.75,
    scale: 1,
    tint: "#6fbf4a",
    sprite: "grunt",
    weight: () => 78,
  },
  runner: {
    name: "ゴブリン",
    hp: 0.62,
    gold: 0.82,
    speed: 82,
    radius: 14,
    mass: 0.42,
    scale: 0.86,
    tint: "#c6e06a",
    sprite: "runner",
    weight: (wave) => (wave >= 3 ? 16 + Math.min(24, (wave - 3) * 2) : 0),
  },
  brute: {
    name: "ゴブリン",
    hp: 3.4,
    gold: 2.6,
    speed: 22,
    radius: 24,
    mass: 1.7,
    scale: 1.28,
    tint: "#2f7a3a",
    sprite: "brute",
    weight: (wave) => (wave >= 6 ? 10 + Math.min(22, (wave - 6) * 1.4) : 0),
  },
  coin: {
    name: "金ゴブリン",
    hp: 0.55,
    gold: 5.5,
    speed: 54,
    radius: 16,
    mass: 0.55,
    scale: 0.92,
    tint: "#ffd24a",
    sprite: "grunt",
    weight: () => 6,
  },
  boss: {
    name: "巨大ゴブリン",
    hp: 1,
    gold: 1,
    speed: 30,
    radius: 44,
    mass: 10,
    scale: 1,
    tint: "#d64545",
    sprite: "boss",
    boss: true,
    weight: () => 0,
  },
};

export function waveFlavor(wave) {
  if (wave % 5 === 0) return "巨大ゴブリン";
  if (wave < 4) return "薄暗い石室";
  if (wave < 8) return "血の匂い";
  if (wave < 12) return "血の床";
  if (wave < 18) return "肉の雨";
  if (wave < 25) return "鋸の嵐";
  return "終わらない部屋";
}

export function rollGoblin(wave, rng) {
  const ids = ["grunt", "runner", "brute", "coin"];
  let sum = 0;
  const weights = ids.map((id) => {
    const w = GOBLINS[id].weight(wave);
    sum += w;
    return w;
  });
  let r = rng() * sum;
  for (let i = 0; i < ids.length; i++) {
    r -= weights[i];
    if (r <= 0) return ids[i];
  }
  return "grunt";
}

export function goblinStats(type, wave) {
  const def = GOBLINS[type];
  if (def.boss) {
    return { hp: bossHp(wave), gold: bossGold(wave) };
  }
  return {
    hp: gruntHp(wave) * def.hp,
    gold: Math.max(1, gruntGold(wave) * def.gold),
  };
}

/**
 * 今買うと体感が一番動く強化。チュートリアルの代わり。
 * 最初は速度、速度が入ってから枚数、ゴブリンが硬くなったら切断力。
 */
export function recommend(up, wave) {
  const hits = gruntHp(wave) / sawPower(up.sawPower);
  let best = null;
  let bestScore = -1;
  for (const def of UPGRADES) {
    const level = up[def.id];
    if (level >= upgradeMax(def.id)) continue;
    let impact = 0.1;
    if (def.id === "sawSpeed") {
      impact = level === 0 ? 1.6 : 0.28 / Math.sqrt(level);
    } else if (def.id === "sawCount") {
      const n = 1 + up.sawCount;
      impact = (up.sawSpeed === 0 ? 0.35 : 1.05) / n;
    } else if (def.id === "sawPower") {
      impact = hits > 2.4 ? 0.7 : hits > 1.5 ? 0.28 : 0.08;
    } else if (def.id === "spawnRate") {
      impact = up.spawnRate > wave + 1 ? 0.05 : 0.22;
    }
    const score = impact / upgradeCost(def.id, level);
    if (score > bestScore) {
      bestScore = score;
      best = def.id;
    }
  }
  return best;
}
