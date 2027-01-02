/* 작명 준비 시트 입력 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-jakmyeong-prep.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createJakmyeongPrep } = require(path.join(root, 'modules/ui/jakmyeong-prep.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function el(tag, text) {
  const attrs = {};
  const listeners = {};
  const node = {
    tag, className: '', textContent: text || '', hidden: false, children: [], attrs, value: '', type: '', src: '', disabled: false,
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute(k, v) { attrs[k] = v; },
    removeAttribute(k) { this.removed = (this.removed || []).concat(k); delete attrs[k]; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    dispatch(type) { (listeners[type] || []).forEach((fn) => fn()); },
    querySelectorAll(cls) {
      const out = [];
      const target = cls.replace('.', '');
      const walk = (n) => {
        if ((n.className || '').split(' ').includes(target)) out.push(n);
        (n.children || []).forEach(walk);
      };
      walk(this);
      return out;
    },
  };
  return node;
}

function makeEnv(options = {}) {
  const doc = { createElement: (tag) => el(tag) };
  const els = {
    nameInput: el('input'), hanjaList: el('div'), nameHint: el('p'),
    petKind: el('select'), petPhoto: el('input'), petPreview: el('div'), petImg: el('img'),
    petTraits: el('p'), petColors: el('div'), petClear: el('button'),
  };
  const stats = { saved: [], setTimers: 0, cleared: 0, updated: 0, photo: null, kind: '', timers: [] };
  let prep = options.prep || {};
  const hanjaMap = { 김: { m: ['성'], w: 1, j: 1, r: ['김'] }, 민: { m: ['백성'], w: 2, j: 1, r: ['민'] }, 준: { m: ['뛰어날'], w: 3, j: 1, r: ['준'] }, 수: { m: ['빼어날'], w: 4, j: 1, r: ['수'] } };
  const host = {
    loadNamingData: async () => ({ hanja: hanjaMap }),
    parsePrepName: (raw) => {
      const compact = String(raw || '').replace(/\s+/g, '');
      const surname = compact.startsWith('김') && compact.length > 1 ? '김' : '';
      return { name: compact, surname, given: surname ? compact.slice(1) : compact, surnameFound: Boolean(surname) };
    },
    hanjaOptions: (syllable, map, isSurname) => {
      if (isSurname && syllable === '김') return ['김'];
      return Object.keys(map).filter((ch) => ch !== '김' && (map[ch].r || []).includes(syllable));
    },
    getPrep: () => prep,
    savePrep: (patch) => { prep = Object.assign({}, prep, patch); stats.saved.push(patch); },
    getPhoto: () => stats.photo,
    setPhoto: (p) => { stats.photo = p; },
    getKind: () => stats.kind,
    setKind: (k) => { stats.kind = k; },
    readFileAsDataUrl: async () => (options.noData ? '' : 'data:image/png;base64,xx'),
    loadImage: async () => (options.noImage ? null : { fake: true }),
    analyzeImage: () => (options.traits === undefined ? { label: '검은 고양이', tags: ['검은'] } : options.traits),
    onPetUpdated: () => { stats.updated += 1; },
    setTimer: (fn, ms) => { stats.setTimers += 1; stats.timers.push({ fn, ms }); return stats.setTimers; },
    clearTimer: (id) => { stats.cleared += 1; },
  };
  const ui = createJakmyeongPrep({ els, doc, host });
  return { ui, els, stats, host, getPrep: () => prep };
}

(async () => {
  /* ── 1) 한자 목록: 잘못된 이름·초기화·클릭 선택·해제 ── */
  {
    const h = makeEnv();
    h.els.nameInput.value = '12';
    await h.ui.renderHanja();
    check('이름이 한글이 아니면 목록 숨기고 안내', h.els.hanjaList.hidden === true && h.els.hanjaList.children.length === 0 && h.els.nameHint.textContent.includes('한자는 몰라도 돼요'));
    h.els.nameInput.value = '김민수';
    await h.ui.renderHanja();
    check('음절마다 한자 줄을 만든다(성씨는 (성) 표시)', h.els.hanjaList.children.length === 3 && h.els.hanjaList.children[0].children[0].textContent === '김(성)' && h.els.hanjaList.hidden === false);
    const row = h.els.hanjaList.children[1];
    const btn = row.children[1];
    check('한자 버튼 문구: 글자+뜻', btn.tag === 'button' && btn.textContent === '민 백성' && btn.type === 'button' && btn.attrs['aria-pressed'] === 'false');
    btn.dispatch('click');
    check('누르면 aria-pressed=true·저장은 아직 빈 값', btn.attrs['aria-pressed'] === 'true' && h.stats.saved[h.stats.saved.length - 1].hanja === '' && h.els.nameHint.textContent.includes('고른 글자만 저장'));
    btn.dispatch('click');
    check('다시 누르면 해제', btn.attrs['aria-pressed'] === 'false');
    /* 모두 고르기 */
    h.els.hanjaList.children[0].children[1].dispatch('click');
    h.els.hanjaList.children[1].children[1].dispatch('click');
    h.els.hanjaList.children[2].children[1].dispatch('click');
    check('다 고르면 한자 저장·힌트', h.stats.saved[h.stats.saved.length - 1].hanja === '김민수' && h.els.nameHint.textContent === '한자 이름: 김민수 → 김민수 (성씨 한자는 본관에서 다시 확인해요)');
    const done = makeEnv({ prep: { name: '김민수', hanja: '김민수' } });
    done.els.nameInput.value = '김민수';
    await done.ui.renderHanja();
    check('저장된 한자가 있으면 눌린 상태·힌트', done.els.hanjaList.children[2].children[1].attrs['aria-pressed'] === 'true' && done.els.nameHint.textContent.includes('한자 이름: 김민수'));
    const noHanja = makeEnv();
    noHanja.host.loadNamingData = async () => ({ hanja: {} });
    noHanja.els.nameInput.value = '김민수';
    await noHanja.ui.renderHanja();
    check('한자 데이터가 비면 아무것도 그리지 않는다', noHanja.els.hanjaList.children.length === 0);
    const noEls = createJakmyeongPrep({ els: {}, host: {} });
    await noEls.renderHanja(); noEls.clearPetPhoto();
    check('요소가 없어도 오류 없이 넘어간다', true);
  }

  /* ── 2) 이름 입력: 디바운스로 한자 불러오기 ── */
  {
    const h = makeEnv();
    h.els.nameInput.value = ' 김민수 ';
    h.ui.onNameInput();
    check('입력하면 이름 저장·"불러오는 중" 힌트', h.getPrep().name === '김민수' && h.stats.saved[h.stats.saved.length - 1].hanja === '' && h.els.nameHint.textContent === '한자를 불러오는 중…');
    check('220ms 뒤 한자 불러오기 예약', h.stats.timers.length === 1 && h.stats.timers[0].ms === 220);
    h.ui.onNameInput();
    check('다시 입력하면 이전 예약을 지운다', h.stats.cleared === 1 && h.stats.timers.length === 2);
    h.stats.timers[1].fn();
    await new Promise((r) => setTimeout(r, 0));
    check('예약이 실행되면 한자 목록이 그려진다', h.els.hanjaList.children.length === 3);
    const bad = makeEnv();
    bad.host.loadNamingData = async () => { throw new Error('net'); };
    bad.els.nameInput.value = '김민수';
    bad.ui.onNameInput();
    bad.stats.timers[0].fn();
    await new Promise((r) => setTimeout(r, 0));
    check('한자를 못 불러오면 실패 안내', bad.els.nameHint.textContent === '한자를 불러오지 못했어요. 이름만 저장하고 통화할 수 있어요.');
  }

  /* ── 3) 반려동물 사진: 읽기 → 미리보기 → 특징 저장 → 지우기 ── */
  {
    const h = makeEnv();
    h.stats.kind = 'cat';
    h.els.petPhoto.files = [{ name: 'a.png' }];
    await h.ui.onPetPhotoChange();
    check('사진을 읽어 특징·이미지를 저장한다', h.stats.photo && h.stats.photo.label === '검은 고양이' && h.stats.photo.tags.join() === '검은' && h.stats.photo.kind === 'cat' && h.stats.photo.imageUrl.startsWith('data:image'));
    check('미리보기를 보이고 이미지 주소를 넣는다', h.els.petPreview.hidden === false && h.els.petImg.src.startsWith('data:image'));
    check('털색 칸 갱신 콜백·입력칸 비우기', h.stats.updated === 1 && h.els.petPhoto.value === '');
    check('특징이 없으면 기본 이름', await (async () => {
      const e = makeEnv({ traits: null });
      e.els.petPhoto.files = [{ name: 'a.png' }];
      await e.ui.onPetPhotoChange();
      return e.stats.photo.label === '사진 속 아이' && e.stats.photo.tags.length === 0;
    })());
    check('사진이 없으면 아무것도 안 함', await (async () => {
      const e = makeEnv(); e.els.petPhoto.files = [];
      await e.ui.onPetPhotoChange();
      return e.stats.photo === null;
    })());
    check('파일을 못 읽으면 아무것도 안 함', await (async () => {
      const e = makeEnv({ noData: true }); e.els.petPhoto.files = [{ name: 'a.png' }];
      await e.ui.onPetPhotoChange();
      return e.stats.photo === null;
    })());
    check('이미지를 못 열면 아무것도 안 함', await (async () => {
      const e = makeEnv({ noImage: true }); e.els.petPhoto.files = [{ name: 'a.png' }];
      await e.ui.onPetPhotoChange();
      return e.stats.photo === null;
    })());

    /* 지우기 */
    h.els.petTraits.textContent = '검은';
    h.els.petColors.children = [{}];
    h.els.petColors.hidden = false;
    h.ui.clearPetPhoto();
    check('지우면 사진·미리보기·특징·털색 칸을 비운다', h.stats.photo === null && h.els.petPreview.hidden === true && h.els.petTraits.textContent === '' && h.els.petColors.children.length === 0 && h.els.petColors.hidden === true && (h.els.petImg.removed || []).includes('src'));
  }

  /* ── 4) init: 저장된 값 채우기·이벤트 묶기 ── */
  {
    const h = makeEnv({ prep: { name: '김민수', petKind: 'dog' } });
    h.ui.init();
    await new Promise((r) => setTimeout(r, 0));
    check('저장된 이름·반려동물 종류를 칸에 넣는다', h.els.nameInput.value === '김민수' && h.els.petKind.value === 'dog' && h.stats.kind === 'dog');
    check('저장된 이름이 있으면 한자 목록을 바로 그린다', h.els.hanjaList.children.length === 3);
    h.els.petKind.value = 'other';
    h.els.petKind.dispatch('change');
    check('종류를 바꾸면 저장·현재 사진 종류도 바꾼다', h.getPrep().petKind === 'other' && h.stats.kind === 'other');
    h.els.petPhoto.files = [{ name: 'a.png' }];
    h.els.petPhoto.dispatch('change');
    await new Promise((r) => setTimeout(r, 0));
    check('사진 고르기 이벤트가 연결됐다', h.stats.photo && h.stats.photo.kind === 'other');
    h.els.petClear.dispatch('click');
    check('지우기 버튼 이벤트가 연결됐다', h.stats.photo === null);
    h.els.nameInput.value = '김민수';
    h.els.nameInput.dispatch('input');
    check('이름 입력 이벤트가 연결됐다', h.stats.timers.length === 1);
    const weird = makeEnv({ prep: { petKind: 'dragon' } });
    weird.ui.init();
    check('모르는 종류는 빈 값으로', weird.els.petKind.value === '' && weird.stats.kind === '');
  }

  console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
})();
