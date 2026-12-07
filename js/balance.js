/**
 * すべての成長曲線はここだけを見る。
 *
 * 体感の目安（おすすめの順に買う、放置せず部屋をクリックする想定）:
 *  ~8秒   回転速度。一本の鋸が獲物に届くようになる
 *  ~30秒  鋸が2枚。交差した瞬間が最初の山
 *  ~70秒  切断力か出現。ゴブリンが画面に残り始める
 *  ~2.5分 WAVE 5。巨大ゴブリン。バーストを温存すると楽
 *  ~8分   WAVE 10。鋸は4枚前後。数値はKに乗る
 *  それ以降はコストの指数がキル収入に勝ち、出現と枚数で取り返す
 */

export const PHYSICS = {
  hitInterval: 0.2,
  burstDuration: 2.25,
  burstSpeed: 2.2,
  burstDamage: 1.35,
  energyRegen: 13,
  energyOnKill: 6,
  energyOnBoss: 28,
  comboWindow: 1.8,
  comboGold: 0.04,
  comboCap: 100,
  critChance: 0.08,
  critBurst: 0.16,
  critHit: 1.6,
  critKill: 2,
  critTick: 0.22,
  haulNeed: 100,
  haulPerKill: 2,
  haulPerCrit: 2,
  haulPerCoin: 8,
  sawRadius: 20,
  sawMass: 2.6,
};

const COST = {
  sawSpeed: [12, 1.48, 20],
  sawCount: [40, 1.72, 12],
  sawPower: [22, 1.52, 25],
  spawnRate: [30, 1.56, 14],
};

export function upgradeMax(id) {
  return COST[id][2];
}

export function upgradeCost(id, level) {
  const [base, growth] = COST[id];
  return Math.round(base * Math.pow(growth, level));
}

export function sawSpeed(level) {
  return 220 + level * 30;
}

export function sawPower(level) {
  return 6 * Math.pow(1.17, level);
}

export function sawNumber(level) {
  return 1 + level;
}

export function spawnMult(level) {
  return 1 + level * 0.14;
}

/** WAVE w を抜けるのに必要な雑魚撃破数。ボスウェーブでは使わない。 */
export function waveKillNeed(wave) {
  return 8 + wave * 4;
}

export function gruntHp(wave) {
  return 6 * Math.pow(1.16, wave - 1);
}

export function gruntGold(wave) {
  return 4 * Math.pow(1.125, wave - 1);
}

export function spawnInterval(wave, level) {
  const base = Math.max(0.34, 1.55 * Math.pow(0.94, wave - 1));
  return base / spawnMult(level);
}

export function maxAlive(wave, level) {
  return Math.min(40, 7 + Math.floor((wave - 1) * 1.25) + level);
}

export function bossHp(wave) {
  return gruntHp(wave) * (14 + wave * 0.45);
}

export function bossGold(wave) {
  return gruntGold(wave) * (42 + wave * 2);
}

export function isBossWave(wave) {
  return wave > 0 && wave % 5 === 0;
}

export function balanceReport() {
  const waves = [1, 2, 3, 5, 8, 10, 15, 20, 30].map((w) => ({
    wave: w,
    hp: Math.round(gruntHp(w)),
    gold: Math.round(gruntGold(w)),
    need: waveKillNeed(w),
    spawn: Number(spawnInterval(w, 0).toFixed(2)),
    cap: maxAlive(w, 0),
    boss: isBossWave(w) ? Math.round(bossHp(w)) : 0,
  }));
  const costs = {};
  for (const id of Object.keys(COST)) {
    costs[id] = [0, 1, 2, 3, 5, 8].map((lv) => upgradeCost(id, lv));
  }
  return { waves, costs };
}
