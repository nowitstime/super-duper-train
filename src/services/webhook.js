import { buildFormulaInfo, getEntryTotal } from '../core/formula.js';
import { getEntry, getItems, getNormalizedCustomSteps, state } from '../core/state.js';
import { loadConnectionConfig } from './config.js';

/**
 * Formats today's local date as "MM/DD Inventory" (e.g. "12/05 Inventory").
 */
export function formatWeeklySheetName(date = new Date()) {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${mm}/${dd} Inventory`;
}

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
        row: item.row,
        name: item.name,
        value: formulaInfo.sheetValue,
        calculatedTotal: total,
      };
    });

  return {
    timestamp: new Date().toISOString(),
    sheetName: state.todaySheetName || formatWeeklySheetName(),
    items,
    steps: getNormalizedCustomSteps(),
  };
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
      sheetName: payload.sheetName || formatWeeklySheetName(),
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
