/**
 * Centralized DOM element lookup so UI modules stay decoupled from raw IDs.
 */
export function queryDom() {
  const byId = (id) => document.getElementById(id);

  return {
    // Top bar & progress
    topProgressBar: byId('top-progress-bar'),
    categoryBadge: byId('category-badge'),
    btnSoundToggle: byId('btn-sound-toggle'),
    iconSoundOn: byId('icon-sound-on'),
    iconSoundOff: byId('icon-sound-off'),
    soundLabel: byId('sound-label'),
    btnProgressPill: byId('btn-progress-pill'),
    headerProgressText: byId('header-progress-text'),

    // Center readout
    itemName: byId('item-name'),
    itemSubtitle: byId('item-subtitle'),
    countDisplay: byId('count-display'),
    formulaLine: byId('formula-line'),
    btnLoadPrev: byId('btn-load-prev'),
    prevPillText: byId('prev-pill-text'),

    // Action pad
    btnPrimary: byId('btn-primary'),
    primaryBtnValue: byId('primary-btn-value'),
    primaryHoldBar: byId('primary-hold-bar'),

    btnSecondary: byId('btn-secondary'),
    secondaryBtnValue: byId('secondary-btn-value'),
    secondaryHoldBar: byId('secondary-hold-bar'),

    btnHalf: byId('btn-half'),

    btnUndo: byId('btn-undo'),
    undoBtnValue: byId('undo-btn-value'),
    undoBtnHint: byId('undo-btn-hint'),
    undoHoldBar: byId('undo-hold-bar'),

    // Bottom navigation
    btnPrev: byId('btn-prev'),
    btnNext: byId('btn-next'),
    nextBtnLabel: byId('next-btn-label'),

    // Step picker bottom sheet
    stepSheet: byId('step-sheet'),
    stepSheetBackdropHit: byId('step-sheet-backdrop-hit'),
    btnCloseStepSheet: byId('btn-close-step-sheet'),
    stepSheetRole: byId('step-sheet-role'),
    stepSheetItemName: byId('step-sheet-item-name'),
    stepPresetGrid: byId('step-preset-grid'),
    stepCustomInput: byId('step-custom-input'),
    btnSaveCustomStep: byId('btn-save-custom-step'),

    // Review overlay
    reviewOverlay: byId('review-overlay'),
    reviewSubtitle: byId('review-subtitle'),
    reviewList: byId('review-list'),
    btnCloseReview: byId('btn-close-review'),
    btnOpenWebhook: byId('btn-open-webhook'),
    btnOpenReset: byId('btn-open-reset'),

    // Webhook modal
    webhookModal: byId('webhook-modal'),
    webhookSubtitle: byId('webhook-subtitle'),
    webhookJsonCode: byId('webhook-json-code'),
    btnCloseWebhook: byId('btn-close-webhook'),
    btnCancelWebhook: byId('btn-cancel-webhook'),
    btnCopyJson: byId('btn-copy-json'),
    btnSendWebhook: byId('btn-send-webhook'),
    sendWebhookLabel: byId('send-webhook-label'),
    sendWebhookSpinner: byId('send-webhook-spinner'),

    // Reset modal
    resetModal: byId('reset-modal'),
    btnCancelReset: byId('btn-cancel-reset'),
    btnConfirmReset: byId('btn-confirm-reset'),

    // Toast
    toast: byId('toast'),
    toastText: byId('toast-text'),
  };
}
