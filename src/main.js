import {
  addStepToCurrent,
  applyLiveCatalog,
  clearCurrentItem,
  confirmKeepIfUntouched,
  getCurrentItem,
  getItems,
  getItemSteps,
  loadPrevForCurrent,
  loadState,
  markStepsSynced,
  rolloverIfNewDay,
  setCurrentIndex,
  state,
  toggleSound,
  undoOrConfirmZeroCurrent,
} from './core/state.js';
import { initAudioUnlock, sfx } from './services/audio.js';
import { fetchLiveCatalog } from './services/catalog.js';
import { applySetupParamsFromUrl, loadConnectionConfig } from './services/config.js';
import { postPendingSteps } from './services/webhook.js';
import { createCardView } from './ui/cardView.js';
import { queryDom } from './ui/dom.js';
import { bindTapAndHold } from './ui/gestures.js';
import { createModals } from './ui/modals.js';
import { createReviewOverlay } from './ui/reviewOverlay.js';
import { createSettingsModal } from './ui/settingsModal.js';
import { createStepSheet } from './ui/stepSheet.js';
import { createToastController } from './ui/toast.js';

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service worker registration skipped:', err);
    });
  });
}

function bootstrap() {
  const dom = queryDom();
  const showToast = createToastController(dom);
  const cardView = createCardView(dom);

  // Save changed button steps to the sheet right away; if offline they stay pending
  // on this phone and go up with the next successful sync or submit.
  async function syncPendingSteps() {
    try {
      const sent = await postPendingSteps();
      if (sent) markStepsSynced(sent);
    } catch (err) {
      console.warn('Step sync deferred:', err);
    }
  }

  const stepSheet = createStepSheet(dom, {
    onUpdated: () => {
      cardView.renderCard(false);
      syncPendingSteps();
    },
    showToast,
  });

  let modals;
  let settingsModal;
  let reviewOverlay;

  function refreshAllViews() {
    cardView.renderCard(false);
    if (reviewOverlay && reviewOverlay.isOpen()) {
      reviewOverlay.render();
    }
  }

  reviewOverlay = createReviewOverlay(dom, {
    onClose: () => cardView.renderCard(false),
    onOpenWebhook: () => modals.openWebhook(),
    onOpenReset: () => modals.openReset(),
    onOpenSettings: () => settingsModal.open(),
  });

  modals = createModals(dom, {
    onResetComplete: refreshAllViews,
    onJumpToItem: (idx) => {
      setCurrentIndex(idx);
      if (reviewOverlay.isOpen()) reviewOverlay.close();
      cardView.renderCard(false);
    },
    onSubmitComplete: () => {
      if (reviewOverlay.isOpen()) {
        reviewOverlay.close();
      }
      cardView.renderCard(false);
    },
    showToast,
  });

  settingsModal = createSettingsModal(dom, {
    onCatalogUpdated: refreshAllViews,
    showToast,
  });

  // ---- Background Sync with Google Sheets ----
  let lastSyncAt = 0;
  let syncing = false;

  function anyOverlayOpen() {
    return stepSheet.isOpen() || reviewOverlay.isOpen() || modals.isWebhookOpen()
      || modals.isResetOpen() || settingsModal.isOpen();
  }

  // A new day with nothing unsaved starts a fresh count, even with no connection
  function checkNewDay() {
    if (rolloverIfNewDay()) {
      refreshAllViews();
      showToast('New day — fresh count started');
      return true;
    }
    return false;
  }

  async function syncSheetOnStartup({ announceSuccess = false } = {}) {
    const config = loadConnectionConfig();
    checkNewDay();
    if (!config.apiUrl || syncing) return;
    syncing = true;
    lastSyncAt = Date.now();

    try {
      const catalog = await fetchLiveCatalog(config);
      const result = applyLiveCatalog(catalog, { forceDiscardCounts: false });

      if (result.conflict) {
        settingsModal.setPendingConflict(catalog, result.currentSheet);
        showToast(`New tab "${catalog.sourceSheet}" ready — open Settings to reload`);
        return;
      }

      refreshAllViews();
      syncPendingSteps();
      // Stay quiet on routine re-syncs; only speak up when something actually changed
      if (result.newFromSheet > 0) {
        showToast(`Picked up ${result.newFromSheet} count${result.newFromSheet === 1 ? '' : 's'} from ${result.todaySheetName}`);
      } else if (announceSuccess) {
        showToast(`Synced ${result.count} items (prev: ${result.priorSheet || result.sourceSheet})`);
      }
    } catch (err) {
      console.warn('Startup sheet sync skipped (offline or unreachable):', err);
      if (announceSuccess) {
        showToast('Saved link — sync failed (check connection or Settings)');
      }
    } finally {
      syncing = false;
    }
  }

  // Phones keep installed apps suspended for days: re-check the date and the sheet
  // whenever the app comes back on screen (not mid-dialog, at most once a minute).
  function onResume() {
    if (document.visibilityState !== 'visible') return;
    const rolled = checkNewDay();
    if (anyOverlayOpen()) return;
    if (rolled || Date.now() - lastSyncAt > 60 * 1000) {
      syncSheetOnStartup();
    }
  }
  document.addEventListener('visibilitychange', onResume);
  window.addEventListener('pageshow', onResume);
  window.addEventListener('focus', onResume);
  setInterval(() => { if (document.visibilityState === 'visible') checkNewDay(); }, 60 * 1000);

  // ---- Counting & Navigation Actions ----
  function handlePrimaryTap() {
    const { primaryStep } = getItemSteps(getCurrentItem());
    addStepToCurrent(primaryStep);
    sfx.primaryTap();
    cardView.renderCard(true);
  }

  function handleSecondaryTap() {
    const { secondaryStep } = getItemSteps(getCurrentItem());
    addStepToCurrent(secondaryStep);
    sfx.secondaryTap();
    cardView.renderCard(true);
  }

  function handleUndoTap() {
    undoOrConfirmZeroCurrent();
    sfx.undoTap();
    cardView.renderCard(true);
  }

  function handleClearCurrentItem() {
    const item = clearCurrentItem();
    sfx.clear();
    cardView.renderCard(true);
    showToast(`Cleared ${item.name}`);
  }

  function handleLoadPrev() {
    loadPrevForCurrent();
    sfx.secondaryTap();
    cardView.renderCard(true);
  }

  function handleNextOrKeep() {
    confirmKeepIfUntouched();
    sfx.nextOrKeep();

    const items = getItems();
    if (state.currentIndex < items.length - 1) {
      setCurrentIndex(state.currentIndex + 1);
      cardView.renderCard(false);
    } else {
      reviewOverlay.open();
    }
  }

  function handlePrev() {
    if (state.currentIndex <= 0) return;
    setCurrentIndex(state.currentIndex - 1);
    sfx.navBack();
    cardView.renderCard(false);
  }

  // ---- Event Bindings ----
  bindTapAndHold(dom.btnPrimary, dom.primaryHoldBar, handlePrimaryTap, () => stepSheet.open('primary'));
  bindTapAndHold(dom.btnSecondary, dom.secondaryHoldBar, handleSecondaryTap, () => stepSheet.open('secondary'));
  bindTapAndHold(dom.btnUndo, dom.undoHoldBar, handleUndoTap, handleClearCurrentItem);

  dom.btnLoadPrev.addEventListener('click', handleLoadPrev);
  dom.btnDemoBadge.addEventListener('click', () => {
    sfx.navBack();
    settingsModal.open();
  });
  dom.btnProgressPill.addEventListener('click', () => {
    sfx.navBack();
    reviewOverlay.open();
  });

  dom.btnSoundToggle.addEventListener('click', () => {
    const enabled = toggleSound();
    cardView.renderSoundButton();
    if (enabled) sfx.primaryTap();
    showToast(enabled ? 'Sound & haptics ON' : 'Sound & haptics OFF');
  });

  dom.btnPrev.addEventListener('click', handlePrev);
  dom.btnNext.addEventListener('click', handleNextOrKeep);

  // ---- Keyboard Shortcuts (Desktop Testing & Accessibility) ----
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (settingsModal.isOpen()) {
        settingsModal.close();
      } else if (modals.isResetOpen()) {
        modals.closeReset();
      } else if (modals.isWebhookOpen()) {
        modals.closeWebhook();
      } else if (stepSheet.isOpen()) {
        stepSheet.close();
      } else if (reviewOverlay.isOpen()) {
        reviewOverlay.close();
      }
      return;
    }

    const overlayOpen =
      stepSheet.isOpen() ||
      reviewOverlay.isOpen() ||
      modals.isWebhookOpen() ||
      modals.isResetOpen() ||
      settingsModal.isOpen();

    if (overlayOpen) return;

    if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=' || e.key === ' ') {
      e.preventDefault();
      handlePrimaryTap();
    } else if (e.key === 's' || e.key === 'S') {
      handleSecondaryTap();
    } else if (e.key === 'ArrowDown' || e.key === '-' || e.key === 'Backspace') {
      handleUndoTap();
    } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
      handleNextOrKeep();
    } else if (e.key === 'ArrowLeft') {
      handlePrev();
    }
  });

  // ---- Initialize ----
  initAudioUnlock();
  loadState();
  const setupResult = applySetupParamsFromUrl();
  cardView.renderCard(false);
  registerServiceWorker();

  // Pull latest live catalog from Google Sheets (non-blocking, keeps instant offline cache)
  syncSheetOnStartup({ announceSuccess: setupResult.applied || !state.isLive });
}

bootstrap();
