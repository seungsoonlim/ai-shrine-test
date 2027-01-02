/* 앱이 말하는 동안(TTS 재생 중)과 말이 끝난 뒤 0.5초 동안은 음성 인식을 켜지 않는지 확인하는 테스트.
   실행: ai-shrine 폴더에서 `node naming/test-echo-guard.js`
   통과 기준:
   - TTS 재생 중과 재생 뒤 0.5초(echo guard)에는 저절로 듣지 않는다
   - 말이 끝나고 0.5초 뒤에 듣기를 다시 켠다(작명 통화)
   - 손님이 마이크를 누르면( fromUser ) TTS를 먼저 멈추고 곧바로 듣는다(echo guard 무시)
   - 앱이 말을 시작할 때 듣던 인식을 끊는다 */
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

const fnNames = ['clearAutoListen', 'echoBlocksListening', 'scheduleAutoListenAfterSpeech'];
const code = `
let activeCharacterId = 'jakmyeong';
let callActive = true;
let sttSupported = true;
let ttsRun = null;
let activeRecognition = null;
let state = 'idle';
let echoGuardUntil = 0;
let autoListenTimer = null;
const CONFIG = { TTS_ECHO_GUARD_MS: 500 };
const startedListening = [];
function beginListening(options) { startedListening.push(options || {}); }
const timers = new Map();
let timerSeq = 1;
const window = {
  setTimeout(fn, ms) { const id = timerSeq; timerSeq += 1; timers.set(id, { fn, ms }); return id; },
  clearTimeout(id) { timers.delete(id); },
};
${fnNames.map(extractFn).join('\n')}
globalThis.__api = {
  fn: { clearAutoListen, echoBlocksListening, scheduleAutoListenAfterSpeech },
  set(v) {
    if ('activeCharacterId' in v) activeCharacterId = v.activeCharacterId;
    if ('callActive' in v) callActive = v.callActive;
    if ('sttSupported' in v) sttSupported = v.sttSupported;
    if ('ttsRun' in v) ttsRun = v.ttsRun;
    if ('activeRecognition' in v) activeRecognition = v.activeRecognition;
    if ('state' in v) state = v.state;
    if ('echoGuardUntil' in v) echoGuardUntil = v.echoGuardUntil;
  },
  get state() { return { echoGuardUntil, autoListenTimer, startedListening, timers: Array.from(timers.entries()) }; },
  pendingTimers() { return Array.from(timers.values()); },
  runTimers() {
    const list = Array.from(timers.entries());
    timers.clear();
    list.forEach(([, t]) => t.fn());
  },
  reset() {
    timers.clear();
    autoListenTimer = null;
    echoGuardUntil = 0;
    startedListening.length = 0;
    activeCharacterId = 'jakmyeong';
    callActive = true;
    sttSupported = true;
    ttsRun = null;
    activeRecognition = null;
    state = 'idle';
  },
};
`;

const sandbox = {};
vm.runInNewContext(code, sandbox);
const api = sandbox.__api;

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* ── 1) echoBlocksListening: 재생 중·재생 뒤 0.5초·마이크 누름 ── */
const { echoBlocksListening, scheduleAutoListenAfterSpeech, clearAutoListen } = api.fn;
check('TTS 재생 중이면 듣지 않는다', echoBlocksListening({ ttsActive: true, guardUntil: 0, now: 1000 }) === true);
check('말이 끝나고 0.5초 안이면 듣지 않는다', echoBlocksListening({ ttsActive: false, guardUntil: 1500, now: 1200 }) === true);
check('말이 끝나고 0.5초가 지나면 듣는다', echoBlocksListening({ ttsActive: false, guardUntil: 1500, now: 1600 }) === false);
check('손님이 마이크를 누르면 TTS 재생 중이어도 듣는다', echoBlocksListening({ ttsActive: true, guardUntil: 9999, fromUser: true, now: 1000 }) === false);

/* ── 2) 말이 끝나고 0.5초 뒤 듣기를 다시 켠다 ── */
api.reset();
api.set({ echoGuardUntil: 5000 });
scheduleAutoListenAfterSpeech();
const pending = api.pendingTimers();
check('말이 끝나면 0.5초 예약 타이머를 건다', pending.length === 1 && pending[0].ms === 500, JSON.stringify(pending.map((t) => t.ms)));
api.runTimers();
const st = api.state;
check('0.5초 뒤 beginListening을 저절로 켠다', st.startedListening.length === 1 && st.startedListening[0].auto === true, JSON.stringify(st.startedListening));
check('저절로 켤 때 남은 echo guard를 비운다', st.echoGuardUntil === 0, String(st.echoGuardUntil));

