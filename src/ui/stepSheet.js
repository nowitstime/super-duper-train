import { STEP_PRESETS } from '../config/defaults.js';
import { roundSafe } from '../core/math.js';
import { getCurrentItem, getItemSteps, setItemSteps } from '../core/state.js';
import { sfx, vibrate } from '../services/audio.js';

/**
 * Bottom-sheet step picker with Smart Collision Swap between primary & secondary buttons.
 */
export function createStepSheet(dom, { onUpdated, showToast }) {
  let editingTarget = 'primary'; // 'primary' | 'secondary'

  function isOpen() {
    return !dom.stepSheet.classList.contains('hidden');
  }

  function close() {
    dom.stepSheet.classList.add('hidden');
    dom.stepCustomInput.blur();
  }

  function applyNewStep(newVal) {
    const parsed = roundSafe(parseFloat(newVal));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      showToast('Enter a positive number (e.g. 0.5 or 12)');
      return;
    }

    const item = getCurrentItem();
    const { primaryStep, secondaryStep } = getItemSteps(item);
    let nextPrimary = primaryStep;
    let nextSecondary = secondaryStep;
    let toastMsg = '';

    if (editingTarget === 'primary') {
      if (parsed === secondaryStep) {
        nextPrimary = parsed;
        nextSecondary = primaryStep !== parsed ? primaryStep : (parsed === 1 ? 12 : 1);
        toastMsg = `Main set to +${nextPrimary} • Alt swapped to +${nextSecondary}`;
      } else {
        nextPrimary = parsed;
        toastMsg = `Main button saved: +${nextPrimary}`;
      }
    } else {
      if (parsed === primaryStep) {
        nextSecondary = parsed;
        nextPrimary = secondaryStep !== parsed ? secondaryStep : (parsed === 1 ? 12 : 1);
        toastMsg = `Alt set to +${nextSecondary} • Main swapped to +${nextPrimary}`;
      } else {
        nextSecondary = parsed;
        toastMsg = `Alt button saved: +${nextSecondary}`;
      }
    }

    setItemSteps(item, nextPrimary, nextSecondary);
    sfx.nextOrKeep();
    close();
    onUpdated();
    showToast(toastMsg);
  }

  function open(target) {
    editingTarget = target;
    const item = getCurrentItem();
    const { primaryStep, secondaryStep } = getItemSteps(item);
    const currentVal = target === 'primary' ? primaryStep : secondaryStep;

    dom.stepSheetRole.textContent = target === 'primary'
      ? 'Main Button Increment'
      : 'Secondary Button Increment';
    dom.stepSheetRole.className = target === 'primary'
      ? 'sheet-role sheet-role--primary'
      : 'sheet-role sheet-role--secondary';

    dom.stepSheetItemName.textContent = item.name;
    dom.stepCustomInput.value = currentVal;

    // Populate preset chips
    dom.stepPresetGrid.textContent = '';
    STEP_PRESETS.forEach((val) => {
      const isCurrent = val === currentVal;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'hw-btn step-chip';
      if (isCurrent) {
        chip.classList.add(
          target === 'primary' ? 'step-chip--active-primary' : 'step-chip--active-secondary',
        );
      }
      chip.textContent = `+${val}`;
      chip.addEventListener('click', () => applyNewStep(val));
      dom.stepPresetGrid.appendChild(chip);
    });

    vibrate([12, 22]);
    dom.stepSheet.classList.remove('hidden');
  }

  // Bind controls
  dom.btnCloseStepSheet.addEventListener('click', close);
  dom.stepSheetBackdropHit.addEventListener('click', close);
  dom.btnSaveCustomStep.addEventListener('click', () => applyNewStep(dom.stepCustomInput.value));
  dom.stepCustomInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applyNewStep(dom.stepCustomInput.value);
  });

  return { open, close, isOpen };
}
