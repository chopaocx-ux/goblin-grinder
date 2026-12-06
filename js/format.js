const UNITS = ["", "K", "M", "B", "T", "Qa", "Qi"];

export function formatNum(value) {
  const n = Number.isFinite(value) ? value : 0;
  const sign = n < 0 ? "-" : "";
  let v = Math.abs(n);
  if (v < 1000) return sign + Math.floor(v).toString();
  let u = 0;
  while (v >= 1000 && u < UNITS.length - 1) {
    v /= 1000;
    u++;
  }
  const digits = v >= 100 ? 0 : v >= 10 ? 1 : 2;
  return sign + v.toFixed(digits) + UNITS[u];
}

export function formatGold(value) {
  return formatNum(value) + "G";
}
