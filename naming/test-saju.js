/* 사주 계산 규칙 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-saju.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { twelveStage, computeSaju } = require(path.join(root, 'modules/rules/saju.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeResult(overrides = {}) {
  const base = {
    year: { heavenlyStem: '정', earthlyBranch: '미' },
    month: { heavenlyStem: '병', earthlyBranch: '오' },
    day: { heavenlyStem: '임', earthlyBranch: '자' },
    hour: { heavenlyStem: '경', earthlyBranch: '술' },
    yearElement: { stem: '토', branch: '토' },
    monthElement: { stem: '화', branch: '화' },
    dayElement: { stem: '수', branch: '수' },
    hourElement: { stem: '금', branch: '토' },
    tenGods: {
      year: { stem: '정관', branch: '비견' },
      month: { stem: '편재', branch: '겁재' },
      day: { stem: '일간', branch: '상관' },
      hour: { stem: '정인', branch: '정재' },
    },
    luckPillars: { pillars: [{ korean: '갑자', age: 8 }, { korean: '을축', age: 18 }] },
    yearString: '병오',
    dayString: '임오',
    toString() { return '정미연주, 병오월주, 임자일주, 경술시주'; },
  };
  return Object.assign(base, overrides);
}

function makeEnv(options = {}) {
  const calls = { sun: [], today: 0 };
  const sajuLib = {
    calculateFourPillars(input) {
      if (input && input.hour === 12 && input.minute === 0 && input.year === 2027) {
        calls.today += 1;
        if (options.todayThrows) throw new Error('오늘 실패');
        return { yearString: '병오', dayString: '임오' };
      }
      calls.sun.push(input);
      if (options.sunThrows) throw new Error('계산 실패');
      return makeResult(options.result);
    },
  };
  class FakeLunar {
    setLunarDate(y, m, d, leap) {
      calls.lunar = [y, m, d, leap];
      return !(options.lunarFail);
    }
    getSolarCalendar() { return { year: 1991, month: 2, day: 3 }; }
  }
  const lunarCalendar = options.noLunar ? null : FakeLunar;
  const today = options.noToday ? undefined : () => ({ year: 2027, month: 1, day: 2, hour: 12, minute: 0 });
  return { sajuLib, lunarCalendar, today, calls };
}

/* ── 1) 12운성 ── */
check('양간 갑: 해는 장생, 자는 목욕, 축은 관대', twelveStage('갑', '해') === '장생' && twelveStage('갑', '자') === '목욕' && twelveStage('갑', '축') === '관대');
check('음간 을: 오는 장생, 사는 목욕(역행)', twelveStage('을', '오') === '장생' && twelveStage('을', '사') === '목욕');
check('모르는 천간·지지는 빈 값', twelveStage('?', '자') === '' && twelveStage('갑', '?') === '');

/* ── 2) 빠진 입력 ── */
{
  check('프로필·날짜·라이브러리가 없으면 null', computeSaju({ profile: null, sajuLib: {} }) === null && computeSaju({ profile: {}, sajuLib: {} }) === null && computeSaju({ profile: { date: '1990-01-01' }, sajuLib: null }) === null);
  check('날짜가 이상하면 null', computeSaju({ profile: { date: 'x-y-z' }, sajuLib: {} }) === null);
}

