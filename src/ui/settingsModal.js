import { applyLiveCatalog, resetToDemoCatalog, state } from '../core/state.js';
import { sfx } from '../services/audio.js';
import { fetchLiveCatalog } from '../services/catalog.js';
import {
  buildShareableSetupLink,
  clearConnectionConfig,
  loadConnectionConfig,
  saveConnectionConfig,
} from '../services/config.js';

/**
 * Settings modal for configuring the Google Apps Script Web App URL, optional
 * shared secret key, live sheet reload, and one-tap team setup links.
 */
export function createSettingsModal(dom, { onCatalogUpdated, showToast }) {
  let isBusy = false;
  let pendingConflictCatalog = null;

  function isOpen() {
    return !dom.settingsModal.classList.contains('hidden');
  }

  function setError(message) {
    if (message) {
      dom.settingsError.textContent = message;
      dom.settingsError.classList.remove('hidden');
    } else {
      dom.settingsError.textContent = '';
      dom.settingsError.classList.add('hidden');
    }
  }

  function setConflict(catalog, currentSheet) {
    pendingConflictCatalog = catalog || null;
    if (catalog) {
      dom.settingsConflictText.textContent =
        `Sheet updated to "${catalog.sourceSheet}" (replacing "${currentSheet}"), but you have unsaved counts on this device.`;
      dom.settingsConflictBox.classList.remove('hidden');
    } else {
      dom.settingsConflictText.textContent = '';
      dom.settingsConflictBox.classList.add('hidden');
    }
  }

  function renderStatus() {
    const config = loadConnectionConfig();
    const hasUrl = Boolean(config.apiUrl);

    dom.settingsStatus.classList.remove('settings-status--demo', 'settings-status--live');
    if (hasUrl && state.isLive) {
      dom.settingsStatus.classList.add('settings-status--live');
      const tab = state.todaySheetExists && state.todaySheetName
        ? `${state.todaySheetName} (prev: ${state.priorSheet || 'none'})`
        : `${state.priorSheet || state.sourceSheet || 'Live Sheet'} (${state.items.length} items)`;
      dom.settingsStatusText.textContent = `Connected • ${tab}`;
    } else if (hasUrl) {
      dom.settingsStatus.classList.add('settings-status--demo');
      dom.settingsStatusText.textContent = 'URL saved — tap Save & Sync to pull items';
    } else {
      dom.settingsStatus.classList.add('settings-status--demo');
      dom.settingsStatusText.textContent = 'Demo Mode — paste Apps Script URL to connect';
    }

    dom.btnSettingsReload.classList.toggle('hidden', !hasUrl);
    dom.btnSettingsCopyLink.classList.toggle('hidden', !hasUrl);
    dom.btnSettingsDisconnect.classList.toggle('hidden', !hasUrl);
  }

  function setBusy(busy, label = 'Save & Sync Sheet') {
    isBusy = busy;
    dom.btnSettingsSave.disabled = busy;
    dom.btnSettingsReload.disabled = busy;
    dom.btnSettingsConfirmDiscard.disabled = busy;
    dom.settingsSaveLabel.textContent = label;
    dom.settingsSaveSpinner.classList.toggle('hidden', !busy);
  }

  function open() {
    const config = loadConnectionConfig();
    dom.settingsApiUrl.value = config.apiUrl;
    dom.settingsSecretKey.value = config.secretKey;
    setError('');
    if (!pendingConflictCatalog) {
      setConflict(null);
    }
    renderStatus();
    dom.settingsModal.classList.remove('hidden');
  }

  function close() {
    if (isBusy) return;
    dom.settingsModal.classList.add('hidden');
  }

  async function syncWithConfig(config, { forceDiscardCounts = false } = {}) {
    if (!config.apiUrl) {
      setError('Paste your deployed Apps Script Web App URL (ending in /exec).');
      return;
    }

    setError('');
    setConflict(null);
    setBusy(true, 'Syncing Sheet...');

    try {
      const catalog = await fetchLiveCatalog(config);
      const result = applyLiveCatalog(catalog, { forceDiscardCounts });

      if (result.conflict) {
        setConflict(catalog, result.currentSheet);
        showToast('Unsaved local taps preserved');
        return;
      }

      sfx.nextOrKeep();
      renderStatus();
      onCatalogUpdated();
      showToast(
        result.hydratedCount > 0
          ? `Restored ${result.hydratedCount} of ${result.count} counts from ${result.todaySheetName}`
          : `Loaded ${result.count} items (prev: ${result.priorSheet || result.sourceSheet})`,
      );
      dom.settingsModal.classList.add('hidden');
    } catch (err) {
      console.error('Failed to sync live catalog:', err);
      setError(err && err.message ? err.message : 'Could not reach Apps Script Web App.');
    } finally {
      setBusy(false, 'Save & Sync Sheet');
    }
  }

  async function handleSaveAndSync() {
    if (isBusy) return;
    const apiUrl = dom.settingsApiUrl.value.trim();
    const secretKey = dom.settingsSecretKey.value.trim();

    if (!apiUrl) {
      setError('Please enter your Apps Script Web App URL.');
      dom.settingsApiUrl.focus();
      return;
    }

    if (!/^https?:\/\//i.test(apiUrl)) {
      setError('URL must start with https:// (copy the Web App URL ending in /exec).');
      dom.settingsApiUrl.focus();
      return;
    }

    const saved = saveConnectionConfig({ apiUrl, secretKey });
    renderStatus();
    await syncWithConfig(saved);
  }

  async function handleReload() {
    if (isBusy) return;
    const config = loadConnectionConfig();
    await syncWithConfig(config);
  }

  function handleConfirmDiscardConflict() {
    if (!pendingConflictCatalog || isBusy) return;
    const catalog = pendingConflictCatalog;
    const result = applyLiveCatalog(catalog, { forceDiscardCounts: true });
    setConflict(null);
    sfx.nextOrKeep();
    renderStatus();
    onCatalogUpdated();
    showToast(`Loaded ${result.count} items from ${result.sourceSheet}`);
    dom.settingsModal.classList.add('hidden');
  }

  async function handleCopySetupLink() {
    const apiUrl = dom.settingsApiUrl.value.trim() || loadConnectionConfig().apiUrl;
    const secretKey = dom.settingsSecretKey.value.trim() || loadConnectionConfig().secretKey;
    const link = buildShareableSetupLink({ apiUrl, secretKey });
    if (!link) return;

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        const ta = document.createElement('textarea');
        ta.value = link;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      sfx.secondaryTap();
      showToast('Team setup link copied');
    } catch {
      showToast('Could not copy setup link');
    }
  }

  function handleDisconnect() {
    if (isBusy) return;
    clearConnectionConfig();
    resetToDemoCatalog();
    setConflict(null);
    setError('');
    dom.settingsApiUrl.value = '';
    dom.settingsSecretKey.value = '';
    renderStatus();
    onCatalogUpdated();
    sfx.clear();
    showToast('Disconnected • Demo Mode');
  }

  function setPendingConflict(catalog, currentSheet) {
    setConflict(catalog, currentSheet);
  }

  // Bind controls
  dom.btnCloseSettings.addEventListener('click', close);
  dom.btnCancelSettings.addEventListener('click', close);
  dom.btnSettingsSave.addEventListener('click', handleSaveAndSync);
  dom.btnSettingsReload.addEventListener('click', handleReload);
  dom.btnSettingsCopyLink.addEventListener('click', handleCopySetupLink);
  dom.btnSettingsDisconnect.addEventListener('click', handleDisconnect);
  dom.btnSettingsConfirmDiscard.addEventListener('click', handleConfirmDiscardConflict);
  dom.settingsModal.addEventListener('click', (e) => {
    if (e.target === dom.settingsModal) close();
  });

  return {
    open,
    close,
    isOpen,
    renderStatus,
    setPendingConflict,
  };
}
