/* 오늘의 색 결정 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-today-color.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createTodayColor } = require(path.join(root, 'modules/rules/today-color.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv(options = {}) {
  const INFO = options.info === undefined
    ? { counts: { 목: 0, 화: 2, 토: 4, 금: 0, 수: 2 }, dayElement: '수' }
    : options.info;
  let calls = 0;
  const sajuLib = options.noLib ? null : {
    calculateFourPillars(input) {
      calls += 1;
      if (options.todayThrows) throw new Error('fail');
      const stem = typeof options.todayElement === 'function'
        ? options.todayElement(input, calls)
        : (options.todayElement === undefined ? '수' : options.todayElement);
      if (stem === '' && options.nullToday) return { dayElement: {} };
      return { dayElement: { stem } };
    },
  };
  const ui = createTodayColor({
    host: {
      getSajuLib: () => sajuLib,
      getTodayInput: () => ({ year: 2027, month: 1, day: 2, hour: 12, minute: 0 }),
      computeInfo: () => INFO,
    },
  });
  return { ui, getCalls: () => calls };
}

/* ── 1) 빠진 입력 ── */
check('사주도 라이브러리도 없으면 null', makeEnv({ noLib: true }).ui.todayColorInfo({ counts: { 목: 1 } }) === null && makeEnv({ info: null }).ui.todayColorInfo(null) === null);
check('오늘 일진 계산이 실패하면 null', makeEnv({ todayThrows: true }).ui.todayColorInfo({ counts: { 목: 0, 화: 1, 토: 2, 금: 3, 수: 4 } }) === null);

/* ── 2) 오행 관계 5가지 ── */
{
  // counts 가장 적은 오행: 목 0 → needed 목. todayElement에 따른 관계
  const info = { counts: { 목: 0, 화: 1, 토: 2, 금: 3, 수: 4 } };
  const cases = [
    ['목', 'same', '목'], // 오늘=필요
    ['수', 'boost', '목'], // 수→목 (상생: 수가 목을 북돋움)
    ['화', 'reverse', '화'], // 목→화 (필요가 오늘을 키움)
    ['금', 'clash', '수'], // 금→목 (오늘이 필요를 누름) → good=ELEMENT_PREV[목]=수
  ];
  cases.forEach(([todayElement, relation, goodElement]) => {
    const r = makeEnv({ info, todayElement }).ui.todayColorInfo(info);
    check(`관계 ${todayElement} → ${relation}`, r.relation === relation && r.goodElement === goodElement && r.needed === '목', JSON.stringify({ relation: r.relation, good: r.goodElement }));
  });
  const over = makeEnv({ info, todayElement: '토' }).ui.todayColorInfo(info);
  check('나머지 관계는 overcome: 오늘 오행이 좋은 색', over.relation === 'overcome' && over.goodElement === '토', JSON.stringify({ r: over.relation, g: over.goodElement }));
  const r = makeEnv({ info, todayElement: '목' }).ui.todayColorInfo(info);
  check('색 개체·피할 색(필요를 극하는 오행): 목←금', r.good.name === COLOR_NAME('목') && r.bad.name === '흰색' && r.avoidElement === '금', JSON.stringify({ good: r.good.name, bad: r.bad && r.bad.name }));
  function COLOR_NAME(el) { return { 목: '청록색', 화: '붉은색', 토: '누런색', 금: '흰색', 수: '검푸른색' }[el]; }
  const tie = makeEnv({ info: { counts: { 목: 1, 화: 1, 토: 1, 금: 1, 수: 1 } }, todayElement: '수' }).ui.todayColorInfo({ counts: { 목: 1, 화: 1, 토: 1, 금: 1, 수: 1 } });
  check('오행 개수가 같으면 수→목→화→토→금 순서에서 고른다', tie.needed === '수', tie.needed);
}

/* ── 3) 프롬프트 문장(colorNote) ── */
{
  const r = makeEnv({ todayElement: '목' }).ui.colorNote();
  check('색 문장: 고정색·피할 색·오늘의 색·관계', r.includes('[오늘의 색] 손님에게 필요한 오행은 목(부족). 고정색: 청록색(청색·연두·초록).') && r.includes('피할 색(고정): 흰색(흰색·은색·금색).') && r.includes('오늘의 색: 청록색(') && r.includes('오늘 일진도 목 기운이라 같은 기운이 겹친다.'), r.slice(0, 200));
  check('자리·시간·숫자·한마디 줄', r.includes('[오늘의 자리]') && r.includes('[오늘의 시간]') && r.includes('[오늘의 숫자]') && r.includes('[오늘의 한마디]'));
  check('가볍게 쓰라는 안내', r.endsWith('색은 옷차림·행운·하루를 여는 말에서만 한 줄로 가볍게 쓴다. 자리·시간·숫자·한마디는 그 주제가 나올 때만 한 줄로. 매 답변에 붙이지 않는다.'));
  const boost = makeEnv({ todayElement: '수' }).ui.colorNote();
  check('북돋움 문장', boost.includes('오늘 일진(수)이 그 기운을 북돋우니 특히 좋다.'));
  const reverse = makeEnv({ todayElement: '화' }).ui.colorNote();
  check('역방향 문장', reverse.includes('오늘 일진(화)은 손님이 필요한 기운이 키워 주는 기운이라 오늘은 붉은색이 좋다.'));
  const clash = makeEnv({ todayElement: '금' }).ui.colorNote();
  check('누름 문장', clash.includes('오늘 일진(금)이 그 기운을 누르니, 검푸른색으로 받친다.'));
  const over = makeEnv({ todayElement: '토' }).ui.colorNote();
  check('눌림 문장', over.includes('오늘 일진(토)이 필요한 기운에 눌리는 날이라 누런색으로 오늘 기운을 도와준다.'));
  const noInfo = makeEnv({ info: null, todayElement: '수' }).ui.colorNote();
  check('사주가 없으면 자리·시간만 적는다', noInfo.startsWith('\n\n[오늘의 자리]') && !noInfo.includes('[오늘의 색]') && noInfo.includes('자리·방향·시간·숫자·한마디는 그 주제가 나올 때만 한 줄로 가볍게 쓴다.'));
  const none = makeEnv({ info: null, todayElement: '' }).ui.colorNote();
  check('자리도 시간도 없으면 빈 문자열', none === '', JSON.stringify(none));
  const noLib = makeEnv({ noLib: true, todayElement: '수' }).ui.colorNote();
  check('라이브러리가 없으면 자리·시간도 없어 빈 문자열', noLib === '', JSON.stringify(noLib));
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
