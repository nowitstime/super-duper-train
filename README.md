# Supply Tally — One-Handed Inventory Clicker PWA

A zero-build, offline-first Progressive Web App designed for rapid one-handed weekly supply counting on mobile devices, with OLED dark aesthetics, customizable per-item increment steps, tactile audio/haptics, and two-way Google Sheets sync via Google Apps Script.

> See [SPEC.md](./SPEC.md) for the full product goals, Google Sheets sync contract, non-goals, and implementation roadmap.

## Features

- **Hardware-Counter Ergonomics**: Locked `100dvh` 3-zone layout (Readout, Action Pad, Asymmetric Navigation) with zero accidental zoom or text selection.
- **Tap & Hold Step Picker**: Hold the Primary (`+24`) or Secondary (`+1`) button for `450ms` to pick a preset or custom decimal step per item, with automatic collision swapping.
- **Smart Undo / Confirm Zero**: Tap `0 (OUT)` on an untouched item to confirm out-of-stock, tap `−step` to undo exact taps (undoing the last one returns the item to *not counted*), or hold to clear the item.
- **Shared Button Steps**: A changed `+Main` / `+Alt` step is saved to the sheet immediately, so every phone gets it; offline changes wait on the phone and sync later.
- **Live Formula Grouping**: Automatically groups repeated taps into readable formulas (e.g. `2×12 + 0.5` → `=2*12+0.5` for Google Sheets).
- **Review & Submit Summary**: Review all items, then see a plain summary before submitting (counted / kept / out / not counted, biggest drops since last week, and uncounted items you can tap to go count). Raw JSON sits behind *Technical details*.
- **Safe Across Days**: Reopening the app on a new day starts a fresh count (even offline), and Apps Script always names the tab by its own date, so last week's tab can't be overwritten.
- **Zero-Build Offline PWA**: Pure CSS design system + native ES Modules + Service Worker configured with relative paths for GitHub Pages.

## Project Structure

```text
.
├── index.html                  # App shell & overlays
├── manifest.webmanifest        # Installable PWA metadata
├── sw.js                       # Offline-first service worker
├── .nojekyll                   # Clean static serving on GitHub Pages
├── assets/
│   └── icons/                  # Favicon & 192/512px PNG/SVG PWA icons
├── styles/
│   ├── tokens.css              # OLED palette, typography, radii, safe-area tokens
│   ├── base.css                # Reset, touch discipline, animations, a11y
│   ├── layout.css              # 100dvh handheld shell & 3-zone grid
│   └── components.css          # Pad buttons, badges, bottom sheet, review & modals
└── src/
    ├── main.js                 # App bootstrap, event wiring, keyboard shortcuts
    ├── config/
    │   └── defaults.js         # Sample inventory items, step presets, webhook URL
    ├── core/
    │   ├── math.js             # Floating-point safe rounding & formatting
    │   ├── formula.js          # Tap-stack grouping & Sheets formula builder
    │   └── state.js            # localStorage-backed state store
    ├── services/
    │   ├── audio.js            # Web Audio clicker synthesizer & haptics
    │   └── webhook.js          # Payload builder & Apps Script submission adapter
    └── ui/
        ├── dom.js              # Centralized DOM references
        ├── gestures.js         # Reusable 450ms tap-and-hold pointer controller
        ├── toast.js            # Toast notifications
        ├── cardView.js         # Main counter readout, pad & navigation renderer
        ├── stepSheet.js        # Bottom-sheet step picker
        ├── reviewOverlay.js    # Full-list review & jump-to-item overlay
        └── modals.js           # Webhook JSON preview & reset confirmation modals
```

## Local Development

No build step or package manager required. Serve the folder with any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

### Desktop Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `↑`, `+`, `=`, `Space` | Primary increment |
| `S` | Secondary increment |
| `↓`, `-`, `Backspace` | Undo / Confirm `0 (OUT)` |
| `→`, `Enter` | Next / Keep last week |
| `←` | Previous item |
| `Esc` | Close active sheet or modal |

## GitHub Pages Deployment

All links, module imports, manifest URLs, and Service Worker cache entries use relative `./` paths, so the app works automatically at `https://<username>.github.io/<repo>/`.

In your GitHub repository: **Settings → Pages → Build and deployment → Source: Deploy from a branch (`main` / `/ (root)`)**.
