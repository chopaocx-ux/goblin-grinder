/**
 * すべての成長曲線はここだけを見る。
 *
 * 体感の目安（おすすめの順に買う、放置せず部屋をクリックする想定）:
 *  ~8秒   回転速度。一本の鋸が獲物に届くようになる
 *  ~30秒  鋸が2枚。交差した瞬間が最初の山
 *  ~70秒  切断力か出現。ゴブリンが画面に残り始める
 *  ~2.5分 WAVE 5。BOSS
 *  ~8分   WAVE 10。鋸は4枚前後。数値はKに乗る
 *  それ以降はコストの指数がキル収入に勝ち、出現と枚数で取り返す
 */

export const PHYSICS = {
  hitInterval: 0.2,
  burstSpeed: 2.2,
  burstDamage: 1.35,
  comboWindow: 1.8,
  comboGold: 0.04,
  comboCap: 100,
  critChance: 0.08,
  critBurst: 0.16,
  critHit: 1.6,
  critKill: 2,
  critTick: 0.22,
  slotGap: 0.45,
  slotChargeMax: 12,
  slotChance: 0.025,
  slotChanceStep: 0.015,
  rainChance: 0.085,
  superChance: 0.007,
  superChanceStep: 0.03,
  superChanceCap: 10,
  rainGold: 22,
  feverLead: 0.48,
  feverDuration: 26.54,
  /** fever_hit の音が切れる時刻（開始から）。通常フィーバーはこの 1 秒後に終わる。 */
  feverCut: 26.28,
  superDuration: 60.4,
  /** fever_super の最後の大きな音。この後は余韻だけで、刺突はここに合わせる。 */
  superSongEnd: 54.9,
  superSpeed: 2.8,
  superDamage: 1.7,
  superCrit: 0.28,
  traitCost: 80,
  plunderGold: 1.75,
  /** 討伐を開けたあと、ゴールドで買う。40分台の山をひとつ使う想定。 */
  heroCost: 100_000_000,
  sawRadius: 20,
  sawMass: 2.6,
};

const COST = {
  sawSpeed: [12, 1.44, 60],
  sawCount: [40, 1.66, 32],
  sawPower: [22, 1.48, 70],
  spawnRate: [30, 1.52, 44],
};

/** 部屋だけの上限が、以前の最終値。施設を開けるたびにその先が買える。 */
const PHASE_CAP = {
  sawSpeed: [20, 28, 36, 44, 52, 60],
  sawCount: [12, 16, 20, 24, 28, 32],
  sawPower: [25, 34, 43, 52, 61, 70],
  spawnRate: [14, 20, 26, 32, 38, 44],
};

export function upgradeMax(id, phase) {
  const abs = COST[id][2];
  if (phase == null) return abs;
  const row = PHASE_CAP[id];
  if (!row) return abs;
  const i = Math.max(0, Math.min(row.length - 1, (phase | 0) - 1));
  return row[i];
}

export function upgradeCost(id, level) {
  const [base, growth] = COST[id];
  return Math.round(base * Math.pow(growth, level));
}

export function sawSpeed(level) {
  return 220 + level * 30;
}

export function sawPower(level) {
  return 6 * Math.pow(1.2, level);
}

export function sawNumber(level) {
  return level;
}

export function spawnMult(level) {
  return 1 + level * 0.14;
}

/** WAVE w を抜けるのに必要な雑魚撃破数。ボスウェーブでは使わない。 */
export function waveKillNeed(wave) {
  return 8 + wave * 4;
}

export function gruntHp(wave) {
  return 6 * Math.pow(1.14, wave - 1);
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
  return gruntHp(wave) * (14 + wave * 0.36);
}

export function bossGold(wave) {
  return gruntGold(wave) * (42 + wave * 2);
}

export function isBossWave(wave) {
  return wave > 1 && wave % 2 === 0;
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
