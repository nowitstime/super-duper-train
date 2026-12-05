import { getItems, resetAllCounts } from '../core/state.js';
import { sfx } from '../services/audio.js';
import { buildWebhookPayload, submitWebhookPayload } from '../services/webhook.js';

/**
 * Webhook JSON payload modal & Reset Counts confirmation modal controllers.
 */
export function createModals(dom, { onResetComplete, showToast }) {
  let latestPayload = null;

  function isWebhookOpen() {
    return !dom.webhookModal.classList.contains('hidden');
  }

  function isResetOpen() {
    return !dom.resetModal.classList.contains('hidden');
  }

  function openWebhook() {
    const items = getItems();
    latestPayload = buildWebhookPayload();

    dom.webhookSubtitle.textContent = latestPayload.items.length > 0
      ? `${latestPayload.items.length} of ${items.length} items ready to sync & email`
      : 'Confirm at least 1 item before submitting';
    dom.webhookJsonCode.textContent = JSON.stringify(latestPayload, null, 2);
    dom.btnSendWebhook.disabled = latestPayload.items.length === 0;
    dom.webhookModal.classList.remove('hidden');
  }

  function closeWebhook() {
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
      showToast('Webhook JSON copied');
    } catch {
      showToast('Could not copy JSON');
    }
  }

  async function handleSendWebhook() {
    if (!latestPayload || latestPayload.items.length === 0) return;

    dom.btnSendWebhook.disabled = true;
    dom.sendWebhookLabel.textContent = 'Syncing Sheet...';
    dom.sendWebhookSpinner.classList.remove('hidden');

    try {
      const result = await submitWebhookPayload(latestPayload);
      closeWebhook();
      sfx.nextOrKeep();
      showToast(result.simulated ? 'Sheet updated & emailed! (Demo)' : 'Sheet updated & emailed!');
    } catch (err) {
      console.error('Webhook submission failed:', err);
      showToast('Sync failed — check webhook URL');
    } finally {
      dom.btnSendWebhook.disabled = false;
      dom.sendWebhookLabel.textContent = 'Send & Email Sheet';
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
