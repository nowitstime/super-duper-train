/**
 * Supply Tally — Google Apps Script Backend
 *
 * Bound to: "Copy of Inventory Sheet Museum" (or any compatible VES Inventory Sheet)
 *
 * Endpoints:
 *   GET  ?key=<optional-secret>
 *        Reads the latest visible "MM/DD Inventory" tab, auto-detects sections and
 *        items (Col A = Item, Col B = How to Estimate, Col C = Amount Remaining),
 *        merges saved per-item custom steps from ScriptProperties, and returns JSON.
 *
 *   POST (Content-Type: text/plain with JSON body to avoid CORS preflight)
 *        Duplicates the latest inventory tab to Tab 1 (far left) named "MM/DD Inventory"
 *        (or "MM/DD Inventory (2)" if today's tab already exists), clears Col C on all
 *        item rows, writes submitted counts/formulas, hides older inventory tabs only
 *        (leaving "Print Sheet" and "Orders" untouched), and saves custom steps.
 */

const CONFIG = {
  ITEM_NAME_COL: 1, // Column A: Item Name or Section Header
  HINT_COL: 2,      // Column B: "How to Estimate Amount:"
  COUNT_COL: 3,     // Column C: "Amount Remaining:"
  START_ROW: 3,     // Row 1 is blank, Row 2 is sheet title ("VES Supplies Inventory")

  // Matches e.g. "9/20 Inventory", "11/29 Inventory", "12/05 Inventory (2)"
  INVENTORY_TAB_REGEX: /^\d{1,2}\/\d{1,2}\s+Inventory(\s*\(\d+\))?$/i,

  // Case-insensitive prefixes used to identify section header rows
  HEADER_COL_B_PREFIX: 'how to estimate amount',
  HEADER_COL_C_PREFIX: 'amount remaining',

  // Optional shared secret passphrase. Leave empty ('') to disable key checking.
  // If you set a value here, enter the same key in Supply Tally -> Settings.
  SECRET_KEY: '',

  // Key in PropertiesService.getScriptProperties() for shared per-item button steps
  STEPS_PROPERTY_KEY: 'SUPPLY_TALLY_STEPS_V1',
};

/**
 * HTTP GET — Returns the live inventory catalog from the latest inventory tab.
 */
