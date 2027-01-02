/* 통화가 끝나면 실명·한자를 브라우저 저장소와 대화록에서 지우는지 확인하는 테스트.
   실행: ai-shrine 폴더에서 `node naming/test-forget-name.js` */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function extractFn(name) {
  const startRe = new RegExp(`\\n  (?:async )?function ${name}\\(`);
  const m = startRe.exec(src);
  if (!m) throw new Error('fn not found: ' + name);
  const start = m.index + 1;
  const rest = src.slice(start);
  const endMatch = /\r?\n  \}\r?\n/.exec(rest);
  if (!endMatch) throw new Error('fn end not found: ' + name);
  return rest.slice(0, endMatch.index + endMatch[0].length);
}

function extractConst(name) {
  const m = new RegExp(`\\n  const ${name} = [^\\n]+;`).exec(src);
  if (!m) throw new Error('const not found: ' + name);
  return m[0].trim();
}

const store = new Map();
const counters = { prepHanjaCalls: 0, chipCalls: 0 };
const sandbox = {
  window: {
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); },
      removeItem: (key) => { store.delete(key); },
    },
  },
  profileNameInput: { value: '' },
  jkNameInput: { value: '' },
  namingCurrentFullName: '',
  namingCurrentName: '',
  history: [],
  historySummary: '',
  lastCallNote: '',
  SURNAME_HANJA: { 임: ['林'] },
  renderJakmyeongPrepHanja: async () => { counters.prepHanjaCalls += 1; },
  renderProfileChip: () => { counters.chipCalls += 1; },
};
const namingPrep = require(path.join(root, 'modules/rules/naming-prep.js'));
sandbox.parsePrepName = namingPrep.parsePrepName;
sandbox.readJakmyeongPrep = namingPrep.createPrepStore({
  storageKey: 'ai-shrine:jakmyeong-prep',
  host: {
    getItem: (k) => sandbox.window.localStorage.getItem(k),
    setItem: (k, v) => sandbox.window.localStorage.setItem(k, v),
  },
}).read;

const keyConsts = ['PROFILE_STORAGE_KEY', 'JK_PREP_KEY', 'CONVERSATION_LOG_KEY', 'LAST_CALL_KEY']
  .map(extractConst)
  .join('\n');
function constValue(name) {
  const line = extractConst(name);
  const m = line.match(/= '([^']*)';$/);
  return m ? m[1] : '';
}
const keys = {
  profileKey: constValue('PROFILE_STORAGE_KEY'),
  prepKey: constValue('JK_PREP_KEY'),
  logKey: constValue('CONVERSATION_LOG_KEY'),
  lastCallKey: constValue('LAST_CALL_KEY'),
};
const privacyCleanup = require(path.join(root, 'modules/ui/privacy-cleanup.js'));
const cleanup = privacyCleanup.createPrivacyCleanup({
  host: {
    keys,
    getProfileName: () => {
      const raw = sandbox.window.localStorage.getItem(keys.profileKey);
      return raw ? JSON.parse(raw).name || '' : '';
    },
    getPrep: () => {
      const raw = sandbox.window.localStorage.getItem(keys.prepKey);
      const obj = raw ? JSON.parse(raw) : {};
      return { name: obj.name || '', hanja: obj.hanja || '' };
    },
    getCurrentFullName: () => sandbox.namingCurrentFullName,
    getCurrentName: () => sandbox.namingCurrentName,
    getItem: (k) => sandbox.window.localStorage.getItem(k),
    setItem: (k, v) => sandbox.window.localStorage.setItem(k, v),
    getHistory: () => sandbox.history,
    clearMemory: () => { sandbox.historySummary = ''; sandbox.lastCallNote = ''; },
    clearInputs: () => {
      if (sandbox.profileNameInput) sandbox.profileNameInput.value = '';
      if (sandbox.jkNameInput) {
        sandbox.jkNameInput.value = '';
        if (typeof sandbox.renderJakmyeongPrepHanja === 'function') sandbox.renderJakmyeongPrepHanja().catch(() => {});
      }
    },
    onDone: () => { if (typeof sandbox.renderProfileChip === 'function') sandbox.renderProfileChip(); },
  },
});
sandbox.forgetStoredRealName = cleanup.forgetStoredRealName;
const fnNames = ['readStoredProfile'];
const runCode = `
${keyConsts}
${fnNames.map(extractFn).join('\n')}
globalThis.__api = {
  forgetStoredRealName,
  PROFILE_STORAGE_KEY,
  JK_PREP_KEY,
  CONVERSATION_LOG_KEY,
  LAST_CALL_KEY,
};
`;
vm.runInNewContext(runCode, sandbox);
const api = sandbox.__api;

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

const PROFILE_KEY = api.PROFILE_STORAGE_KEY;
const PREP_KEY = api.JK_PREP_KEY;
const LOG_KEY = api.CONVERSATION_LOG_KEY;
const LAST_KEY = api.LAST_CALL_KEY;

