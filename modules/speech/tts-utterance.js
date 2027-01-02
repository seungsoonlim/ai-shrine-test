/* TTS 문장 하나를 읽을 때의 계획(순수 함수): 높낮이·속도 흔들기, 묻는/힘주는 문장 몸짓, 안전장치 시간.
   브라우저 SpeechSynthesis·Audio는 app이 다룬다.
   규칙: MODULARITY.md — modules/speech/, 400줄 이하 */
(function attachTtsUtterance(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineTtsUtterance = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildTtsUtterance() {
  'use strict';

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  /* 문장마다 높낮이와 속도를 아주 살짝씩 흔들어 같은 억양이 반복되지 않게 한다.
     rate/pitch는 CONFIG 기본값, index는 이번 발화 묶음에서 문장 차례(0부터) */
  function buildUtterancePlan(part, index, { rate = 0.85, pitch = 0.8 } = {}) {
    const nudge = ((index % 3) - 1) * 0.012;
    const text = String(part || '');
    return {
      rate: clamp(rate + nudge * 0.5, 0.6, 1.4),
      pitch: clamp(pitch + nudge, 0.6, 1.4),
      gesture: gestureForPart(text),
      guardMs: Math.max(6000, text.length * 520 + 3000),
    };
  }

  /* 묻는 문장이면 고개를 기울이고, 힘주는 문장이면 끄덕인다 */
  function gestureForPart(part) {
    const text = String(part || '');
    if (/\?/.test(text)) return 'tilt';
    if (/!/.test(text)) return 'nod';
    return '';
  }

  /* 신경망 TTS 발화 묶음의 안전장치: 종료 이벤트를 놓쳐도 이 시간 뒤에는 끝난다 */
  function neuralGuardMs(text) {
    return Math.max(9000, String(text || '').length * 520 + 4000);
  }

  return { buildUtterancePlan, gestureForPart, neuralGuardMs };
});