/* ── 3) 양력·시간 모름 ── */
{
  const env = makeEnv({ todayThrows: true });
  const profile = { date: '1970-05-06', calendar: '양력', leap: true, time: '', gender: '' };
  const info = computeSaju({ profile, sajuLib: env.sajuLib, lunarCalendar: env.lunarCalendar, today: env.today });
  const sent = env.calls.sun[0];
  check('양력·시간 모름: 정오(12:00)로 계산 요청·isLunar=false·gender 생략', sent.year === 1970 && sent.month === 5 && sent.day === 6 && sent.hour === 12 && sent.minute === 0 && sent.isLunar === false && sent.gender === undefined, JSON.stringify(sent));
  check('시주를 빼고 "시주는 모름"을 붙인다', info.pillars === '정미연주, 병오월주, 임자일주, 시주는 모름', info.pillars);
  check('오행 개수: 시주를 뺀 3주에서 센다', JSON.stringify(info.counts) === JSON.stringify({ 목: 0, 화: 2, 토: 2, 금: 0, 수: 2 }), JSON.stringify(info.counts));
  check('십신: 일간을 빼고 중복 없이', JSON.stringify(info.tenGods) === JSON.stringify(['정관', '비견', '편재', '겁재', '상관']), JSON.stringify(info.tenGods));
  check('대운 문구', info.luckText === '대운: 갑자(8세) → 을축(18세)', info.luckText);
  check('4주 상세 3칸(시주 없음)·12운성 붙음', info.pillarsFull.length === 3 && info.pillarsFull[0].key === 'year' && info.pillarsFull[0].label === '연주' && info.pillarsFull[0].stemGod === '정관' && info.pillarsFull[0].branchGod === '비견' && info.pillarsFull[0].stage === twelveStage('임', '미') && info.pillarsFull[2].stage === '제왕', JSON.stringify(info.pillarsFull));
  check('일주: 임자 → 검은 쥐', info.dayStem === '임' && info.dayBranch === '자' && info.dayAnimal === '검은 쥐' && info.dayElement === '수', info.dayAnimal);
  check('시간 글자·플래그', info.timeText === '태어난 시각은 모름' && info.hasTime === false && info.solarText === '' && info.calendar === '양력' && info.leap === false);
  check('오늘 계산이 없으면 세운·일진 빈 값이어도 결과는 돌아온다', info.yearLuck === '' && info.todayDay === '');
}

/* ── 4) 양력·시간 있음 + 성별 + 오늘 ── */
{
  const env = makeEnv();
  const profile = { date: '1990-12-31', calendar: '양력', time: '09:05', gender: 'female' };
  const info = computeSaju({ profile, sajuLib: env.sajuLib, lunarCalendar: env.lunarCalendar, today: () => ({ year: 2027, month: 1, day: 2, hour: 12, minute: 0 }) });
  const sent = env.calls.sun[0];
  check('시간·성별을 그대로 넘긴다', sent.hour === 9 && sent.minute === 5 && sent.gender === 'female');
  check('4주 상세 4칸(시주 포함)', info.pillarsFull.length === 4 && info.pillarsFull[3].key === 'hour' && info.pillarsFull[3].label === '시주');
  check('오행 개수: 4주 8글자', Object.values(info.counts).reduce((a, b) => a + b, 0) === 8, JSON.stringify(info.counts));
  check('시간 텍스트·hasTime', info.timeText === '태어난 시각은 09:05' && info.hasTime === true);
  check('오늘 세운·일진', info.yearLuck === '병오' && info.todayDay === '임오' && env.calls.today === 1);
  check('오늘 계산이 실패해도 사주는 돌아온다', (() => {
    const e = makeEnv({ todayThrows: true });
    const r = computeSaju({ profile, sajuLib: e.sajuLib, lunarCalendar: e.lunarCalendar, today: { year: 2027, month: 1, day: 2, hour: 12, minute: 0 } });
    return r !== null && r.yearLuck === '' && r.todayDay === '';
  })());
}

/* ── 5) 음력 변환·윤달 ── */
{
  const env = makeEnv();
  const info = computeSaju({ profile: { date: '1990-05-06', calendar: '음력', leap: true }, sajuLib: env.sajuLib, lunarCalendar: env.lunarCalendar, today: undefined });
  check('음력은 윤달 여부까지 넘겨 양력으로 바꾼다', JSON.stringify(env.calls.lunar) === JSON.stringify([1990, 5, 6, true]));
  check('변환한 양력 날짜로 계산·isLunar=false·solarText', env.calls.sun[0].year === 1991 && env.calls.sun[0].month === 2 && env.calls.sun[0].day === 3 && env.calls.sun[0].isLunar === false && info.solarText === '양력 1991년 2월 3일' && info.calendar === '음력' && info.leap === true);
  check('변환 실패면 null', computeSaju({ profile: { date: '1990-05-06', calendar: '음력' }, sajuLib: env.sajuLib, lunarCalendar: makeEnv({ lunarFail: true }).lunarCalendar }) === null);
  const noLunar = makeEnv({ noLunar: true });
  check('음력 변환기가 없고 윤달이면 null', computeSaju({ profile: { date: '1990-05-06', calendar: '음력', leap: true }, sajuLib: noLunar.sajuLib, lunarCalendar: null }) === null);
  const plain = computeSaju({ profile: { date: '1990-05-06', calendar: '음력' }, sajuLib: noLunar.sajuLib, lunarCalendar: null });
  check('변환기가 없어도 평달이면 isLunar=true로 계산', plain !== null && noLunar.calls.sun[0].isLunar === true);
}

