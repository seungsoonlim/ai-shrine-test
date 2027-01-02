/* 오늘의 운세 카드 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-today-card.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createTodayCard } = require(path.join(root, 'modules/ui/today-card.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function node(tag, text) {
  const classes = new Set();
  const attrs = {};
  const style = { width: '', props: {}, setProperty(k, v) { this.props[k] = v; } };
  return {
    tag: tag || '#text', className: '', textContent: text || '', hidden: false, children: [], attrs, style,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      list: () => [...classes],
    },
    setAttribute(k, v) { attrs[k] = v; },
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
    date: node('p'), headline: node('h2'), line: node('p'), luck: node('div'),
    actions: node('div'), empty: node('p'),
  };
  const calls = { stopped: 0, actions: null };
  const good = { name: '하늘색', palette: ['#abcdef', '#123456'], examples: '하늘색 옷·소품', tags: ['차분', '시원'] };
  const bad = { name: '검정', palette: ['#000000'], examples: '검정', tags: [] };
  const better = options.better === undefined ? {
    needed: '수', todayElement: '금', relation: options.relation || 'clash',
    good, bad, avoidElement: '토', goodElement: options.goodElement || '수',
  } : options.better;
  const host = {
    elementMeta: { 금: { label: '쇠', desc: '결단의 기운', dot: '#999' }, 수: { label: '물', desc: '지혜의 기운' } },
    colorByElement: { 수: good, 토: bad },
    getDateText: () => options.dateText || '2027년 1월 2일 (토)',
    hasDate: () => options.hasDate !== false,
    getInfo: () => ({ fake: true }),
    getToday: () => (options.today === undefined ? { dayString: '임오', dayElement: { stem: '수' } } : options.today),
    todayColorInfo: () => better,
    todayPlaceInfo: () => (options.place === undefined ? { line: '북쪽 자리', tip: '편히 앉아요.' } : options.place),
    todayTimeInfo: () => (options.time === undefined ? { line: '오전이 편해요.', nums: [3, 8], word: '천천히' } : options.time),
    coordiLine: () => '하늘색 상의에 검정 바지를 맞춰 보세요.',
    renderActions: (element, word, todayDay, elementText) => { calls.actions = { element, word, todayDay, elementText }; },
    stopListen: () => { calls.stopped += 1; },
  };
  const ui = createTodayCard({ els, doc, host });
  return { ui, els, calls, better, good, bad };
}

/* ── 1) 불러오기 중: today가 없을 때 ── */
{
  const h = makeEnv({ today: null });
  h.ui.render();
  check('일진이 없으면 제목·문구를 \'보는 중\'으로', h.els.headline.textContent === '오늘의 기운을 보는 중' && h.els.line.textContent === '오늘 일진과 입기 좋은 색을 불러오고 있어요.');
  check('운세 영역·행동 버튼 숨기고 듣기 중단', h.els.luck.hidden === true && h.els.actions.hidden === true && h.calls.stopped === 1 && h.els.empty.hidden === true);
  const noDate = makeEnv({ today: null, hasDate: false });
  noDate.ui.render();
  check('생일이 없으면 문구가 다르고 빈 안내 표시', noDate.els.line.textContent === '오늘 일진을 불러오고 있어요.' && noDate.els.empty.hidden === false);
  check('날짜 글자 갱신', noDate.els.date.textContent === '2027년 1월 2일 (토)');
  const noEls = createTodayCard({ els: null, host: {} });
  noEls.render();
  check('요소가 없어도 오류 없이 넘어간다', true);
}

