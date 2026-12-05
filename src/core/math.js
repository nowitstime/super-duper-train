/**
 * Floating-point safe math & number formatting helpers.
 */

export function roundSafe(num) {
  return Math.round((Number(num) + Number.EPSILON) * 100) / 100;
}

export function formatNum(num) {
  const clean = roundSafe(num);
  return Number.isInteger(clean)
    ? clean.toLocaleString()
    : clean.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
