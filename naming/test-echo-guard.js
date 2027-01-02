/* 자기 목소리 인식(echo) 방지 검사. 실행: ai-shrine 폴더에서 `node naming/test-echo-guard.js`
   - modules/speech/echo-guard.js를 직접 require해 상태 기계를 검사한다(가짜 시계·타이머)
   - app.js가 이 모듈을 쓰는지, 말하는 동안 인식을 끄고 0.5초 뒤에 다시 듣는지, 마이크는 TTS를 먼저 멈추는지 확인한다 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const playerSrc = fs.readFileSync(path.join(root, 'modules/speech/tts-player.js'), 'utf8');
const controllerSrc = fs.readFileSync(path.join(root, 'modules/speech/stt-controller.js'), 'utf8');
const echoModule = require(path.join(root, 'modules/speech/echo-guard.js'));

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

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* 가짜 시계·타이머로 echo guard를 만든다 */
function makeGuard(options = {}) {
  let time = options.startNow || 1000;
  let seq = 1;
  const timers = new Map();
  const calls = { auto: 0, scheduled: 0 };
  const guard = echoModule.createEchoGuard({
    guardMs: options.guardMs || 500,
    now: () => time,
    setTimer: (fn, ms) => { calls.scheduled += 1; const id = seq; seq += 1; timers.set(id, { fn, ms }); return id; },
    clearTimer: (id) => { timers.delete(id); },
    canSchedule: options.canSchedule || (() => true),
    canListen: options.canListen || (() => true),
    onAutoListen: () => { calls.auto += 1; },
  });
  return {
    guard, calls, timers,
    advance(ms) { time += ms; },
    now: () => time,
    fireTimers() { const list = Array.from(timers.values()); timers.clear(); list.forEach((t) => t.fn()); },
    pending: () => Array.from(timers.values()),
  };
}

/* ── 1) 재생 중·재생 뒤 0.5초·마이크 누름 ── */
{
  const g = makeGuard();
  check('TTS 재생 중이면 듣지 않는다', g.guard.blocks({ ttsActive: true }) === true);
  check('손님이 마이크를 누르면 TTS 재생 중이어도 듣는다', g.guard.blocks({ ttsActive: true, fromUser: true }) === false);
  g.guard.armAfterSpeech();
  check('말이 끝난 직후(0.5초 안)에는 듣지 않는다', g.guard.blocks({ ttsActive: false }) === true);
  g.advance(499);
  check('0.5초가 지나기 전(499ms)에는 아직 듣지 않는다', g.guard.blocks({}) === true);
  g.advance(2);
  check('말이 끝나고 0.5초가 지나면 듣는다', g.guard.blocks({}) === false);
  g.guard.resetGuard();
  check('resetGuard는 guard를 비운다', g.guard.getGuardUntil() === 0 && g.guard.blocks({}) === false);
  check('마이크 누름(fromUser)은 guard 시간도 무시한다', g.guard.armAfterSpeech() && g.guard.blocks({ fromUser: true }) === false);
}

/* ── 2) 말이 끝나고 guardMs 뒤에 듣기를 다시 켠다 ── */
{
  const g = makeGuard();
  g.guard.armAfterSpeech();
  const scheduled = g.guard.scheduleAfterSpeech();
  check('말이 끝나면 500ms 예약 타이머를 건다', scheduled === true && g.pending().length === 1 && g.pending()[0].ms === 500, JSON.stringify(g.pending().map((t) => t.ms)));
  g.guard.armAfterSpeech();
  g.fireTimers();
  check('예약 시각에 onAutoListen을 부른다', g.calls.auto === 1, String(g.calls.auto));
  check('자동으로 켤 때 남은 echo guard를 비운다', g.guard.getGuardUntil() === 0, String(g.guard.getGuardUntil()));
}

