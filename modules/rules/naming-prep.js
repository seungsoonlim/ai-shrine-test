/* 작명 준비(통화 전 입력): 저장소 읽기·저장, 적어 둔 이름을 성씨/이름으로 나누기, 음절별 한자 후보 고르기.
   저장소 접근은 app이 넘긴다.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachNamingPrep(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const namingText = isNode ? require('./naming-text.js') : root.AIShrineNamingText;
  const api = factory(namingText);
  if (isNode) module.exports = api;
  root.AIShrineNamingPrep = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildNamingPrep(namingText) {
  'use strict';

  const SURNAME_HANJA = namingText.SURNAME_HANJA;

  function parsePrepName(raw) {
    const compact = String(raw || '').replace(/\s+/g, '');
    if (!compact || !/^[가-힣]{2,4}$/.test(compact)) return { name: compact, surname: '', given: '', surnameFound: false };
    const surname = Object.keys(SURNAME_HANJA).sort((a, b) => b.length - a.length)
      .find((s) => compact.startsWith(s) && compact.length > s.length) || '';
    return { name: compact, surname, given: surname ? compact.slice(surname.length) : compact, surnameFound: Boolean(surname) };
  }

  function hanjaOptionsForSyllable(syllable, hanjaMap, isSurname, surname, givenData) {
    if (isSurname && surname && SURNAME_HANJA[surname]) {
      return (SURNAME_HANJA[surname] || []).filter((ch) => hanjaMap[ch] && hanjaMap[ch].w && hanjaMap[ch].m);
    }
    /* 이름 목록에 자주 나오는 한자를 먼저 보여 준다(희귀 글자가 앞에 오지 않게) */
    if (givenData && !givenData._hanjaPop) {
      const pop = new Map();
      (givenData.given || []).forEach((item) => (item.hanja || []).forEach((pair) => pair.forEach((ch) => pop.set(ch, (pop.get(ch) || 0) + 1))));
      givenData._hanjaPop = pop;
    }
    const pop = (givenData && givenData._hanjaPop) || new Map();
    const hits = Object.entries(hanjaMap).filter(([, e]) => Array.isArray(e.r) && e.r.includes(syllable)
      && e.w && Array.isArray(e.m) && e.m.length && e.j);
    hits.sort((a, b) => (pop.get(b[0]) || 0) - (pop.get(a[0]) || 0) || a[1].w - b[1].w);
    return hits.slice(0, 8).map(([ch]) => ch);
  }

  /* host: getItem(key), setItem(key, value) */
  function createPrepStore({ storageKey, host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);

    function read() {
      try {
        const raw = call('getItem', storageKey);
        const obj = raw ? JSON.parse(raw) : null;
        if (!obj || typeof obj !== 'object') return { name: '', hanja: '', petKind: '' };
        return { name: String(obj.name || '').slice(0, 8), hanja: String(obj.hanja || '').slice(0, 8), petKind: String(obj.petKind || '') };
      } catch (error) {
        return { name: '', hanja: '', petKind: '' };
      }
    }

    function save(patch) {
      const current = read();
      const next = Object.assign({}, current, patch);
      try {
        call('setItem', storageKey, JSON.stringify(next));
      } catch (error) {
        /* 저장 못 해도 이번 화면 입력은 유지 */
      }
    }

    return { read, save };
  }

  return { parsePrepName, hanjaOptionsForSyllable, createPrepStore };
});
