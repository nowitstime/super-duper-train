import { roundSafe } from './math.js';

/**
 * Computes the floating-point safe total for an item entry.
 */
export function getEntryTotal(entry) {
  const stackSum = entry.stack.reduce((acc, value) => acc + value, 0);
  return roundSafe(entry.base + stackSum);
}

/**
 * Hydrates a local item entry from a value/formula already saved on today's sheet.
 * Returns null if the sheet cell is blank (meaning the item is still untouched today).
 */
export function hydrateEntryFromSheet(todayValue, todayFormula = '', prevValue = 0) {
  if (todayValue === null || todayValue === undefined || !Number.isFinite(Number(todayValue))) {
    return null;
  }

  const numericVal = roundSafe(Number(todayValue));

  if (numericVal === 0) {
    return {
      base: 0,
      stack: [],
      touched: true,
      keptPrev: false,
    };
  }

  // Attempt to unpack simple additive/multiplicative formulas like "=2*24+12+0.5" into tap stacks
  const formula = String(todayFormula || '').trim();
  if (formula.startsWith('=')) {
    const rhs = formula.slice(1).trim();
    if (/^[0-9.*+\s]+$/.test(rhs)) {
      const terms = rhs.split('+').map((t) => t.trim()).filter(Boolean);
      const stack = [];
      let valid = terms.length > 0;

      for (const term of terms) {
        if (term.includes('*')) {
          const parts = term.split('*').map((p) => p.trim());
          if (parts.length !== 2) {
            valid = false;
            break;
          }
          const qty = Number(parts[0]);
          const step = Number(parts[1]);
          if (
            Number.isInteger(qty) &&
            qty > 0 &&
            qty <= 200 &&
            Number.isFinite(step) &&
            step > 0 &&
            stack.length + qty <= 250
          ) {
            for (let i = 0; i < qty; i++) {
              stack.push(roundSafe(step));
            }
          } else {
            valid = false;
            break;
          }
        } else {
          const val = Number(term);
          if (Number.isFinite(val) && val > 0 && stack.length < 250) {
            stack.push(roundSafe(val));
          } else {
            valid = false;
            break;
          }
        }
      }

      if (valid && stack.length > 0) {
        const sum = roundSafe(stack.reduce((acc, v) => acc + v, 0));
        if (Math.abs(sum - numericVal) < 0.001) {
          return {
            base: 0,
            stack,
            touched: true,
            keptPrev: false,
          };
        }
      }
    }
  }

  const cleanPrev = Number.isFinite(Number(prevValue)) ? roundSafe(Number(prevValue)) : 0;
  return {
    base: numericVal,
    stack: [],
    touched: true,
    keptPrev: numericVal === cleanPrev && !formula,
  };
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
      display: entry.keptPrev ? 'Loaded from last week' : '',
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
