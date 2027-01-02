/* 홈 사주 요약 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-home-saju.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createHomeSaju } = require(path.join(root, 'modules/ui/home-saju.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function node(tag, text) {
  return {
    tag: tag || '#text', className: '', textContent: text || '', hidden: false, children: [],
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
  };
}
const allText = (n, out = []) => {
  if (n.textContent) out.push(n.textContent);
  (n.children || []).forEach((c) => allText(c, out));
  return out;
};
const findClass = (n, cls, out = []) => {
  if ((n.className || '').split(' ').includes(cls)) out.push(n);
  (n.children || []).forEach((c) => findClass(c, cls, out));
  return out;
};

function makeEnv(options = {}) {
  const doc = { createElement: (tag) => node(tag), createTextNode: (text) => node('#text', text) };
  const els = { line: node('div'), empty: node('p') };
  const luckTerms = [
    { text: '첫 대운' }, { text: '둘째 대운' }, { text: '셋째 대운' }, { text: '지금 대운' }, { text: '끝 대운' },
  ];
  const currentTerm = options.currentTerm === undefined ? luckTerms[3] : options.currentTerm;
  const ui = createHomeSaju({
    els, doc,
    elementMeta: { 수: { label: '물', desc: '지혜와 흐름의 기운' } },
    parsePillars: (info) => info._pillars,
    parseLuckTerms: () => luckTerms,
    currentLuckTerm: () => currentTerm,
  });
  return { ui, els };
}

const info = {
  dayElement: '수', dayAnimal: '검은 쥐', counts: { 목: 0, 화: 1, 토: 0, 금: 2, 수: 1 }, luckText: 'x',
  yearLuck: '정미년', todayDay: '임오일',
  _pillars: [
    { key: 'year', label: '연주', text: '정미', missing: false },
    { key: 'day', label: '일주', text: '임자', missing: false },
    { key: 'time', label: '시주', text: '', missing: true },
  ],
};

/* ── 1) 정보 없음 ── */
{
  const h = makeEnv();
  h.ui.render(null);
  check('사주 정보가 없으면 요약을 숨기고 빈 안내를 보여 준다', h.els.line.hidden === true && h.els.empty.hidden === false && h.els.line.children.length === 0);
  const noEls = createHomeSaju({ els: null });
  noEls.render(info);
  check('요소가 없어도 오류 없이 넘어간다', true);
}

/* ── 2) 요약 그리기 ── */
{
  const h = makeEnv();
  h.ui.render(info);
  check('요약을 보이고 빈 안내는 숨긴다', h.els.line.hidden === false && h.els.empty.hidden === true);
  const chips = findClass(h.els.line, 'brief-pillar');
  check('4주 칩 3개(연·일·시)와 일주 강조·빠진 시주', chips.length === 3 && chips[1].className.includes('is-day') && chips[2].className.includes('is-missing') && chips[2].textContent === '시주 모름', chips.map((c) => c.className).join(' | '));
  check('연주 칩: 작은 라벨+글자', chips[0].children[0].textContent === '연주' && chips[0].children[1].textContent === '정미', JSON.stringify(chips[0].children.map((c) => c.textContent)));
  const texts = allText(h.els.line).join(' | ');
  check('일간 오행·설명·일주를 보여 준다', texts.includes('일간 오행은') && texts.includes('수(물)') && texts.includes('지혜와 흐름의 기운') && texts.includes('일주 검은 쥐'), texts);
  check('많은 오행과 없는 오행을 보여 준다', texts.includes('많은 오행') && texts.includes('금 2 · 화 1 · 수 1') && texts.includes('없는 오행') && texts.includes('목 · 토'), texts);
  check('지금 대운이 4번째 이상이면 앞 대운과 지금을 보여 준다', texts.includes('첫 대운 → 둘째 대운 → … → 지금 대운 · 지금'), texts);
  check('올해 세운·오늘 일진', texts.includes('올해 세운') && texts.includes('정미년') && texts.includes('오늘 일진 임오일'), texts);
}

/* ── 3) 대운이 3개 이하이고 세운이 없을 때 ── */
{
  const h = makeEnv({ currentTerm: null });
  h.ui.render({ dayElement: '금', counts: { 금: 3 }, _pillars: [], luckText: 'y' });
  const texts = allText(h.els.line).join(' | ');
  check('지금 대운이 없으면 첫 3개 대운만 보여 준다', texts.includes('첫 대운 → 둘째 대운 → 셋째 대운') && !texts.includes('지금'), texts);
  check('세운이 없으면 세운 줄을 넣지 않는다', !texts.includes('올해 세운'));
  check('오행 설명이 없어도 이름만 보여 준다', texts.includes('일간 오행은') && texts.includes('금') && !texts.includes('(물)'));
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
