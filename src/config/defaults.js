/**
 * Application defaults, constants, and sample inventory dataset.
 * Replace or extend DEFAULT_ITEMS when connecting your live inventory catalog.
 */

export const STORAGE_KEY = 'supply_tally_clicker_v3';

export const HOLD_MS = 450;

export const STEP_PRESETS = Object.freeze([
  0.5, 1, 2, 4, 6, 8, 10, 12, 16, 20, 24, 36, 48,
]);

/**
 * Optional Google Apps Script Web App endpoint.
 * Leave empty to run in local simulation / preview mode.
 */
export const WEBHOOK_URL = '';

export const DEFAULT_ITEMS = Object.freeze([
  { id: 'bp_water',      category: 'Birthday Party', name: 'Bottled Water',        row: 12, prev: 72,   primaryStep: 24, secondaryStep: 1  },
  { id: 'bp_juice',      category: 'Birthday Party', name: 'Juice Boxes',          row: 13, prev: 36,   primaryStep: 12, secondaryStep: 1  },
  { id: 'bp_plates',     category: 'Birthday Party', name: 'Birthday Plates',      row: 14, prev: 48.5, primaryStep: 24, secondaryStep: 1  },
  { id: 'fd_receipt',    category: 'Front Desk',     name: 'Receipt Paper Rolls',  row: 4,  prev: 8.5,  primaryStep: 1,  secondaryStep: 10 },
  { id: 'fd_wristbands', category: 'Front Desk',     name: 'Wristbands Box',       row: 5,  prev: 4,    primaryStep: 1,  secondaryStep: 5  },
  { id: 'fd_stickers',   category: 'Front Desk',     name: 'Museum Sticker Rolls', row: 6,  prev: 2.5,  primaryStep: 1,  secondaryStep: 6  },
  { id: 'fac_tp',        category: 'Facilities',     name: 'Toilet Paper',         row: 20, prev: 24,   primaryStep: 12, secondaryStep: 1  },
  { id: 'fac_pt',        category: 'Facilities',     name: 'Paper Towels',         row: 21, prev: 12.5, primaryStep: 6,  secondaryStep: 1  },
  { id: 'fac_soap',      category: 'Facilities',     name: 'Hand Soap Refills',    row: 22, prev: 3.5,  primaryStep: 1,  secondaryStep: 4  },
]);
