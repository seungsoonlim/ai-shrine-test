/* TTS 재생 상태 기계 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-tts-player.js`
   브라우저의 speechSynthesis·Audio·타이머·화면 콜백을 가짜 host로 바꿔 실제 흐름을 검사한다 */
const path = require('path');

const root = path.join(__dirname, '..');
const { createTtsPlayer } = require(path.join(root, 'modules/speech/tts-player.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeHost(options = {}) {
  const hostState = {
    current: 'idle',
    callActive: true,
    token: 7,
    muted: Boolean(options.muted),
    ttsSupported: options.ttsSupported !== false,
    greetingPending: false,
  };
  const stats = {
    utterances: [], spoken: 0, synthCancelled: 0, echoClear: 0, echoReset: 0, echoArm: 0, echoSchedule: 0,
    aborted: 0, mouthPart: [], mouthPending: [], mouthPlaying: [], mouthFallback: [], mouthClear: 0,
    boundaries: [], firstSound: 0, gestures: [], audios: [],
  };
  const timers = new Map();
  let seq = 1;
  const player = createTtsPlayer({
    config: options.config || { TTS_LANG: 'ko-KR', TTS_RATE: 0.85, TTS_PITCH: 0.8, NEURAL_TTS_URL: options.neural ? 'https://tts/tts' : '' },
    speechSynthesis: () => ({
      speak(utterance) { stats.spoken += 1; stats.lastUtterance = utterance; },
      cancel() { stats.synthCancelled += 1; },
    }),
    makeUtterance: (part) => {
      const u = { part, lang: '', rate: 0, pitch: 0, voice: null, onstart: null, onend: null, onerror: null, onboundary: null };
      stats.utterances.push(u);
      return u;
    },
    isTtsSupported: () => hostState.ttsSupported,
    isMuted: () => hostState.muted,
    isCallActive: () => hostState.callActive,
    getCallToken: () => hostState.token,
    getState: () => hostState.current,
    setState: (next) => { hostState.current = next; },
    isGreetingPending: () => hostState.greetingPending,
    speakableText: (text) => String(text || ''),
    splitSentences: (text) => String(text || '').split('|').filter(Boolean),
    pauseAfter: () => 300,
    pickKoreanVoice: () => ({ name: 'Google 한국의' }),
    takeNeuralAudio: (part) => {
      const audio = {
        part, preload: '', src: '', onended: null, onerror: null, listeners: {}, played: 0,
        addEventListener(ev, fn) { this.listeners[ev] = fn; },
        play() { this.played += 1; return Promise.resolve(); },
        pause() {}, removeAttribute() {}, load() {},
      };
      stats.audios.push(audio);
      return audio;
    },
    setTimer: (fn, ms) => { const id = seq; seq += 1; timers.set(id, { fn, ms }); return id; },
    clearTimer: (id) => { timers.delete(id); },
    revokeObjectUrl: () => {},
    echo: {
      clear: () => { stats.echoClear += 1; },
      resetGuard: () => { stats.echoReset += 1; },
      armAfterSpeech: () => { stats.echoArm += 1; },
      scheduleAfterSpeech: () => { stats.echoSchedule += 1; },
    },
    abortRecognition: () => { stats.aborted += 1; },
    onMouthPart: (part) => { stats.mouthPart.push(part); },
    onMouthNeuralPending: (part, audio) => { stats.mouthPending.push(part); },
    onMouthNeuralPlaying: (part, audio) => { stats.mouthPlaying.push(part); },
    onMouthFallbackText: (text) => { stats.mouthFallback.push(text); },
    onMouthClearAudio: () => { stats.mouthClear += 1; },
    onMouthBoundary: (index) => { stats.boundaries.push(index); },
    onFirstSound: () => { stats.firstSound += 1; },
    onGesture: (kind) => { stats.gestures.push(kind); },
  });
  return {
    player, hostState, stats, timers,
    fireTimers() { const list = Array.from(timers.entries()); timers.clear(); list.forEach(([, t]) => t.fn()); },
    pending: () => Array.from(timers.values()),
  };
}

/* ── 1) 음소거·빈 문장: 말 없이 자막 콜백·완료·echo 예약 ── */
{
  const h = makeHost({ muted: true });
  let started = 0; let done = 0;
  h.player.speak('안녕', 7, () => { done += 1; }, { onStart: () => { started += 1; } });
  check('음소거면 onStart·onDone를 부르고 idle로 둔다', started === 1 && done === 1 && h.hostState.current === 'idle', JSON.stringify(h.hostState));
  check('음소거여도 말 끝 뒤 echo guard를 걸고 예약한다', h.stats.echoArm === 1 && h.stats.echoSchedule === 1);
  check('음소거면 발화기를 만들지 않는다', h.stats.utterances.length === 0 && h.stats.spoken === 0);
  check('speak 시작 시 듣던 인식을 끊는다', h.stats.aborted === 1);
}

/* ── 2) 토큰이 다르면 말하지 않고 완료만 알린다 ── */
{
  const h = makeHost();
  let done = 0;
  h.player.speak('안녕', 999, () => { done += 1; });
  check('통화 토큰이 다르면 말하지 않고 onDone', done === 1 && h.stats.spoken === 0 && h.player.isActive() === false);
}

/* ── 3) 브라우저 목소리 재생 흐름: thinking → speaking → 다음 문장 → idle ── */
{
  const h = makeHost();
  let started = 0; let done = 0;
  h.player.speak('첫 문장?|둘째 문장.', 7, () => { done += 1; }, { onStart: () => { started += 1; } });
  const firstU = h.stats.utterances[0];
  check('말을 만들면 thinking 상태', h.hostState.current === 'thinking');
  check('첫 문장 발화를 만들고 언어·목소리를 정한다', h.stats.utterances.length === 1 && firstU.part === '첫 문장?' && firstU.lang === 'ko-KR' && firstU.voice && firstU.voice.name === 'Google 한국의');
  check('높낮이·속도 계획이 들어간다', Math.abs(firstU.rate - 0.844) < 1e-9 && Math.abs(firstU.pitch - 0.788) < 1e-9, `${firstU.rate}/${firstU.pitch}`);
  check('첫 문장 입모양 글자를 넘긴다', h.stats.mouthPart[0] === '첫 문장?');
  firstU.onstart();
  check('소리 시작 → speaking·onStart 한 번·첫 소리 기록·몸짓(물음표)', h.hostState.current === 'speaking' && started === 1 && h.stats.firstSound === 1 && h.stats.gestures.join(',') === 'tilt');
  firstU.onstart();
  check('onStart는 한 번만 부른다', started === 1);
  firstU.onboundary({ charIndex: 3 });
  check('글자 위치를 입모양에 넘긴다', h.stats.boundaries.join(',') === '3');
  firstU.onend();
  check('문장이 끝나면 쉼 타이머를 건다', h.pending().length === 1 && h.pending()[0].ms === 300, JSON.stringify(h.pending().map((t) => t.ms)));
  h.fireTimers();
  check('다음 문장을 이어 읽는다', h.stats.utterances.length === 2 && h.stats.utterances[1].part === '둘째 문장.' && h.stats.spoken === 2);
  const secondU = h.stats.utterances[1];
  secondU.onstart();
  secondU.onend();
  check('마지막 문장이 끝나면 idle·onDone·echo guard', h.hostState.current === 'idle' && done === 1 && h.stats.echoArm === 1 && h.stats.echoSchedule === 1 && h.player.isActive() === false);
}

/* ── 4) cancelSpeech: 읽던 문장을 멈추고 정리한다 ── */
{
  const h = makeHost();
  let done = 0;
  h.player.speak('첫 문장?|둘째 문장.', 7, () => { done += 1; });
  const u = h.stats.utterances[0];
  u.onstart();
  h.player.cancelSpeech();
  check('cancelSpeech: 발화를 멈추고 idle·onDone·echo.clear', h.hostState.current === 'idle' && done === 1 && h.stats.synthCancelled >= 2 && h.player.isActive() === false, `done=${done} cancel=${h.stats.synthCancelled}`);
  check('cancelSpeech: echo.clear를 부르고 발화 이벤트를 끊는다', h.stats.echoClear >= 1 && u.onend === null);
}

/* ── 5) 신경망 TTS 재생: playing에서 speaking, 끝나면 완료 ── */
{
  const h = makeHost({ neural: true });
  let started = 0; let done = 0;
  h.player.speak('신경망 문장?', 7, () => { done += 1; }, { onStart: () => { started += 1; } });
  const audio = h.stats.audios[0];
  check('신경망 오디오를 꺼내 재생한다', Boolean(audio) && audio.played === 1 && h.stats.mouthPending[0] === '신경망 문장?');
  check('오디오 재생 전에는 thinking', h.hostState.current === 'thinking');
  audio.listeners.playing();
  check('playing → speaking·onStart·입모양·몸짓', h.hostState.current === 'speaking' && started === 1 && h.stats.mouthPlaying[0] === '신경망 문장?' && h.stats.gestures.join(',') === 'tilt');
  audio.onended();
  check('마지막 오디오가 끝나면 idle·onDone·echo guard', h.hostState.current === 'idle' && done === 1 && h.stats.echoArm === 1 && h.stats.echoSchedule === 1 && h.player.isActive() === false);
}

/* ── 6) 인사 첫 멘트 종료: 이어말 기다리면 thinking 유지 ── */
{
  const h = makeHost();
  h.hostState.greetingPending = true;
  h.player.speak('인사', 7, null, { greeting: true });
  const u = h.stats.utterances[0];
  u.onstart();
  u.onend();
  check('인사 첫 멘트 뒤 이어말 대기 중이면 thinking 유지', h.hostState.current === 'thinking', h.hostState.current);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
