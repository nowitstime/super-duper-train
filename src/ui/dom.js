/**
 * Centralized DOM element lookup so UI modules stay decoupled from raw IDs.
 */
export function queryDom() {
  const byId = (id) => document.getElementById(id);

  return {
    // Top bar & progress
    topProgressBar: byId('top-progress-bar'),
    categoryBadge: byId('category-badge'),
    btnDemoBadge: byId('btn-demo-badge'),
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
    btnOpenSettings: byId('btn-open-settings'),
    btnCloseReview: byId('btn-close-review'),
    btnOpenWebhook: byId('btn-open-webhook'),
    reviewSubmitLabel: byId('review-submit-label'),
    btnOpenReset: byId('btn-open-reset'),

    // Submit / Webhook modal
    webhookModal: byId('webhook-modal'),
    webhookHeading: byId('webhook-heading'),
    webhookSubtitle: byId('webhook-subtitle'),
    webhookPreviewView: byId('webhook-preview-view'),
    webhookOverrideWarn: byId('webhook-override-warn'),
    webhookError: byId('webhook-error'),
    webhookEndpointLabel: byId('webhook-endpoint-label'),
    webhookJsonCode: byId('webhook-json-code'),
    submitSummary: byId('submit-summary'),
    webhookSuccessView: byId('webhook-success-view'),
    webhookSuccessTitle: byId('webhook-success-title'),
    webhookSuccessDesc: byId('webhook-success-desc'),
    btnOpenCreatedSheet: byId('btn-open-created-sheet'),
    openSheetLabel: byId('open-sheet-label'),
    webhookFooterPreview: byId('webhook-footer-preview'),
    webhookFooterSuccess: byId('webhook-footer-success'),
    btnCloseWebhook: byId('btn-close-webhook'),
    btnCancelWebhook: byId('btn-cancel-webhook'),
    btnCopyJson: byId('btn-copy-json'),
    btnSendWebhook: byId('btn-send-webhook'),
    sendWebhookLabel: byId('send-webhook-label'),
    sendWebhookSpinner: byId('send-webhook-spinner'),
    btnDoneWebhook: byId('btn-done-webhook'),

    // Reset modal
    resetModal: byId('reset-modal'),
    btnCancelReset: byId('btn-cancel-reset'),
    btnConfirmReset: byId('btn-confirm-reset'),

    // Settings modal
    settingsModal: byId('settings-modal'),
    btnCloseSettings: byId('btn-close-settings'),
    btnCancelSettings: byId('btn-cancel-settings'),
    settingsStatus: byId('settings-status'),
    settingsStatusText: byId('settings-status-text'),
    settingsError: byId('settings-error'),
    settingsConflictBox: byId('settings-conflict-box'),
    settingsConflictText: byId('settings-conflict-text'),
    btnSettingsConfirmDiscard: byId('btn-settings-confirm-discard'),
    settingsApiUrl: byId('settings-api-url'),
    settingsSecretKey: byId('settings-secret-key'),
    btnSettingsReload: byId('btn-settings-reload'),
    btnSettingsCopyLink: byId('btn-settings-copy-link'),
    btnSettingsDisconnect: byId('btn-settings-disconnect'),
    btnSettingsSave: byId('btn-settings-save'),
    settingsSaveLabel: byId('settings-save-label'),
    settingsSaveSpinner: byId('settings-save-spinner'),

    // Toast
    toast: byId('toast'),
    toastText: byId('toast-text'),
  };
}
