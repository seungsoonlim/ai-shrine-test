/* 반려동물 이름 카드 시트 열기·닫기·이름 선택 칩 그리기. 캔버스 그리기는 app이 onRenderCard로 처리한다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachNameCardSheet(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineNameCardSheet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildNameCardSheet() {
  'use strict';

  /* els: { sheet, picks }, getCards(): 카드 배열 또는 null, resetIndex(), getIndex(), setIndex(i), onRenderCard() */
  function createNameCardSheet({ doc = typeof document !== 'undefined' ? document : null, els, getCards, resetIndex, getIndex, setIndex, onRenderCard } = {}) {
    const cardsOf = () => {
      const cards = typeof getCards === 'function' ? getCards() : null;
      return Array.isArray(cards) ? cards : [];
    };

    function renderPicks() {
      if (!els || !els.picks) return;
      const picks = els.picks;
      picks.replaceChildren();
      const cards = cardsOf();
      if (typeof resetIndex !== 'function') return;
      cards.forEach((card, index) => {
        const btn = doc.createElement('button');
        btn.className = 'name-card-pick';
        btn.textContent = card.name;
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(index === getIndex()));
        btn.addEventListener('click', () => {
          if (typeof setIndex === 'function') setIndex(index);
          Array.from(picks.querySelectorAll('.name-card-pick')).forEach((b, i) => {
            b.setAttribute('aria-pressed', String(i === getIndex()));
          });
          if (typeof onRenderCard === 'function') onRenderCard();
        });
        picks.appendChild(btn);
      });
    }

    function show() {
      if (!els || !els.sheet || !cardsOf().length) return;
      if (typeof resetIndex === 'function') resetIndex();
      els.sheet.hidden = false;
      renderPicks();
      if (typeof onRenderCard === 'function') onRenderCard();
    }

    function hide() {
      if (els && els.sheet) els.sheet.hidden = true;
    }

    return { show, hide, renderPicks };
  }

  return { createNameCardSheet };
});