function doGet(e) {
  try {
    const incomingKey = (e && e.parameter && e.parameter.key) ? String(e.parameter.key) : '';
    if (!isAuthorized_(incomingKey)) {
      return jsonResponse_({ ok: false, error: 'Invalid or missing secret key.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sourceSheet = findLatestInventorySheet_(ss);
    const savedSteps = loadSavedSteps_();
    const items = parseInventoryRows_(sourceSheet, savedSteps);

    return jsonResponse_({
      ok: true,
      spreadsheetTitle: ss.getName(),
      sourceSheet: sourceSheet.getName(),
      sourceSheetId: sourceSheet.getSheetId(),
      spreadsheetUrl: buildSheetUrl_(ss, sourceSheet),
      items: items,
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

/**
 * HTTP POST — Creates a new weekly inventory tab at Tab 1 and writes submitted counts.
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    const incomingKey = payload && payload.key ? String(payload.key) : '';
    if (!isAuthorized_(incomingKey)) {
      return jsonResponse_({ ok: false, error: 'Invalid or missing secret key.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sourceSheet = findLatestInventorySheet_(ss);

    // Build unique tab name: "MM/DD Inventory" (or "MM/DD Inventory (2)" if already taken)
    const tz = ss.getSpreadsheetTimeZone() || 'America/Chicago';
    const defaultName = Utilities.formatDate(new Date(), tz, 'MM/dd') + ' Inventory';
    const requestedName = (payload.sheetName && String(payload.sheetName).trim())
      ? String(payload.sheetName).trim()
      : defaultName;
    const targetName = getUniqueSheetName_(ss, requestedName);

    // Duplicate the latest inventory sheet and place it at Tab 1 (far left)
    const newSheet = sourceSheet.copyTo(ss);
    newSheet.setName(targetName);
    newSheet.showSheet();
    ss.setActiveSheet(newSheet);
    ss.moveActiveSheet(1);

    // Auto-detect all item rows on the new tab
    const detectedItems = parseInventoryRows_(newSheet, {});
    const itemByRow = {};
    const itemByNormName = {};

    detectedItems.forEach(function (item) {
      itemByRow[item.row] = item;
      itemByNormName[normalizeKey_(item.name)] = item;
    });

    // Clear Column C on every detected item row so untouched/skipped items stay blank
    detectedItems.forEach(function (item) {
      newSheet.getRange(item.row, CONFIG.COUNT_COL).clearContent();
    });

    // Write each submitted item's value (formula or plain number)
    const incomingItems = Array.isArray(payload.items) ? payload.items : [];
    let updatedCount = 0;

    incomingItems.forEach(function (entry) {
      if (!entry) return;

      const normName = entry.name ? normalizeKey_(entry.name) : '';
      let target = null;

      // Prefer exact row match when row exists and name matches (or no name supplied)
      const rowNum = Number(entry.row);
      if (Number.isInteger(rowNum) && itemByRow[rowNum]) {
        const candidate = itemByRow[rowNum];
        if (!normName || normalizeKey_(candidate.name) === normName) {
          target = candidate;
        }
      }

      // Fallback to normalized name match if rows were inserted/reordered
      if (!target && normName && itemByNormName[normName]) {
        target = itemByNormName[normName];
      }

      if (!target) return;

      const cell = newSheet.getRange(target.row, CONFIG.COUNT_COL);
      const val = entry.value;

      if (typeof val === 'string' && val.trim().startsWith('=')) {
        cell.setFormula(val.trim());
        updatedCount++;
      } else if (typeof val === 'number' && isFinite(val)) {
        cell.setValue(roundSafe_(val));
        updatedCount++;
      } else if (typeof val === 'string' && val.trim() !== '') {
        const num = Number(val.trim());
        if (isFinite(num)) {
          cell.setValue(roundSafe_(num));
        } else {
          cell.setValue(val.trim());
        }
        updatedCount++;
      }
    });

    // Hide older inventory tabs ONLY — leave Print Sheet, Orders, etc. untouched
    const newSheetId = newSheet.getSheetId();
    ss.getSheets().forEach(function (sheet) {
      if (sheet.getSheetId() === newSheetId) return;
      if (CONFIG.INVENTORY_TAB_REGEX.test(sheet.getName())) {
        sheet.hideSheet();
      }
    });

    // Merge shared custom steps into ScriptProperties
    if (payload.steps && typeof payload.steps === 'object') {
      mergeSavedSteps_(payload.steps);
    }

    SpreadsheetApp.flush();

    return jsonResponse_({
      ok: true,
      sheetName: newSheet.getName(),
      sheetId: newSheetId,
      sheetUrl: buildSheetUrl_(ss, newSheet),
      updatedCount: updatedCount,
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {
      // Ignore if lock was never acquired
    }
  }
}

/**
 * Convenience test helper — run from the Apps Script editor to verify parsing
 * and grant permissions before deploying.
 */
function testReadInventory() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = findLatestInventorySheet_(ss);
  const items = parseInventoryRows_(sheet, loadSavedSteps_());
  Logger.log('Source sheet: ' + sheet.getName() + ' (' + items.length + ' items)');
  Logger.log(JSON.stringify(items.slice(0, 5), null, 2));
}

/* ==========================================================================
   Internal Helpers
   ========================================================================== */

function isAuthorized_(incomingKey) {
  if (!CONFIG.SECRET_KEY) return true;
  return String(incomingKey || '') === String(CONFIG.SECRET_KEY);
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function buildSheetUrl_(ss, sheet) {
  return ss.getUrl() + '#gid=' + sheet.getSheetId();
}

/**
 * Finds the current latest inventory sheet:
 * 1. First visible tab matching INVENTORY_TAB_REGEX (works both before and after Tab-1 migration).
 * 2. Fallback: last matching tab if all matching tabs happen to be hidden.
 */
function findLatestInventorySheet_(ss) {
  const sheets = ss.getSheets();
  const matching = [];

  for (var i = 0; i < sheets.length; i++) {
    var s = sheets[i];
    if (CONFIG.INVENTORY_TAB_REGEX.test(s.getName())) {
      if (!s.isSheetHidden()) {
        return s;
      }
      matching.push(s);
    }
  }

  if (matching.length > 0) {
    return matching[matching.length - 1];
  }

  throw new Error('No inventory tab found matching "MM/DD Inventory".');
}

/**
 * Returns baseName if unused, otherwise "baseName (2)", "baseName (3)", etc.
 */
function getUniqueSheetName_(ss, baseName) {
  if (!ss.getSheetByName(baseName)) {
    return baseName;
  }
  var suffix = 2;
  while (ss.getSheetByName(baseName + ' (' + suffix + ')')) {
    suffix++;
  }
  return baseName + ' (' + suffix + ')';
}

/**
 * Scans an inventory tab from START_ROW downward, auto-detecting section header
 * rows and item rows.
 */
function parseInventoryRows_(sheet, savedSteps) {
  const lastRow = sheet.getLastRow();
  if (lastRow < CONFIG.START_ROW) return [];

  const numRows = lastRow - CONFIG.START_ROW + 1;
  const maxCol = Math.max(CONFIG.ITEM_NAME_COL, CONFIG.HINT_COL, CONFIG.COUNT_COL);
  const range = sheet.getRange(CONFIG.START_ROW, 1, numRows, maxCol);
  const values = range.getValues();
  const formulas = range.getFormulas();

  const nameIdx = CONFIG.ITEM_NAME_COL - 1;
  const hintIdx = CONFIG.HINT_COL - 1;
  const countIdx = CONFIG.COUNT_COL - 1;

  var currentCategory = 'General';
  var currentLocation = '';
  const items = [];

  for (var i = 0; i < values.length; i++) {
    const rowNum = CONFIG.START_ROW + i;
    const rawName = String(values[i][nameIdx] == null ? '' : values[i][nameIdx]).trim();
    const rawHint = String(values[i][hintIdx] == null ? '' : values[i][hintIdx]).trim();
    const rawCountVal = values[i][countIdx];
    const rawCountStr = String(rawCountVal == null ? '' : rawCountVal).trim();
    const rawFormula = String(formulas[i][countIdx] || '').trim();

    // Skip blank separator rows
    if (!rawName && !rawHint && !rawCountStr) {
      continue;
    }

    // Detect section header rows (e.g. Col B = "How to Estimate Amount:", Col C = "Amount Remaining:")
    const lowerHint = rawHint.toLowerCase();
    const lowerCount = rawCountStr.toLowerCase();
    if (
      lowerHint.indexOf(CONFIG.HEADER_COL_B_PREFIX) === 0 ||
      lowerCount.indexOf(CONFIG.HEADER_COL_C_PREFIX) === 0
    ) {
      const parsedHeader = parseSectionHeader_(rawName);
      currentCategory = parsedHeader.category;
      currentLocation = parsedHeader.location;
      continue;
    }

    // Skip rows without an item name
    if (!rawName) {
      continue;
    }

    const prev = parseNumericCount_(rawCountVal);
    const normKey = normalizeKey_(rawName);
    const defaultSteps = inferDefaultSteps_(rawHint, rawFormula);
    const custom = savedSteps && savedSteps[normKey] ? savedSteps[normKey] : null;

    const primaryStep = (custom && Number(custom.primaryStep) > 0)
      ? roundSafe_(Number(custom.primaryStep))
      : defaultSteps.primaryStep;
    const secondaryStep = (custom && Number(custom.secondaryStep) > 0)
      ? roundSafe_(Number(custom.secondaryStep))
      : defaultSteps.secondaryStep;

    items.push({
      id: slugify_(rawName) + '__' + rowNum,
      row: rowNum,
      category: currentCategory,
      location: currentLocation,
      name: rawName,
      hint: rawHint,
      prev: prev,
      primaryStep: primaryStep,
      secondaryStep: secondaryStep,
    });
  }

  return items;
}

/**
 * Turns e.g. "Front Desk Supplies Inventory:  Check Front Desk and Breaker closet"
 * into { category: "Front Desk", location: "Check Front Desk and Breaker closet" }.
 */
function parseSectionHeader_(rawHeader) {
  const parts = String(rawHeader || '').split(':');
  var title = (parts[0] || '').trim();
  var location = parts.length > 1 ? parts.slice(1).join(':').trim() : '';

  title = title
    .replace(/\s+supplies\s+inventory$/i, '')
    .replace(/\s+inventory$/i, '')
    .trim();

  return {
    category: title || 'General',
    location: location,
  };
}

/**
 * Infers sensible initial primary/secondary button steps from either an existing
 * multiplier formula (e.g. "=3.5*24" -> 24 / 12, "=9*50" -> 50 / 25) or the
 * Column B estimation hint (e.g. "nearest 1/4" -> 1 / 0.25).
 */
function inferDefaultSteps_(hint, formula) {
  // 1. Check existing sheet formula multiplier (e.g. "=3.5*24", "=9*50")
  if (formula) {
    const match = formula.match(/^\s*=\s*[\d.]+\s*\*\s*(\d+(?:\.\d+)?)\s*$/);
    if (match) {
      const mult = roundSafe_(Number(match[1]));
      if (mult > 1) {
        const half = roundSafe_(mult / 2);
        const sec = (half >= 1 && Math.floor(half) === half) ? half : 1;
        return { primaryStep: mult, secondaryStep: sec !== mult ? sec : 1 };
      }
    }
  }

  // 2. Check Column B hint text
  const lower = String(hint || '').toLowerCase();
  if (lower.indexOf('1/4') !== -1) {
    return { primaryStep: 1, secondaryStep: 0.25 };
  }
  if (lower.indexOf('nearest 25') !== -1) {
    return { primaryStep: 25, secondaryStep: 5 };
  }

  // 3. Default for single rolls / bottles / boxes / sizes
  return { primaryStep: 1, secondaryStep: 5 };
}

function parseNumericCount_(val) {
  if (typeof val === 'number' && isFinite(val)) {
    return roundSafe_(val);
  }
  const str = String(val == null ? '' : val).trim();
  if (!str) return 0;
  const num = Number(str);
  return isFinite(num) ? roundSafe_(num) : 0;
}

function loadSavedSteps_() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(CONFIG.STEPS_PROPERTY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (_) {
    return {};
  }
}

function mergeSavedSteps_(incomingSteps) {
  const existing = loadSavedSteps_();
  Object.keys(incomingSteps).forEach(function (rawKey) {
    const key = normalizeKey_(rawKey);
    const pair = incomingSteps[rawKey];
    if (!key || !pair || typeof pair !== 'object') return;

    const p = Number(pair.primaryStep);
    const s = Number(pair.secondaryStep);
    if (isFinite(p) && p > 0 && isFinite(s) && s > 0) {
      existing[key] = {
        primaryStep: roundSafe_(p),
        secondaryStep: roundSafe_(s),
      };
    }
  });

  PropertiesService.getScriptProperties().setProperty(
    CONFIG.STEPS_PROPERTY_KEY,
    JSON.stringify(existing)
  );
}

function normalizeKey_(str) {
  return String(str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function slugify_(str) {
  return normalizeKey_(str).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'item';
}

function roundSafe_(n) {
  return Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
}
