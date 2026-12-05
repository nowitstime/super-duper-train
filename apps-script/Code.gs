/**
 * Supply Tally — Google Apps Script Backend
 *
 * Bound to: "Copy of Inventory Sheet Museum" (or any compatible VES Inventory Sheet)
 *
 * Endpoints:
 *   GET  ?key=<optional-secret>
 *        - Finds today's tab ("MM/DD Inventory") if it already exists, AND always
 *          finds the most recent NON-today inventory tab for "Last week" (prev) numbers.
 *        - Returns each item with:
 *            prev         -> value from the most recent non-today inventory tab
 *            todayValue   -> numeric value already saved on today's tab (or null if blank/new day)
 *            todayFormula -> formula string on today's tab if any (e.g. "=2*24+12")
 *            hint         -> Column B counting instruction
 *            primaryStep / secondaryStep -> saved custom steps or smart defaults
 *
 *   POST (Content-Type: text/plain with JSON body to avoid CORS preflight)
 *        - { action: "saveSteps", steps: {...} } only saves shared button steps
 *          (sent the moment someone changes a button, so steps never wait for a submit).
 *        - The tab name is ALWAYS today's date in the spreadsheet's timezone. Any
 *          sheetName sent by the app is ignored, so a phone that was left open for a
 *          week can never write into last week's tab.
 *        - If today's "MM/DD Inventory" tab does NOT exist yet:
 *            Duplicates the most recent non-today inventory tab to Tab 1 (far left),
 *            clears Col C on item rows, writes submitted counts/formulas, and hides
 *            older inventory tabs (leaving "Print Sheet" and "Orders" untouched).
 *        - If today's "MM/DD Inventory" tab ALREADY exists:
 *            When overwriteIfExists is true, updates that tab in-place (no "(2)" duplicate),
 *            keeping it visible at Tab 1 and hiding older inventory tabs. Only the rows
 *            in `items` are written and only the rows in `clearItems` are blanked, so
 *            counts a teammate saved earlier today are never wiped.
 *            When overwriteIfExists is false, returns { ok: false, code: "SHEET_EXISTS" }
 *            so the app can prompt the user to confirm overriding today's tab.
 */

