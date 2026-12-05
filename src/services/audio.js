import { state } from '../core/state.js';

/**
 * Web Audio API hardware clicker synthesizer & haptics controller.
 */
let audioCtx = null;

export function unlockAudio() {
  try {
    if (!audioCtx) {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCtor) {
        audioCtx = new AudioContextCtor();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  } catch {
    // Audio unavailable in this browser context
  }
}

export function initAudioUnlock() {
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
}

export function vibrate(pattern) {
  if (!state.soundEnabled) return;
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore vibration failures
    }
  }
}

function playTone(freq, duration, type, peakGain, delay = 0) {
  if (!state.soundEnabled) return;
  unlockAudio();
  if (!audioCtx) return;

  try {
    const now = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.015);
  } catch {
    // Ignore synth timing errors
  }
}

export const sfx = {
  primaryTap() {
    playTone(820, 0.042, 'triangle', 0.14);
    vibrate(15);
  },
  secondaryTap() {
    playTone(1080, 0.052, 'sine', 0.13);
    vibrate(12);
  },
  halfTap() {
    playTone(1320, 0.04, 'sine', 0.12);
    vibrate(10);
  },
  undoTap() {
    playTone(220, 0.06, 'sine', 0.15);
    vibrate(10);
  },
  clear() {
    playTone(260, 0.06, 'sine', 0.15, 0);
    playTone(165, 0.09, 'sine', 0.14, 0.055);
    vibrate([18, 25, 18]);
  },
  nextOrKeep() {
    playTone(587.33, 0.048, 'sine', 0.12, 0);
    playTone(880, 0.075, 'sine', 0.12, 0.045);
    vibrate([10, 18, 12]);
  },
  navBack() {
    playTone(420, 0.038, 'sine', 0.09);
    vibrate(8);
  },
};
