/* 사주·신년·토정 참고자료 규칙 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-saju-notes.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const {
  SAJU_QUESTION_RE, TOPIC_RULES, NEWYEAR_QUESTION_RE, TOJEONG_QUESTION_RE, createSajuNotes,
} = require(path.join(root, 'modules/rules/saju-notes.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

const INFO = {
  pillars: '정미연주, 병오월주, 임자일주, 시주는 모름',
  dayElement: '수',
  counts: { 목: 0, 화: 2, 토: 4, 금: 0, 수: 2 },
  tenGods: ['정관', '비견'],
  luckText: '대운: 갑자(8세) → 을축(18세)',
  yearLuck: '병오',
  todayDay: '임오',
  solarText: '',
  dayStem: '임',
  pillarsFull: [
    { key: 'year', branch: '미' },
    { key: 'day', branch: '자' },
  ],
};

const NEWYEAR_DATA = {
  hanja: '丁未', nickname: '붉은 양', startNote: '시작 메모', start: '2027-02-04',
  summary: { title: '해의 제목', lines: ['첫 줄', '둘째 줄'] },
  byStem: { 임: { stemGod: '정재', branchGod: '정관', keyword: '기회', total: '총평', work: '일운', money: '재운', love: '애운', health: '건운', tip: '팁' } },
  byBranch: { 자: { name: '방합', line: '관계 한 줄' } },
  months: [
    { start: '2026-12-07', end: '2027-01-05', name: '자월', ganji: '경자', line: '자월 줄' },
    { start: '2027-01-05', end: '2027-02-04', name: '축월', ganji: '신축', line: '축월 줄' },
  ],
};

const chart = {
  code: '12', sang: 1, jung: 2, ha: 3,
  birthLunar: { year: 1990, month: 5, day: 6 },
  koreanAge: 38,
  taese: { ko: '토세', value: 'x' }, wolgeon: { ko: '축월', value: 'y' },
  monthDays: 30, iljin: { ko: '임오', value: 'z' },
  leapNormalized: false, dayClamped: false,
};
const TOJEONG_DATA = { 12: { chongun: '총운원문', months: { 5: '이달원문' } } };
const TOJEONG_EASY = { 12: { summary: '한줄', easy: ['쉬운1', '쉬운2'], months: { 5: '쉬운이달' } } };
const TOJEONG_META = { year: 2027, ganji: '정미', lunarNewYear: '2027-02-07' };

function makeNotes(options = {}) {
  const stats = { compute: 0, lunarCalls: 0, calcCalls: 0 };
  class FakeLunar {
    setSolarDate() { stats.lunarCalls += 1; return true; }
    getLunarCalendar() { return options.lunarToday || { year: 2027, month: 5 }; }
  }
  const notes = createSajuNotes({
    host: {
      readProfile: () => options.profile || {},
      computeInfo: () => { stats.compute += 1; return options.info === undefined ? INFO : options.info; },
      getSajuCards: () => options.cards || [],
      getNewYearData: () => options.newyear === undefined ? NEWYEAR_DATA : options.newyear,
      getTojeongData: () => options.tojeong === undefined ? TOJEONG_DATA : options.tojeong,
      getTojeongCalc: () => (options.calc === undefined
        ? { compute: (lunar, birth, year) => { stats.calcCalls += 1; return chart; } }
        : options.calc),
      getTojeongMeta: () => options.meta || TOJEONG_META,
      getTojeongEasy: () => options.easy === undefined ? TOJEONG_EASY : options.easy,
      getLunarCalendar: () => (options.noLunar ? null : FakeLunar),
      now: () => options.now || new Date(2027, 0, 10),
    },
  });
  return { notes, stats };
}

/* ── 0) 질문 규칙 상수 ── */
check('SAJU_QUESTION_RE: 사주·운세·색깔 질문', SAJU_QUESTION_RE.test('오늘 운세 어때요') && SAJU_QUESTION_RE.test('어울리는 색') && !SAJU_QUESTION_RE.test('안녕하세요'));
check('NEWYEAR_QUESTION_RE·TOJEONG_QUESTION_RE', NEWYEAR_QUESTION_RE.test('2027 신년운세') && NEWYEAR_QUESTION_RE.test('내년') && TOJEONG_QUESTION_RE.test('토정비결 봐줘') && TOJEONG_QUESTION_RE.test('작괘') && !TOJEONG_QUESTION_RE.test('사주'));
check('주제 규칙 7개(연애·돈·일·건강·가족·공부·마음)', TOPIC_RULES.length === 7 && TOPIC_RULES.map((r) => r[0]).join() === '연애,돈,일,건강,가족,공부,마음');

