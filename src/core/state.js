import { DEFAULT_ITEMS, STORAGE_KEY } from '../config/defaults.js';
import { roundSafe } from './math.js';

/**
 * Creates a fresh, untouched item entry.
 */
export function createEmptyEntry() {
  return {
    base: 0,
    stack: [],
    touched: false,
    keptPrev: false,
  };
}

/**
 * Application state store backed by localStorage.
 */
export const state = {
  items: DEFAULT_ITEMS,
  currentIndex: 0,
  soundEnabled: true,
  steps: {},
  entries: {},
};

export function loadState(storage = globalThis.localStorage) {
  if (!storage) return;

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return;

    const parsed = JSON.parse(raw);

    if (Number.isInteger(parsed.currentIndex)) {
      state.currentIndex = Math.max(0, Math.min(state.items.length - 1, parsed.currentIndex));
    }
    if (typeof parsed.soundEnabled === 'boolean') {
      state.soundEnabled = parsed.soundEnabled;
    }
    if (parsed.steps && typeof parsed.steps === 'object') {
      state.steps = parsed.steps;
    }
    if (parsed.entries && typeof parsed.entries === 'object') {
      state.entries = parsed.entries;
    }
  } catch (err) {
    console.error('Failed to load state from localStorage:', err);
  }
}

export function saveState(storage = globalThis.localStorage) {
  if (!storage) return;

  try {
    const snapshot = {
      currentIndex: state.currentIndex,
      soundEnabled: state.soundEnabled,
      steps: state.steps,
      entries: state.entries,
    };
    storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch (err) {
    console.error('Failed to save state to localStorage:', err);
  }
}

export function getItems() {
  return state.items;
}

export function getCurrentItem() {
  return state.items[state.currentIndex];
}

export function getItemSteps(item) {
  const saved = state.steps[item.id];
  return {
    primaryStep: saved && saved.primaryStep > 0 ? roundSafe(saved.primaryStep) : item.primaryStep,
    secondaryStep: saved && saved.secondaryStep > 0 ? roundSafe(saved.secondaryStep) : item.secondaryStep,
  };
}

export function setItemSteps(item, primaryStep, secondaryStep) {
  state.steps[item.id] = {
    primaryStep: roundSafe(primaryStep),
    secondaryStep: roundSafe(secondaryStep),
  };
  saveState();
}

export function getEntry(itemId) {
  if (!state.entries[itemId]) {
    state.entries[itemId] = createEmptyEntry();
  }
  return state.entries[itemId];
}

export function addStepToCurrent(stepAmount) {
  const item = getCurrentItem();
  const entry = getEntry(item.id);
  entry.stack.push(roundSafe(stepAmount));
  entry.touched = true;
  entry.keptPrev = false;
  saveState();
  return entry;
}

export function undoOrConfirmZeroCurrent() {
  const item = getCurrentItem();
  const entry = getEntry(item.id);
  const { primaryStep } = getItemSteps(item);

  if (!entry.touched) {
    entry.base = 0;
    entry.stack = [];
    entry.touched = true;
    entry.keptPrev = false;
  } else if (entry.stack.length > 0) {
    entry.stack.pop();
    entry.keptPrev = false;
  } else if (entry.base > 0) {
    const decStep = entry.base >= primaryStep
      ? primaryStep
      : (entry.base >= 1 ? 1 : roundSafe(entry.base));
    entry.base = roundSafe(Math.max(0, entry.base - decStep));
    entry.keptPrev = false;
  } else {
    entry.touched = true;
  }

  saveState();
  return entry;
}

export function clearCurrentItem() {
  const item = getCurrentItem();
  state.entries[item.id] = createEmptyEntry();
  saveState();
  return item;
}

export function loadPrevForCurrent() {
  const item = getCurrentItem();
  const entry = getEntry(item.id);
  entry.base = item.prev;
  entry.stack = [];
  entry.touched = true;
  entry.keptPrev = true;
  saveState();
  return entry;
}

export function confirmKeepIfUntouched() {
  const item = getCurrentItem();
  const entry = getEntry(item.id);

  if (!entry.touched) {
    entry.base = item.prev;
    entry.stack = [];
    entry.touched = true;
    entry.keptPrev = true;
  }

  saveState();
  return entry;
}

export function setCurrentIndex(index) {
  state.currentIndex = Math.max(0, Math.min(state.items.length - 1, index));
  saveState();
}

export function toggleSound() {
  state.soundEnabled = !state.soundEnabled;
  saveState();
  return state.soundEnabled;
}

export function resetAllCounts() {
  state.entries = {};
  state.currentIndex = 0;
  saveState();
}
