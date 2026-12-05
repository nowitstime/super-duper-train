import { DEFAULT_ITEMS, STORAGE_KEY } from '../config/defaults.js';
import { getEntryTotal, hydrateEntryFromSheet } from './formula.js';
import { roundSafe } from './math.js';

/**
 * Normalizes an item name for cross-week step matching (matches Code.gs normalizeKey_).
 */
export function normalizeItemName(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Today's tab name in the device's local date, e.g. "12/05 Inventory"
 * (Apps Script computes the same name server-side and always uses its own).
 */
export function todaySheetName(date = new Date()) {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${mm}/${dd} Inventory`;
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
  todaySheetName: '',
  todaySheetExists: false,
  priorSheet: '',
  sourceSheet: '',
  spreadsheetTitle: '',
  spreadsheetUrl: '',
  lastSyncedAt: '',
  hasDirtyEdits: false,
  currentIndex: 0,
  soundEnabled: true,
  steps: {},   // keyed by item.id — custom steps not yet confirmed saved on the server
  entries: {}, // keyed by item.id
  sheetFilled: {}, // keyed by item.id — true when today's tab already has a value in that row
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
      state.todaySheetName = typeof parsed.todaySheetName === 'string' ? parsed.todaySheetName : '';
      state.todaySheetExists = Boolean(parsed.todaySheetExists);
      state.priorSheet = typeof parsed.priorSheet === 'string' ? parsed.priorSheet : '';
      state.sourceSheet = typeof parsed.sourceSheet === 'string' ? parsed.sourceSheet : '';
      state.spreadsheetTitle = typeof parsed.spreadsheetTitle === 'string' ? parsed.spreadsheetTitle : '';
      state.spreadsheetUrl = typeof parsed.spreadsheetUrl === 'string' ? parsed.spreadsheetUrl : '';
      state.lastSyncedAt = typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : '';
      state.hasDirtyEdits = Boolean(parsed.hasDirtyEdits);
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
    if (parsed.sheetFilled && typeof parsed.sheetFilled === 'object') {
      state.sheetFilled = parsed.sheetFilled;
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
      todaySheetName: state.todaySheetName,
      todaySheetExists: state.todaySheetExists,
      priorSheet: state.priorSheet,
      sourceSheet: state.sourceSheet,
      spreadsheetTitle: state.spreadsheetTitle,
      spreadsheetUrl: state.spreadsheetUrl,
      lastSyncedAt: state.lastSyncedAt,
      hasDirtyEdits: state.hasDirtyEdits,
      currentIndex: state.currentIndex,
      soundEnabled: state.soundEnabled,
      steps: state.steps,
      entries: state.entries,
      sheetFilled: state.sheetFilled,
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
 *
 * - Always keeps `prev` ("Last week") from the most recent non-today inventory tab (`priorSheet`).
 * - When today's sheet already exists (`todaySheetExists`), hydrates any already-entered items
 *   so partial progress is restored while untouched items stay blank/ready to count.
 * - Preserves unsubmitted local taps if a new day started before the prior session was submitted,
 *   unless `forceDiscardCounts` is true.
 */
export function applyLiveCatalog(catalog, { forceDiscardCounts = false } = {}) {
  const incomingTodayName = catalog.todaySheetName || '';
  const prevTodayName = state.todaySheetName || '';

  const isDifferentDay =
    state.isLive &&
    Boolean(prevTodayName) &&
    Boolean(incomingTodayName) &&
    incomingTodayName !== prevTodayName;

  // Only warn on conflict if the user has UNSUBMITTED local edits from a previous day
  if (isDifferentDay && state.hasDirtyEdits && hasUnsavedCounts() && !forceDiscardCounts) {
    return {
      applied: false,
      conflict: true,
      currentSheet: prevTodayName || state.sourceSheet,
      incomingSheet: incomingTodayName || catalog.sourceSheet,
    };
  }

  const prevItems = state.items;
  const prevEntries = state.entries;
  const prevSteps = state.steps;
  const currentNameKey = prevItems[state.currentIndex]
    ? normalizeItemName(prevItems[state.currentIndex].name)
    : '';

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

  const isSameDaySession = state.isLive && !isDifferentDay;
  // Preserve local touched entries when the user has unsaved local edits on the same day
  const keepLocalEdits = isSameDaySession && state.hasDirtyEdits && !forceDiscardCounts;

  const nextEntries = {};
  const nextSteps = {};
  const nextSheetFilled = {};
  let hydratedCount = 0;

  catalog.items.forEach((item) => {
    const norm = normalizeItemName(item.name);
    const localEntry = oldEntryById[item.id] || oldEntryByName[norm];
    const sheetEntry = catalog.todaySheetExists
      ? hydrateEntryFromSheet(item.todayValue, item.todayFormula, item.prev)
      : null;

    if (keepLocalEdits && localEntry && localEntry.touched) {
      nextEntries[item.id] = localEntry;
    } else if (sheetEntry) {
      nextEntries[item.id] = sheetEntry;
      hydratedCount++;
    } else if (keepLocalEdits && localEntry) {
      nextEntries[item.id] = localEntry;
    }

    // Unsynced custom steps always survive a reload (they're cleared once the server confirms them)
    const matchedStep = oldStepsById[item.id] || oldStepsByName[norm];
    if (matchedStep) {
      nextSteps[item.id] = matchedStep;
    }

    if (catalog.todaySheetExists && item.todayValue !== null && item.todayValue !== undefined) {
      nextSheetFilled[item.id] = true;
    }
  });

  // Counts that came from the sheet and weren't already touched on this device
  const newFromSheet = catalog.items.filter((item) => {
    const before = oldEntryById[item.id] || oldEntryByName[normalizeItemName(item.name)];
    return nextEntries[item.id] && nextEntries[item.id].touched && !(before && before.touched);
  }).length;

  state.items = catalog.items;
  state.isLive = true;
  state.todaySheetName = incomingTodayName;
  state.todaySheetExists = Boolean(catalog.todaySheetExists);
  state.priorSheet = catalog.priorSheet || catalog.sourceSheet || '';
  state.sourceSheet = catalog.sourceSheet || '';
  state.spreadsheetTitle = catalog.spreadsheetTitle || '';
  state.spreadsheetUrl = catalog.spreadsheetUrl || '';
  state.lastSyncedAt = new Date().toISOString();
  state.entries = nextEntries;
  state.steps = nextSteps;
  state.sheetFilled = nextSheetFilled;
  state.hasDirtyEdits = keepLocalEdits ? state.hasDirtyEdits : false;

  // Stay on the current item for routine same-day re-syncs; only jump when the sheet brought new counts
  if (currentNameKey && (keepLocalEdits || (isSameDaySession && newFromSheet === 0))) {
    const foundIdx = state.items.findIndex((it) => normalizeItemName(it.name) === currentNameKey);
    state.currentIndex = foundIdx >= 0 ? foundIdx : Math.min(state.currentIndex, state.items.length - 1);
  } else if (hydratedCount > 0 && hydratedCount < state.items.length) {
    // Jump right to the first untouched item so the user can resume partial progress effortlessly
    const firstUntouchedIdx = state.items.findIndex((it) => !(nextEntries[it.id] && nextEntries[it.id].touched));
    state.currentIndex = firstUntouchedIdx >= 0 ? firstUntouchedIdx : 0;
  } else {
    state.currentIndex = 0;
  }

  saveState();

  return {
    applied: true,
    conflict: false,
    count: state.items.length,
    hydratedCount,
    newFromSheet,
    todaySheetExists: state.todaySheetExists,
    todaySheetName: state.todaySheetName,
    priorSheet: state.priorSheet,
    sourceSheet: state.sourceSheet,
  };
}

/**
 * Marks today's inventory submission as saved while keeping active counts AND
 * prior-week (`prev`) baselines intact so you can resume counting remaining items
 * and override today's tab anytime later the same day.
 */
export function markSubmittedToday({ sheetName = '', sheetUrl = '', submittedIds = [], clearedIds = [] } = {}) {
  // Bake any custom steps into the item baselines (the server now has them too)
  state.items = state.items.map((item) => {
    const { primaryStep, secondaryStep } = getItemSteps(item);
    return {
      ...item,
      primaryStep,
      secondaryStep,
    };
  });
  state.steps = {};

  submittedIds.forEach((id) => { state.sheetFilled[id] = true; });
  clearedIds.forEach((id) => { delete state.sheetFilled[id]; });

  if (sheetName) {
    state.todaySheetName = sheetName;
    state.sourceSheet = sheetName;
  }
  if (sheetUrl) {
    state.spreadsheetUrl = sheetUrl;
  }

  state.todaySheetExists = true;
  state.hasDirtyEdits = false;
  state.lastSyncedAt = new Date().toISOString();
  saveState();
}

/**
 * Bakes custom steps the server just confirmed into the item baselines and drops them
 * from the pending list (unless they changed again while the request was in flight).
 */
export function markStepsSynced(sentById) {
  Object.keys(sentById).forEach((id) => {
    const sent = sentById[id];
    const current = state.steps[id];
    if (!current || current.primaryStep !== sent.primaryStep || current.secondaryStep !== sent.secondaryStep) return;
    state.items = state.items.map((item) => (item.id === id
      ? { ...item, primaryStep: sent.primaryStep, secondaryStep: sent.secondaryStep }
      : item));
    delete state.steps[id];
  });
  saveState();
}

/**
 * New day, nothing unsaved: start a fresh count locally, even when offline.
 * Whatever was counted on the old day becomes the new "Last week" baseline, so a phone
 * left open (or offline) for a week never shows or resubmits last week's counts.
 * Returns true if a rollover happened.
 */
export function rolloverIfNewDay(today = todaySheetName()) {
  if (!state.isLive || !state.todaySheetName || state.todaySheetName === today) return false;
  if (state.hasDirtyEdits && hasUnsavedCounts()) return false; // unsubmitted work: let sync warn

  const oldName = state.todaySheetName;
  state.items = state.items.map((item) => {
    const entry = state.entries[item.id];
    return entry && entry.touched ? { ...item, prev: getEntryTotal(entry) } : item;
  });
  if (state.todaySheetExists) state.priorSheet = oldName;
  state.todaySheetName = today;
  state.todaySheetExists = false;
  state.entries = {};
  state.sheetFilled = {};
  state.hasDirtyEdits = false;
  state.currentIndex = 0;
  saveState();
  return true;
}

/**
 * Updates todaySheetExists flag (e.g., when POST detects another teammate already created today's tab).
 */
export function markTodaySheetExists({ sheetName = '', sheetUrl = '' } = {}) {
  if (sheetName) state.todaySheetName = sheetName;
  if (sheetUrl) state.spreadsheetUrl = sheetUrl;
  state.todaySheetExists = true;
  saveState();
}

/**
 * Switches back to built-in demo items when the user disconnects their sheet.
 */
export function resetToDemoCatalog() {
  state.sheetFilled = {};
  state.items = [...DEFAULT_ITEMS];
  state.isLive = false;
  state.todaySheetName = '';
  state.todaySheetExists = false;
  state.priorSheet = '';
  state.sourceSheet = '';
  state.spreadsheetTitle = '';
  state.spreadsheetUrl = '';
  state.lastSyncedAt = '';
  state.hasDirtyEdits = false;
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
  state.hasDirtyEdits = true;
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
    // Undoing the only tap(s) means "not counted yet", not "confirmed out of stock"
    if (entry.stack.length === 0 && entry.base === 0) {
      state.entries[item.id] = createEmptyEntry();
    }
  } else if (entry.base > 0) {
    const decStep = entry.base >= primaryStep
      ? primaryStep
      : (entry.base >= 1 ? 1 : roundSafe(entry.base));
    entry.base = roundSafe(Math.max(0, entry.base - decStep));
    entry.keptPrev = false;
  } else {
    entry.touched = true;
  }

  state.hasDirtyEdits = true;
  saveState();
  return entry;
}

export function clearCurrentItem() {
  const item = getCurrentItem();
  state.entries[item.id] = createEmptyEntry();
  state.hasDirtyEdits = true;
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
  state.hasDirtyEdits = true;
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
    state.hasDirtyEdits = true;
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
  state.hasDirtyEdits = true;
  saveState();
}
