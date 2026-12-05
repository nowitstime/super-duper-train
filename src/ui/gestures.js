import { HOLD_MS } from '../config/defaults.js';

/**
 * Reusable tap-and-hold pointer controller with animated progress bar.
 */
export function bindTapAndHold(buttonEl, holdBarEl, onTap, onHold, holdMs = HOLD_MS) {
  let timer = null;
  let holdTriggered = false;
  let activePointerId = null;

  function cleanup() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (holdBarEl) {
      holdBarEl.classList.remove('holding');
    }
    buttonEl.classList.remove('is-pressed');
    activePointerId = null;
  }

  buttonEl.addEventListener('contextmenu', (e) => e.preventDefault());

  buttonEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointerId = e.pointerId;
    holdTriggered = false;
    buttonEl.classList.add('is-pressed');

    if (holdBarEl) {
      holdBarEl.classList.remove('holding');
      void holdBarEl.offsetWidth;
      holdBarEl.classList.add('holding');
    }

    timer = setTimeout(() => {
      holdTriggered = true;
      cleanup();
      onHold();
    }, holdMs);
  });

  buttonEl.addEventListener('pointerup', (e) => {
    if (activePointerId !== e.pointerId) return;
    const wasHold = holdTriggered;
    cleanup();
    if (!wasHold) {
      onTap();
    }
  });

  buttonEl.addEventListener('pointerleave', cleanup);
  buttonEl.addEventListener('pointercancel', cleanup);
}
