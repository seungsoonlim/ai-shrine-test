/* 반려동물 털색 보정 UI 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-pet-color-picker.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createPetColorPicker } = require(path.join(root, 'modules/ui/pet-color-picker.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function el() {
  return {
    hidden: false, className: '', textContent: '', type: '', attrs: {}, listeners: {}, children: [],
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    click() { if (this.listeners.click) this.listeners.click(); },
    replaceChildren() { this.children = []; },
    append(n) { this.children.push(n); },
  };
}
function makeEnv() {
  const doc = { createElement() { return el(); } };
  const els = { colors: el(), traits: el() };
  let photo = { tags: ['황금'], label: '' };
  const choices = ['검은', '하얀', '회색', '갈색', '황금', '크림', '주황', '노란'];
  const labelForTags = (tags) => {
    const colors = (tags || []).filter((t) => choices.includes(t));
    const suffix = (t) => (t === '황금' || t === '크림' ? `${t}색` : t);
    const base = colors.length ? `${colors.map(suffix).join(', ')} 털` : '사진 속 아이';
    return (tags || []).includes('얼룩') ? `${base} + 얼룩 무늬` : base;
  };
  const ui = createPetColorPicker({ doc, els, choices, getPhoto: () => photo, labelForTags });
  return { ui, els, setPhoto(p) { photo = p; }, getPhoto: () => photo };
}

/* ── 1) 사진 없을 때 ── */
{
  const h = makeEnv();
  h.setPhoto(null);
  h.ui.renderColors();
  check('사진이 없으면 색 버튼을 숨기고 비운다', h.els.colors.hidden === true && h.els.colors.children.length === 0);
  h.ui.updateTraits();
  check('사진이 없으면 문구를 건드리지 않는다', h.els.traits.textContent === '');
}

/* ── 2) 버튼 그리기·선택 표시 ── */
{
  const h = makeEnv();
  h.ui.renderColors();
  const kids = h.els.colors.children;
  check('색 버튼 8개 + 얼룩 버튼 1개를 그린다', kids.length === 9 && h.els.colors.hidden === false, String(kids.length));
  check('황금·크림은 "○색"으로 보여 준다', kids[4].textContent === '황금색' && kids[5].textContent === '크림색');
  check('현재 털색 버튼은 aria-pressed=true', kids[4].attrs['aria-pressed'] === 'true' && kids[0].attrs['aria-pressed'] === 'false');
  check('버튼 class·type', kids[0].className === 'jk-hanja-chip' && kids[0].type === 'button');
}

/* ── 3) 색 버튼 클릭: 얼룩 유지·교체, 문구 갱신, 다시 그림 ── */
{
  const h = makeEnv();
  h.ui.renderColors();
  h.ui.updateTraits();
  check('판별 문구: "황금색 털 (맞나요? 다르면 눌러서 고쳐요)"', h.els.traits.textContent === '황금색 털 (맞나요? 다르면 눌러서 고쳐요)' && h.getPhoto().label === '황금색 털', h.els.traits.textContent);
  h.els.colors.children[0].click();
  check('검은 버튼 클릭 → 검은 털·문구 갱신', JSON.stringify(h.getPhoto().tags) === JSON.stringify(['검은']) && h.getPhoto().label === '검은 털' && h.els.traits.textContent.startsWith('검은 털') && h.els.colors.children[0].attrs['aria-pressed'] === 'true', JSON.stringify(h.getPhoto().tags));
  h.els.colors.children[8].click();
  check('얼룩 버튼 클릭 → 얼룩 추가', JSON.stringify(h.getPhoto().tags) === JSON.stringify(['검은', '얼룩']) && h.els.colors.children[8].attrs['aria-pressed'] === 'true');
  h.els.colors.children[4].click();
  check('얼룩이 있을 때 색 클릭 → 새 색 + 얼룩 유지', JSON.stringify(h.getPhoto().tags) === JSON.stringify(['황금', '얼룩']) && h.getPhoto().label === '황금색 털 + 얼룩 무늬', JSON.stringify(h.getPhoto().tags));
  h.els.colors.children[8].click();
  check('얼룩 다시 클릭 → 얼룩 제거', JSON.stringify(h.getPhoto().tags) === JSON.stringify(['황금']) && h.els.colors.children[8].attrs['aria-pressed'] === 'false');
  h.els.colors.children[5].click();
  check('크림 버튼 클릭 → 크림색 털', JSON.stringify(h.getPhoto().tags) === JSON.stringify(['크림']) && h.getPhoto().label === '크림색 털');
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
