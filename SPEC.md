# Supply Tally — Product Goals & Technical Spec

This document is the source of truth for **Supply Tally**, capturing every finalized product decision, the Google Sheets / Apps Script contract, strict non-goals, and the implementation roadmap.

---

## 1. Product Vision

A **fast, one-handed, offline-capable mobile web app (PWA)** for weekly supply inventory counting. Designed for a solo operator or small team sharing one existing Google Sheet, it preserves the exact 3-zone OLED hardware-counter UI while syncing two-way with **Google Sheets via Google Apps Script**.

### Target User
- Solo operator or small team sharing one spreadsheet.
- Counting supplies while walking through rooms/storage areas on a phone (one thumb, zero clutter, tactile audio/haptics).
- Zero-friction onboarding via a single shared setup link (`?api=...&key=...`).

---

## 2. Finalized Design Decisions

### A. Google Sheet Structure & Weekly Tab Lifecycle
- **Keep existing Sheet layout untouched:** Do not require reformatting the spreadsheet. Every week, Apps Script duplicates the latest inventory sheet so all colors, borders, headers, and downstream formulas stay intact.
- **Auto-detect rows in `Code.gs`:** Simple top-level config constants (`ITEM_NAME_COL`, `COUNT_COL`, `START_ROW`, etc.) let `doGet()` auto-detect section header rows (Categories), item rows underneath, and skip blank/title/total rows.
- **Newest tab on the far left, named `MM/DD Inventory`:** The first submission of the day places the new tab at the far left (Tab 1, `moveActiveSheet(1)`) named e.g. `12/05 Inventory`.
- **Same-day resubmit override & partial progress:**
  - Submitting partial progress on the same day saves your entered counts to today's `MM/DD Inventory` tab (leaving untouched rows blank) while keeping your active counts loaded locally.
  - Reloading or opening the app from another device later the **same day** keeps `Last week` (`prev`) pulled from the **most recent non-today inventory tab** (even though it's hidden), hydrates any already-entered rows from today's tab back into active counts, and jumps to the first untouched item so you can pick up right where you left off. A toast (`Picked up N counts from …`) appears only when the sheet actually brought in counts this device didn't have; routine re-syncs are silent and keep you on the current item.
  - Resubmitting on the same day prompts to confirm updating today's `MM/DD Inventory` tab in-place (no `(2)` duplicate tabs). A same-day update only writes the rows sent and blanks only rows this device explicitly cleared (`clearItems`), so a teammate's counts from earlier that day are never wiped.
  - The tab name is always computed by Apps Script from its own clock; the app's `sheetName` is informational only. The app re-checks the date and re-syncs whenever it comes back on screen, and rolls over to a fresh count locally on a new day (submitted totals become `Last week`), so a phone left open for a week never shows or resubmits last week's counts.
  - On a **new day** (e.g., next week), today's tab does not exist yet, so the prior submitted tab automatically becomes the new `Last week` baseline and counts start fresh at untouched `0`.
- **Hide older inventory tabs only:** After creating the new tab, hide all older tabs matching the inventory naming pattern so only the newest weekly tab stays visible. **Non-inventory tabs** (e.g., Summary, Template, Charts) are never hidden or modified.
- **Formulas & untouched rows:**
  - Multi-tap counts write Google Sheets formulas (e.g., `=2*24+12`); single-step, kept, or confirmed-zero items write plain numbers (`60`, `0`).
  - Untouched items (skipped without counting or keeping) are **cleared to blank** on the new weekly tab so missed items stand out immediately.
  - Numbers are rounded to 3 decimals on both the app and Apps Script side.
- **No automatic email:** Submitting creates the new weekly sheet tab only and displays a clickable **Open Sheet** link pointing directly to the new tab (`#gid=...`).

### B. Counting, Rollover & Shared Custom Steps
- **Exact 3-zone hardware-counter UI:**
  - **Zone 1 (~32% Readout):** Top progress bar, category badge, SFX toggle, `1 / N` progress pill, item name, giant count display, live grouped formula (`2×12 + 0.5`), and **`Last week: {prev}`** quick-load pill.
  - **Zone 2 (~48% Action Pad):** Right `+Main` (hold 450ms to change); Left `+Alt` (hold 450ms to change) and smart `0 (OUT)` / `−Undo` (hold 450ms to clear). Undoing the last tap returns the item to untouched. (The dedicated `+0.5` button was removed; set `+Alt` to 0.5 on items counted in halves.)
  - **Zone 3 (~20% Navigation):** `← Prev` and smart `Keep {prev} →` / `Next →` / `Review & Submit`.
- **Post-submit rollover to next week's baseline:**
  - After a successful submit, counts stay loaded for the rest of that day (so you can finish and resubmit). On the next day the app rolls over: each submitted total becomes its new `prev` (**`Last week: {total}`**), counts reset to untouched `0`, and the counter returns to item `1`.
  - The Submit modal transitions to a clean success state with a direct **Open `MM/DD Inventory` in Sheets** button.
  - When any teammate opens the app next week, `doGet()` reads Tab 1 (the new `MM/DD Inventory` tab), giving every device the updated `Last week` baseline automatically.
  - If a teammate submits a newer sheet while another device has unsaved local taps, the app preserves unsaved local work and warns before discarding anything.
- **Default steps:** When no custom step is saved, `doGet()` guesses from last week's cell formula: `qty*step` terms give Main = largest step and Alt = next distinct step (`=2*24+3*6` → 24 / 6); a single step gives Alt = half of it if whole, else 1 (`=3.5*24` → 24 / 12); fractional steps give 1 / that fraction (`=2*0.5+3` → 1 / 0.5). Otherwise the Column B hint is used (`1/4` → 1 / 0.25, `nearest 25` → 25 / 5), else 1 / 5.
- **Shared custom steps with zero extra Sheet tabs:**
  - Custom per-item `+Main` / `+Alt` steps save immediately in `localStorage` and are POSTed right away (`{ action: "saveSteps", steps }`) to Apps Script's invisible `PropertiesService.getScriptProperties()` (keyed by normalized item name so steps survive added or reordered rows). Unsynced steps survive reloads and are retried on the next sync or submit.
  - `doGet()` returns those saved steps so every device automatically gets the team's tuned case sizes.

### C. Settings, Onboarding & Security
- **Uncluttered Settings placement:**
  - Settings gear button lives inside the **Review** overlay header (next to `Back`), keeping the main 3-zone counting screen 100% uncluttered.
  - When no Sheet URL is configured yet, show a subtle tappable **`Demo Mode`** pill/indicator so first-time setup is obvious.
- **One-tap team setup + optional shared secret:**
  - Settings modal stores the Apps Script Web App URL and an optional shared secret token (`key`), and generates a one-tap shareable link:
    `https://nowitstime.github.io/super-duper-train/?api=<encoded-url>&key=<encoded-key>`
  - Opening that link saves the config to `localStorage`, strips query parameters with `history.replaceState`, and pulls the live sheet immediately.

---

## 3. Google Sheets & Apps Script Contract (`apps-script/Code.gs`)

### `GET` — Pull Live Inventory Catalog & Shared Steps
- **Request:** `GET <APPS_SCRIPT_URL>?key=<optional-secret>`
- **Response (`application/json`):** (abridged; also includes `todaySheetName`, `todaySheetExists`, `priorSheet`, `spreadsheetTitle`, and per item `todayValue` / `todayFormula` for same-day hydration)
  ```json
  {
    "ok": true,
    "sourceSheet": "12/05 Inventory",
    "spreadsheetUrl": "https://docs.google.com/spreadsheets/d/.../edit#gid=123456",
    "items": [
      {
        "id": "bottled_water__12",
        "row": 12,
        "category": "Birthday Party",
        "name": "Bottled Water",
        "prev": 72,
        "primaryStep": 24,
        "secondaryStep": 1
      }
    ]
  }
  ```

### `POST` — Create New Weekly Sheet & Sync Steps
- **Request:** `POST <APPS_SCRIPT_URL>` (body sent as `text/plain` JSON to avoid unnecessary CORS preflight issues with Google Apps Script)
  ```json
  {
    "key": "<optional-secret>",
    "timestamp": "2026-12-05T17:00:00.000Z",
    "sheetName": "12/05 Inventory",
    "items": [
      {
        "id": "bottled_water__12",
        "row": 12,
        "name": "Bottled Water",
        "value": "=2*24+12",
        "calculatedTotal": 60
      }
    ],
    "clearItems": [
      { "row": 13, "name": "Juice Boxes" }
    ],
    "overwriteIfExists": false,
    "steps": {
      "bottled water": { "primaryStep": 24, "secondaryStep": 1 }
    }
  }
  ```
- **Steps-only save:** `{ "key": "…", "action": "saveSteps", "steps": { … } }` merges steps and returns `{ ok: true, savedSteps: true }` without touching any tab.
- **Apps Script Execution Steps:**
  1. Validate optional `key` against `SECRET_KEY` (if `SECRET_KEY` is non-empty).
  2. Compute today's `MM/DD Inventory` name in the spreadsheet timezone (ignoring the app's `sheetName`). If it exists and `overwriteIfExists` is false, return `{ ok: false, code: "SHEET_EXISTS" }`; if true, update it in place.
  3. Otherwise duplicate the most recent prior inventory tab, move it to position `1` (far left), and give it today's name.
  4. New tab: clear the Count column on all detected item rows, then write each submitted item's `value` (formula or number). Same-day update: blank only `clearItems` rows, then write submitted items.
  5. Hide all older inventory tabs (leaving the new tab visible and leaving any non-inventory tabs untouched).
  6. Merge incoming `steps` into `PropertiesService.getScriptProperties()` (keyed by normalized item name).
  7. Return:
     ```json
     {
       "ok": true,
       "sheetName": "12/05 Inventory",
       "sheetUrl": "https://docs.google.com/spreadsheets/d/.../edit#gid=987654",
       "updatedCount": 9
     }
     ```

