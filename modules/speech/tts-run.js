/* TTS 발화 묶음(run) 하나를 정리하고 알리는 작은 도우미(순수에 가까움):
   발화 이벤트 떼기, 타이머 지우기, 오디오·요청 정리, 완료·첫 소리 알림.
   타이머·URL 해제는 app이 함수로 주입한다.
   규칙: MODULARITY.md — modules/speech/, 400줄 이하 */
(function attachTtsRun(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineTtsRun = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildTtsRun() {
  'use strict';

  /* 발화가 끝나거나 취소될 때 남은 이벤트가 다시 불리지 않게 끊는다 */
  function detachUtterance(utterance) {
    if (!utterance) return;
    utterance.onstart = null;
    utterance.onend = null;
    utterance.onerror = null;
    utterance.onboundary = null;
    utterance.onpause = null;
    utterance.onresume = null;
  }

  /* 다음 문장 예약 타이머(run.timer)와 안전장치(run.guard)를 지운다 */
  function clearRunTimers(run, clearTimeoutFn) {
    if (!run) return;
    if (run.timer !== null && run.timer !== undefined) {
      if (typeof clearTimeoutFn === 'function') clearTimeoutFn(run.timer);
      run.timer = null;
    }
    if (run.guard !== null && run.guard !== undefined) {
      if (typeof clearTimeoutFn === 'function') clearTimeoutFn(run.guard);
      run.guard = null;
    }
  }

  /* 그 발화 묶음이 쓰던 요청·오디오·오디오 주소를 정리한다 */
  function releaseRunMedia(run, { revokeObjectUrl } = {}) {
    if (!run) return;
    if (run.controller) {
      try {
        run.controller.abort();
      } catch (error) {
        /* 이미 끝난 요청은 무시한다 */
      }
      run.controller = null;
    }
    /* 문장마다 만든 오디오를 모두 정리한다 */
    const audios = new Set(run.audios || []);
    if (run.audio) audios.add(run.audio);
    audios.forEach((audio) => {
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load(); // 남은 스트림 연결을 끊는다
      } catch (error) {
        /* 이미 끝난 소리는 무시한다 */
      }
    });
    run.audio = null;
    run.audios = [];
    if (run.audioUrl) {
      try {
        if (typeof revokeObjectUrl === 'function') revokeObjectUrl(run.audioUrl);
      } catch (error) {
        /* 이미 해제된 주소는 무시한다 */
      }
      run.audioUrl = null;
    }
  }

  /* 한 번의 발화 묶음이 끝났을 때(정상 종료·중단 포함) 기다리던 쪽에 한 번만 알린다 */
  function notifyRunDone(run) {
    if (!run || run.doneNotified) return;
    run.doneNotified = true;
    if (typeof run.onDone === 'function') {
      const callback = run.onDone;
      run.onDone = null;
      try {
        callback();
      } catch (error) {
        /* 알림 쪽 오류로 재생 정리를 막지 않는다 */
      }
    }
  }

  /* 말소리가 실제로 나기 시작한 순간(첫 재생)에 한 번만 알린다.
     자막·표정은 이때 띄운다 — 소리보다 자막이 먼저 뜨면 "말하는 중"인데 조용한 구간이 생긴다 */
  function notifySpeechStart(run) {
    if (!run || run.started) return;
    run.started = true;
    if (typeof run.onStart !== 'function') return;
    const callback = run.onStart;
    run.onStart = null;
    try {
      callback();
    } catch (error) {
      /* 자막 쪽 오류로 말을 막지 않는다 */
    }
  }

  return { detachUtterance, clearRunTimers, releaseRunMedia, notifyRunDone, notifySpeechStart };
});
