/* 이름 카드 시트(열기·닫기·이름 선택 칩) 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-name-card-sheet.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createNameCardSheet } = require(path.join(root, 'modules/ui/name-card-sheet.js'));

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
    appendChild(n) { this.children.push(n); },
    querySelectorAll() { return this.children; },
  };
}

function makeEnv(cards) {
  const doc = { createElement() { return el(); } };
  const els = { sheet: el(), picks: el() };
  els.sheet.hidden = true;
  let index = 2;
  let renders = 0;
  const ui = createNameCardSheet({
    doc, els,
    getCards: () => cards,
    resetIndex: () => { index = 0; },
    getIndex: () => index,
    setIndex: (i) => { index = i; },
    onRenderCard: () => { renders += 1; },
  });
  return { ui, els, getIndex: () => index, renders: () => renders };
}

/* ── 1) 카드가 없으면 열지 않는다 ── */
{
  const h = makeEnv([]);
  h.ui.show();
  check('카드가 없으면 시트를 열지 않는다', h.els.sheet.hidden === true);
  const h2 = makeEnv(null);
  h2.ui.show();
  check('lastPetCard가 없으면 열지 않는다', h2.els.sheet.hidden === true);
}

/* ── 2) 열기: 첫 카드로 · 칩 그리기 · 캔버스 그리기 호출 ── */
{
  const cards = [{ name: '곰돌이' }, { name: '참치' }, { name: '미야' }];
  const h = makeEnv(cards);
  h.ui.show();
  check('열면 sheet.hidden=false·첫 카드(index 0)', h.els.sheet.hidden === false && h.getIndex() === 0);
  check('이름 카드 칩 3개를 그린다', h.els.picks.children.length === 3 && h.els.picks.children[0].textContent === '곰돌이' && h.els.picks.children[0].className === 'name-card-pick');
  check('첫 칩만 aria-pressed=true', h.els.picks.children[0].attrs['aria-pressed'] === 'true' && h.els.picks.children[1].attrs['aria-pressed'] === 'false');
  check('열 때 캔버스 그리기를 한 번 부른다', h.renders() === 1);
}

/* ── 3) 칩 클릭: 선택 이동·캔버스 다시 그리기 ── */
{
  const cards = [{ name: '곰돌이' }, { name: '참치' }, { name: '미야' }];
  const h = makeEnv(cards);
  h.ui.show();
  h.els.picks.children[1].click();
  check('둘째 칩 클릭 → index 1, 캔버스 다시 그림', h.getIndex() === 1 && h.renders() === 2);
  check('aria-pressed가 둘째 칩으로 옮겨진다', h.els.picks.children[0].attrs['aria-pressed'] === 'false' && h.els.picks.children[1].attrs['aria-pressed'] === 'true');
  h.els.picks.children[2].click();
  check('셋째 칩 클릭 → index 2', h.getIndex() === 2 && h.els.picks.children[2].attrs['aria-pressed'] === 'true');
}

/* ── 4) 닫기 ── */
{
  const h = makeEnv([{ name: '곰돌이' }]);
  h.ui.show();
  h.ui.hide();
  check('hide → sheet.hidden=true', h.els.sheet.hidden === true);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