---

## 4. Guardrails & Non-Goals

- **No user accounts, passwords, or complex login screens.** Sharing uses the one-tap `?api=...&key=...` setup link.
- **No cluttered tables or tiny inputs on the main counting screen.** Keep the 3-zone hardware-counter layout pure and thumb-first.
- **No paid servers, databases, or npm build tooling.** Stay 100% zero-build vanilla HTML/CSS/ES Modules on **GitHub Pages** + **Google Apps Script**.
- **No automatic background overwrites.** Counts never write to Google Sheets until the user explicitly reviews and taps **Submit** (button step settings are the only thing saved automatically).
- **Never overwrite prior weekly sheets or touch non-inventory tabs.**

---

## 5. Implementation Roadmap

### Phase 0 — Architecture & Repo Setup *(Complete)*
- [x] Zero-build pure CSS design system (`styles/`) matching the OLED 3-zone hardware-counter design
- [x] Modular ES modules (`src/config`, `src/core`, `src/services`, `src/ui`)
- [x] Offline-first PWA (`manifest.webmanifest`, `sw.js`, PNG/SVG icons, `.nojekyll`) with relative paths for GitHub Pages
- [x] Pushed cleanly to `nowitstime/super-duper-train`

### Phase 1 — Weekly UX, Settings Modal & `?api=&key=` Onboarding *(Complete)*
- [x] Update UI copy from monthly/email to weekly/new-sheet (`Last week: {prev}`, `Create Weekly Sheet`, `Open Sheet`)
- [x] Add Settings gear icon inside the Review overlay header + subtle tappable `Demo Mode` indicator when unconnected
- [x] Build Settings modal: Apps Script URL, optional Secret Key, **Copy Setup Link** (`?api=...&key=...`), **Reload Items from Sheet**, and connection status
- [x] Auto-parse `?api=...&key=...` on load, save to `localStorage`, and clean the address bar

