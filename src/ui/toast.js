/**
 * Transient top toast notification controller.
 */
export function createToastController(dom) {
  let toastTimer = null;

  return function showToast(message) {
    dom.toastText.textContent = message;
    dom.toast.classList.add('toast--visible');

    if (toastTimer) {
      clearTimeout(toastTimer);
    }

    toastTimer = setTimeout(() => {
      dom.toast.classList.remove('toast--visible');
    }, 2400);
  };
}
