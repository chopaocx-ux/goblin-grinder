/**
 * 解放順。先頭は最初から持っている。
 * 店に出す名前は「次の一つ」だけ。その次はシルエットで、それより先は出さない。
 */
export const PHASES = [
  { id: "room" },
  { id: "roulette", name: "ルーレット", cost: 1, icon: "assets/ui/phase-roulette.png" },
  { id: "slot", name: "スロット", cost: 4, icon: "assets/ui/phase-slot.png" },
  { id: "pachinko", name: "パチンコ", cost: 8, icon: "assets/ui/phase-pachinko.png" },
  { id: "chohan", name: "チンチロ", cost: 12, icon: "assets/ui/phase-chohan.png" },
  { id: "king", name: "討伐", cost: 8, icon: "assets/ui/phase-king.png" },
];

export function phaseView(owned) {
  const next = PHASES[owned];
  if (!next || next.cost == null) return { next: null, shadow: false };
  return { next, shadow: owned + 1 < PHASES.length };
}
