import { roundSafe } from '../core/math.js';

/**
 * Fetches the live inventory catalog, prior non-today baseline numbers,
 * any same-day saved progress, and shared custom steps from Apps Script (doGet).
 */
export async function fetchLiveCatalog({ apiUrl, secretKey = '' }) {
  const trimmedUrl = String(apiUrl || '').trim();
  if (!trimmedUrl) {
    throw new Error('No Apps Script Web App URL configured.');
  }

  let requestUrl;
  try {
    const parsed = new URL(trimmedUrl);
    if (secretKey) {
      parsed.searchParams.set('key', secretKey);
    }
    requestUrl = parsed.toString();
  } catch {
    throw new Error('Invalid Apps Script URL format.');
  }

  const response = await fetch(requestUrl, {
    method: 'GET',
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`Sheet sync failed (HTTP ${response.status}).`);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Apps Script did not return valid JSON. Confirm Web App access is set to "Anyone".');
  }

  if (!data || data.ok !== true) {
    throw new Error((data && data.error) || 'Apps Script returned an error.');
  }

  if (!Array.isArray(data.items) || data.items.length === 0) {
    throw new Error('No inventory items were found on the latest sheet tab.');
  }

  const normalizedItems = data.items.map((raw, index) => {
    const row = Number.isInteger(Number(raw.row)) ? Number(raw.row) : index + 1;
    const name = String(raw.name || `Item ${index + 1}`).trim();
    const category = String(raw.category || 'General').trim();
    const location = String(raw.location || '').trim();
    const hint = String(raw.hint || '').trim();
    const prev = Number.isFinite(Number(raw.prev)) ? roundSafe(Number(raw.prev)) : 0;
    const hasTodayVal = raw.todayValue !== null && raw.todayValue !== undefined && raw.todayValue !== '';
    const todayValue = hasTodayVal && Number.isFinite(Number(raw.todayValue))
      ? roundSafe(Number(raw.todayValue))
      : null;
    const todayFormula = typeof raw.todayFormula === 'string' ? raw.todayFormula.trim() : '';
    const primaryStep = Number(raw.primaryStep) > 0 ? roundSafe(Number(raw.primaryStep)) : 1;
    const secondaryStep = Number(raw.secondaryStep) > 0 ? roundSafe(Number(raw.secondaryStep)) : 5;

    return {
      id: String(raw.id || `${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}__${row}`),
      row,
      category,
      location,
      name,
      hint,
      prev,
      todayValue,
      todayFormula,
      primaryStep,
      secondaryStep,
    };
  });

  return {
    spreadsheetTitle: String(data.spreadsheetTitle || 'Inventory Sheet').trim(),
    todaySheetName: String(data.todaySheetName || '').trim(),
    todaySheetExists: Boolean(data.todaySheetExists),
    sourceSheet: String(data.sourceSheet || '').trim(),
    sourceSheetId: data.sourceSheetId ?? null,
    priorSheet: String(data.priorSheet || data.sourceSheet || '').trim(),
    spreadsheetUrl: String(data.spreadsheetUrl || '').trim(),
    items: normalizedItems,
  };
}
