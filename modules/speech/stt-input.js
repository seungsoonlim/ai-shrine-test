/* 음성 인식(STT) 입력 보조(순수): 인식 결과 이벤트에서 최종·중간 문장을 모으고,
   말이 멈추는지 재는 무음 타이머를 다룬다. 타이머·콜백은 app이 주입한다.
   규칙: MODULARITY.md — modules/speech/, 400줄 이하 */
(function attachSttInput(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineSttInput = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildSttInput() {
  'use strict';

  /* SpeechRecognition onresult의 event.results에서 최종 문장(finalText)과 중간 문장(interim)을 모은다.
     liveText는 '듣는 중' 자막에 보여 줄 합친 문장이다 */
  function collectRecognitionResults(results) {
    let finalText = '';
    let interimText = '';
    const list = results || [];
    for (let i = 0; i < list.length; i += 1) {
      const result = list[i];
      const alternative = result && result[0];
      const piece = alternative && alternative.transcript ? alternative.transcript : '';
      if (result && result.isFinal) {
        finalText += (finalText ? ' ' : '') + piece.trim();
      } else {
        interimText += piece;
      }
    }
    const transcript = finalText.trim();
    const interim = interimText.trim();
    const liveText = `${transcript} ${interim}`.replace(/\s+/g, ' ').trim();
    return { transcript, interim, liveText };
  }

  /* SpeechRecognition 오류 코드를 화면에 보여 줄 문구로 바꾼다. copy는 app의 COPY */
  function sttErrorMessage(code, copy = {}) {
    if (code === 'no-speech') return copy.noSpeech || '';
    if (code === 'not-allowed' || code === 'service-not-allowed') return copy.permissionDenied || '';
    if (code === 'audio-capture') return copy.audioCapture || '';
    if (code === 'network') return copy.sttNetwork || '';
    return copy.sttGeneric || '';
  }

  /* 마이크 권한·장치 문제는 문자 입력창을 열어 준다 */
  function sttNeedsCompose(code) {
    return code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture';
  }

  /* 말이 멈추면 onSilence를 부른다. 새로 arm하면 이전 타이머는 지운다 */
  function createSilenceTimer({ setTimeoutFn, clearTimeoutFn, onSilence } = {}) {
    let timerId = null;

    const clear = () => {
      if (timerId !== null) {
        clearTimeoutFn(timerId);
        timerId = null;
      }
    };

    const arm = (delay) => {
      clear();
      timerId = setTimeoutFn(() => {
        timerId = null;
        if (typeof onSilence === 'function') onSilence();
      }, delay);
    };

    return { arm, clear, hasPending: () => timerId !== null };
  }

  return { collectRecognitionResults, createSilenceTimer, sttErrorMessage, sttNeedsCompose };
});
