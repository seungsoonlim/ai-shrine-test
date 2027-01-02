/* 손님 정보(프로필) 시트 열기·닫기: 배경·칸 표시, 초점 이동, 닫을 때 열었던 버튼으로 초점 복귀.
   DOM 요소·프레임 예약·문서 포함 여부는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachProfileSheet(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineProfileSheet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildProfileSheet() {
  'use strict';

  /* els: { sheet, backdrop, chip, closeBtn, yearSelect }
     requestFrame(fn): window.requestAnimationFrame, docContains(el): document.contains */
  function createProfileSheet({ els, requestFrame, docContains } = {}) {
    let returnFocus = null;

    function open(opener) {
      if (!els || !els.sheet || !els.backdrop || !els.sheet.hidden) return;
      returnFocus = opener || els.chip || null;
      els.backdrop.hidden = false;
      els.sheet.hidden = false;
      els.backdrop.setAttribute('aria-hidden', 'false');
      if (els.chip) els.chip.setAttribute('aria-expanded', 'true');
      if (typeof requestFrame === 'function') {
        requestFrame(() => {
          if (els.yearSelect) els.yearSelect.focus({ preventScroll: true });
          else if (els.closeBtn) els.closeBtn.focus({ preventScroll: true });
        });
      }
    }

    function close() {
      if (!els || !els.sheet || els.sheet.hidden) return;
      els.sheet.hidden = true;
      if (els.backdrop) {
        els.backdrop.hidden = true;
        els.backdrop.setAttribute('aria-hidden', 'true');
      }
      if (els.chip) els.chip.setAttribute('aria-expanded', 'false');
      const opener = returnFocus;
      returnFocus = null;
      const contained = typeof docContains === 'function' ? docContains(opener) : Boolean(opener);
      const target = opener && contained && opener.offsetParent !== null ? opener : els.chip;
      if (target && typeof target.focus === 'function' && typeof requestFrame === 'function') {
        requestFrame(() => target.focus({ preventScroll: true }));
      }
    }

    return { open, close, isOpen: () => Boolean(els && els.sheet && !els.sheet.hidden) };
  }

  return { createProfileSheet };
});
