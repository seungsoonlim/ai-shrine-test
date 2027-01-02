/* 탭 전환 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-tabs.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createTabs } = require(path.join(root, 'modules/ui/tabs.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv() {
  const focused = [];
  const btns = ['home', 'consult', 'record', 'saju'].map((name) => ({
    dataset: { tab: name }, attrs: {}, tabIndex: 0, focused: 0,
    setAttribute(k, v) { this.attrs[k] = v; },
    focus() { this.focused += 1; focused.push(name); },
  }));
  const panels = {};
  ['home', 'consult', 'record', 'saju'].forEach((name) => { panels[name] = { hidden: name !== 'home', scrollTop: 40 }; });
  const rendered = [];
  let active = 'home';
  const ui = createTabs({
    buttons: btns, panels, tabNames: ['home', 'consult', 'record', 'saju'],
    getActiveTab: () => active,
    setActiveTab: (n) => { active = n; },
    onRendered: (n) => rendered.push(n),
  });
  return { ui, btns, panels, rendered, getActive: () => active };
}

/* ── 1) 탭 이동 ── */
{
  const h = makeEnv();
  h.ui.setTab('consult');
  check('고른 탭만 aria-selected=true·tabIndex 0', h.btns[1].attrs['aria-selected'] === 'true' && h.btns[1].tabIndex === 0 && h.btns[0].attrs['aria-selected'] === 'false' && h.btns[0].tabIndex === -1);
  check('고른 탭 패널만 보이고 스크롤을 맨 위로', h.panels.consult.hidden === false && h.panels.consult.scrollTop === 0 && h.panels.home.hidden === true);
  check('activeTab·렌더 콜백 갱신', h.getActive() === 'consult' && h.rendered.join() === 'consult');
}
{
  const h = makeEnv();
  h.ui.setTab('record', { keepScroll: true });
  check('keepScroll이면 패널 스크롤을 유지한다', h.panels.record.hidden === false && h.panels.record.scrollTop === 40);
  check('focus 옵션이면 고른 탭 버튼에 초점', (() => { const e = makeEnv(); e.ui.setTab('saju', { focus: true }); return e.btns[3].focused === 1; })());
  check('keepScroll·focus 둘 다 없으면 초점 안 옮김', h.btns.every((b) => b.focused === 0));
}
{
  const h = makeEnv();
  h.ui.setTab('없는탭');
  check('모르는 탭 이름이면 home으로 간다', h.getActive() === 'home' && h.panels.home.hidden === false);
}
{
  const h = makeEnv();
  h.panels.saju = null;
  h.ui.setTab('saju');
  check('패널이 없는 탭이어도 오류 없이 넘어간다', h.getActive() === 'saju' && h.rendered.join() === 'saju');
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
