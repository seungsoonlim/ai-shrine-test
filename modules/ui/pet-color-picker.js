/* 반려동물 사진 털색 보정 UI: 색 버튼 8개 + 얼룩 무늬 버튼, 판별 문구 갱신.
   DOM 요소·사진 객체·색 목록·문구 함수는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachPetColorPicker(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrinePetColorPicker = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildPetColorPicker() {
  'use strict';

  /* els: { colors, traits } — 색 버튼 줄, 판별 문구 요소
     choices: 색 목록, getPhoto(): { tags, label } 또는 null, labelForTags(tags): 판별 문구 */
  function createPetColorPicker({ doc = typeof document !== 'undefined' ? document : null, els, choices = [], getPhoto, labelForTags } = {}) {
    const colorLabel = (color) => (color === '황금' || color === '크림' ? `${color}색` : color);

    function updateTraits() {
      const photo = typeof getPhoto === 'function' ? getPhoto() : null;
      if (!photo) return;
      photo.label = typeof labelForTags === 'function' ? labelForTags(photo.tags) : '';
      if (els && els.traits) els.traits.textContent = `${photo.label} (맞나요? 다르면 눌러서 고쳐요)`;
    }

    function makeButton(label, pressed, onClick) {
      const btn = doc.createElement('button');
      btn.className = 'jk-hanja-chip';
      btn.textContent = label;
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(pressed));
      btn.addEventListener('click', onClick);
      return btn;
    }

    /* 사진에서 읽은 털색을 손님이 버튼으로 고칠 수 있게 한다. 고치면 바로 추천·이유에 쓰인다 */
    function renderColors() {
      if (!els || !els.colors) return;
      els.colors.replaceChildren();
      const photo = typeof getPhoto === 'function' ? getPhoto() : null;
      if (!photo) {
        els.colors.hidden = true;
        return;
      }
      const tags = Array.isArray(photo.tags) ? photo.tags : [];
      choices.forEach((color) => {
        const btn = makeButton(colorLabel(color), tags.includes(color), () => {
          const current = typeof getPhoto === 'function' ? getPhoto() : null;
          if (!current) return;
          const hadPatch = (current.tags || []).includes('얼룩');
          current.tags = hadPatch ? [color, '얼룩'] : [color];
          updateTraits();
          renderColors();
        });
        els.colors.append(btn);
      });
      const patchBtn = makeButton('얼룩 무늬', tags.includes('얼룩'), () => {
        const current = typeof getPhoto === 'function' ? getPhoto() : null;
        if (!current) return;
        const base = (current.tags || []).filter((tag) => tag !== '얼룩');
        const hasPatch = (current.tags || []).includes('얼룩');
        current.tags = hasPatch ? base : base.concat(['얼룩']);
        updateTraits();
        renderColors();
      });
      els.colors.append(patchBtn);
      els.colors.hidden = false;
    }

    return { updateTraits, renderColors };
  }

  return { createPetColorPicker };
});