/* ── 1) 손님 정보 ── */
{
  const empty = makeNotes({ profile: {} });
  check('프로필이 비면 빈 문자열', empty.notes.guestProfileNote() === '' && empty.stats.compute === 0);
  const named = makeNotes({ profile: { name: '승순' } });
  const text = named.notes.guestProfileNote();
  check('이름만 있으면 이름 호칭·생년월일 모름 안내', text.startsWith('\n\n[손님 정보] ') && text.includes('불러 드릴 이름: 승순님. 손님을 부를 때는 "승순님"이라고 부른다. ') && text.includes('사주(생년월일)는 아직 모른다.'), text);
  const already = makeNotes({ profile: { name: '승순님' } });
  check('이름이 이미 "님"으로 끝나면 그대로', already.notes.guestProfileNote().includes('불러 드릴 이름: 승순님.'));
  const full = makeNotes({ profile: { name: '승순', date: '1970-05-06', calendar: '음력', leap: true, time: '09:05' } });
  const fullText = full.notes.guestProfileNote();
  check('생년월일·음력 윤달·시각을 적는다', fullText.includes('1970년 5월 6일(음력 윤달) 태생. 태어난 시각은 09:05.'), fullText.slice(0, 120));
  check('사주 정보: 4주·일간 오행·오행 개수·없는 오행·십신·대운·세운', fullText.includes('사주: 정미연주, 병오월주, 임자일주, 시주는 모름. 일간 오행은 수.') && fullText.includes('오행 개수: 토 4·화 2·수 2.') && fullText.includes('없는 오행: 목·금.') && fullText.includes('십신: 정관·비견.') && fullText.includes('대운: 갑자(8세) → 을축(18세).') && fullText.includes('올해 세운: 병오, 오늘 일진: 임오.'), fullText);
  check('사주 정보 사용 안내 문구 포함', fullText.includes('사주 정보는 통화 처음에 한 번만 짚어준다.') && fullText.includes('만세력 계산은 앱이 끝냈으니 다시 계산하지 않는다.'));
  const solar = makeNotes({ profile: { date: '1990-05-06', calendar: '음력' }, info: { ...INFO, solarText: '양력 1991년 2월 3일' } });
  check('음력 환산이 있으면 괄호로 붙인다', solar.notes.guestProfileNote().includes('(양력 1991년 2월 3일 환산)'));
  const noInfo = makeNotes({ profile: { date: '1990-05-06' }, info: null });
  check('사주 계산이 안 되면 날짜·시각만 적는다', noInfo.notes.guestProfileNote().includes('1990년 5월 6일(양력) 태생. 태어난 시각은 모름.') && !noInfo.notes.guestProfileNote().includes('사주: '));
  const badDate = makeNotes({ profile: { date: 'x-y-z' } });
  check('날짜가 이상하면 빈 문자열', badDate.notes.guestProfileNote() === '');
}

