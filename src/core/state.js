import { DEFAULT_ITEMS, STORAGE_KEY } from '../config/defaults.js';
import { roundSafe } from './math.js';

/**
 * Normalizes an item name for cross-week step matching (matches Code.gs normalizeKey_).
 */
export function normalizeItemName(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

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
 * Application state store backed by localStorage (including offline cached live catalog).
 */
export const state = {
  items: [...DEFAULT_ITEMS],
  isLive: false,
  sourceSheet: '',
  spreadsheetTitle: '',
  spreadsheetUrl: '',
  lastSyncedAt: '',
  currentIndex: 0,
  soundEnabled: true,
  steps: {},   // keyed by item.id
  entries: {}, // keyed by item.id
};

export function loadState(storage = globalThis.localStorage) {
  if (!storage) return;

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return;

    const parsed = JSON.parse(raw);

    if (Array.isArray(parsed.items) && parsed.items.length > 0 && parsed.isLive) {
      state.items = parsed.items;
      state.isLive = true;
      state.sourceSheet = typeof parsed.sourceSheet === 'string' ? parsed.sourceSheet : '';
      state.spreadsheetTitle = typeof parsed.spreadsheetTitle === 'string' ? parsed.spreadsheetTitle : '';
      state.spreadsheetUrl = typeof parsed.spreadsheetUrl === 'string' ? parsed.spreadsheetUrl : '';
      state.lastSyncedAt = typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : '';
    }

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
      items: state.isLive ? state.items : undefined,
      isLive: state.isLive,
      sourceSheet: state.sourceSheet,
      spreadsheetTitle: state.spreadsheetTitle,
      spreadsheetUrl: state.spreadsheetUrl,
      lastSyncedAt: state.lastSyncedAt,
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
  return state.items[state.currentIndex] || state.items[0];
}

export function hasUnsavedCounts() {
  return state.items.some((item) => Boolean(state.entries[item.id] && state.entries[item.id].touched));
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

/**
 * Returns custom per-item steps keyed by normalized item name for Apps Script PropertiesService sync.
 */
export function getNormalizedCustomSteps() {
  const result = {};
  state.items.forEach((item) => {
    const custom = state.steps[item.id];
    if (custom && custom.primaryStep > 0 && custom.secondaryStep > 0) {
      result[normalizeItemName(item.name)] = {
        primaryStep: roundSafe(custom.primaryStep),
        secondaryStep: roundSafe(custom.secondaryStep),
      };
    }
  });
  return result;
}

export function getEntry(itemId) {
  if (!state.entries[itemId]) {
    state.entries[itemId] = createEmptyEntry();
  }
  return state.entries[itemId];
}

/**
 * Applies a freshly fetched live Google Sheets catalog.
 * If a newer sheet tab exists while the user has unsaved local taps, returns
 * `{ applied: false, conflict: true }` unless `forceDiscardCounts` is true.
 */
export function applyLiveCatalog(catalog, { forceDiscardCounts = false } = {}) {
  const isNewerSheet =
    state.isLive &&
    Boolean(state.sourceSheet) &&
    Boolean(catalog.sourceSheet) &&
    catalog.sourceSheet !== state.sourceSheet;

  if (isNewerSheet && hasUnsavedCounts() && !forceDiscardCounts) {
    return {
      applied: false,
      conflict: true,
      currentSheet: state.sourceSheet,
      incomingSheet: catalog.sourceSheet,
    };
  }

  const prevItems = state.items;
  const prevEntries = state.entries;
  const prevSteps = state.steps;
  const currentNameKey = prevItems[state.currentIndex]
    ? normalizeItemName(prevItems[state.currentIndex].name)
    : '';

  // Map previous entries & steps by id and normalized name so reloading same sheet preserves progress
  const oldEntryById = {};
  const oldEntryByName = {};
  const oldStepsById = {};
  const oldStepsByName = {};

  prevItems.forEach((item) => {
    const norm = normalizeItemName(item.name);
    if (prevEntries[item.id]) {
      oldEntryById[item.id] = prevEntries[item.id];
      oldEntryByName[norm] = prevEntries[item.id];
    }
    if (prevSteps[item.id]) {
      oldStepsById[item.id] = prevSteps[item.id];
      oldStepsByName[norm] = prevSteps[item.id];
    }
  });

  const keepEntries = state.isLive && !isNewerSheet && !forceDiscardCounts;
  const nextEntries = {};
  const nextSteps = {};

  catalog.items.forEach((item) => {
    const norm = normalizeItemName(item.name);
    if (keepEntries) {
      const matchedEntry = oldEntryById[item.id] || oldEntryByName[norm];
      if (matchedEntry && matchedEntry.touched) {
        nextEntries[item.id] = matchedEntry;
      }
    }

    // Preserve local step overrides if user edited them before submitting
    const matchedStep = oldStepsById[item.id] || oldStepsByName[norm];
    if (matchedStep && keepEntries) {
      nextSteps[item.id] = matchedStep;
    }
  });

  state.items = catalog.items;
  state.isLive = true;
  state.sourceSheet = catalog.sourceSheet || '';
  state.spreadsheetTitle = catalog.spreadsheetTitle || '';
  state.spreadsheetUrl = catalog.spreadsheetUrl || '';
  state.lastSyncedAt = new Date().toISOString();
  state.entries = nextEntries;
  state.steps = nextSteps;

  if (keepEntries && currentNameKey) {
    const foundIdx = state.items.findIndex((it) => normalizeItemName(it.name) === currentNameKey);
    state.currentIndex = foundIdx >= 0 ? foundIdx : Math.min(state.currentIndex, state.items.length - 1);
  } else {
    state.currentIndex = 0;
  }

  saveState();

  return {
    applied: true,
    conflict: false,
    count: state.items.length,
    sourceSheet: state.sourceSheet,
  };
}

/**
 * Post-submit weekly rollover:
 * Updates each submitted item's `prev` ("Last week") baseline to the newly submitted total,
 * clears active counts back to untouched 0, updates sheet metadata, and returns to item 1.
 */
export function rolloverAfterSubmit(submittedItems, { sheetName = '', sheetUrl = '' } = {}) {
  const totalByRow = {};
  const totalByName = {};

  (submittedItems || []).forEach((it) => {
    if (typeof it.calculatedTotal === 'number' && Number.isFinite(it.calculatedTotal)) {
      totalByRow[it.row] = roundSafe(it.calculatedTotal);
      totalByName[normalizeItemName(it.name)] = roundSafe(it.calculatedTotal);
    }
  });

  state.items = state.items.map((item) => {
    const norm = normalizeItemName(item.name);
    const updatedPrev = Object.prototype.hasOwnProperty.call(totalByRow, item.row)
      ? totalByRow[item.row]
      : (Object.prototype.hasOwnProperty.call(totalByName, norm) ? totalByName[norm] : item.prev);

    // Bake any saved custom steps into the item baseline as well
    const { primaryStep, secondaryStep } = getItemSteps(item);

    return {
      ...item,
      prev: updatedPrev,
      primaryStep,
      secondaryStep,
    };
  });

  if (sheetName) state.sourceSheet = sheetName;
  if (sheetUrl) state.spreadsheetUrl = sheetUrl;
  state.lastSyncedAt = new Date().toISOString();
  state.entries = {};
  state.currentIndex = 0;
  saveState();
}

/**
 * Switches back to built-in demo items when the user disconnects their sheet.
 */
export function resetToDemoCatalog() {
  state.items = [...DEFAULT_ITEMS];
  state.isLive = false;
  state.sourceSheet = '';
  state.spreadsheetTitle = '';
  state.spreadsheetUrl = '';
  state.lastSyncedAt = '';
  state.entries = {};
  state.steps = {};
  state.currentIndex = 0;
  saveState();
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