/* ── 2) 생일 있음 + 오늘의 색 ── */
{
  const h = makeEnv();
  h.ui.render();
  check('제목·문구(생일 있음)', h.els.headline.textContent === '임오일, 수 기운이 도는 오늘' && h.els.line.textContent === '오늘 일진의 기운(지혜의 기운)과 손님 사주를 견줘 오늘의 색을 골랐어요.');
  check('빈 안내 숨기고 운세 영역 표시', h.els.empty.hidden === true && h.els.luck.hidden === false);
  const rel = allText(h.els.luck).join(' ');
  check('관계 문구(clash)', rel.includes('손님에게 필요한 오행은 수예요.') && rel.includes('오늘 금 기운이 필요한 수 기운을 누르니, 하늘색으로 받쳐요.'), rel);
  const list = h.els.luck.children.find((c) => c.tag === 'ul');
  check('색 3개(고정색·피할 색·오늘의 색)', list.children.length === 3 && list.children[0].classList.contains('is-fixed') && list.children[1].classList.contains('is-avoid') && list.children[2].classList.contains('is-today'));
  const swatch = findClass(list.children[0], 'luck-swatch')[0];
  check('고정색 스와치 2칸·첫 칸 강조·색 설정', swatch.children.length === 2 && swatch.children[0].className.includes('is-main') && swatch.children[0].style.props['--chip-color'] === '#abcdef' && swatch.attrs['aria-hidden'] === 'true');
  const copy = allText(list.children[2]).join(' ');
  check('오늘의 색: 이름·예시·태그·안내', copy.includes('오늘의 색 하늘색') && copy.includes('하늘색 옷·소품') && copy.includes('#차분') && copy.includes('오늘은 고정색과 같은 색이에요.'), copy);
  check('다른 색 안내 문구', allText(list.children[0]).join(' ').includes('태어난 사주에서 필요한 색이에요') && allText(list.children[1]).join(' ').includes('고정색을 극하는 색이에요'));
  const note = allText(h.els.luck).join(' ');
  check('색 안내·코디·자리·시간·숫자·한마디', note.includes('이틀, 길면 나흘까지') && note.includes('하늘색 상의에 검정 바지를 맞춰 보세요.') && note.includes('북쪽 자리') && note.includes('오전이 편해요.') && note.includes('3·8 — 오늘 눈에 들어오는 숫자예요.') && note.includes('천천히'));
  check('행동 버튼에 좋은 오행·한마디·일진·기운 글자', h.calls.actions && h.calls.actions.element === '수' && h.calls.actions.word === '천천히' && h.calls.actions.todayDay === '임오' && h.calls.actions.elementText === '수(물)');
  check('고정색이 없는 경우 그 항목을 건너뛴다', (() => {
    const e = makeEnv({ better: { needed: '수', todayElement: '금', relation: 'same', good: { name: '하늘색', palette: ['#aaa'], examples: 'x', tags: [] }, bad: null } });
    e.ui.render();
    const ul = e.els.luck.children.find((c) => c.tag === 'ul');
    return ul.children.length === 2 && allText(e.els.luck).join(' ').includes('same') === false && allText(e.els.luck).join(' ').includes('오늘 일진도 금 기운이라 같은 기운이 겹쳐요.');
  })());
}

/* ── 3) 관계 문구 5가지 ── */
{
  const cases = [
    ['same', '오늘 일진도 금 기운이라 같은 기운이 겹쳐요.'],
    ['boost', '오늘 금 기운이 그 기운을 북돋아요.'],
    ['reverse', '오늘 금 기운은 필요한 수 기운이 키워 주는 기운이라'],
    ['clash', '오늘 금 기운이 필요한 수 기운을 누르니'],
    ['other', '오늘 금 기운이 필요한 수 기운에 눌리는 날이라'],
  ];
  cases.forEach(([relation, expected]) => {
    const h = makeEnv({ relation });
    h.ui.render();
    check(`관계 문구: ${relation}`, allText(h.els.luck).join(' ').includes(expected), allText(h.els.luck).join(' ').slice(0, 80));
  });
}

/* ── 4) 생일 없음: 오늘의 자리만 ── */
{
  const h = makeEnv({ hasDate: false });
  h.ui.render();
  check('생일이 없으면 제목·문구가 다르다', h.els.headline.textContent === '오늘은 임오일, 수(물) 기운이 도는 날' && h.els.line.textContent === '물처럼 지혜의 기운의 기운이 흐르는 날이에요.');
  const texts = allText(h.els.luck).join(' ');
  check('오늘의 자리·시간·숫자·한마디', texts.includes('오늘의 자리') && texts.includes('북쪽 자리') && texts.includes('오전이 편해요.') && texts.includes('3·8') && texts.includes('천천히'));
  check('행동 버튼: 오늘 오행 기준', h.calls.actions && h.calls.actions.element === '수' && h.els.empty.hidden === false);
  const noPlace = makeEnv({ hasDate: false, place: null, time: { line: '', nums: [], word: '차분히' } });
  noPlace.ui.render();
  check('자리도 없으면 운세 영역 숨기고 행동 버튼만', noPlace.els.luck.hidden === true && noPlace.calls.actions.word === '차분히');
  const order = makeEnv({ hasDate: true, relation: 'boost', goodElement: '금', time: null });
  order.ui.render();
  check('오늘의 색이 고정색과 다른 오행이면 안내 문구가 다르다', allText(order.els.luck).join(' ').includes('오늘 일진과 견줘 정한 색이에요.'));
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