/* ── 3) 예약 뒤 조건이 깨지면 켜지 않는다 ── */
{
  const g = makeGuard({ canListen: () => false });
  g.guard.scheduleAfterSpeech();
  g.fireTimers();
  check('예약 시각에 듣지 말아야 하면(생각 중·이미 듣는 중 등) 켜지 않는다', g.calls.auto === 0, String(g.calls.auto));
}
{
  const g = makeGuard({ canSchedule: () => false });
  const scheduled = g.guard.scheduleAfterSpeech();
  check('작명 통화가 아니거나 STT 미지원이면 예약하지 않는다', scheduled === false && g.pending().length === 0 && g.calls.scheduled === 0);
}
{
  const g = makeGuard();
  g.guard.scheduleAfterSpeech();
  g.guard.clear();
  check('clear는 예약을 취소한다', g.pending().length === 0 && g.guard.hasPendingTimer() === false);
}
{
  const g = makeGuard();
  g.guard.scheduleAfterSpeech();
  g.guard.scheduleAfterSpeech();
  check('다시 예약하면 이전 타이머를 지우고 새로 건다', g.pending().length === 1);
}

/* ── 4) 코드 구조: 말할 때는 듣기를 끄고, 마이크는 TTS를 먼저 멈춘다 ── */
const endFn = extractFn('endCall');

check('echo guard 모듈을 불러와 만든다', /AIShrineEchoGuard/.test(src) && /createEchoGuard\(\{/.test(src) && /CONFIG\.TTS_ECHO_GUARD_MS/.test(src));
check('TTS 재생기는 modules/speech/tts-player.js를 쓴다', /AIShrineTtsPlayer/.test(src) && /createTtsPlayer\(/.test(src) && /echo: \{/.test(src));
check('STT 컨트롤러는 modules/speech/stt-controller.js를 쓰고 echo를 host로 넘긴다', /AIShrineSttController/.test(src) && /createSttController\(/.test(src) && /blocks: \(opts\) => echoGuard\.blocks\(opts\)/.test(src));
check('설정: TTS_ECHO_GUARD_MS = 500', /TTS_ECHO_GUARD_MS:\s*500/.test(src));
check('speak 시작 시 듣고 있던 인식을 끊는다', /host\.abortRecognition\(\);/.test(playerSrc));
check('speak 시작 시 예약된 자동 듣기를 취소한다', /host\.echo\.clear\(\);/.test(playerSrc) && /host\.echo\.resetGuard\(\);/.test(playerSrc));
check('말이 끝나면 echo guard를 걸고 자동 듣기를 예약한다', /host\.echo\.armAfterSpeech\(\);/.test(playerSrc) && /host\.echo\.scheduleAfterSpeech\(\);/.test(playerSrc));
check('cancelSpeech는 자동 듣기 예약을 취소한다', /function cancelSpeech\(\) \{[\s\S]*?host\.echo\.clear\(\);/.test(playerSrc));
check('begin은 host.echo.blocks로 TTS·0.5초를 막는다', /if \(host\.echo\.blocks\(\{ ttsActive: host\.isTtsActive\(\) \|\| host\.getState\(\) === 'speaking', fromUser \}\)\) return;/.test(controllerSrc));
check('begin은 손님이 누른 경우(fromUser)를 예외로 받는다', /const fromUser = options && options\.fromUser === true;/.test(controllerSrc));
check('begin은 인식기를 만들기 전에 TTS를 먼저 멈춘다',
  (() => {
    const guard = controllerSrc.indexOf('host.echo.blocks({ ttsActive: host.isTtsActive()');
    const cancel = controllerSrc.indexOf("if (host.getState() === 'speaking' || host.isTtsActive()) host.cancelSpeech();");
    const ctor = controllerSrc.indexOf('host.createRecognition()');
    return guard >= 0 && cancel > guard && ctor > cancel;
  })());
check('마이크 토글·다시 말하기는 fromUser: true로 begin을 부른다', (controllerSrc.match(/begin\(\{ fromUser: true \}\)/g) || []).length >= 2);
check('인식 결과도 TTS 중·echo guard 중이면 버린다', /recognition\.onresult = \(event\) => \{[\s\S]*?host\.echo\.blocks\(\{/.test(controllerSrc));
check('통화 종료 시 예약 취소·echo guard 초기화', /echoGuard\.clear\(\);/.test(endFn) && /echoGuard\.resetGuard\(\);/.test(endFn));

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
