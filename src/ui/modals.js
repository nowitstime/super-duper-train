import { getItems, resetAllCounts, rolloverAfterSubmit } from '../core/state.js';
import { sfx } from '../services/audio.js';
import { isSheetConfigured } from '../services/config.js';
import { buildWebhookPayload, submitWebhookPayload } from '../services/webhook.js';

/**
 * Create Weekly Sheet modal (preview, retryable error handling, post-submit rollover & Open Sheet)
 * plus Reset Counts confirmation modal.
 */
export function createModals(dom, { onResetComplete, onSubmitComplete, showToast }) {
  let latestPayload = null;
  let isSubmitting = false;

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

  function showSuccessMode(result) {
    dom.webhookPreviewView.classList.add('hidden');
    dom.webhookFooterPreview.classList.add('hidden');
    dom.webhookSuccessView.classList.remove('hidden');
    dom.webhookFooterSuccess.classList.remove('hidden');

    const tabName = result.sheetName || 'Weekly Inventory';
    dom.webhookSuccessTitle.textContent = result.simulated
      ? `${tabName} (Demo Preview)`
      : `${tabName} Created!`;
    dom.webhookSuccessDesc.textContent = result.simulated
      ? `Simulated ${result.updatedCount} items. Connect your Apps Script URL in Settings to write live tabs.`
      : `Saved ${result.updatedCount} items to Tab 1 and hid older inventory tabs. Next week's baseline is ready.`;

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
    setError('');
    showPreviewMode();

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
    dom.sendWebhookLabel.textContent = configured ? 'Create Weekly Sheet' : 'Simulate Submit';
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

    isSubmitting = true;
    setError('');
    dom.btnSendWebhook.disabled = true;
    dom.btnCancelWebhook.disabled = true;
    dom.sendWebhookLabel.textContent = 'Creating Sheet...';
    dom.sendWebhookSpinner.classList.remove('hidden');

    try {
      const result = await submitWebhookPayload(latestPayload);

      // Rollover counts to next week's baseline immediately on success
      rolloverAfterSubmit(latestPayload.items, {
        sheetName: result.sheetName,
        sheetUrl: result.sheetUrl,
      });

      sfx.nextOrKeep();
      showSuccessMode(result);
      if (onSubmitComplete) onSubmitComplete(result);
      showToast(result.simulated ? 'Demo rollover complete' : `Created ${result.sheetName}`);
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
