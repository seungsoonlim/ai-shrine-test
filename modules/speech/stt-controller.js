/* 음성 인식(STT) 수명주기: 시작·중지·중단·토글·다시 말하기, 무음 타이머, 결과·오류 처리.
   브라우저 SpeechRecognition과 화면·통화 상태는 app이 host 콜백으로 주입한다.
   규칙: MODULARITY.md — modules/speech/, 400줄 이하 */
(function attachSttController(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const sttInput = isNode ? require('./stt-input.js') : root.AIShrineSttInput;
  const api = factory(sttInput);
  if (isNode) module.exports = api;
  root.AIShrineSttController = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildSttController(sttInput) {
  'use strict';

  const { collectRecognitionResults, createSilenceTimer, sttErrorMessage, sttNeedsCompose } = sttInput;

  /* host 콜백
     config, createRecognition(), isCallActive(), isSttSupported(), getState(), setState(next), isTtsActive(),
     cancelSpeech(), echo: { blocks({ ttsActive, fromUser }), clear(), resetGuard() },
     setTimer(fn, ms), clearTimer(id), fixText(text), copy(COPY),
     getGreetingPending(), clearGreetingPending(), abortActiveRequest(), clearNeuralPrefetch(),
     clearTransientHint(), hideErrorBox(), resetFailedText(), clearSafetyMarks(), showListeningUi(),
     setHeard(text, mode), showTransientHint(message, ms), setComposeOpen(open, options),
     restoreCaptionAfterInterim(), startUserTurn(text), resetLastUserText() */
  function createSttController(host) {
    let activeRecognition = null;
    let releaseRequested = false;
    let sttError = null;
    let sttErrorType = null;
    let sttTranscript = '';
    let sttInterim = '';

    const isListening = () => activeRecognition !== null;

    /* 말이 멈추면 스스로 듣기를 끝내고 결과를 보낸다 */
    const silence = createSilenceTimer({
      setTimeoutFn: (fn, ms) => host.setTimer(fn, ms),
      clearTimeoutFn: (id) => host.clearTimer(id),
      onSilence: () => { if (activeRecognition) stop(); },
    });

    function abort() {
      const recognition = activeRecognition;
      activeRecognition = null;
      releaseRequested = false;
      silence.clear();
      if (!recognition) return;
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.abort();
      } catch (error) {
        /* 이미 멈춘 인식기는 무시한다 */
      }
    }

    function stop() {
      if (!activeRecognition || releaseRequested) return;
      releaseRequested = true;
      try {
        activeRecognition.stop();
      } catch (error) {
        abort();
        host.setState('idle');
        host.restoreCaptionAfterInterim();
      }
    }

    /* 마이크 탭: 듣고 있지 않으면 듣기 시작, 듣는 중이면 바로 멈춰서 보낸다 */
    function toggle() {
      if (!host.isCallActive() || !host.isSttSupported()) return;
      if (activeRecognition) {
        stop();
        return;
      }
      begin({ fromUser: true });
    }

    /* "다시 말하기": 잘못 들린 '나'의 말을 지우고 새로 듣는다 */
    function resay() {
      if (!host.isCallActive() || !host.isSttSupported()) return;
      if (activeRecognition) {
        stop();
        return;
      }
      if (host.getGreetingPending()) {
        host.clearGreetingPending();
        host.abortActiveRequest();
        host.clearNeuralPrefetch();
      } else if (host.getState() === 'thinking' && !host.isTtsActive()) {
        /* 답을 만드는 중이면 그 요청을 버리고 다시 듣는다 */
        host.abortActiveRequest();
        host.setState('idle');
      }
      host.resetLastUserText();
      host.setHeard('', 'user');
      begin({ fromUser: true });
    }

    function begin(options = {}) {
      if (!host.isCallActive() || !host.isSttSupported()) return;
      if (host.getState() === 'listening' || activeRecognition) return;
      const fromUser = options && options.fromUser === true;
      /* 앱이 말하는 동안(TTS 재생 중)과 말이 끝난 뒤 0.5초는 듣지 않는다. 손님이 마이크를 누른 경우만 예외 */
      if (host.echo.blocks({ ttsActive: host.isTtsActive() || host.getState() === 'speaking', fromUser })) return;
      host.echo.clear();
      /* 인사 이어말을 기다리는 중이면 손님이 먼저 말해도 된다: 이어말 요청을 버리고 듣는다 */
      if (host.getGreetingPending()) {
        host.clearGreetingPending();
        host.abortActiveRequest();
        host.clearNeuralPrefetch();
      } else if (host.getState() === 'thinking' && !host.isTtsActive()) {
        /* 아직 답을 만드는 중이면 막는다. 소리만 받아 오는 중이면 손님이 말을 끊어도 된다 */
        return;
      }

      /* 손님이 마이크를 누르면 TTS를 먼저 멈추고 인식을 시작한다(남은 echo guard도 무시) */
      if (host.getState() === 'speaking' || host.isTtsActive()) host.cancelSpeech();
      if (fromUser) host.echo.resetGuard();
      host.clearTransientHint();

      host.hideErrorBox();
      host.resetFailedText();
      host.clearSafetyMarks();

      let recognition;
      try {
        recognition = host.createRecognition();
      } catch (error) {
        host.setState('idle');
        host.showTransientHint(host.copy.sttGeneric, 3500);
        return;
      }

      activeRecognition = recognition;
      releaseRequested = false;
      sttError = null;
      sttErrorType = null;
      sttTranscript = '';
      sttInterim = '';

      /* 음성 인식 언어는 항상 한국어(ko-KR)로 고정한다 — 다른 언어로 받아쓰지 않게 */
      recognition.lang = host.config.STT_LANG;
      /* 한 번 탭하면 듣기 시작한다. 말이 멈추면 우리 타이머가 끝내고, 결과는 onend에서 보낸다 */
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        if (recognition !== activeRecognition) return;
        /* 앱이 말하는 중이거나 echo guard 시간이면 앱 목소리를 손님 말로 받아쓰지 않는다 */
        if (host.echo.blocks({ ttsActive: host.isTtsActive() })) return;

        const collected = collectRecognitionResults(event.results);
        sttTranscript = collected.transcript;
        sttInterim = collected.interim;
        host.setHeard(collected.liveText || host.copy.sttPlaceholder, 'live');
        /* 말이 이어지는 동안은 타이머를 미룬다 */
        silence.arm(host.config.STT_SILENCE_MS);
      };

      recognition.onerror = (event) => {
        if (recognition !== activeRecognition) return;
        const code = event && event.error ? event.error : 'unknown';
        if (code === 'aborted') return;

        sttErrorType = code;
        sttError = sttErrorMessage(code, host.copy);
      };

      recognition.onend = () => {
        if (recognition !== activeRecognition) return;
        activeRecognition = null;
        releaseRequested = false;
        silence.clear();

        const spoken = host.fixText(`${sttTranscript} ${sttInterim}`.replace(/\s+/g, ' ').trim());

        if (sttError) {
          const errorType = sttErrorType;
          const message = sttError;
          host.setState('idle');
          host.restoreCaptionAfterInterim();
          if (sttNeedsCompose(errorType)) {
            host.setComposeOpen(true, { focus: false });
          }
          host.showTransientHint(message, 5200);
          return;
        }

        if (spoken) {
          host.startUserTurn(spoken);
          return;
        }

        host.setState('idle');
        host.restoreCaptionAfterInterim();
        host.showTransientHint(host.copy.noSpeech, 3200);
      };

      /* 버튼을 누른 순간 바로 '듣는 중'으로 보여 준다 */
      host.showListeningUi();
      host.setHeard(host.copy.sttPlaceholder, 'live');
      host.setState('listening');

      try {
        recognition.start();
        /* 아직 아무 말도 안 들렸을 때는 넉넉히 기다린다 */
        silence.arm(host.config.STT_START_TIMEOUT_MS);
      } catch (error) {
        activeRecognition = null;
        silence.clear();
        host.setState('idle');
        host.restoreCaptionAfterInterim();
        host.showTransientHint(host.copy.sttGeneric, 3600);
      }
    }

    return { begin, abort, stop, toggle, resay, isListening };
  }

  return { createSttController };
});
