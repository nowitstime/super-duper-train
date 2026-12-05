import { roundSafe } from './math.js';

/**
 * Computes the floating-point safe total for an item entry.
 */
export function getEntryTotal(entry) {
  const stackSum = entry.stack.reduce((acc, value) => acc + value, 0);
  return roundSafe(entry.base + stackSum);
}

/**
 * Groups an entry's tap stack into clean display text and Google Sheets formula strings.
 * Example: [12, 12, 0.5] -> display "2×12 + 0.5", sheetValue "=2*12+0.5"
 * Example: [0.5, 0.5, 0.5] -> display "3×0.5", sheetValue "=3*0.5"
 */
export function buildFormulaInfo(entry) {
  const total = getEntryTotal(entry);

  if (!entry.touched) {
    return { display: '', sheetValue: '' };
  }

  if (total === 0) {
    return { display: 'Confirmed Out of Stock', sheetValue: 0 };
  }

  // Count frequencies of each step in the stack
  const counts = new Map();
  for (const step of entry.stack) {
    const cleanStep = roundSafe(step);
    counts.set(cleanStep, (counts.get(cleanStep) || 0) + 1);
  }

  // Sort distinct steps descending (e.g., 24 before 1 before 0.5)
  const sortedSteps = Array.from(counts.keys()).sort((a, b) => b - a);
  const hasNonUnitMultiplier = sortedSteps.some(
    (step) => step !== 1 && (step > 1 || counts.get(step) > 1),
  );
  const hasMultipleTerms = (entry.base > 0 ? 1 : 0) + sortedSteps.length > 1;

  // Plain number when no multi-unit steps were used and only a single term exists
  if (!hasNonUnitMultiplier && !hasMultipleTerms) {
    return {
      display: entry.keptPrev ? 'Loaded from last month' : '',
      sheetValue: total,
    };
  }

  const displayParts = [];
  const sheetParts = [];

  if (entry.base > 0) {
    const base = roundSafe(entry.base);
    displayParts.push(String(base));
    sheetParts.push(String(base));
  }

  for (const step of sortedSteps) {
    const qty = counts.get(step);
    if (step === 1) {
      displayParts.push(String(qty));
      sheetParts.push(String(qty));
    } else if (qty === 1) {
      displayParts.push(String(step));
      sheetParts.push(String(step));
    } else {
      displayParts.push(`${qty}×${step}`);
      sheetParts.push(`${qty}*${step}`);
    }
  }

  return {
    display: displayParts.join(' + '),
    sheetValue: '=' + sheetParts.join('+'),
  };
}
