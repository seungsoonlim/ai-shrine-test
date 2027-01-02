/* 작명 준비 시트 입력: 이름→한자 고르기(디바운스·저장·힌트), 반려동물 사진 읽기·털색 칸 갱신·지우기, 초기화·이벤트 묶기.
   데이터 불러오기·이름 해석·저장소·사진 읽기는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachJakmyeongPrep(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineJakmyeongPrep = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildJakmyeongPrep() {
  'use strict';

  /* els: { nameInput, hanjaList, nameHint, petKind, petPhoto, petPreview, petImg, petTraits, petColors, petClear }
     host: loadNamingData(), parsePrepName(name), hanjaOptions(syllable, hanjaMap, isSurname, surname, data),
           getPrep(), savePrep(patch), getPhoto(), setPhoto(photo), getKind(), setKind(kind),
           readFileAsDataUrl(file), loadImage(dataUrl), analyzeImage(img), onPetUpdated(),
           setTimer(fn, ms), clearTimer(id) */
  function createJakmyeongPrep({ els = {}, doc = typeof document !== 'undefined' ? document : null, host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    let timer = null;

    const make = (tag, className, text) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    async function renderHanja() {
      if (!els.hanjaList) return;
      const name = String((els.nameInput && els.nameInput.value) || '').replace(/\s+/g, '');
      const parsed = call('parsePrepName', name) || {};
      if (!parsed.name || !/^[가-힣]{2,4}$/.test(parsed.name)) {
        els.hanjaList.hidden = true;
        els.hanjaList.replaceChildren();
        if (els.nameHint) els.nameHint.textContent = '한자는 몰라도 돼요. 넣어 두면 작명 선생이 미리 보고 현재 이름과 겹치지 않게 골라요.';
        return;
      }
      const data = await call('loadNamingData');
      const hanjaMap = (data && data.hanja) || {};
      if (!Object.keys(hanjaMap).length) return;
      const saved = call('getPrep') || {};
      const savedChars = Array.from(saved.hanja || '');
      const picks = Array.from(parsed.name).map((ch, i) => (savedChars.length === parsed.name.length ? (savedChars[i] || '') : ''));
      els.hanjaList.replaceChildren();
      Array.from(parsed.name).forEach((syllable, index) => {
        const isSurname = Boolean(parsed.surname) && index < parsed.surname.length;
        const options = call('hanjaOptions', syllable, hanjaMap, isSurname, parsed.surname, data) || [];
        if (!options.length) return;
        const row = make('div', 'jk-hanja-row');
        row.append(make('span', 'jk-hanja-syl', isSurname ? `${syllable}(성)` : syllable));
        options.forEach((ch) => {
          const entry = hanjaMap[ch] || {};
          const label = `${ch} ${(entry.m && entry.m[0]) || ''}`.trim();
          const btn = make('button', 'jk-hanja-chip', label);
          btn.type = 'button';
          btn.setAttribute('aria-pressed', String(picks[index] === ch));
          btn.addEventListener('click', () => {
            picks[index] = picks[index] === ch ? '' : ch;
            Array.from(row.querySelectorAll('.jk-hanja-chip')).forEach((b) => {
              const bch = (b.textContent || '').split(' ')[0];
              b.setAttribute('aria-pressed', String(picks[index] === bch));
            });
            const complete = picks.every(Boolean);
            call('savePrep', { hanja: complete ? picks.join('') : '' });
            if (els.nameHint) {
              els.nameHint.textContent = complete
                ? `한자 이름: ${parsed.name} → ${picks.join('')} (성씨 한자는 본관에서 다시 확인해요)`
                : '한자는 몰라도 돼요. 고른 글자만 저장하고, 다 고르면 한자 이름으로 함께 봐요.';
            }
          });
          row.append(btn);
        });
        els.hanjaList.append(row);
      });
      els.hanjaList.hidden = !els.hanjaList.children.length;
      if (picks.every(Boolean) && picks.length) {
        if (els.nameHint) els.nameHint.textContent = `한자 이름: ${parsed.name} → ${picks.join('')} (성씨 한자는 본관에서 다시 확인해요)`;
      }
    }

    function onNameInput() {
      const value = String((els.nameInput && els.nameInput.value) || '').trim();
      const parsed = call('parsePrepName', value) || {};
      call('savePrep', { name: parsed.name, hanja: '' });
      if (els.nameHint) els.nameHint.textContent = '한자를 불러오는 중…';
      if (timer) call('clearTimer', timer);
      timer = call('setTimer', () => {
        renderHanja().catch((error) => {
          console.warn('[작명 준비] 한자 불러오기 실패:', error);
          if (els.nameHint) els.nameHint.textContent = '한자를 불러오지 못했어요. 이름만 저장하고 통화할 수 있어요.';
        });
      }, 220);
    }

    /* 반려동물 사진에서 대표 털색·무늬만 기기 안에서 읽는다(업로드·저장 안 함) */
    async function onPetPhotoChange() {
      const file = els.petPhoto && els.petPhoto.files && els.petPhoto.files[0];
      if (!file) return;
      const dataUrl = await call('readFileAsDataUrl', file);
      if (!dataUrl) return;
      const img = await call('loadImage', dataUrl);
      if (!img) return;
      const traits = call('analyzeImage', img);
      const kind = call('getKind') || '';
      call('setPhoto', {
        label: (traits && traits.label) || '사진 속 아이',
        tags: (traits && traits.tags) || [],
        kind,
        imageUrl: dataUrl,
      });
      if (els.petImg) els.petImg.src = dataUrl;
      if (els.petPreview) els.petPreview.hidden = false;
      call('onPetUpdated');
      if (els.petPhoto) els.petPhoto.value = '';
    }

    function clearPetPhoto() {
      call('setPhoto', null);
      if (els.petImg) els.petImg.removeAttribute('src');
      if (els.petTraits) els.petTraits.textContent = '';
      if (els.petPreview) els.petPreview.hidden = true;
      if (els.petColors) {
        els.petColors.replaceChildren();
        els.petColors.hidden = true;
      }
    }

    function init() {
      const saved = call('getPrep') || {};
      if (els.nameInput && saved.name) els.nameInput.value = saved.name;
      if (els.petKind) {
        const stored = ['cat', 'dog', 'other'].includes(saved.petKind) ? saved.petKind : '';
        call('setKind', stored);
        els.petKind.value = stored;
      }
      if (saved.name) renderHanja().catch(() => {});
      if (els.nameInput) els.nameInput.addEventListener('input', onNameInput);
      if (els.petKind) {
        els.petKind.addEventListener('change', () => {
          const kind = els.petKind.value;
          call('setKind', kind);
          call('savePrep', { petKind: kind });
          const photo = call('getPhoto');
          if (photo) photo.kind = kind;
        });
      }
      if (els.petPhoto) els.petPhoto.addEventListener('change', () => { onPetPhotoChange().catch(() => {}); });
      if (els.petClear) els.petClear.addEventListener('click', clearPetPhoto);
    }

    return { init, renderHanja, onNameInput, onPetPhotoChange, clearPetPhoto };
  }

  return { createJakmyeongPrep };
});