/* ── 6) 라이브러리 오류·경계 ── */
{
  const env = makeEnv({ sunThrows: true });
  check('만세력 계산이 실패하면 null', computeSaju({ profile: { date: '1990-01-01' }, sajuLib: env.sajuLib, lunarCalendar: env.lunarCalendar }) === null);
  const many = makeEnv({ result: { luckPillars: { pillars: Array.from({ length: 14 }, (_, i) => ({ korean: `운${i}`, age: 8 + i * 10 })) } } });
  const info = computeSaju({ profile: { date: '1990-01-01' }, sajuLib: many.sajuLib, lunarCalendar: many.lunarCalendar });
  check('대운은 12개까지만 담는다', info.luckText.split('→').length === 12 && !info.luckText.includes('운12'));
  const noLuck = makeEnv({ result: { luckPillars: null } });
  const info2 = computeSaju({ profile: { date: '1990-01-01' }, sajuLib: noLuck.sajuLib, lunarCalendar: noLuck.lunarCalendar });
  check('대운이 없으면 빈 문구', info2.luckText === '');
  const noAnimal = makeEnv({ result: { day: { heavenlyStem: '임', earthlyBranch: '없음' } } });
  const info3 = computeSaju({ profile: { date: '1990-01-01' }, sajuLib: noAnimal.sajuLib, lunarCalendar: noAnimal.lunarCalendar });
  check('모르는 지지는 일주 동물 빈 값', info3.dayAnimal === '');
}

/* ── 7) 명식 나누기·대운 칸·생년월일 확인 도우미 ── */
{
  const saju = require(path.join(root, 'modules/rules/saju.js'));
  const slots = saju.parsePillars({ pillars: '정미연주, 병오월주, 임자일주, 시주는 모름' });
  check('명식 문자열을 네 칸으로 나눈다', slots.length === 4 && slots[0].text === '정미' && slots[2].text === '임자' && slots[3].text === '모름' && slots[3].missing === true && slots[0].missing === false, JSON.stringify(slots));
  check('명식이 없으면 모두 모름', saju.parsePillars({}).every((s) => s.text === '모름' && s.missing));
  const terms = saju.parseLuckTerms('대운: 갑자(8세) → 을축(18세) → 병인(28세)');
  check('대운 문구에서 대운 칸을 뽑는다', terms.length === 3 && terms[0].korean === '갑자' && terms[0].age === 8 && terms[1].text === '을축(18세)', JSON.stringify(terms));
  check('대운이 없으면 빈 목록', saju.parseLuckTerms('').length === 0 && saju.parseLuckTerms(null).length === 0);
  check('지금 나이에 든 대운 칸', saju.currentLuckTerm(terms, { date: '1990-01-01' }, 2020).korean === '병인' && saju.currentLuckTerm(terms, { date: '1990-01-01' }, 2010).korean === '을축');
  check('마지막 대운을 넘는 나이는 null', saju.currentLuckTerm(terms, { date: '1990-01-01' }, 2027) === null);
  check('첫 대운 전·마지막 대운 뒤는 null', saju.currentLuckTerm(terms, { date: '2024-01-01' }, 2027) === null && saju.currentLuckTerm(terms, { date: '1930-01-01' }, 2027) === null && saju.currentLuckTerm([], { date: '1990-01-01' }, 2027) === null);
  check('생년월일 있음/없음', saju.hasBirthDate({ date: '1990-05-06' }) === true && saju.hasBirthDate({ date: 'x-y-z' }) === false && saju.hasBirthDate(null) === false);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