/* ── 3) 예약 뒤 조건이 깨지면 켜지 않는다 ── */
api.reset();
scheduleAutoListenAfterSpeech();
api.set({ ttsRun: {} });
api.runTimers();
check('예약 사이 새 TTS가 시작되면 듣지 않는다', api.state.startedListening.length === 0);
api.reset();
scheduleAutoListenAfterSpeech();
api.set({ state: 'thinking' });
api.runTimers();
check('예약 사이 생각 중이면 듣지 않는다', api.state.startedListening.length === 0);
api.reset();
scheduleAutoListenAfterSpeech();
api.set({ activeRecognition: {} });
api.runTimers();
check('이미 듣고 있으면 다시 켜지 않는다', api.state.startedListening.length === 0);
api.reset();
scheduleAutoListenAfterSpeech();
api.set({ callActive: false });
api.runTimers();
check('통화가 끝났으면 켜지 않는다', api.state.startedListening.length === 0);

/* ── 4) 작명 통화가 아니거나 STT 미지원이면 자동 듣기 없음 ── */
api.reset();
api.set({ activeCharacterId: 'seonnyeo' });
scheduleAutoListenAfterSpeech();
check('다른 캐릭터(선녀보살)는 자동 듣기를 예약하지 않는다', api.pendingTimers().length === 0);
api.reset();
api.set({ sttSupported: false });
scheduleAutoListenAfterSpeech();
check('음성 인식 미지원 브라우저는 예약하지 않는다', api.pendingTimers().length === 0);

/* ── 5) 예약 취소 ── */
api.reset();
scheduleAutoListenAfterSpeech();
clearAutoListen();
check('clearAutoListen은 예약을 취소한다', api.pendingTimers().length === 0);

/* ── 6) 코드 구조: 말할 때는 듣기를 끄고, 마이크는 TTS를 먼저 멈춘다 ── */
const speakFn = extractFn('speak');
const finishFn = extractFn('finishSpeech');
const cancelFn = extractFn('cancelSpeech');
const beginFn = extractFn('beginListening');
const toggleFn = extractFn('toggleListening');
const resayFn = extractFn('resayLastSpeech');
const endFn = extractFn('endCall');

check('설정: TTS_ECHO_GUARD_MS = 500', /TTS_ECHO_GUARD_MS:\s*500/.test(src));
check('speak 시작 시 듣고 있던 인식을 끊는다', /if \(activeRecognition\) abortActiveRecognition\(\);/.test(speakFn));
check('speak 시작 시 예약된 자동 듣기를 취소한다', /clearAutoListen\(\);/.test(speakFn));
check('말이 끝나면 echo guard(0.5초)를 걸고 자동 듣기를 예약한다', /echoGuardUntil = Date\.now\(\) \+ CONFIG\.TTS_ECHO_GUARD_MS;/.test(finishFn) && /scheduleAutoListenAfterSpeech\(\);/.test(finishFn));
check('cancelSpeech는 자동 듣기 예약을 취소한다', /clearAutoListen\(\);/.test(cancelFn));
check('beginListening은 echoBlocksListening으로 TTS·0.5초를 막는다', /echoBlocksListening\(\{/.test(beginFn));
check('beginListening은 손님이 누른 경우(fromUser)를 예외로 받는다', /const fromUser = options && options\.fromUser === true;/.test(beginFn));
check('beginListening은 인식기를 만들기 전에 TTS를 먼저 멈춘다',
  (() => {
    const guard = beginFn.indexOf('echoBlocksListening(');
    const cancel = beginFn.indexOf('if (state === \'speaking\' || ttsRun) cancelSpeech();');
    const ctor = beginFn.indexOf('new SpeechRecognitionCtor()');
    return guard >= 0 && cancel > guard && ctor > cancel;
  })());
check('마이크 토글·다시 말하기는 fromUser: true로 듣는다', /beginListening\(\{ fromUser: true \}\)/.test(toggleFn) && /beginListening\(\{ fromUser: true \}\)/.test(resayFn));
check('인식 결과도 TTS 중·echo guard 중이면 버린다', /recognition\.onresult = \(event\) => \{[\s\S]*?echoBlocksListening\(\{/.test(src));
check('통화 종료 시 예약 취소·echo guard 초기화', /clearAutoListen\(\);/.test(endFn) && /echoGuardUntil = 0;/.test(endFn));

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
