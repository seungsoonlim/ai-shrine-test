/* 프로필 시트 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-profile-sheet.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createProfileSheet } = require(path.join(root, 'modules/ui/profile-sheet.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function el(options = {}) {
  return Object.assign({
    hidden: true, attrs: {}, focused: 0, offsetParent: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    focus() { this.focused += 1; },
  }, options);
}

function makeEnv(options = {}) {
  const els = {
    sheet: el({ hidden: true }),
    backdrop: el({ hidden: true }),
    chip: el({ hidden: false }),
    closeBtn: el({ hidden: false }),
    yearSelect: options.yearSelect === false ? null : el({ hidden: false }),
  };
  const frames = [];
  const ui = createProfileSheet({
    els,
    requestFrame: (fn) => frames.push(fn),
    docContains: (node) => Boolean(node && node.inDoc !== false) && (options.inDoc === undefined || options.inDoc),
  });
  return { ui, els, frames, runFrames() { const list = frames.splice(0); list.forEach((fn) => fn()); } };
}

/* ── 1) 열기 ── */
{
  const h = makeEnv();
  h.ui.open(null);
  check('열면 시트·배경 표시, 칩 aria-expanded=true', h.els.sheet.hidden === false && h.els.backdrop.hidden === false && h.els.chip.attrs['aria-expanded'] === 'true' && h.els.backdrop.attrs['aria-hidden'] === 'false');
  check('열면 isOpen=true', h.ui.isOpen() === true);
  h.runFrames();
  check('열면 연도 선택칸에 초점(없으면 닫기 버튼)', h.els.yearSelect.focused === 1 && h.els.closeBtn.focused === 0);
  const noYear = makeEnv({ yearSelect: false });
  noYear.ui.open(null);
  noYear.runFrames();
  check('연도 선택칸이 없으면 닫기 버튼에 초점', noYear.els.closeBtn.focused === 1);
  const already = makeEnv();
  already.els.sheet.hidden = false;
  already.ui.open(null);
  check('이미 열려 있으면 다시 열지 않는다', already.frames.length === 0);
  const noEls = createProfileSheet({ els: null, requestFrame: () => {}, docContains: () => false });
  noEls.open(null); noEls.close();
  check('요소가 없어도 오류 없이 넘어간다', true);
}

/* ── 2) 닫기: 초점 복귀 ── */
{
  const h = makeEnv();
  const opener = el({ inDoc: true, offsetParent: {} });
  h.ui.open(opener);
  h.runFrames();
  h.ui.close();
  check('닫으면 시트·배경 숨김, aria-expanded=false', h.els.sheet.hidden === true && h.els.backdrop.hidden === true && h.els.chip.attrs['aria-expanded'] === 'false' && h.els.backdrop.attrs['aria-hidden'] === 'true');
  h.runFrames();
  check('닫으면 열었던 버튼으로 초점 복귀', opener.focused === 1);
  check('닫으면 isOpen=false', h.ui.isOpen() === false);
}
{
  const h = makeEnv();
  const opener = el({ inDoc: false });
  h.ui.open(opener);
  h.runFrames();
  h.ui.close();
  h.runFrames();
  check('열었던 버튼이 문서에 없으면 프로필 칩으로 초점', h.els.chip.focused === 1 && opener.focused === 0);
}
{
  const h = makeEnv();
  h.ui.close();
  check('이미 닫혀 있으면 아무 일도 안 한다', h.frames.length === 0);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
