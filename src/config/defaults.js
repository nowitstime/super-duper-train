/**
 * Application defaults, constants, and demo inventory dataset.
 * Live items are loaded from Google Sheets via the configured Apps Script Web App URL.
 */

export const STORAGE_KEY = 'supply_tally_clicker_v4';
export const CONFIG_STORAGE_KEY = 'supply_tally_config_v1';

export const HOLD_MS = 450;

export const STEP_PRESETS = Object.freeze([
  0.25, 0.5, 1, 2, 4,
  5, 6, 8, 10, 12,
  16, 20, 24, 25, 50,
]);

/**
 * Optional fallback Google Apps Script Web App endpoint.
 * Prefer configuring via Settings or a ?api=... setup link rather than committing a live URL.
 */
export const DEFAULT_API_URL = '';

export const DEFAULT_ITEMS = Object.freeze([
  { id: 'bp_water',      category: 'Birthday Party', name: 'Bottled Water',        hint: 'Number of bottles (case of 24)', row: 12, prev: 72,   primaryStep: 24, secondaryStep: 1  },
  { id: 'bp_juice',      category: 'Birthday Party', name: 'Juice Boxes',          hint: 'Number of boxes (pack of 12)',   row: 13, prev: 36,   primaryStep: 12, secondaryStep: 1  },
  { id: 'bp_plates',     category: 'Birthday Party', name: 'Birthday Plates',      hint: 'Est. to Nearest 25',             row: 14, prev: 48.5, primaryStep: 24, secondaryStep: 12 },
  { id: 'fd_receipt',    category: 'Front Desk',     name: 'Receipt Paper Rolls',  hint: 'Number of Rolls',                row: 4,  prev: 8.5,  primaryStep: 1,  secondaryStep: 5  },
  { id: 'fd_wristbands', category: 'Front Desk',     name: 'Wristbands',           hint: 'Est. to nearest 1/2 package',    row: 5,  prev: 4,    primaryStep: 1,  secondaryStep: 5  },
  { id: 'fd_stickers',   category: 'Front Desk',     name: 'Birthday Stickers',    hint: 'Amount of Stickers',             row: 6,  prev: 240,  primaryStep: 24, secondaryStep: 1  },
  { id: 'fac_tp',        category: 'Facilities',     name: 'Toilet Paper',         hint: 'Number of Rolls',                row: 20, prev: 24,   primaryStep: 1,  secondaryStep: 5  },
  { id: 'fac_pt',        category: 'Facilities',     name: 'Paper Towels',         hint: 'Number of Rolls',                row: 21, prev: 12.5, primaryStep: 1,  secondaryStep: 5  },
  { id: 'fac_soap',      category: 'Facilities',     name: 'Hand Soap Refills',    hint: 'Number of Bottles',              row: 22, prev: 3.5,  primaryStep: 1,  secondaryStep: 5  },
]);
