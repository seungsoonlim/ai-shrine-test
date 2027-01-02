/* STT 수명주기 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-stt-controller.js`
   브라우저 SpeechRecognition·타이머·화면·통화 콜백을 가짜 host로 바꿔 실제 흐름을 검사한다 */
const path = require('path');

const root = path.join(__dirname, '..');
const { createSttController } = require(path.join(root, 'modules/speech/stt-controller.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

const COPY = {
  sttPlaceholder: '듣는 중…', heardLive: '듣는 중', noSpeech: 'no-speech', permissionDenied: 'perm', audioCapture: 'cap',
  sttNetwork: 'net', sttGeneric: 'gen',
};

function makeHost(options = {}) {
  const hs = {
    state: 'idle', callActive: true, sttSupported: true, ttsActive: false, greetingPending: false, echoBlocked: false, startThrows: false, stopThrows: false,
  };
  const S = {
    recognitions: [], echoBlocks: [], echoClear: 0, echoReset: 0, cancelSpeech: 0, heard: [], hints: [], compose: [],
    restore: 0, userTurns: [], abortRequest: 0, clearPrefetch: 0, greetingCleared: 0, transientCleared: 0, errorHidden: 0,
    failedReset: 0, safetyCleared: 0, listeningUi: 0, lastUserReset: 0, timers: new Map(), timerSeq: 1, stateSet: [],
  };
  const timers = S.timers;
  const controller = createSttController({
    config: { STT_LANG: 'ko-KR', STT_SILENCE_MS: 3000, STT_START_TIMEOUT_MS: 12000 },
    createRecognition: () => {
      const rec = {
        lang: '', continuous: false, interimResults: false, maxAlternatives: 0,
        onstart: null, onresult: null, onerror: null, onend: null,
        started: 0, stopped: 0, aborted: 0,
        start() { if (hs.startThrows) throw new Error('start fail'); this.started += 1; },
        stop() { if (hs.stopThrows) throw new Error('stop fail'); this.stopped += 1; },
        abort() { this.aborted += 1; },
      };
      S.recognitions.push(rec);
      return rec;
    },
    isCallActive: () => hs.callActive,
    isSttSupported: () => hs.sttSupported,
    getState: () => hs.state,
    setState: (next) => { hs.state = next; S.stateSet.push(next); },
    isTtsActive: () => hs.ttsActive,
    cancelSpeech: () => { S.cancelSpeech += 1; },
    echo: {
      blocks: (opts) => { S.echoBlocks.push(opts); return hs.echoBlocked; },
      clear: () => { S.echoClear += 1; },
      resetGuard: () => { S.echoReset += 1; },
    },
    setTimer: (fn, ms) => { const id = S.timerSeq; S.timerSeq += 1; timers.set(id, { fn, ms }); return id; },
    clearTimer: (id) => { timers.delete(id); },
    fixText: (text) => text.replace(/최여분/g, '취업운'),
    copy: COPY,
    getGreetingPending: () => hs.greetingPending,
    clearGreetingPending: () => { hs.greetingPending = false; S.greetingCleared += 1; },
    abortActiveRequest: () => { S.abortRequest += 1; },
    clearNeuralPrefetch: () => { S.clearPrefetch += 1; },
    clearTransientHint: () => { S.transientCleared += 1; },
    hideErrorBox: () => { S.errorHidden += 1; },
    resetFailedText: () => { S.failedReset += 1; },
    clearSafetyMarks: () => { S.safetyCleared += 1; },
    showListeningUi: () => { S.listeningUi += 1; },
    setHeard: (text, mode) => { S.heard.push(`${mode}:${text}`); },
    showTransientHint: (message, ms) => { S.hints.push(`${message}:${ms}`); },
    setComposeOpen: (open, opts) => { S.compose.push(open); },
    restoreCaptionAfterInterim: () => { S.restore += 1; },
    startUserTurn: (text) => { S.userTurns.push(text); },
    resetLastUserText: () => { S.lastUserReset += 1; },
  });
  return {
    controller, hs, S,
    pending: () => Array.from(timers.values()),
    fireTimers() { const list = Array.from(timers.entries()); timers.clear(); list.forEach(([, t]) => t.fn()); },
  };
}

function ev(items) {
  return {
    results: items.map((it) => {
      const arr = [{ transcript: it.text }];
      arr.isFinal = Boolean(it.final);
      return arr;
    }),
  };
}

/* ── 1) begin: 인식기 설정·듣는 중 표시·시작 타임아웃 ── */
{
  const h = makeHost();
  h.controller.begin();
  const rec = h.S.recognitions[0];
  check('begin하면 인식기를 만들고 상태 listening', Boolean(rec) && h.hs.state === 'listening' && h.controller.isListening() === true);
  check('언어 ko-KR·연속·중간결과·대안 1개로 맞춘다', rec.lang === 'ko-KR' && rec.continuous === true && rec.interimResults === true && rec.maxAlternatives === 1);
  check('듣는 중 표시·안내 문구를 보여 준다', h.S.listeningUi === 1 && h.S.heard.includes('live:듣는 중…'));
  check('시작 타임아웃(12초)을 건다', h.pending().length === 1 && h.pending()[0].ms === 12000, JSON.stringify(h.pending().map((t) => t.ms)));
  check('인식을 시작한다', rec.started === 1);
  check('시작 전 에러·안전 표시·전사 문자를 지운다', h.S.errorHidden === 1 && h.S.safetyCleared === 1 && h.S.failedReset === 1 && h.S.transientCleared === 1);
}

/* ── 2) 결과: 중간·최종 문장, 무음 타이머 연장, onend → 손님 발화 전달 ── */
{
  const h = makeHost();
  h.controller.begin();
  const rec = h.S.recognitions[0];
  rec.onresult(ev([{ text: '오늘', final: false }]));
  check('중간 결과를 듣는 중 자막으로 보여 준다', h.S.heard[h.S.heard.length - 1] === 'live:오늘', h.S.heard.join(' | '));
  check('결과가 오면 무음 타이머를 3초로 다시 건다', h.pending().length === 1 && h.pending()[0].ms === 3000, JSON.stringify(h.pending().map((t) => t.ms)));
  rec.onresult(ev([{ text: '오늘', final: true }, { text: '날씨가 좋아요', final: false }]));
  rec.onend();
  check('onend에서 전사한 말을 보정해 손님 발화로 넘긴다', h.S.userTurns.length === 1 && h.S.userTurns[0] === '오늘 날씨가 좋아요', JSON.stringify(h.S.userTurns));
  check('onend 뒤에는 듣고 있지 않는다', h.controller.isListening() === false && h.pending().length === 0);
}

/* ── 3) 오류: no-speech·권한 오류·정상 종료(말 없음) ── */
{
  const h = makeHost();
  h.controller.begin();
  const rec = h.S.recognitions[0];
  rec.onerror({ error: 'no-speech' });
  rec.onend();
  check('no-speech 오류는 noSpeech 안내·idle·입력창은 안 연다', h.hs.state === 'idle' && h.S.hints.join() === 'no-speech:5200' && h.S.compose.length === 0, JSON.stringify(h.S.hints));
}
{
  const h = makeHost();
  h.controller.begin();
  const rec = h.S.recognitions[0];
  rec.onerror({ error: 'not-allowed' });
  rec.onend();
  check('권한 오류는 permissionDenied 안내와 문자 입력창 열기', h.hs.state === 'idle' && h.S.hints.join() === 'perm:5200' && h.S.compose.join() === 'true', JSON.stringify({ hints: h.S.hints, compose: h.S.compose }));
}
{
  const h = makeHost();
  h.controller.begin();
  const rec = h.S.recognitions[0];
  rec.onend();
  check('말 없이 끝나면 noSpeech 안내(3.2초)·idle', h.hs.state === 'idle' && h.S.hints.join() === 'no-speech:3200' && h.S.restore === 1);
}

/* ── 4) 시작 실패 ── */
{
  const h = makeHost();
  h.hs.startThrows = true;
  h.controller.begin();
  check('인식 시작이 실패하면 idle·안내·듣기 아님', h.hs.state === 'idle' && h.S.hints.join() === 'gen:3600' && h.controller.isListening() === false && h.pending().length === 0);
}

/* ── 5) echo·TTS: 재생 중엔 막고, 마이크(fromUser)는 TTS 먼저 멈춤 ── */
{
  const h = makeHost();
  h.hs.echoBlocked = true;
  h.controller.begin();
  check('echo.blocks가 막으면 인식기를 만들지 않는다', h.S.recognitions.length === 0 && h.hs.state === 'idle');
  const h2 = makeHost();
  h2.hs.ttsActive = true;
  h2.controller.begin({ fromUser: true });
  check('마이크(fromUser)면 echo 검사를 host에 맡기고 TTS를 먼저 멈춘다', h2.S.echoBlocks.length === 1 && h2.S.echoBlocks[0].fromUser === true && h2.S.cancelSpeech === 1 && h2.S.echoReset === 1, JSON.stringify(h2.S.echoBlocks));
  const h3 = makeHost();
  h3.hs.ttsActive = true;
  h3.controller.begin();
  check('TTS 재생 중 저절로 듣기는 echo.blocks에 맡긴다(ttsActive true)', h3.S.echoBlocks[0].ttsActive === true && h3.S.echoBlocks[0].fromUser === false);
  const h4 = makeHost();
  h4.controller.begin();
  const rec4 = h4.S.recognitions[0];
  h4.hs.ttsActive = true;
  h4.hs.echoBlocked = true;
  rec4.onresult(ev([{ text: '앱 목소리', final: false }]));
  check('TTS 중 들어온 결과는 버린다', !h4.S.heard.includes('live:앱 목소리'), h4.S.heard.join(' | '));
}

/* ── 6) 인사 이어말 대기 중이면 먼저 말해도 된다 ── */
{
  const h = makeHost();
  h.hs.greetingPending = true;
  h.controller.begin({ fromUser: true });
  check('인사 이어말 대기 중이면 이어말 요청을 버리고 듣는다', h.S.greetingCleared === 1 && h.S.abortRequest === 1 && h.S.clearPrefetch === 1 && h.S.recognitions.length === 1);
  const h2 = makeHost();
  h2.hs.state = 'thinking';
  h2.controller.begin({ fromUser: true });
  check('답을 만드는 중(thinking, TTS 없음)에는 마이크를 눌러도 시작하지 않는다', h2.S.recognitions.length === 0);
}

/* ── 7) 토글: 듣는 중이면 stop, 아니면 begin(fromUser) ── */
{
  const h = makeHost();
  h.controller.toggle();
  check('토글(대기) → 마이크처럼 듣기 시작', h.S.recognitions.length === 1 && h.controller.isListening() === true);
  const rec = h.S.recognitions[0];
  h.controller.toggle();
  check('토글(듣는 중) → 인식기 stop', rec.stopped === 1 && h.S.echoBlocks.length === 1);
}

/* ── 8) 다시 말하기: 잘못 들린 말을 지우고 다시 듣기 ── */
{
  const h = makeHost();
  h.hs.state = 'thinking';
  h.controller.resay();
  check('다시 말하기: 생각 중 요청을 버리고 다시 듣는다', h.S.abortRequest === 1 && h.hs.state === 'listening' && h.S.lastUserReset === 1 && h.S.recognitions.length === 1);
}

/* ── 9) 무음 타이머가 울리면 스스로 멈춘다 ── */
{
  const h = makeHost();
  h.controller.begin();
  const rec = h.S.recognitions[0];
  rec.onresult(ev([{ text: '말', final: false }]));
  h.fireTimers();
  check('무음 타이머가 울리면 인식기를 stop한다', rec.stopped === 1, String(rec.stopped));
}

/* ── 10) abort·stop ── */
{
  const h = makeHost();
  h.controller.begin();
  const rec = h.S.recognitions[0];
  h.controller.abort();
  check('abort: 인식기 abort·이벤트 끊기·듣기 아님', rec.aborted === 1 && rec.onresult === null && rec.onend === null && h.controller.isListening() === false && h.pending().length === 0);
}
{
  const h = makeHost();
  h.controller.begin();
  const rec = h.S.recognitions[0];
  h.controller.stop();
  h.controller.stop();
  check('stop은 한 번만 인식기 stop을 부른다', rec.stopped === 1, String(rec.stopped));
}
{
  const h = makeHost();
  h.hs.stopThrows = true;
  h.controller.begin();
  h.controller.stop();
  check('stop이 실패하면 abort하고 idle·자막 복구', h.hs.state === 'idle' && h.S.restore === 1 && h.controller.isListening() === false);
}
{
  const h = makeHost();
  h.hs.callActive = false;
  h.controller.begin();
  check('통화 중이 아니면 듣지 않는다', h.S.recognitions.length === 0);
  h.hs.callActive = true;
  h.hs.sttSupported = false;
  h.controller.toggle();
  check('STT 미지원이면 토글도 무시', h.S.recognitions.length === 0);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
