/* 자기 목소리 인식(echo) 방지: 앱이 말하는 중과 말이 끝난 뒤 guardMs 동안은 듣지 않고,
   말이 끝나면 guardMs 뒤에 다시 듣도록 예약하는 작은 상태 기계.
   타이머·시계·조건은 app이 함수로 주입한다(DOM·window를 직접 쓰지 않는다).
   규칙: MODULARITY.md — modules/speech/, 400줄 이하 */
(function attachEchoGuard(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineEchoGuard = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildEchoGuard() {
  'use strict';

  /* guardMs: 말이 끝난 뒤 기다리는 시간(ms)
     now/setTimer/clearTimer: 시계·타이머(테스트에서는 가짜)
     canSchedule(): 지금 자동 듣기를 예약해도 되는지, canListen(): 예약 시각에 실제로 들어도 되는지
     onAutoListen(): 자동으로 듣기를 켜는 콜백 */
  function createEchoGuard({ guardMs = 500, now, setTimer, clearTimer, canSchedule, canListen, onAutoListen } = {}) {
    let guardUntil = 0;
    let timerId = null;

    const clear = () => {
      if (timerId !== null) {
        clearTimer(timerId);
        timerId = null;
      }
    };

    /* 이때는 저절로 듣지 않는다: 앱이 말하는 중이거나(TTS 재생), 말이 끝난 뒤 guardMs 안. 손님이 마이크를 누른 경우는 예외 */
    const blocks = ({ ttsActive = false, fromUser = false } = {}) => {
      if (fromUser) return false;
      return Boolean(ttsActive) || now() < guardUntil;
    };

    /* 말이 끝난 순간부터 guardMs를 잰다 */
    const armAfterSpeech = () => {
      guardUntil = now() + guardMs;
      return guardUntil;
    };

    const resetGuard = () => {
      guardUntil = 0;
    };

    /* 말이 끝나고 guardMs 뒤에 듣기를 다시 켠다(스피커 소리를 마이크로 다시 듣지 않게) */
    const scheduleAfterSpeech = () => {
      clear();
      if (typeof canSchedule === 'function' && !canSchedule()) return false;
      timerId = setTimer(() => {
        timerId = null;
        if (typeof canListen === 'function' && !canListen()) return;
        guardUntil = 0;
        if (typeof onAutoListen === 'function') onAutoListen();
      }, guardMs);
      return true;
    };

    return {
      blocks,
      clear,
      armAfterSpeech,
      resetGuard,
      scheduleAfterSpeech,
      getGuardUntil: () => guardUntil,
      hasPendingTimer: () => timerId !== null,
    };
  }

  return { createEchoGuard };
});