/* ── 2) 사주 해석 카드 고르기 ── */
{
  const none = makeNotes({ cards: [] });
  check('카드가 없으면 빈 문자열', none.notes.sajuReferenceNote('연애운') === '');
  const noInfo = makeNotes({ cards: [{ title: 'a', text: 'b', tags: ['일간:수'] }], info: null });
  check('사주가 없으면 빈 문자열', noInfo.notes.sajuReferenceNote('연애운') === '');
  const cards = [
    { title: '연애 카드', text: '연애 내용', tags: ['주제:연애'] },
    { title: '일간 카드', text: '일간 내용', tags: ['일간:수'] },
    { title: '오행 카드', text: '오행 내용', tags: ['오행:토'] },
    { title: '빈오행 카드', text: '빈 내용', tags: ['빈오행:목'] },
    { title: '무관 카드', text: '무관', tags: ['주제:공부'] },
    { title: '십신 카드', text: '십신 내용', tags: ['십신:정관'] },
  ];
  const h = makeNotes({ cards });
  const reply = h.notes.sajuReferenceNote('연애운이 궁금해요');
  check('질문 주제·일간·오행·빈오행·십신 태그로 카드를 고른다', reply.includes('- 연애 카드: 연애 내용') && reply.includes('- 일간 카드: 일간 내용') && reply.includes('- 오행 카드: 오행 내용') && reply.includes('- 빈오행 카드: 빈 내용') && !reply.includes('무관 카드'), reply);
  check('가장 세게 끌리는 카드(주제·일간)가 앞에 온다', reply.indexOf('연애 카드') < reply.indexOf('오행 카드'), reply);
  check('4개까지만 고른다', reply.split('\n').filter((l) => l.startsWith('- ')).length <= 4);
  check('참고 자료 머리말·안내 문구', reply.startsWith('\n\n[참고 자료]\n') && reply.includes('그대로 읽지 말고 선녀보살 말투로 1~2개만 골라 풀어라. 자료에 없는 사실은 지어내지 마라.'));
  check('주제가 맞는 카드가 없으면 빈 문자열', makeNotes({ cards: [{ title: '무관', text: 'x', tags: ['주제:공부'] }] }).notes.sajuReferenceNote('연애운') === '');
}

/* ── 3) 2027 신년운세 ── */
{
  check('자료가 없으면 빈 문자열', makeNotes({ newyear: null }).notes.newyearReferenceNote('신년운세') === '');
  check('신년 질문이 아니면 빈 문자열', makeNotes().notes.newyearReferenceNote('오늘 날씨') === '');
  const h = makeNotes({ now: new Date(2027, 0, 10) });
  const reply = h.notes.newyearReferenceNote('2027 신년운세 궁금해요');
  check('머리말·해의 결·일간별 신년운세', reply.startsWith('\n\n[참고 자료 · 2027 정미년 신년운세]\n') && reply.includes('- 2027 정미년(丁未) "붉은 양": 시작 메모') && reply.includes('- 해의 결: 해의 제목 — 첫 줄 둘째 줄') && reply.includes('- 손님 일간 임(수)의 2027 정미년: 천간 정재·지지 정관, "기회". 총평'), reply.slice(0, 200));
  check('일·직장·재물·연애·건강·한마디 줄', reply.includes('  · 일·직장: 일운') && reply.includes('  · 재물: 재운') && reply.includes('  · 연애: 애운') && reply.includes('  · 건강: 건운') && reply.includes('  · 한마디: 팁'));
  check('원국 지지와 미(양)의 관계', reply.includes('일지 자(방합): 관계 한 줄') && reply.includes('연지 미(') === false);
  check('지금 시기의 절기월(1월 10일 → 축월)', reply.includes('지금 시기의 절기월: 축월(신축) 2027-01-05~2027-02-04 — 축월 줄'));
  check('입춘 전이면 시기 안내를 붙인다', reply.includes('2027년 2월 4일 입춘부터 시작한다고 함께 안내하라.'));
  const after = makeNotes({ now: new Date(2027, 2, 1) });
  check('입춘 뒤에는 시기 안내가 없다', !after.notes.newyearReferenceNote('신년운세').includes('입춘부터 시작한다고'));
  const noInfo = makeNotes({ info: null });
  check('사주를 모르면 생년월일을 먼저 여쭤라 안내', noInfo.notes.newyearReferenceNote('신년운세').includes('손님 사주(생년월일)를 아직 몰라서 일간별 신년운세는 붙이지 못했다. 생년월일을 먼저 여쭤라.'));
  check('아는 일간이 없으면 일간 줄을 생략', (() => { const e = makeNotes({ info: { ...INFO, dayStem: '계' } }); const r = e.notes.newyearReferenceNote('신년운세'); return !r.includes('손님 일간 계') && r.includes('일지 자(방합)'); })());
  check('단정하지 말라는 안내 포함', reply.includes('"~한 해로 읽어요"처럼 단정하지 말고 부드럽게 말하라.'));
}

