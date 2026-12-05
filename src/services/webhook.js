import { WEBHOOK_URL } from '../config/defaults.js';
import { buildFormulaInfo, getEntryTotal } from '../core/formula.js';
import { getEntry, getItems } from '../core/state.js';

/**
 * Builds the Google Apps Script webhook payload for all confirmed items.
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
    items,
  };
}

/**
 * Submits the payload to the configured Apps Script webhook,
 * or runs a 1-second local simulation when WEBHOOK_URL is not configured yet.
 */
export async function submitWebhookPayload(payload) {
  if (!WEBHOOK_URL) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return { simulated: true, ok: true };
  }

  const response = await fetch(WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Webhook responded with HTTP ${response.status}`);
  }

  return { simulated: false, ok: true };
}