### Phase 2 — Google Apps Script Backend (`apps-script/Code.gs`) *(Complete)*
- [x] Confirm exact column letters / header start row / sample rows from the user's real Google Sheet
- [x] Implement `apps-script/Code.gs` (`doGet` auto-detection + shared steps; `doPost` duplicate to Tab 1 as `MM/DD Inventory`, clear untouched rows, write formulas/values, hide older inventory tabs only, sync steps to `PropertiesService`)
- [x] Include concise Apps Script paste & deploy instructions in `apps-script/README.md`

### Phase 3 — Live Two-Way Sync, Rollover & Offline Resilience *(Complete)*
- [x] Add `src/services/catalog.js` to fetch live items from `doGet()` with instant `localStorage` cache fallback and safe conflict handling if a newer sheet exists while local edits are unsaved
- [x] Upgrade `src/services/webhook.js` and `src/ui/modals.js` for real CORS-safe `POST`, live sheet creation, a submit summary (counted / kept / out / not counted), and clickable **Open Sheet** success state
- [x] Next-day rollover (`rolloverIfNewDay`): submitted totals become `Last week`, entries reset to untouched `0`; counts stay loaded for the rest of the submit day
- [x] Handle offline submit errors cleanly (keep local counts intact + Retry button)

### Phase 4 — Mobile QA & GitHub Pages Release
- [ ] Test installable PWA & offline counting → reconnect → submit against the live Google Sheet
- [x] Bump `CACHE_NAME` in `sw.js` and verify GitHub Pages subpath (`/super-duper-train/`)
