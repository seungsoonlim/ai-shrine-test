/* TTS 재생 상태 기계: speak(문장 묶음 시작·취소·다음 문장·신경망 오디오·브라우저 목소리 대체).
   브라우저의 speechSynthesis·Audio·입모양·표정·상태 변경은 app이 host 콜백으로 주입한다.
   규칙: MODULARITY.md — modules/speech/, 400줄 이하 */
(function attachTtsPlayer(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const ttsRun = isNode ? require('./tts-run.js') : root.AIShrineTtsRun;
  const ttsUtterance = isNode ? require('./tts-utterance.js') : root.AIShrineTtsUtterance;
  const api = factory(ttsRun, ttsUtterance);
  if (isNode) module.exports = api;
  root.AIShrineTtsPlayer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildTtsPlayer(runTools, utteranceTools) {
  'use strict';

  const { detachUtterance, clearRunTimers, releaseRunMedia, notifyRunDone, notifySpeechStart } = runTools;
  const { buildUtterancePlan, gestureForPart, neuralGuardMs } = utteranceTools;

  /* host 콜백
     config, speechSynthesis(), makeUtterance(part), isTtsSupported(), isMuted(), isCallActive(), getCallToken(),
     getState(), setState(next), isGreetingPending(), speakableText(text), splitSentences(text), pauseAfter(part),
     pickKoreanVoice(), takeNeuralAudio(part), setTimer(fn, ms), clearTimer(id), revokeObjectUrl(url),
     echo: { clear, resetGuard, armAfterSpeech, scheduleAfterSpeech }, abortRecognition(),
     onMouthPart(part), onMouthNeuralPending(part, audio), onMouthNeuralPlaying(part, audio),
     onMouthFallbackText(text), onMouthClearAudio(), onMouthBoundary(charIndex), onFirstSound(), onGesture(kind) */
  function createTtsPlayer(host) {
    let ttsRun = null;

    const isActive = () => ttsRun !== null;

    /* 읽던 문장이 있으면 바로 멈추고, 대기 중인 다음 문장도 버린다 */
    function cancelSpeech() {
      host.echo.clear();
      const run = ttsRun;
      ttsRun = null;
      if (run) {
        clearRunTimers(run, host.clearTimer);
        detachUtterance(run.current);
        run.current = null;
        releaseRunMedia(run, { revokeObjectUrl: host.revokeObjectUrl });
        notifyRunDone(run);
      }

      if (host.isTtsSupported()) {
        try {
          host.speechSynthesis().cancel();
        } catch (error) {
          /* 합성 엔진이 없어도 자막은 그대로 둔다 */
        }
      }

      if (host.getState() === 'speaking') host.setState('idle');
    }

    function finishSpeech(run) {
      if (ttsRun !== run) return;
      clearRunTimers(run, host.clearTimer);
      run.current = null;
      releaseRunMedia(run, { revokeObjectUrl: host.revokeObjectUrl });
      ttsRun = null;
      if (host.isCallActive() && run.token === host.getCallToken()) {
        const state = host.getState();
        if (run.greeting && host.isGreetingPending()) {
          /* 인사 첫 멘트가 끝났고 이어말이 아직이면 '신령님을 부르는 중'으로 두어
             손님이 인사가 끝난 줄 알고 마이크를 누르는 일을 막는다 */
          if (state !== 'thinking') host.setState('thinking');
        } else if (state === 'speaking' || (state === 'thinking' && !run.greeting)) {
          /* 소리가 시작되지 못하고 끝난 경우에도 '말하는 중/부르는 중'에 머물지 않게 */
          host.setState('idle');
        }
      }
      notifyRunDone(run);
      /* 말이 끝난 뒤 0.5초는 조용히 기다렸다가 다시 듣는다(스피커 소리를 마이크로 다시 듣지 않게) */
      host.echo.armAfterSpeech();
      host.echo.scheduleAfterSpeech();
    }

    /* 현재 문장이 끝났을 때: 잠깐 쉬었다가 다음 문장을 읽는다 */
    function advanceSpeech(run, utterance) {
      if (ttsRun !== run || run.current !== utterance) return;

      detachUtterance(utterance);
      run.current = null;
      if (run.guard !== null) {
        host.clearTimer(run.guard);
        run.guard = null;
      }

      const finishedPart = run.parts[run.index];
      run.index += 1;
      if (run.index >= run.parts.length) {
        finishSpeech(run);
        return;
      }

      run.timer = host.setTimer(() => {
        run.timer = null;
        speakNextPart(run);
      }, host.pauseAfter(finishedPart));
    }

    function speakNextPart(run) {
      if (ttsRun !== run || !host.isCallActive() || run.token !== host.getCallToken()) return;
      if (run.index >= run.parts.length) {
        finishSpeech(run);
        return;
      }

      const part = run.parts[run.index];
      const utterance = host.makeUtterance(part);
      utterance.lang = host.config.TTS_LANG;

      /* 문장마다 높낮이와 속도를 아주 살짝씩 흔들어 같은 억양이 반복되지 않게 한다 */
      const plan = buildUtterancePlan(part, run.index, { rate: host.config.TTS_RATE, pitch: host.config.TTS_PITCH });
      utterance.rate = plan.rate;
      utterance.pitch = plan.pitch;

      const voice = host.pickKoreanVoice();
      if (voice) {
        try {
          utterance.voice = voice;
        } catch (error) {
          /* 목소리를 정하지 못하면 브라우저 기본 한국어 목소리로 읽는다 */
        }
      }

      run.current = utterance;

      /* 입모양은 이 문장의 글자를 따라간다. 브라우저가 글자 위치를 알려주면 그걸로 맞춘다 */
      host.onMouthPart(part);
      utterance.onboundary = (event) => {
        if (typeof event.charIndex === 'number') host.onMouthBoundary(event.charIndex);
      };

      utterance.onstart = () => {
        if (ttsRun !== run || run.current !== utterance) return;
        notifySpeechStart(run);
        if (host.getState() !== 'speaking') host.setState('speaking');
        host.onFirstSound();
        /* 묻는 문장이면 고개를 기울이고, 힘주는 문장이면 끄덕인다 */
        if (plan.gesture) host.onGesture(plan.gesture);
      };
      const handleEnd = () => advanceSpeech(run, utterance);
      utterance.onend = handleEnd;
      utterance.onerror = handleEnd;

      try {
        host.speechSynthesis().speak(utterance);
      } catch (error) {
        advanceSpeech(run, utterance);
        return;
      }

      /* 안전장치: 종료 이벤트를 놓친 브라우저에서도 다음 문장으로 넘어간다 */
      run.guard = host.setTimer(
        () => {
          run.guard = null;
          if (ttsRun !== run || run.current !== utterance) return;
          try {
            host.speechSynthesis().cancel();
          } catch (error) {
            /* 이미 끝난 소리는 무시한다 */
          }
          advanceSpeech(run, utterance);
        },
        plan.guardMs,
      );
    }

    /* 서버의 신경망 TTS로 문장을 하나씩 이어 읽는다.
       문장 오디오는 한꺼번에 병렬로 받기 시작해, 첫 문장이 끝날 때쯤 다음 문장은 이미 받아져 있다.
       소리가 실제로 나기 시작('playing')할 때 비로소 '말하는 중' 상태로 바꾼다.
       서버가 없거나 재생이 막히면 브라우저 목소리로 넘어간다. */
    function speakNeural(run, text) {
      let index = 0;
      let fellBack = false;

      const failToBrowser = () => {
        if (fellBack || ttsRun !== run) return;
        fellBack = true;
        host.onMouthClearAudio();
        releaseRunMedia(run, { revokeObjectUrl: host.revokeObjectUrl });
        run.index = index;
        if (host.isTtsSupported()) {
          host.onMouthFallbackText(run.parts.slice(index).join(' '));
          speakNextPart(run);
        } else {
          finishSpeech(run);
        }
      };

      const playPart = (i) => {
        if (ttsRun !== run) return;
        if (i >= run.parts.length) {
          finishSpeech(run);
          return;
        }
        index = i;
        const part = run.parts[i];
        const audio = host.takeNeuralAudio(part);
        run.audio = audio;
        if (!run.audios) run.audios = [];
        run.audios.push(audio);
        host.onMouthNeuralPending(part, audio);

        audio.onerror = failToBrowser;
        audio.onended = () => {
          audio.onended = null;
          audio.onerror = null;
          if (ttsRun !== run) return;
          if (i + 1 >= run.parts.length) {
            finishSpeech(run);
            return;
          }
          /* 문장 사이에 아주 짧게 쉰다 */
          run.timer = host.setTimer(() => {
            run.timer = null;
            playPart(i + 1);
          }, 130);
        };
        audio.addEventListener(
          'playing',
          () => {
            if (ttsRun !== run) return;
            notifySpeechStart(run);
            if (host.getState() !== 'speaking') host.setState('speaking');
            /* setState('speaking')이 입 타임라인을 새로 만들므로 오디오 연결을 다시 잡아 준다 */
            host.onMouthNeuralPlaying(part, audio);
            if (index === 0) host.onFirstSound();
            /* 묻는 말이면 고개를 살짝 기울여 말끝을 더한다 */
            if (gestureForPart(part) === 'tilt') host.onGesture('tilt');
          },
          { once: true },
        );

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(failToBrowser);
        }
      };

      /* 종료 이벤트를 놓쳤을 때를 대비한 안전장치 */
      run.guard = host.setTimer(() => finishSpeech(run), neuralGuardMs(text));
      playPart(0);
    }

    function speak(text, token, onDone, options) {
      const notify = typeof onDone === 'function' ? onDone : null;
      const settings = options || {};
      const wasSpeaking = ttsRun !== null;
      /* 앱이 말하는 동안(TTS 재생 중)에는 음성 인식을 끈다 — 자기 목소리를 손님 말로 받아쓰지 않게 */
      host.echo.clear();
      host.echo.resetGuard();
      host.abortRecognition();
      cancelSpeech();
      if (!host.isCallActive() || token !== host.getCallToken()) {
        if (notify) notify();
        return;
      }

      const spoken = host.speakableText(text);
      const parts = host.splitSentences(spoken);
      if (host.isMuted() || !spoken || !parts.length) {
        /* 소리가 안 나는 경우에도 자막·표정은 바로 보여 준다 */
        if (typeof settings.onStart === 'function') {
          try {
            settings.onStart();
          } catch (error) {
            /* 자막 쪽 오류로 통화를 막지 않는다 */
          }
        }
        host.setState('idle');
        if (notify) notify();
        host.echo.armAfterSpeech();
        host.echo.scheduleAfterSpeech();
        return;
      }

      const run = {
        token,
        parts,
        index: 0,
        timer: null,
        guard: null,
        current: null,
        controller: null,
        audio: null,
        audios: [],
        audioUrl: null,
        onDone: notify,
        doneNotified: false,
        onStart: typeof settings.onStart === 'function' ? settings.onStart : null,
        started: false,
        greeting: Boolean(settings.greeting),
      };
      ttsRun = run;
      /* 여기서는 '말하는 중'으로 바꾸지 않는다. 소리가 정말 시작될 때('playing'·onstart) 바꾼다 */
      if (host.getState() !== 'speaking' && host.getState() !== 'thinking') host.setState('thinking');

      const start = () => {
        if (ttsRun !== run) return;
        if (host.config.NEURAL_TTS_URL) speakNeural(run, spoken);
        else if (host.isTtsSupported()) speakNextPart(run);
        else {
          notifySpeechStart(run);
          finishSpeech(run);
        }
      };

      if (wasSpeaking) {
        /* 말을 끊은 직후 Chrome이 곧바로 다음 발화를 흘려보내는 경우가 있어 아주 짧게 쉰다 */
        run.timer = host.setTimer(() => {
          run.timer = null;
          start();
        }, 60);
        return;
      }
      start();
    }

    return { speak, cancelSpeech, isActive };
  }

  return { createTtsPlayer };
});
