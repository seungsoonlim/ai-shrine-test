/* 프로필 입력 칸 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-profile-form.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createProfileForm } = require(path.join(root, 'modules/ui/profile-form.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function select() {
  return {
    options: [{ value: '' }], _html: '', value: '', disabled: false,
    get innerHTML() { return this._html; },
    set innerHTML(html) {
      this._html = html;
      this.options = [...html.matchAll(/<option value="([^"]*)"/g)].map((m) => ({ value: m[1] }));
    },
  };
}

function makeEnv(options = {}) {
  const els = {
    yearSelect: select(), monthSelect: select(), daySelect: select(),
    hourSelect: select(), minuteSelect: select(), calendarSelect: select(),
    leapField: { hidden: true }, leapSelect: select(),
    timeUnknown: { checked: false },
    nameInput: { value: '' }, genderSelect: select(),
  };
  els.calendarSelect.value = '양력';
  els.leapSelect.value = 'false';
  const stats = { saved: [], changed: 0 };
  let stored = options.profile || {};
  const host = {
    getProfile: () => stored,
    setProfile: (p) => { stats.saved.push(p); stored = p; },
    hasLeapMonth: (y, m) => Boolean(options.leapMonths && options.leapMonths.includes(`${y}-${m}`)),
    lunarMonthDayCount: (y, m, leap) => (options.lunarDayCount !== undefined ? options.lunarDayCount : 30),
    getNowYear: () => 2027,
    onChanged: () => { stats.changed += 1; },
  };
  const ui = createProfileForm({ els, host });
  return { ui, els, stats };
}

/* ── 1) 목록 채우기 ── */
{
  const h = makeEnv();
  h.ui.populate();
  check('년 목록: 2027~1940 + 빈 값', h.els.yearSelect.options.length === 89 && h.els.yearSelect.options[1].value === '2027' && h.els.yearSelect.options[88].value === '1940');
  check('월 목록 12개 + 빈 값', h.els.monthSelect.options.length === 13);
  check('시 24칸(00시~23시)·분 60칸(00분~59분)', h.els.hourSelect.options.length === 25 && h.els.hourSelect.options[1].value === '0' && h.els.minuteSelect.options.length === 61);
  check('이미 채운 목록은 다시 채우지 않는다', (() => { const before = h.els.yearSelect.innerHTML; h.ui.populate(); return h.els.yearSelect.innerHTML === before; })());
  check('양력이면 일수 31(월 선택 시)', (() => { const e = makeEnv(); e.ui.populate(); e.els.monthSelect.value = '2'; e.ui.syncBirthDays(); return e.els.daySelect.options.length === 32; })());
  check('윤년 2월은 29일', (() => { const e = makeEnv(); e.ui.populate(); e.els.yearSelect.value = '2024'; e.els.monthSelect.value = '2'; e.ui.syncBirthDays(); return e.els.daySelect.options.length === 30; })());
}

/* ── 2) 윤달 칸 ── */
{
  const h = makeEnv({ leapMonths: ['2023-2'] });
  h.ui.populate();
  h.els.calendarSelect.value = '음력';
  h.els.yearSelect.value = '2023';
  h.els.monthSelect.value = '2';
  h.ui.syncLeapField();
  check('음력+윤달 있는 달이면 윤달 칸을 보여 준다', h.els.leapField.hidden === false);
  h.els.leapSelect.value = 'true';
  h.els.monthSelect.value = '3';
  h.ui.syncLeapField();
  check('윤달 없는 달이면 숨기고 평달로', h.els.leapField.hidden === true && h.els.leapSelect.value === 'false');
  const solar = makeEnv({ leapMonths: ['2023-2'] });
  solar.ui.populate();
  solar.els.yearSelect.value = '2023';
  solar.els.monthSelect.value = '2';
  solar.ui.syncLeapField();
  check('양력이면 윤달 칸을 숨긴다', solar.els.leapField.hidden === true);
  check('음력 일수는 달력 도우미 값을 따르고 빈 달은 30일', (() => {
    const e = makeEnv({ lunarDayCount: 29 });
    e.ui.populate();
    e.els.calendarSelect.value = '음력';
    e.els.monthSelect.value = '5';
    e.ui.syncBirthDays();
    const withMonth = e.els.daySelect.options.length;
    e.els.monthSelect.value = '';
    e.ui.syncBirthDays();
    return withMonth === 30 && e.els.daySelect.options.length === 31;
  })());
}

