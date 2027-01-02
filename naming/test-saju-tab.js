/* 사주 탭 그리기 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-saju-tab.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createSajuTab } = require(path.join(root, 'modules/ui/saju-tab.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function node(tag, text) {
  const style = {
    width: '', props: {},
    setProperty(k, v) { this.props[k] = v; },
  };
  return {
    tag: tag || '#text', className: '', textContent: text || '', hidden: false, children: [], style,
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
  const els = {
    empty: node('div'), content: node('div'), emptyText: node('p'), solar: node('p'),
    pillars: node('div'), pillarsNote: node('p'), animal: node('p'), day: node('div'),
    elements: node('div'), tenGods: node('div'), luck: node('div'), year: node('div'),
  };
  const luckTerms = options.luckTerms || [
    { korean: '갑자', age: 8, text: '갑자(8세)' }, { korean: '을축', age: 18, text: '을축(18세)' },
  ];
  const ui = createSajuTab({
    els, doc,
    elementMeta: {
      수: { label: '물', desc: '지혜와 흐름의 기운', dot: '#123456' },
      금: { label: '쇠', desc: '결단의 기운', dot: '#654321' },
    },
    elementOrder: '목화토금수',
    parsePillars: (info) => info._pillars,
    parseLuckTerms: () => luckTerms,
    currentLuckTerm: options.currentTerm === undefined ? (terms) => terms[1] : () => options.currentTerm,
    hasBirthDate: () => options.hasBirthDate !== false,
    isSajuLibReady: () => options.ready !== false,
    getProfile: () => options.profile || { date: '1990-01-01' },
    getNowYear: () => 2027,
  });
  return { ui, els };
}

const info = {
  calendar: '음력', year: 1990, month: 5, day: 6, leap: true, solarText: '1990년 6월 28일',
  dayElement: '수', dayAnimal: '검은 쥐', dayStem: '임', dayBranch: '자',
  counts: { 목: 0, 화: 2, 토: 1, 금: 0, 수: 3 },
  luckText: 'x', yearLuck: '정미년', todayDay: '임오일', tenGods: [],
  pillarsFull: [
    { key: 'year', label: '연주', stemGod: '정관', branchGod: '비견', stage: '장생' },
  ],
  _pillars: [
    { key: 'year', label: '연주', text: '경오', missing: false },
    { key: 'day', label: '일주', text: '임자', missing: false },
    { key: 'time', label: '시주', text: '', missing: true },
  ],
};

/* ── 1) 정보 없음: 빈 안내 문구 3가지 ── */
{
  const h = makeEnv({ hasBirthDate: false });
  h.ui.render(null);
  check('정보가 없으면 빈 안내를 보이고 내용은 숨긴다', h.els.empty.hidden === false && h.els.content.hidden === true);
  check('생년월일 없음 안내', h.els.emptyText.textContent === '생년월일을 넣으면 사주명식을 여기 펼쳐 보여 드려요.');
  const loading = makeEnv({ ready: false });
  loading.ui.render(null);
  check('사주 라이브러리 로딩 안내', loading.els.emptyText.textContent === '사주명식을 펼치는 중이에요. 잠시만 기다려 주세요.');
  const bad = makeEnv();
  bad.ui.render(null);
  check('계산 실패 안내(준비됨)', bad.els.emptyText.textContent === '사주명식을 계산하지 못했어요. 손님 정보를 한 번 더 확인해 주세요.');
  const noEls = createSajuTab({ els: null });
  noEls.render(info);
  check('요소가 없어도 오류 없이 넘어간다', true);
}

