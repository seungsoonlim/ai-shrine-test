/* 작명 시작 시트(사람 작명/반려동물 작명): 모드별 제목·안내·입력 칸·버튼 문구와 열기·닫기·전화 시작.
   DOM 요소와 통화 시작 콜백은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachJakmyeongSheet(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineJakmyeongSheet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildJakmyeongSheet() {
  'use strict';

  /* els: { sheet, title, lead, go, nameBlock, petBlock }, onStart(mode) */
  function createJakmyeongSheet({ els, onStart } = {}) {
    let mode = 'person';

    function open(nextMode) {
      if (!els || !els.sheet) return;
      mode = nextMode === 'pet' ? 'pet' : 'person';
      els.sheet.hidden = false;
      if (els.title) els.title.textContent = mode === 'pet' ? '반려동물 이름 짓기' : '이름 작명 전에';
      if (els.lead) {
        els.lead.textContent = mode === 'pet'
          ? '반려동물 사진을 넣으면 이 기기 안에서 털색·무늬만 보고 어울리는 이름을 골라요. 사진은 어디에도 저장하지 않아요. 종류·사진은 넣지 않아도 돼요.'
          : '개명 상담이면 지금 이름을 미리 넣어 두면 작명 선생이 먼저 보고, 같은 글자는 피해 이름을 골라요. 한자는 몰라도 돼요.';
      }
      if (els.nameBlock) els.nameBlock.hidden = mode !== 'person';
      if (els.petBlock) els.petBlock.hidden = mode !== 'pet';
      if (els.go) els.go.textContent = mode === 'pet' ? '반려동물 이름 지으러 전화' : '작명 선생에게 전화';
    }

    function close() {
      if (els && els.sheet) els.sheet.hidden = true;
    }

    function start() {
      close();
      if (typeof onStart === 'function') onStart(mode);
    }

    return { open, close, start, getMode: () => mode };
  }

  return { createJakmyeongSheet };
});
