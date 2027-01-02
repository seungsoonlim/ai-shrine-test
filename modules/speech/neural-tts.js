/* 신경망 TTS(Worker) 오디오 미리 받기·보관·꺼내기.
   Audio 생성·URL·목소리 프로필·음소거 여부·문장 나누기는 app이 함수로 주입한다(모듈은 DOM·window를 직접 쓰지 않는다).
   규칙: MODULARITY.md — modules/speech/, 400줄 이하 */
(function attachNeuralTts(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineNeuralTts = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildNeuralTts() {
  'use strict';

  /* ttsUrl: Worker TTS 주소
     audioFactory(): 새 Audio 객체(테스트에서는 가짜)
     getVoiceProfile(): 캐릭터별 목소리 프로필(없으면 '')
     isMuted(): 음소거면 미리 받지 않는다
     getParts(text): 읽을 문장 배열(없으면 그대로 한 조각) */
  function createNeuralTts({ ttsUrl = '', audioFactory, getVoiceProfile, isMuted, getParts } = {}) {
    const cache = new Map();

    /* 캐릭터별 TTS 목소리 프로필을 Worker에 넘긴다. 선녀보살은 기존 기본값(순복) 그대로 */
    function urlFor(text, profile) {
      const params = new URLSearchParams({ text });
      if (profile) params.set('voice', profile);
      return `${ttsUrl}?${params.toString()}`;
    }

    function makeAudio(part) {
      const audio = audioFactory();
      audio.preload = 'auto';
      audio.src = urlFor(part, typeof getVoiceProfile === 'function' ? getVoiceProfile() : '');
      return audio;
    }

    /* 곧 이어 읽을 문장의 TTS 오디오를 미리 받아 둔다. 같은 문장은 한 번만 받는다 */
    function prefetch(text) {
      if (!ttsUrl || (typeof isMuted === 'function' && isMuted())) return;
      const parts = typeof getParts === 'function' ? getParts(text) : [String(text || '')];
      parts.forEach((part) => {
        if (!part || cache.has(part)) return;
        const audio = makeAudio(part);
        try {
          audio.load();
        } catch (error) {
          /* 미리 못 받아도 재생할 때 다시 요청한다 */
        }
        cache.set(part, audio);
      });
    }

    function clear() {
      cache.forEach((audio) => {
        try {
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        } catch (error) {
          /* 이미 끝난 오디오는 무시한다 */
        }
      });
      cache.clear();
    }

    /* 미리 받아 둔 오디오가 있으면 꺼내 쓰고(캐시에서 제거), 없으면 새로 만든다 */
    function take(part) {
      const cached = cache.get(part);
      if (cached) {
        cache.delete(part);
        return cached;
      }
      return makeAudio(part);
    }

    return { urlFor, prefetch, clear, take, size: () => cache.size };
  }

  return { createNeuralTts };
});