/* ── 2) 전체 그리기 ── */
{
  const h = makeEnv();
  h.ui.render(info);
  check('내용을 보이고 빈 안내는 숨긴다', h.els.empty.hidden === true && h.els.content.hidden === false);
  check('음력→양력 안내(윤달·양력 날짜)', h.els.solar.hidden === false && h.els.solar.textContent === '음력 1990년 5월 6일(윤달) → 1990년 6월 28일으로 풀었어요.');
  const cells = findClass(h.els.pillars, 'pillar');
  check('4주 칸 3개: 일주 강조·빠진 시주', cells.length === 3 && cells[1].className.includes('is-day') && cells[2].className.includes('is-missing'));
  check('연주 칸에 십신·12운성', allText(cells[0]).join(' ').includes('정관·비견') && allText(cells[0]).includes('장생'));
  check('십신 안내 보임', h.els.pillarsNote.hidden === false && h.els.pillarsNote.textContent.includes('12운성'));
  check('일주는 검은 쥐(임자)', allText(h.els.animal).join('') === '일주는 검은 쥐 (임자)이에요.', allText(h.els.animal).join('|'));
  check('일간 오행: 글자·이름·설명', allText(h.els.day).join(' ').includes('수') && allText(h.els.day).join(' ').includes('물 · 지혜와 흐름의 기운'));
  const rows = findClass(h.els.elements, 'el-row');
  check('오행 막대 5개(빠진 오행 is-empty)', rows.length === 5 && rows[0].className.includes('is-empty') && !rows[4].className.includes('is-empty'));
  const fills = findClass(h.els.elements, 'el-fill');
  check('가장 많은 수(3개) 막대 100%·색 설정', fills[4].style.width === '100%' && fills[4].style.props['--el-color'] === '#123456', JSON.stringify(fills[4].style));
  const note = allText(h.els.elements).join(' | ');
  check('오행 요약 문구(많은/비어 있는)', note.includes('가장 많은 오행은 수(3개), 비어 있는 오행은 목·금이에요.'), note);
  check('십신: pillarsFull이 없으면 tenGods/empty 문구', (() => {
    const a = makeEnv(); a.ui.render({ ...info, pillarsFull: [], tenGods: ['정관', '비견'] });
    const chips = allText(a.els.tenGods).join('|');
    const b = makeEnv(); b.ui.render({ ...info, pillarsFull: [], tenGods: [] });
    return chips === '정관|비견' && allText(b.els.tenGods).join('|') === '뽑아낼 십신이 없어요.';
  })());
  const luckTexts = allText(h.els.luck).join(' | ');
  check('대운 칸: 지금 대운 강조·나이 범위', findClass(h.els.luck, 'luck-chip')[1].className.includes('is-current') && luckTexts.includes('을축') && luckTexts.includes('18~27세 · 지금'), luckTexts);
  const yearTexts = allText(h.els.year).map((t) => t.trim());
  check('세운·오늘 일진', yearTexts.join('|') === '올해 세운|정미년|오늘 일진|임오일', yearTexts.join('|'));
}

/* ── 3) 대운 없음·지금 대운 없음·다섯 오행 고루 ── */
{
  const h = makeEnv({ luckTerms: [] });
  h.ui.render({ ...info, pillarsFull: [], tenGods: [], calendar: '양력', dayAnimal: '', counts: { 목: 1, 화: 1, 토: 1, 금: 1, 수: 1 } });
  check('대운이 없으면 성별 안내', allText(h.els.luck).join('') === '성별을 넣으면 대운을 계산해 드려요. 대운은 10년마다 바뀌는 큰 흐름이에요.');
  check('양력이면 음력→양력 안내 숨김', h.els.solar.hidden === true && h.els.solar.textContent === '');
  check('일주가 없으면 일주 칸 숨김', h.els.animal.hidden === true);
  check('다섯 오행이 고루 있으면 그 문구', allText(h.els.elements).join('').includes('다섯 오행이 고루 들어 있어요.'));
  check('십신 빈 문구', allText(h.els.tenGods).join('') === '뽑아낼 십신이 없어요.');
}

/* ── 4) 지금 대운이 없을 때 안내(첫 대운 전 / 마지막 대운 뒤) ── */
{
  const young = makeEnv({ luckTerms: [{ korean: '갑자', age: 8, text: 'a' }], currentTerm: null, profile: { date: '2024-01-01' } });
  young.ui.render(info);
  const tYoung = allText(young.els.luck).join(' | ');
  check('첫 대운 전이면 첫 대운 나이 안내', tYoung.includes('첫 대운은 8세부터예요.'), tYoung);
  const old = makeEnv({ luckTerms: [{ korean: '갑자', age: 8, text: 'a' }, { korean: '을축', age: 18, text: 'b' }], currentTerm: null, profile: { date: '1950-01-01' } });
  old.ui.render(info);
  const tOld = allText(old.els.luck).join(' | ');
  check('마지막 대운을 넘기면 마지막 나이 안내', tOld.includes('대운은 27세까지 계산돼요.'), tOld);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
