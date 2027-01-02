/* 작명 자료(naming/) 불러오기: 한자·81수리·소리오행·이름 목록·반려동물 이름을 한 번만 받아 캐시한다.
   앱 시작 뒤 필요할 때 부르고, 실패하면 빈 자료로 대신해 상담은 계속된다.
   네트워크(fetch)는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachNamingData(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineNamingData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildNamingData() {
  'use strict';

  const EMPTY_DATA = Object.freeze({ hanja: {}, suri: [], sound: null, given: [], pure: [], plain: [], pet: [] });
  const FILES = Object.freeze([
    'naming/hanja.json',
    'naming/suri81.json',
    'naming/sound.json',
    'naming/given-names.json',
    'naming/pet-names.json',
  ]);

  /* host: fetchJson(url) → 자료 또는 null, onLoaded(data) */
  function createNamingLoader({ host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    let namingDataPromise = null;
    let cache = null;

    function fetchSafe(url) {
      try {
        if (typeof host.fetchJson === 'function') return Promise.resolve(call('fetchJson', url)).catch(() => null);
      } catch (error) {
        return Promise.resolve(null);
      }
      return null;
    }

    function load() {
      if (!namingDataPromise) {
        if (typeof host.fetchJson !== 'function') {
          namingDataPromise = Promise.resolve(Object.assign({}, EMPTY_DATA));
          return namingDataPromise;
        }
        namingDataPromise = Promise.all(FILES.map(fetchSafe))
          .then(([hanja, suri, sound, given, pet]) => {
            const data = {
              hanja: (hanja && hanja.chars) || {},
              suri: (suri && suri.numbers) || [],
              sound: sound || null,
              given: (given && Array.isArray(given.names)) ? given.names : [],
              pure: (given && Array.isArray(given.pure)) ? given.pure : [],
              plain: (given && Array.isArray(given.plain)) ? given.plain : [],
              pet: (pet && Array.isArray(pet.names)) ? pet.names : [],
            };
            cache = data;
            call('onLoaded', data);
            return data;
          })
          .catch(() => ({ hanja: {}, suri: [], sound: null, given: [], pure: [], plain: [], pet: [] }));
      }
      return namingDataPromise;
    }

    function reset() {
      namingDataPromise = null;
      cache = null;
    }

    return { load, reset, getCache: () => cache };
  }

  return { FILES, EMPTY_DATA, createNamingLoader };
});
