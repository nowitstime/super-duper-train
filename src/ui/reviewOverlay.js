import { buildFormulaInfo, getEntryTotal } from '../core/formula.js';
import { formatNum } from '../core/math.js';
import { getEntry, getItems, setCurrentIndex, state } from '../core/state.js';
import { sfx } from '../services/audio.js';

/**
 * Full-screen Review & Submit overlay showing all items with quick jump-to-item navigation.
 */
export function createReviewOverlay(dom, { onClose, onOpenWebhook, onOpenReset, onOpenSettings }) {
  function isOpen() {
    return !dom.reviewOverlay.classList.contains('hidden');
  }

  function render() {
    const items = getItems();
    const confirmedCount = items.filter((item) => getEntry(item.id).touched).length;

    let sourceLabel = 'Demo Mode';
    if (state.isLive) {
      if (state.todaySheetExists && state.todaySheetName) {
        sourceLabel = state.priorSheet
          ? `${state.todaySheetName} (prev: ${state.priorSheet})`
          : state.todaySheetName;
      } else {
        sourceLabel = state.priorSheet
          ? `Prev: ${state.priorSheet}`
          : (state.sourceSheet || 'Live Sheet');
      }
    }

    dom.reviewSubtitle.textContent = `${confirmedCount} / ${items.length} confirmed • ${sourceLabel}`;
    dom.reviewSubmitLabel.textContent = (state.isLive && state.todaySheetExists && state.todaySheetName)
      ? `Update ${state.todaySheetName}`
      : 'Create Weekly Sheet';

    dom.reviewList.textContent = '';

    items.forEach((item, idx) => {
      const entry = getEntry(item.id);
      const total = getEntryTotal(entry);
      const formulaInfo = buildFormulaInfo(entry);

      let statusLabel = 'Untouched';
      let statusModifier = 'idle';
      let rowModifier = '';

      if (entry.touched) {
        if (total === 0) {
          statusLabel = 'Out (0)';
          statusModifier = 'zero';
          rowModifier = 'review-row--zero';
        } else if (entry.keptPrev) {
          statusLabel = 'Kept';
          statusModifier = 'kept';
          rowModifier = 'review-row--kept';
        } else {
          statusLabel = 'Counted';
          statusModifier = 'counted';
          rowModifier = 'review-row--counted';
        }
      }

      const formulaText = entry.touched
        ? (typeof formulaInfo.sheetValue === 'string' && formulaInfo.sheetValue.startsWith('=')
            ? `Row ${item.row} • ${formulaInfo.sheetValue}`
            : `Row ${item.row} • Value ${formatNum(total)}`)
        : `Row ${item.row} • Last week: ${formatNum(item.prev)}`;

      const rowBtn = document.createElement('button');
      rowBtn.type = 'button';
      rowBtn.className = `hw-btn review-row ${rowModifier}`.trim();

      const info = document.createElement('div');
      info.className = 'review-row__info';

      const topRow = document.createElement('div');
      topRow.className = 'review-row__top';

      const nameEl = document.createElement('span');
      nameEl.className = 'review-row__name truncate';
      nameEl.textContent = item.name;

      const pillEl = document.createElement('span');
      pillEl.className = `status-pill status-pill--${statusModifier}`;
      pillEl.textContent = statusLabel;

      topRow.append(nameEl, pillEl);

      const metaRow = document.createElement('div');
      metaRow.className = 'review-row__meta truncate';

      const catEl = document.createElement('span');
      catEl.className = 'review-row__cat';
      catEl.textContent = item.category;

      const dotEl = document.createElement('span');
      dotEl.textContent = '•';

      const formulaEl = document.createElement('span');
      formulaEl.className = 'font-mono';
      formulaEl.textContent = formulaText;

      metaRow.append(catEl, dotEl, formulaEl);
      info.append(topRow, metaRow);

      const totalEl = document.createElement('div');
      totalEl.className = `review-row__total tabular-nums ${
        entry.touched ? `review-row__total--${statusModifier}` : ''
      }`.trim();
      totalEl.textContent = entry.touched ? formatNum(total) : '—';

      rowBtn.append(info, totalEl);

      rowBtn.addEventListener('click', () => {
        setCurrentIndex(idx);
        sfx.navBack();
        close();
      });

      dom.reviewList.appendChild(rowBtn);
    });
  }

  function open() {
    render();
    dom.reviewOverlay.classList.remove('hidden');
  }

  function close() {
    dom.reviewOverlay.classList.add('hidden');
    onClose();
  }

  dom.btnCloseReview.addEventListener('click', close);
  dom.btnOpenSettings.addEventListener('click', onOpenSettings);
  dom.btnOpenWebhook.addEventListener('click', onOpenWebhook);
  dom.btnOpenReset.addEventListener('click', onOpenReset);

  return { open, close, render, isOpen };
}
