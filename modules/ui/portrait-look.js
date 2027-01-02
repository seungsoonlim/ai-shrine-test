/* 그림 방식(새 이미지 사진 ↔ 옛 그림 SVG): 저장된 값 읽기, 화면 셸·토글 버튼 상태 맞추기, 바꾸고 저장하기.
   저장소 접근은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachPortraitLook(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrinePortraitLook = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildPortraitLook() {
  'use strict';

  const LOOK_PHOTO = 'photo';
  const LOOK_INK = 'ink';

  function normalizeLook(value) {
    return value === LOOK_INK ? LOOK_INK : LOOK_PHOTO;
  }

  /* host: readStorage(key), writeStorage(key, value) */
  function createPortraitLook({ shell, toggles = [], storageKey = 'aishindang.look', host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    let look = LOOK_PHOTO;

    function read() {
      try {
        const raw = call('readStorage', storageKey);
        return normalizeLook(raw);
      } catch (error) {
        return LOOK_PHOTO; // 저장소를 못 쓰는 브라우저에서는 새 이미지로 시작한다
      }
    }

    function apply(next) {
      look = normalizeLook(next);
      if (shell) shell.dataset.look = look;

      toggles.forEach((btn) => {
        const target = btn.dataset.lookBtn;
        if (target === 'switch') {
          const showingPhoto = look === LOOK_PHOTO;
          btn.setAttribute('aria-label', showingPhoto ? '옛 그림으로 바꾸기' : '새 이미지로 바꾸기');
          btn.dataset.state = look;
        } else {
          btn.setAttribute('aria-pressed', String(target === look));
        }
      });
    }

    function set(next) {
      apply(next);
      try {
        call('writeStorage', storageKey, look);
      } catch (error) {
        /* 저장하지 못해도 이번 통화 동안은 바꾼 그림으로 본다 */
      }
    }

    function toggle() {
      set(look === LOOK_PHOTO ? LOOK_INK : LOOK_PHOTO);
    }

    return { read, apply, set, toggle, get: () => look, normalizeLook };
  }

  return { LOOK_PHOTO, LOOK_INK, normalizeLook, createPortraitLook };
});
