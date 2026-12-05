import { getEntryTotal } from '../core/formula.js';
import { formatNum } from '../core/math.js';
import {
  getEntry,
  getItems,
  markSubmittedToday,
  markTodaySheetExists,
  resetAllCounts,
  state,
  todaySheetName,
} from '../core/state.js';
import { sfx } from '../services/audio.js';
import { isSheetConfigured } from '../services/config.js';
import { buildWebhookPayload, submitWebhookPayload } from '../services/webhook.js';

/**
 * Create/Update Weekly Sheet modal (with same-day resubmit override prompt,
 * retryable error handling, preserved partial progress & Open Sheet button)
 * plus Reset Counts confirmation modal.
 */
/**
 * Plain-language summary of what a submit will write: totals by status, what's out,
 * what dropped most since last week, and what's still uncounted (tap to jump there).
 */
function renderSubmitSummary(container, payload, { onJumpToItem }) {
  const items = getItems();
  const groups = { counted: [], kept: [], out: [], blank: [] };
  const drops = [];

  items.forEach((item, idx) => {
    const entry = getEntry(item.id);
    if (!entry.touched) {
      groups.blank.push({ item, idx });
      return;
    }
    const total = getEntryTotal(entry);
    if (total === 0) groups.out.push({ item, idx });
    else if (entry.keptPrev) groups.kept.push({ item, idx });
    else groups.counted.push({ item, idx });
    if (item.prev > 0 && total < item.prev) {
      drops.push({ item, idx, total, diff: item.prev - total, pct: (item.prev - total) / item.prev });
    }
  });
  drops.sort((a, b) => b.pct - a.pct);

  container.textContent = '';

  const stats = document.createElement('div');
  stats.className = 'summary-stats';
  [
    ['Counted', groups.counted.length, 'counted'],
    ['Kept from last week', groups.kept.length, 'kept'],
    ['Out of stock', groups.out.length, 'out'],
    ['Not counted', groups.blank.length, 'blank'],
  ].forEach(([label, n, mod]) => {
    const tile = document.createElement('div');
    tile.className = `summary-tile summary-tile--${mod}`;
    const num = document.createElement('div');
    num.className = 'summary-tile__num tabular-nums';
    num.textContent = String(n);
    const lab = document.createElement('div');
    lab.className = 'summary-tile__label';
    lab.textContent = label;
    tile.append(num, lab);
    stats.appendChild(tile);
  });
  container.appendChild(stats);

  function section(title, note, rows, renderRight) {
    if (!rows.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'summary-section';
    const h = document.createElement('div');
    h.className = 'summary-section__title';
    h.textContent = title;
    wrap.appendChild(h);
    if (note) {
      const p = document.createElement('div');
      p.className = 'summary-section__note';
      p.textContent = note;
      wrap.appendChild(p);
    }
    rows.forEach((r) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hw-btn summary-row';
      const name = document.createElement('span');
      name.className = 'summary-row__name truncate';
      name.textContent = r.item.name;
      const right = document.createElement('span');
      right.className = 'summary-row__val tabular-nums';
      right.textContent = renderRight(r);
      btn.append(name, right);
      btn.addEventListener('click', () => onJumpToItem(r.idx));
      wrap.appendChild(btn);
    });
    container.appendChild(wrap);
  }

  section('Out of stock', '', groups.out, () => '0');
  section('Down the most since last week', '', drops.slice(0, 5),
    (r) => `${formatNum(r.item.prev)} → ${formatNum(r.total)}`);
  section(
    'Not counted yet',
    payload.clearItems.length
      ? `Left blank. ${payload.clearItems.length} already saved today will be cleared. Tap one to count it.`
      : 'These will be left blank. Tap one to go count it.',
    groups.blank,
    (r) => `last ${formatNum(r.item.prev)}`,
  );
}

