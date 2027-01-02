/* 말하는 동안 입 모양 타임라인(순수 함수): 글자 → 입 파츠 이름·지속 시간 목록.
   화면(DOM)과 오디오는 app이 다룬다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachMouthTimeline(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineMouthTimeline = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildMouthTimeline() {
  'use strict';

  /* 한글 중성 21개(ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ) → 입 파츠 이름
     입을 크게 벌리지 않고 담백하게: ㅏ/ㅓ 계열=중간, ㅐ/ㅔ/ㅣ=납작, ㅗ 계열=둥근, ㅜ 계열=오무린, ㅡ/ㅢ=살짝 */
  const VOWEL_MOUTH = Object.freeze([
    'mid', 'wide', 'mid', 'wide', 'mid', 'wide', 'mid', 'wide',
    'o', 'o', 'wide', 'o', 'o', 'u', 'u', 'wide',
    'u', 'u', 'small', 'small', 'wide',
  ]);
  /* ㅁ·ㅂ·ㅃ·ㅍ은 입술을 다무는 소리 (초성 6,7,8,17 / 받침 16,17,26) */
  const LIP_ONSET = Object.freeze([6, 7, 8, 17]);
  const LIP_CODA = Object.freeze([16, 17, 26]);
  /* 100ms 페이드와 어울리도록 짧게 깜박이는 값은 조금 늘렸다 */
  const MOUTH_MS = Object.freeze({ lip: 70, vowel: 140, coda: 80, gap: 90, comma: 130, stop: 220 });

  /* 글자를 읽는 순서대로 입 모양 목록을 만든다. ci는 원문에서 그 글자의 위치 */
  function buildMouthQueue(text) {
    const queue = [];
    let ci = 0;
    for (const ch of String(text || '')) {
      const start = ci;
      ci += ch.length;
      const push = (shape, ms) => queue.push({ shape, ms, ci: start });
      const code = ch.codePointAt(0);
      if (code >= 0xac00 && code <= 0xd7a3) {
        const syllable = code - 0xac00;
        const onset = Math.floor(syllable / 588);
        const vowel = Math.floor((syllable % 588) / 28);
        const coda = syllable % 28;
        if (LIP_ONSET.includes(onset)) push('closed', MOUTH_MS.lip);
        push(VOWEL_MOUTH[vowel] || 'small', MOUTH_MS.vowel);
        if (LIP_CODA.includes(coda)) push('closed', MOUTH_MS.coda);
        else if (coda) push('small', MOUTH_MS.coda);
      } else if (/[.!?…]/.test(ch)) {
        push('closed', MOUTH_MS.stop);
      } else if (/[,·~]/.test(ch)) {
        push('closed', MOUTH_MS.comma);
      } else if (/\s/.test(ch)) {
        push('closed', MOUTH_MS.gap);
      } else {
        /* 숫자·영문·기호는 읽는 소리가 달라도 입이 살짝 벌어진 모양으로 둔다 */
        push('small', 120);
      }
    }
    return queue;
  }

  /* 브라우저 음성의 경계 알림(charIndex)에 해당하는 queue 위치. 없으면 -1 */
  function findMouthIndex(queue, charIndex) {
    if (!Array.isArray(queue)) return -1;
    for (let i = 0; i < queue.length; i += 1) {
      if (queue[i].ci >= charIndex) return i;
    }
    return -1;
  }

  /* 신경망 TTS: 오디오 재생 비율(0~1)에 해당하는 queue 항목 */
  function mouthEntryAtRatio(queue, ratio) {
    if (!Array.isArray(queue) || !queue.length) return null;
    const safe = Math.min(1, Math.max(0, Number(ratio) || 0));
    return queue[Math.min(queue.length - 1, Math.floor(safe * queue.length))];
  }

  return { VOWEL_MOUTH, LIP_ONSET, LIP_CODA, MOUTH_MS, buildMouthQueue, findMouthIndex, mouthEntryAtRatio };
});