const CONFIG = {
  ITEM_NAME_COL: 1, // Column A: Item Name or Section Header
  HINT_COL: 2,      // Column B: "How to Estimate Amount:"
  COUNT_COL: 3,     // Column C: "Amount Remaining:"
  START_ROW: 3,     // Row 1 is blank, Row 2 is sheet title ("VES Supplies Inventory")

  // Matches e.g. "9/20 Inventory", "11/29 Inventory", "12/05 Inventory (2)"
  INVENTORY_TAB_REGEX: /^(\d{1,2})\/(\d{1,2})\s+Inventory(\s*\(\d+\))?$/i,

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
 * HTTP GET — Returns live inventory catalog, prior-week baseline (always from the
 * most recent non-today tab), and any progress already saved on today's tab.
 */
function doGet(e) {
  try {
    const incomingKey = (e && e.parameter && e.parameter.key) ? String(e.parameter.key) : '';
    if (!isAuthorized_(incomingKey)) {
      return jsonResponse_({ ok: false, error: 'Invalid or missing secret key.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const todayInfo = getTodayInfo_(ss);
    const todaySheet = ss.getSheetByName(todayInfo.sheetName);
    const priorSheet = findLatestPriorInventorySheet_(ss, todayInfo);

    if (!todaySheet && !priorSheet) {
      throw new Error('No inventory tab found matching "MM/DD Inventory".');
    }

    const savedSteps = loadSavedSteps_();

    // Parse prior non-today sheet for "Last week" baseline numbers (and default steps)
    const priorItems = priorSheet ? parseInventoryRows_(priorSheet, savedSteps) : [];
    const priorByRow = {};
    const priorByNormName = {};
    priorItems.forEach(function (item) {
      priorByRow[item.row] = item;
      priorByNormName[normalizeKey_(item.name)] = item;
    });

    // Use today's sheet as structural template when it exists, otherwise prior sheet
    const templateSheet = todaySheet || priorSheet;
    const templateItems = parseInventoryRows_(templateSheet, savedSteps);

    const items = templateItems.map(function (item) {
      const norm = normalizeKey_(item.name);
      const priorMatch =
        (priorByRow[item.row] && normalizeKey_(priorByRow[item.row].name) === norm)
          ? priorByRow[item.row]
          : priorByNormName[norm];

      const prevCount = priorMatch ? priorMatch.prev : (todaySheet ? 0 : item.prev);

      // Prefer custom step -> prior formula step -> template default step
      const custom = savedSteps && savedSteps[norm] ? savedSteps[norm] : null;
      const primaryStep = custom
        ? item.primaryStep
        : (priorMatch ? priorMatch.primaryStep : item.primaryStep);
      const secondaryStep = custom
        ? item.secondaryStep
        : (priorMatch ? priorMatch.secondaryStep : item.secondaryStep);

      return {
        id: item.id,
        row: item.row,
        category: item.category,
        location: item.location,
        name: item.name,
        hint: item.hint,
        prev: prevCount,
        todayValue: todaySheet ? item.cellValue : null,
        todayFormula: todaySheet ? item.cellFormula : '',
        primaryStep: primaryStep,
        secondaryStep: secondaryStep,
      };
    });

    const activeSheet = todaySheet || priorSheet;

    return jsonResponse_({
      ok: true,
      spreadsheetTitle: ss.getName(),
      todaySheetName: todayInfo.sheetName,
      todaySheetExists: Boolean(todaySheet),
      sourceSheet: activeSheet.getName(),
      sourceSheetId: activeSheet.getSheetId(),
      priorSheet: priorSheet ? priorSheet.getName() : '',
      spreadsheetUrl: buildSheetUrl_(ss, activeSheet),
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
 * HTTP POST — Creates today's "MM/DD Inventory" tab at Tab 1, or overrides it
 * in-place when resubmitting on the same day.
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

    // Steps-only save: no sheet changes
    if (payload.action === 'saveSteps') {
      if (payload.steps && typeof payload.steps === 'object') {
        mergeSavedSteps_(payload.steps);
      }
      return jsonResponse_({ ok: true, savedSteps: true });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const todayInfo = getTodayInfo_(ss);
    // Always today's tab (never trust a name from a device whose clock or cache is stale)
    const targetName = todayInfo.sheetName;

    const existingTodaySheet = ss.getSheetByName(targetName);
    const overwriteIfExists = payload.overwriteIfExists !== false;

    if (existingTodaySheet && !overwriteIfExists) {
      return jsonResponse_({
        ok: false,
        code: 'SHEET_EXISTS',
        sheetName: targetName,
        sheetUrl: buildSheetUrl_(ss, existingTodaySheet),
        error: targetName + ' already exists for today.',
      });
    }

    var targetSheet;
    var wasUpdated = false;

    if (existingTodaySheet) {
      // Same-day resubmit: override today's tab in-place
      targetSheet = existingTodaySheet;
      wasUpdated = true;
      targetSheet.showSheet();
      ss.setActiveSheet(targetSheet);
      ss.moveActiveSheet(1);
    } else {
      // New day: duplicate the most recent prior inventory tab to Tab 1
      const sourceSheet = findLatestPriorInventorySheet_(ss, todayInfo);
      if (!sourceSheet) {
        throw new Error('No prior inventory tab found to duplicate.');
      }
      targetSheet = sourceSheet.copyTo(ss);
      targetSheet.setName(targetName);
      targetSheet.showSheet();
      ss.setActiveSheet(targetSheet);
      ss.moveActiveSheet(1);
    }

    // Auto-detect all item rows on the target tab
    const detectedItems = parseInventoryRows_(targetSheet, {});
    const itemByRow = {};
    const itemByNormName = {};

    detectedItems.forEach(function (item) {
      itemByRow[item.row] = item;
      itemByNormName[normalizeKey_(item.name)] = item;
    });

    // Finds the detected row for an { row, name } entry (row first, then name if rows moved)
    function findTarget(entry) {
      const normName = entry.name ? normalizeKey_(entry.name) : '';
      const rowNum = Number(entry.row);
      if (Number.isInteger(rowNum) && itemByRow[rowNum]) {
        const candidate = itemByRow[rowNum];
        if (!normName || normalizeKey_(candidate.name) === normName) return candidate;
      }
      return (normName && itemByNormName[normName]) ? itemByNormName[normName] : null;
    }

    if (!wasUpdated) {
      // Brand-new tab copied from last week: blank every count so skipped items stand out
      detectedItems.forEach(function (item) {
        targetSheet.getRange(item.row, CONFIG.COUNT_COL).clearContent();
      });
    } else {
      // Same-day update: only blank the rows this device explicitly cleared,
      // leaving anything a teammate saved earlier today untouched
      const clearItems = Array.isArray(payload.clearItems) ? payload.clearItems : [];
      clearItems.forEach(function (entry) {
        const target = entry ? findTarget(entry) : null;
        if (target) targetSheet.getRange(target.row, CONFIG.COUNT_COL).clearContent();
      });
    }

    // Write each submitted item's value (formula or plain number)
    const incomingItems = Array.isArray(payload.items) ? payload.items : [];
    var updatedCount = 0;

    incomingItems.forEach(function (entry) {
      if (!entry) return;
      const target = findTarget(entry);
      if (!target) return;

      const cell = targetSheet.getRange(target.row, CONFIG.COUNT_COL);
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

    // Hide all older inventory tabs ONLY — leave Print Sheet, Orders, etc. untouched
    const targetSheetId = targetSheet.getSheetId();
    ss.getSheets().forEach(function (sheet) {
      if (sheet.getSheetId() === targetSheetId) return;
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
      sheetName: targetSheet.getName(),
      sheetId: targetSheetId,
      sheetUrl: buildSheetUrl_(ss, targetSheet),
      updated: wasUpdated,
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
 * of both today's tab and the prior non-today tab.
 */
function testReadInventory() {
  const result = JSON.parse(doGet({}).getContent());
  Logger.log('todaySheetName: ' + result.todaySheetName + ' (exists: ' + result.todaySheetExists + ')');
  Logger.log('priorSheet: ' + result.priorSheet + ' | items: ' + (result.items ? result.items.length : 0));
  Logger.log(JSON.stringify((result.items || []).slice(0, 5), null, 2));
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
 * Computes today's date parts and canonical "MM/DD Inventory" name in the spreadsheet timezone.
 */
function getTodayInfo_(ss) {
  const tz = ss.getSpreadsheetTimeZone() || 'America/Chicago';
  const now = new Date();
  const year = Number(Utilities.formatDate(now, tz, 'yyyy'));
  const month = Number(Utilities.formatDate(now, tz, 'M'));
  const day = Number(Utilities.formatDate(now, tz, 'd'));
  const sheetName = Utilities.formatDate(now, tz, 'MM/dd') + ' Inventory';

  return {
    tz: tz,
    year: year,
    month: month,
    day: day,
    todayTimestamp: new Date(year, month - 1, day).getTime(),
    sheetName: sheetName,
  };
}

/**
 * Finds the chronologically most recent NON-today inventory tab (whether visible or hidden).
 * Handles year wrap-around cleanly (e.g., in January, "12/28 Inventory" resolves to the prior year).
 */
function findLatestPriorInventorySheet_(ss, todayInfo) {
  const sheets = ss.getSheets();
  var bestSheet = null;
  var bestTime = -Infinity;

  // Allow 1 day tolerance for timezone boundaries before shifting to previous year
  const futureCutoff = todayInfo.todayTimestamp + 24 * 60 * 60 * 1000;

  for (var i = 0; i < sheets.length; i++) {
    var s = sheets[i];
    var name = s.getName().trim();
    var match = name.match(CONFIG.INVENTORY_TAB_REGEX);
    if (!match) continue;

    var m = Number(match[1]);
    var d = Number(match[2]);
    if (m < 1 || m > 12 || d < 1 || d > 31) continue;

    // Exclude today's tab (including any legacy "(2)" copy for today)
    if (m === todayInfo.month && d === todayInfo.day) {
      continue;
    }

    var candidate = new Date(todayInfo.year, m - 1, d).getTime();
    if (candidate > futureCutoff) {
      candidate = new Date(todayInfo.year - 1, m - 1, d).getTime();
    }

    if (candidate > bestTime) {
      bestTime = candidate;
      bestSheet = s;
    }
  }

  return bestSheet;
}

/**
 * Scans an inventory tab from START_ROW downward, auto-detecting section header
 * rows and item rows, including whether Column C is blank or filled.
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

    const parsedCell = parseOptionalNumericCount_(rawCountVal);
    const prev = parsedCell !== null ? parsedCell : 0;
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
      cellValue: parsedCell,
      cellFormula: rawFormula,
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
  // 1. Check existing sheet formula multipliers: "=3.5*24", or tap stacks like "=2*24+3*6+4"
  //    (qty*step terms; the largest step becomes Main, the next distinct step becomes Alt)
  if (formula) {
    const body = String(formula).replace(/^\s*=\s*/, '');
    if (/^[\d.\s*+]+$/.test(body)) {
      const steps = [];
      body.split('+').forEach(function (term) {
        const m = term.match(/^\s*[\d.]+\s*\*\s*(\d+(?:\.\d+)?)\s*$/);
        if (!m) return;
        const step = roundSafe_(Number(m[1]));
        if (step > 0 && step !== 1 && steps.indexOf(step) === -1) steps.push(step);
      });
      steps.sort(function (a, b) { return b - a; });
      if (steps.length >= 2 && steps[0] > 1) {
        return { primaryStep: steps[0], secondaryStep: steps[1] };
      }
      if (steps.length === 1 && steps[0] > 1) {
        const mult = steps[0];
        const half = roundSafe_(mult / 2);
        const sec = (half >= 1 && Math.floor(half) === half) ? half : 1;
        return { primaryStep: mult, secondaryStep: sec !== mult ? sec : 1 };
      }
      if (steps.length && steps[0] < 1) {
        return { primaryStep: 1, secondaryStep: steps[0] }; // counted in fractions, e.g. "=2*0.5+3"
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

/**
 * Returns a rounded number if cell has a numeric value (including 0), or null if blank.
 */
function parseOptionalNumericCount_(val) {
  if (val === '' || val === null || val === undefined) {
    return null;
  }
  if (typeof val === 'number' && isFinite(val)) {
    return roundSafe_(val);
  }
  const str = String(val).trim();
  if (!str) return null;
  const num = Number(str);
  return isFinite(num) ? roundSafe_(num) : null;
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