/* ── 3) 시간 모름 ── */
{
  const h = makeEnv();
  h.ui.populate();
  h.els.hourSelect.value = '9';
  h.els.minuteSelect.value = '30';
  h.els.timeUnknown.checked = true;
  h.ui.syncTimeUnknown();
  check('시간 모름이면 시·분 비우고 잠근다', h.els.hourSelect.value === '' && h.els.minuteSelect.value === '' && h.els.hourSelect.disabled === true);
  h.els.timeUnknown.checked = false;
  h.ui.syncTimeUnknown();
  check('풀면 다시 고를 수 있다', h.els.hourSelect.disabled === false);
}

/* ── 4) 저장 ── */
{
  const h = makeEnv();
  h.ui.populate();
  h.els.yearSelect.value = '1990';
  h.els.monthSelect.value = '5';
  h.els.calendarSelect.value = '음력';
  h.ui.syncBirthDays();
  h.els.daySelect.value = '6';
  h.els.leapSelect.value = 'true';
  h.els.hourSelect.value = '9';
  h.els.minuteSelect.value = '5';
  h.els.genderSelect.value = 'female';
  h.els.nameInput.value = '  승순님  ';
  h.ui.save();
  const p = h.stats.saved[0];
  check('저장한 프로필: 이름 6자·날짜·음력·윤달·시간·성별', p.name === '승순님' && p.date === '1990-05-06' && p.calendar === '음력' && p.leap === true && p.time === '09:05' && p.timeUnknown === false && p.gender === 'female', JSON.stringify(p));
  check('저장 후 콜백 호출', h.stats.changed === 1);
  h.els.calendarSelect.value = '양력';
  h.els.leapSelect.value = 'true';
  h.els.timeUnknown.checked = true;
  h.ui.save();
  const p2 = h.stats.saved[1];
  check('양력이면 leap=false·시간 모름이면 time 빈 값', p2.leap === false && p2.time === '' && p2.timeUnknown === true, JSON.stringify(p2));

  /* ── 5) 불러오기 ── */
  const e = makeEnv({ profile: { name: '길동', date: '1985-11-30', calendar: '음력', leap: false, time: '23:45', gender: 'male' }, leapMonths: ['1985-11'] });
  e.ui.populate();
  e.ui.apply();
  check('불러오면 칸에 값이 들어간다', e.els.nameInput.value === '길동' && e.els.yearSelect.value === '1985' && e.els.monthSelect.value === '11' && e.els.daySelect.value === '30' && e.els.hourSelect.value === '23' && e.els.minuteSelect.value === '45' && e.els.genderSelect.value === 'male' && e.els.calendarSelect.value === '음력');
  check('불러오면 윤달 칸 표시', e.els.leapField.hidden === false);
  check('불러온 뒤 콜백 호출', e.stats.changed === 1);
  const t = makeEnv({ profile: { date: '2000-01-02', timeUnknown: true, time: '10:00' } });
  t.ui.populate();
  t.ui.apply();
  check('시간 모름 프로필이면 시·분을 비우고 잠근다', t.els.timeUnknown.checked === true && t.els.hourSelect.value === '' && t.els.hourSelect.disabled === true);
  const none = makeEnv({ profile: {} });
  none.ui.populate();
  none.ui.apply();
  check('빈 프로필이면 안내 상태로 돌아간다', none.els.nameInput.value === '' && none.els.yearSelect.value === '' && none.els.calendarSelect.value === '양력');
  const noEls = createProfileForm({ els: {}, host: {} });
  noEls.populate(); noEls.save(); noEls.apply(); noEls.syncLeapField(); noEls.syncTimeUnknown(); noEls.syncBirthFields(); noEls.syncBirthDays();
  check('요소가 없어도 오류 없이 넘어간다', true);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