/* ── 4) 토정비결 ── */
{
  check('토정 질문이 아니면 빈 문자열', makeNotes().notes.tojeongReferenceNote('사주 봐줘') === '');
  check('자료가 없으면 안내 문구', makeNotes({ tojeong: null }).notes.tojeongReferenceNote('토정비결').includes('지금은 토정비결 자료를 불러오지 못했다. 괘나 괘사를 지어내지 말고'));
  check('생년월일이 없으면 먼저 여쭤라 안내', makeNotes({ profile: {} }).notes.tojeongReferenceNote('토정비결').includes('손님 생년월일을 아직 몰라 괘를 뽑지 못했다.') && makeNotes({ profile: {} }).notes.tojeongReferenceNote('토정비결').includes('음력 생년월일만 있으면 되니'));
  check('음력 변환기가 없으면 안내', makeNotes({ profile: { date: '1990-05-06' }, noLunar: true }).notes.tojeongReferenceNote('토정비결').includes('음력 변환 자료가 아직 준비되지 않아 괘를 뽑지 못했다.'));
  check('괘 계산이 실패하면 안내', makeNotes({ profile: { date: '1990-05-06' }, calc: { compute: () => { throw new Error('boom'); } } }).notes.tojeongReferenceNote('토정비결').includes('지금은 토정비결 자료를 불러오지 못했다.'));
  check('괘 번호가 자료에 없으면 안내', makeNotes({ profile: { date: '1990-05-06' }, tojeong: {} }).notes.tojeongReferenceNote('토정비결').includes('지금은 토정비결 자료를 불러오지 못했다.'));
  const h = makeNotes({ profile: { date: '1990-05-06', calendar: '양력' }, now: new Date(2027, 5, 10) });
  const reply = h.notes.tojeongReferenceNote('토정비결 봐주세요');
  check('괘 머리·근거를 적는다', reply.startsWith('\n\n[참고 자료 · 2027 정미년 토정비결]\n') && reply.includes('- 2027 정미년 토정비결 12괘 (상괘 1·중괘 2·하괘 3)') && reply.includes('- 근거: 음력 1990년 5월 6일생, 2027년 세는나이 38세 · 태세 토세(x) · 월건 축월(y) · 그 달 30일 · 일진 임오(z)'), reply.slice(0, 260));
  check('쉬운 요약·풀어 보기·총운 원문', reply.includes('- 쉽게 한 줄 요약: 한줄') && reply.includes('- 쉽게 풀어 보면: 쉬운1 쉬운2') && reply.includes('- 2027년 총운(전통 괘사 원문): 총운원문'));
  check('이번 달 운(쉬운 풀이+원문)', reply.includes('- 이번 달(음력 5월) 운: 쉬운이달 (원문: 이달원문)'));
  check('기준일 안내·괘사 안내 문구', reply.includes('그해 설날(2027-02-07) 기준이고') && reply.includes('쉬운 요약을 바탕으로 선녀보살 말투로 1~2가지 핵심만 골라 풀어라.'));
  const noEasy = makeNotes({ profile: { date: '1990-05-06' }, easy: null, now: new Date(2027, 5, 10) });
  const reply2 = noEasy.notes.tojeongReferenceNote('토정비결');
  check('쉬운 풀이가 없으면 원문만으로 적는다', !reply2.includes('쉽게 한 줄') && reply2.includes('이번 달(음력 5월) 운: 이달원문') && !reply2.includes('(원문:'));
  const clamp = makeNotes({
    profile: { date: '1990-05-06' }, now: new Date(2027, 5, 10),
    calc: { compute: () => ({ ...chart, leapNormalized: true, dayClamped: true }) },
  });
  check('윤달·말일 보정 표시', clamp.notes.tojeongReferenceNote('토정비결').includes('윤달 생일은 평달 기준 · 그 달이 29일까지라 말일 기준'));
  const otherMonth = makeNotes({ profile: { date: '1990-05-06' }, now: new Date(2027, 5, 10), lunarToday: { year: 2026, month: 5 } });
  check('올해 음력 달이 아니면 이번 달 운을 붙이지 않는다', !otherMonth.notes.tojeongReferenceNote('토정비결').includes('이번 달(음력'));
  check('host가 없어도 오류 없이 넘어간다', (() => { const n = createSajuNotes({}); const r = [n.guestProfileNote(), n.sajuReferenceNote('x'), n.newyearReferenceNote('신년'), n.tojeongReferenceNote('토정')].join(''); return typeof r === 'string'; })());
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
