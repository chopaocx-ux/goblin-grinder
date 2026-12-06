/** 自前の円と壁。外部の物理ライブラリは使わない。 */

export function collideWalls(body, room) {
  const { l, t, r, b } = room;
  let hit = false;
  if (body.x - body.radius < l) {
    body.x = l + body.radius;
    body.vx = Math.abs(body.vx);
    hit = true;
  } else if (body.x + body.radius > r) {
    body.x = r - body.radius;
    body.vx = -Math.abs(body.vx);
    hit = true;
  }
  if (body.y - body.radius < t) {
    body.y = t + body.radius;
    body.vy = Math.abs(body.vy);
    hit = true;
  } else if (body.y + body.radius > b) {
    body.y = b - body.radius;
    body.vy = -Math.abs(body.vy);
    hit = true;
  }
  return hit;
}

/**
 * 等方な円同士。重なっていれば押し出し、近づいていれば反射する。
 * 当たったとき true。
 */
export function bounceCircles(a, b, restitution) {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  let dist = Math.hypot(dx, dy);
  const min = a.radius + b.radius;
  if (dist >= min) return false;
  if (dist < 1e-4) {
    dx = 1;
    dy = 0;
    dist = 1;
  }
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = min - dist;
  const invA = 1 / a.mass;
  const invB = 1 / b.mass;
  const inv = invA + invB;
  a.x -= nx * overlap * (invA / inv);
  a.y -= ny * overlap * (invA / inv);
  b.x += nx * overlap * (invB / inv);
  b.y += ny * overlap * (invB / inv);

  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const j = (-(1 + restitution) * rel) / inv;
    a.vx -= j * invA * nx;
    a.vy -= j * invA * ny;
    b.vx += j * invB * nx;
    b.vy += j * invB * ny;
  }
  return true;
}

/** ゴブリン同士は速度を交換せず、重なりだけほどく。 */
export function separateCircles(a, b, padding) {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  let dist = Math.hypot(dx, dy);
  const min = (a.radius + b.radius) * padding;
  if (dist >= min) return;
  if (dist < 1e-4) {
    dx = 1;
    dy = 0;
    dist = 1;
  }
  const push = (min - dist) * 0.5;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
}

export function setSpeed(body, speed) {
  const m = Math.hypot(body.vx, body.vy);
  if (!Number.isFinite(m) || m < 1e-4) {
    body.vx = speed;
    body.vy = 0;
    return;
  }
  body.vx = (body.vx / m) * speed;
  body.vy = (body.vy / m) * speed;
}

export function clampSpeed(body, max) {
  const m = Math.hypot(body.vx, body.vy);
  if (m > max && Number.isFinite(m)) {
    body.vx = (body.vx / m) * max;
    body.vy = (body.vy / m) * max;
  }
}