/* ── 1) 이름·한자가 저장된 상태에서 통화 종료 ── */
store.set(PROFILE_KEY, JSON.stringify({
  name: '임승순', date: '1970-05-06', calendar: '양력', leap: false, time: '09:30', timeUnknown: false, gender: 'female',
}));
store.set(PREP_KEY, JSON.stringify({ name: '임동수', hanja: '東洙', petKind: 'cat' }));
store.set(LOG_KEY, JSON.stringify([
  { at: '1', session: 's1', character: '작명 선생', user: '내 이름은 임동수예요', answer: '동수님 반가워요. 승순님도요.' },
  { at: '2', session: 's1', character: '작명 선생', user: '오늘 날씨 좋죠', answer: '그렇네요.' },
]));
store.set(LAST_KEY, JSON.stringify({ at: 's1', topics: '임동수 / 밥 / 산책' }));
sandbox.profileNameInput.value = '임승순';
sandbox.jkNameInput.value = '임동수';
sandbox.history = [
  { role: 'user', content: '내 이름은 임동수예요' },
  { role: 'assistant', content: '동수님 반가워요' },
];
sandbox.historySummary = '임동수 이야기';
sandbox.lastCallNote = '임동수';
sandbox.namingCurrentFullName = '임동수';
sandbox.namingCurrentName = '동수';

api.forgetStoredRealName();

const profileAfter = JSON.parse(store.get(PROFILE_KEY));
check('프로필 이름 칸이 비워짐', profileAfter.name === '', JSON.stringify(profileAfter));
check('생년월일·시각·성별은 유지', profileAfter.date === '1970-05-06' && profileAfter.time === '09:30' && profileAfter.gender === 'female', JSON.stringify(profileAfter));
const prepAfter = JSON.parse(store.get(PREP_KEY));
check('작명 준비: 이름·한자 비워짐, 반려동물 종류는 유지', prepAfter.name === '' && prepAfter.hanja === '' && prepAfter.petKind === 'cat', JSON.stringify(prepAfter));
const logAfter = JSON.parse(store.get(LOG_KEY));
check('대화록 사용자 말의 이름을 ○○로 가림', logAfter[0].user === '내 이름은 ○○예요', logAfter[0].user);
check('대화록 답변의 이름·성함을 ○○로 가림', logAfter[0].answer === '○○님 반가워요. ○○님도요.', logAfter[0].answer);
check('이름 없는 대화는 그대로', logAfter[1].user === '오늘 날씨 좋죠' && logAfter[1].answer === '그렇네요.', JSON.stringify(logAfter[1]));
const lastAfter = JSON.parse(store.get(LAST_KEY));
check('지난 통화 기억의 이름을 ○○로 가림', lastAfter.topics === '○○ / 밥 / 산책', lastAfter.topics);
check('메모리 대화 기록의 이름을 ○○로 가림', sandbox.history[0].content === '내 이름은 ○○예요' && sandbox.history[1].content === '○○님 반가워요', JSON.stringify(sandbox.history));
check('대화 요약·지난 통화 메모 비움', sandbox.historySummary === '' && sandbox.lastCallNote === '');
check('화면 이름 입력칸 비움', sandbox.profileNameInput.value === '' && sandbox.jkNameInput.value === '', `${sandbox.profileNameInput.value}|${sandbox.jkNameInput.value}`);
check('프로필 칩·한자 목록 갱신 호출', counters.chipCalls === 1 && counters.prepHanjaCalls === 1, JSON.stringify(counters));
const dumped = Array.from(store.values()).join('\n');
check('저장소 어디에도 이름·한자가 남지 않음', !/임동수|동수|임승순|승순|東|洙/.test(dumped), dumped);

/* ── 2) 저장된 이름이 없어도 오류 없이 통과 ── */
store.clear();
store.set(LOG_KEY, JSON.stringify([{ user: '안녕하세요', answer: '어서 오세요' }]));
let noError = true;
try {
  sandbox.history = [];
  sandbox.profileNameInput.value = '';
  sandbox.jkNameInput.value = '';
  sandbox.namingCurrentFullName = '';
  sandbox.namingCurrentName = '';
  api.forgetStoredRealName();
} catch (error) {
  noError = false;
  console.log(error && error.stack);
}
check('저장된 이름이 없어도 오류 없음', noError);
check('이름이 없으면 프로필·준비 키를 새로 만들지 않음', !store.has(PROFILE_KEY) && !store.has(PREP_KEY), Array.from(store.keys()).join(','));
check('이름이 없으면 대화록은 그대로', JSON.parse(store.get(LOG_KEY))[0].user === '안녕하세요');

/* ── 3) 구조 확인: endCall이 대화록 내보내기·지난 통화 저장보다 먼저 이름을 지움 ── */
const endCallSrc = extractFn('endCall');
const forgetAt = endCallSrc.indexOf('forgetStoredRealName()');
const durationAt = endCallSrc.indexOf('markSessionDuration(callSessionId, durationSec)');
const exportAt = endCallSrc.indexOf('exportConversationLog(callSessionId');
const rememberAt = endCallSrc.indexOf('rememberLastCall()');
const resetAt = endCallSrc.indexOf('callActive = false');
check('endCall: 이름 지우기가 통화시간 기록보다 먼저', forgetAt >= 0 && forgetAt < durationAt, `${forgetAt} / ${durationAt}`);
check('endCall: 이름 지우기가 자동 대화록 내보내기보다 먼저', forgetAt >= 0 && forgetAt < exportAt, `${forgetAt} / ${exportAt}`);
check('endCall: 이름 지우기가 지난 통화 저장보다 먼저', forgetAt >= 0 && forgetAt < rememberAt, `${forgetAt} / ${rememberAt}`);
check('endCall: 이름 지우기가 통화 상태 정리보다 먼저', forgetAt >= 0 && forgetAt < resetAt, `${forgetAt} / ${resetAt}`);
check('이름 지우기 함수가 app.js에 있음', /function forgetStoredRealName\(\)/.test(src));

console.log(failed ? `FAILED ${failed}` : 'ALL PASS');
process.exit(failed ? 1 : 0);
