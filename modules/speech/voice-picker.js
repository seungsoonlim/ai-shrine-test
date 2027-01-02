/* 브라우저 TTS 목소리 고르기(순수 함수): 한국어 목소리 중 우선순위가 높은 하나를 고른다.
   목소리 목록은 인자로 받고, 브라우저 API는 app이 다룬다.
   규칙: MODULARITY.md — modules/speech/, 400줄 이하 */
(function attachVoicePicker(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineVoicePicker = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildVoicePicker() {
  'use strict';

  /* 한국어 목소리 우선순위: 온라인·신경망(Natural) 계열을 먼저, 그다음 기본 목소리 */
  const KOREAN_VOICE_PRIORITY = [
    /^Google\s*한국/i, // Chrome: 'Google 한국의'
    /SunHi.*Online/i, // Edge/Windows: 'Microsoft SunHi Online (Natural) - Korean (Korea)'
    /InJoon.*Online/i, // Edge/Windows: 'Microsoft InJoon Online (Natural) - Korean (Korea)'
    /(Heami|BongJin|GookMin|JiMin|SeoHyeon|Yuna|DaeJun).*(Natural|Online)/i,
    /Natural/i, // 이름에 Natural이 붙은 다른 한국어 신경망 목소리
    /Online/i, // 온라인 계열
    /^Google/i, // Chrome의 다른 한국어 목소리
    /SunHi|Heami|Yuna|Korean/i, // Windows 기본 목소리
  ];

  function koreanVoiceScore(voice) {
    const name = voice && voice.name ? voice.name : '';
    for (let i = 0; i < KOREAN_VOICE_PRIORITY.length; i += 1) {
      if (KOREAN_VOICE_PRIORITY[i].test(name)) return KOREAN_VOICE_PRIORITY.length - i;
    }
    return 0;
  }

  /* 목록에서 한국어(ko, ko-KR 등) 목소리만 골라 점수가 가장 높은 것을 고른다. 없으면 null */
  function pickKoreanVoice(voices) {
    const list = Array.isArray(voices) ? voices : [];
    const koreanVoices = list.filter((voice) => /^ko([-_]|$)/i.test(voice && voice.lang ? voice.lang : ''));
    if (!koreanVoices.length) return null;

    let best = null;
    let bestScore = 0;
    koreanVoices.forEach((voice) => {
      const score = koreanVoiceScore(voice);
      if (score > bestScore) {
        best = voice;
        bestScore = score;
      }
    });
    if (best) return best;
    return koreanVoices.find((voice) => /^ko[-_]KR$/i.test(voice.lang)) || koreanVoices[0];
  }

  return { KOREAN_VOICE_PRIORITY, koreanVoiceScore, pickKoreanVoice };
});
