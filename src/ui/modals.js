import {
  getItems,
  markSubmittedToday,
  markTodaySheetExists,
  resetAllCounts,
  state,
} from '../core/state.js';
import { sfx } from '../services/audio.js';
import { isSheetConfigured } from '../services/config.js';
import { buildWebhookPayload, submitWebhookPayload } from '../services/webhook.js';

/**
 * Create/Update Weekly Sheet modal (with same-day resubmit override prompt,
 * retryable error handling, preserved partial progress & Open Sheet button)
 * plus Reset Counts confirmation modal.
 */
export function createModals(dom, { onResetComplete, onSubmitComplete, showToast }) {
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
        `${sheetName} already exists for today. Resubmitting will override today's counts in-place (your prior week's sheet stays unchanged).`;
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
    needsOverrideConfirm = configured && Boolean(state.todaySheetExists);

    setError('');
    showPreviewMode();
    applyOverridePromptState(latestPayload.sheetName, configured);

    const untouchedCount = items.length - latestPayload.items.length;
    if (latestPayload.items.length === 0) {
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
    dom.btnSendWebhook.disabled = latestPayload.items.length === 0;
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
    if (!latestPayload || latestPayload.items.length === 0 || isSubmitting) return;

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
