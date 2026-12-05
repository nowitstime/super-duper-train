import { buildFormulaInfo, getEntryTotal } from '../core/formula.js';
import {
  getEntry,
  getItems,
  getNormalizedCustomSteps,
  normalizeItemName,
  state,
  todaySheetName,
} from '../core/state.js';
import { loadConnectionConfig } from './config.js';

export { todaySheetName as formatWeeklySheetName };

/**
 * Builds the Google Apps Script POST payload for all confirmed items and shared steps.
 */
export function buildWebhookPayload() {
  const items = getItems()
    .filter((item) => getEntry(item.id).touched)
    .map((item) => {
      const entry = getEntry(item.id);
      const total = getEntryTotal(entry);
      const formulaInfo = buildFormulaInfo(entry);

      return {
        id: item.id,
        row: item.row,
        name: item.name,
        value: formulaInfo.sheetValue,
        calculatedTotal: total,
      };
    });

  // Items that have a value on today's tab but were cleared on this device since
  const clearItems = getItems()
    .filter((item) => !getEntry(item.id).touched && state.sheetFilled[item.id])
    .map((item) => ({ id: item.id, row: item.row, name: item.name }));

  return {
    timestamp: new Date().toISOString(),
    // Informational only: Apps Script always writes to today's tab by its own clock
    sheetName: todaySheetName(),
    items,
    clearItems,
    steps: getNormalizedCustomSteps(),
  };
}

/**
 * Saves pending custom button steps to Apps Script right away (no sheet changes).
 * Returns the steps that were sent, keyed by item id, or null if nothing was sent.
 */
export async function postPendingSteps() {
  const { apiUrl, secretKey } = loadConnectionConfig();
  const ids = Object.keys(state.steps);
  if (!apiUrl || ids.length === 0) return null;

  const sentById = {};
  const steps = {};
  getItems().forEach((item) => {
    const s = state.steps[item.id];
    if (!s) return;
    sentById[item.id] = { primaryStep: s.primaryStep, secondaryStep: s.secondaryStep };
    steps[normalizeItemName(item.name)] = sentById[item.id];
  });
  if (!Object.keys(steps).length) return null;

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    redirect: 'follow',
    body: JSON.stringify({ ...(secretKey ? { key: secretKey } : {}), action: 'saveSteps', steps }),
  });
  const data = await response.json();
  if (!data || data.ok !== true) throw new Error((data && data.error) || 'Could not save steps.');
  return sentById;
}

/**
 * Submits the payload to the configured Apps Script Web App using CORS-safe text/plain,
 * or runs a local simulation in Demo Mode when no Web App URL is configured.
 *
 * When `overwriteIfExists` is false and today's sheet already exists on the server,
 * returns `{ ok: false, exists: true, sheetName, sheetUrl }` so the UI can ask the user
 * to confirm overriding today's tab.
 */
export async function submitWebhookPayload(payload, { overwriteIfExists = false } = {}) {
  const { apiUrl, secretKey } = loadConnectionConfig();

  if (!apiUrl) {
    await new Promise((resolve) => setTimeout(resolve, 900));
    return {
      simulated: true,
      ok: true,
      exists: false,
      updated: overwriteIfExists,
      sheetName: payload.sheetName || todaySheetName(),
      sheetUrl: '',
      updatedCount: payload.items.length,
    };
  }

  const bodyObj = {
    ...(secretKey ? { key: secretKey } : {}),
    ...payload,
    overwriteIfExists: Boolean(overwriteIfExists),
  };

  const response = await fetch(apiUrl, {
    method: 'POST',
    // text/plain avoids CORS preflight OPTIONS requests that Google Apps Script does not handle
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    redirect: 'follow',
    body: JSON.stringify(bodyObj),
  });

  if (!response.ok) {
    throw new Error(`Apps Script responded with HTTP ${response.status}.`);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Apps Script did not return valid JSON. Check deployment access ("Anyone").');
  }

  if (data && data.code === 'SHEET_EXISTS') {
    return {
      simulated: false,
      ok: false,
      exists: true,
      sheetName: data.sheetName || payload.sheetName,
      sheetUrl: data.sheetUrl || '',
    };
  }

  if (!data || data.ok !== true) {
    throw new Error((data && data.error) || 'Failed to save weekly inventory sheet.');
  }

  return {
    simulated: false,
    ok: true,
    exists: false,
    updated: Boolean(data.updated),
    sheetName: data.sheetName || payload.sheetName,
    sheetUrl: data.sheetUrl || '',
    updatedCount: typeof data.updatedCount === 'number' ? data.updatedCount : payload.items.length,
  };
}
