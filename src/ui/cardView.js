import { buildFormulaInfo, getEntryTotal } from '../core/formula.js';
import { formatNum, roundSafe } from '../core/math.js';
import {
  getCurrentItem,
  getEntry,
  getItems,
  getItemSteps,
  state,
} from '../core/state.js';
import { isSheetConfigured } from '../services/config.js';

/**
 * Renders the active counter card, top progress bar, sound button, action pad, and bottom nav.
 */
export function createCardView(dom) {
  function popCount() {
    dom.countDisplay.classList.remove('count-pop');
    void dom.countDisplay.offsetWidth;
    dom.countDisplay.classList.add('count-pop');
  }

  function renderSoundButton() {
    if (state.soundEnabled) {
      dom.iconSoundOn.classList.remove('hidden');
      dom.iconSoundOff.classList.add('hidden');
      dom.btnSoundToggle.classList.remove('sound-btn--muted');
      dom.soundLabel.textContent = 'SFX';
    } else {
      dom.iconSoundOn.classList.add('hidden');
      dom.iconSoundOff.classList.remove('hidden');
      dom.btnSoundToggle.classList.add('sound-btn--muted');
      dom.soundLabel.textContent = 'MUTE';
    }
  }

  function renderCard(animatePop = false) {
    const items = getItems();
    const item = getCurrentItem();
    const entry = getEntry(item.id);
    const { primaryStep, secondaryStep } = getItemSteps(item);
    const total = getEntryTotal(entry);
    const formulaInfo = buildFormulaInfo(entry);
    const isLastItem = state.currentIndex === items.length - 1;
    const configured = isSheetConfigured();

    // Top progress bar & header
    const pct = ((state.currentIndex + 1) / items.length) * 100;
    dom.topProgressBar.style.width = `${pct}%`;
    dom.categoryBadge.textContent = item.category;
    dom.btnDemoBadge.classList.toggle('hidden', configured);
    dom.headerProgressText.textContent = `${state.currentIndex + 1} / ${items.length}`;
    renderSoundButton();

    // Item Name & Column B Counting Hint (with clean fallback)
    dom.itemName.textContent = item.name;
    dom.itemSubtitle.textContent = item.hint
      ? item.hint
      : `Row ${item.row} • Main +${primaryStep} / Alt +${secondaryStep}`;
    dom.itemSubtitle.title = dom.itemSubtitle.textContent;

    // Giant Count Display
    dom.countDisplay.textContent = formatNum(total);
    dom.countDisplay.classList.remove('count-display--zero', 'count-display--counted');
    if (entry.touched) {
      dom.countDisplay.classList.add(total === 0 ? 'count-display--zero' : 'count-display--counted');
    }
    if (animatePop) popCount();

    // Live Formula Breakdown / Status Subtitle
    dom.formulaLine.className = 'formula-line';
    if (!entry.touched) {
      dom.formulaLine.textContent = 'Tap to count from 0';
      dom.formulaLine.classList.add('formula-line--idle');
    } else if (total === 0) {
      dom.formulaLine.textContent = 'Confirmed Out of Stock';
      dom.formulaLine.classList.add('formula-line--zero');
    } else if (formulaInfo.display) {
      dom.formulaLine.textContent = formulaInfo.display;
      dom.formulaLine.classList.add(entry.keptPrev ? 'formula-line--kept' : 'formula-line--formula');
    } else {
      dom.formulaLine.textContent = 'Counted';
      dom.formulaLine.classList.add('formula-line--counted');
    }

    // Last Week Pill (safe DOM update)
    dom.prevPillText.textContent = 'Last week: ';
    const prevStrong = document.createElement('strong');
    prevStrong.textContent = formatNum(item.prev);
    dom.prevPillText.appendChild(prevStrong);

    // Middle Pad: Main & Secondary Buttons
    dom.primaryBtnValue.textContent = `+${primaryStep}`;
    dom.secondaryBtnValue.textContent = `+${secondaryStep}`;

    // Bottom-Left: Smart Undo / Minus / 0 (OUT) Button
    dom.undoBtnValue.className = 'pad-btn__val tabular-nums';
    if (!entry.touched) {
      dom.undoBtnValue.textContent = '0 (OUT)';
      dom.undoBtnValue.classList.add('pad-btn__val--undo-out');
      dom.undoBtnHint.textContent = 'CONFIRM ZERO';
    } else if (entry.stack.length > 0) {
      const lastTap = roundSafe(entry.stack[entry.stack.length - 1]);
      dom.undoBtnValue.textContent = `−${lastTap}`;
      dom.undoBtnValue.classList.add('pad-btn__val--undo-minus');
      dom.undoBtnHint.textContent = 'UNDO • HOLD CLEAR';
    } else if (entry.base > 0) {
      const decStep = entry.base >= primaryStep
        ? primaryStep
        : (entry.base >= 1 ? 1 : roundSafe(entry.base));
      dom.undoBtnValue.textContent = `−${decStep}`;
      dom.undoBtnValue.classList.add('pad-btn__val--undo-minus');
      dom.undoBtnHint.textContent = 'MINUS • HOLD CLEAR';
    } else {
      dom.undoBtnValue.textContent = '0 (OUT)';
      dom.undoBtnValue.classList.add('pad-btn__val--undo-out-confirmed');
      dom.undoBtnHint.textContent = 'HOLD TO CLEAR';
    }

    // Bottom Navigation: Prev & Smart Next/Keep
    dom.btnPrev.disabled = state.currentIndex === 0;
    dom.btnNext.classList.remove('nav-btn--next-idle', 'nav-btn--next-active');

    if (!entry.touched) {
      dom.nextBtnLabel.textContent = isLastItem
        ? `Keep ${formatNum(item.prev)} & Review`
        : `Keep ${formatNum(item.prev)}`;
      dom.btnNext.classList.add('nav-btn--next-idle');
    } else {
      dom.nextBtnLabel.textContent = isLastItem ? 'Review & Submit' : 'Next';
      dom.btnNext.classList.add('nav-btn--next-active');
    }
  }

  return {
    renderCard,
    renderSoundButton,
  };
}