export function createModals(dom, { onResetComplete, onSubmitComplete, onJumpToItem, showToast }) {
  let latestPayload = null;
  let isSubmitting = false;
  let needsOverrideConfirm = false;

  function isWebhookOpen() {
    return !dom.webhookModal.classList.contains('hidden');
  }

  function isResetOpen() {
    return !dom.resetModal.classList.contains('hidden');
  }

  function showPreviewMode() {
    dom.webhookPreviewView.classList.remove('hidden');
    dom.webhookFooterPreview.classList.remove('hidden');
    dom.webhookSuccessView.classList.add('hidden');
    dom.webhookFooterSuccess.classList.add('hidden');
  }

  function applyOverridePromptState(sheetName, configured) {
    if (needsOverrideConfirm && configured) {
      dom.webhookHeading.textContent = 'Resubmit Today\'s Sheet?';
      dom.webhookOverrideWarn.textContent =
        `${sheetName} was already saved today. This updates the items below in place; anything a teammate saved today that you didn't change stays as-is.`;
      dom.webhookOverrideWarn.classList.remove('hidden');
      dom.sendWebhookLabel.textContent = `Override ${sheetName}`;
    } else {
      dom.webhookHeading.textContent = 'Create Weekly Sheet';
      dom.webhookOverrideWarn.textContent = '';
      dom.webhookOverrideWarn.classList.add('hidden');
      dom.sendWebhookLabel.textContent = configured ? 'Create Weekly Sheet' : 'Simulate Submit';
    }
  }

  function showSuccessMode(result, totalItems) {
    dom.webhookPreviewView.classList.add('hidden');
    dom.webhookFooterPreview.classList.add('hidden');
    dom.webhookSuccessView.classList.remove('hidden');
    dom.webhookFooterSuccess.classList.remove('hidden');

    const tabName = result.sheetName || 'Weekly Inventory';
    const remaining = Math.max(0, totalItems - result.updatedCount);

    if (result.simulated) {
      dom.webhookHeading.textContent = 'Demo Preview';
      dom.webhookSuccessTitle.textContent = `${tabName} (Demo)`;
      dom.webhookSuccessDesc.textContent =
        `Simulated ${result.updatedCount} of ${totalItems} items. Connect your Apps Script URL in Settings to sync live.`;
    } else {
      dom.webhookHeading.textContent = result.updated ? 'Sheet Updated' : 'Sheet Created';
      dom.webhookSuccessTitle.textContent = result.updated
        ? `${tabName} Updated!`
        : `${tabName} Created!`;
      dom.webhookSuccessDesc.textContent = remaining > 0
        ? `Saved ${result.updatedCount} of ${totalItems} items (${remaining} still blank). Your progress stays loaded — finish the rest and resubmit anytime today.`
        : `All ${result.updatedCount} items saved to ${tabName} at Tab 1. Older inventory tabs are hidden.`;
    }

    if (result.sheetUrl) {
      dom.btnOpenCreatedSheet.href = result.sheetUrl;
      dom.openSheetLabel.textContent = `Open ${tabName} in Sheets`;
      dom.btnOpenCreatedSheet.classList.remove('hidden');
    } else {
      dom.btnOpenCreatedSheet.classList.add('hidden');
    }
  }

  function setError(message) {
    if (message) {
      dom.webhookError.textContent = message;
      dom.webhookError.classList.remove('hidden');
    } else {
      dom.webhookError.textContent = '';
      dom.webhookError.classList.add('hidden');
    }
  }

  function openWebhook() {
    const items = getItems();
    const configured = isSheetConfigured();
    latestPayload = buildWebhookPayload();
    // Only "resubmit" when the tab we know about really is today's
    needsOverrideConfirm = configured && Boolean(state.todaySheetExists)
      && state.todaySheetName === todaySheetName();

    setError('');
    showPreviewMode();
    applyOverridePromptState(latestPayload.sheetName, configured);

    const untouchedCount = items.length - latestPayload.items.length;
    const hasChanges = latestPayload.items.length > 0 || latestPayload.clearItems.length > 0;
    if (!hasChanges) {
      dom.webhookSubtitle.textContent = 'Confirm at least 1 item before submitting';
    } else if (untouchedCount > 0) {
      dom.webhookSubtitle.textContent = `${latestPayload.items.length} of ${items.length} items → ${latestPayload.sheetName} (${untouchedCount} blank)`;
    } else {
      dom.webhookSubtitle.textContent = `All ${items.length} items → ${latestPayload.sheetName}`;
    }

    dom.webhookEndpointLabel.textContent = configured
      ? 'POST Apps Script Web App'
      : 'DEMO MODE (not connected)';
    dom.webhookJsonCode.textContent = JSON.stringify(latestPayload, null, 2);
    renderSubmitSummary(dom.submitSummary, latestPayload, {
      onJumpToItem: (idx) => {
        closeWebhook();
        if (onJumpToItem) onJumpToItem(idx);
      },
    });
    dom.btnSendWebhook.disabled = !hasChanges;
    dom.sendWebhookSpinner.classList.add('hidden');
    dom.webhookModal.classList.remove('hidden');
  }

  function closeWebhook() {
    if (isSubmitting) return;
    dom.webhookModal.classList.add('hidden');
  }

  async function copyJsonPayload() {
    const text = dom.webhookJsonCode.textContent || '';
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast('Payload JSON copied');
    } catch {
      showToast('Could not copy JSON');
    }
  }

  async function handleSendWebhook() {
    if (!latestPayload || isSubmitting) return;
    if (latestPayload.items.length === 0 && latestPayload.clearItems.length === 0) return;

    const configured = isSheetConfigured();
    const totalItems = getItems().length;

    isSubmitting = true;
    setError('');
    dom.btnSendWebhook.disabled = true;
    dom.btnCancelWebhook.disabled = true;
    dom.sendWebhookLabel.textContent = needsOverrideConfirm ? 'Updating Sheet...' : 'Creating Sheet...';
    dom.sendWebhookSpinner.classList.remove('hidden');

    try {
      const result = await submitWebhookPayload(latestPayload, {
        overwriteIfExists: needsOverrideConfirm,
      });

      // Server detected today's tab already exists (e.g. created from another device) -> ask to confirm override
      if (result.exists) {
        needsOverrideConfirm = true;
        markTodaySheetExists({
          sheetName: result.sheetName,
          sheetUrl: result.sheetUrl,
        });
        applyOverridePromptState(result.sheetName, configured);
        showToast(`${result.sheetName} exists — tap Override to update`);
        return;
      }

      // Mark saved for today while preserving active progress & prior-week baselines
      markSubmittedToday({
        sheetName: result.sheetName,
        sheetUrl: result.sheetUrl,
        submittedIds: latestPayload.items.map((it) => it.id),
        clearedIds: latestPayload.clearItems.map((it) => it.id),
      });

      sfx.nextOrKeep();
      showSuccessMode(result, totalItems);
      if (onSubmitComplete) onSubmitComplete(result);
      showToast(
        result.simulated
          ? 'Demo submit complete'
          : (result.updated ? `Updated ${result.sheetName}` : `Created ${result.sheetName}`),
      );
    } catch (err) {
      console.error('Weekly sheet submission failed:', err);
      const msg = err && err.message ? err.message : 'Network error while reaching Google Sheets.';
      setError(`${msg} Your local counts are still saved — tap Retry when back online.`);
      dom.sendWebhookLabel.textContent = 'Retry Submit';
      showToast('Submit failed — local counts kept');
    } finally {
      isSubmitting = false;
      dom.btnSendWebhook.disabled = false;
      dom.btnCancelWebhook.disabled = false;
      dom.sendWebhookSpinner.classList.add('hidden');
    }
  }

  function openReset() {
    dom.resetModal.classList.remove('hidden');
  }

  function closeReset() {
    dom.resetModal.classList.add('hidden');
  }

  function handleConfirmReset() {
    resetAllCounts();
    closeReset();
    sfx.clear();
    onResetComplete();
    showToast('Counts reset • Custom steps kept');
  }

  // Bind webhook modal controls
  dom.btnCloseWebhook.addEventListener('click', closeWebhook);
  dom.btnCancelWebhook.addEventListener('click', closeWebhook);
  dom.btnDoneWebhook.addEventListener('click', closeWebhook);
  dom.btnCopyJson.addEventListener('click', copyJsonPayload);
  dom.btnSendWebhook.addEventListener('click', handleSendWebhook);
  dom.webhookModal.addEventListener('click', (e) => {
    if (e.target === dom.webhookModal) closeWebhook();
  });

  // Bind reset modal controls
  dom.btnCancelReset.addEventListener('click', closeReset);
  dom.btnConfirmReset.addEventListener('click', handleConfirmReset);
  dom.resetModal.addEventListener('click', (e) => {
    if (e.target === dom.resetModal) closeReset();
  });

  return {
    openWebhook,
    closeWebhook,
    isWebhookOpen,
    openReset,
    closeReset,
    isResetOpen,
  };
}
