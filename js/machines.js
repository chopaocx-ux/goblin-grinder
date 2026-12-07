/** 壁と発射口の寸法。装置は部屋の外側だけに置き、口は境界に揃える。 */

export const FRAME = 26;
export const HOUSING = 56;
export const MACHINE = 64;
export const SIDES = ["south", "east", "north", "west"];

/** 東西の発射口は、上に伸びた床ではなく元の部屋の高さに置く。 */
function sideY(room) {
  const h = room.b - room.t;
  return room.b - Math.min(280, h / 2);
}

export function port(room, side) {
  const cx = (room.l + room.r) / 2;
  const cy = sideY(room);
  if (side === "north") return { x: cx, y: room.t, nx: 0, ny: -1 };
  if (side === "east") return { x: room.r, y: cy, nx: 1, ny: 0 };
  if (side === "west") return { x: room.l, y: cy, nx: -1, ny: 0 };
  return { x: cx, y: room.b, nx: 0, ny: 1 };
}

/** ローカルの +y が壁の外を向く回転。 */
export function portAngle(side, room) {
  const p = port(room, side);
  return Math.atan2(-p.nx, p.ny);
}
