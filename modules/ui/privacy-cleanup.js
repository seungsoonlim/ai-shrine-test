/* 통화가 끝나면 손님이 넣어 둔 실명·한자를 브라우저 저장소와 대화록에서 지운다.
   생년월일·반려동물 종류 같은 나머지 정보는 그대로 둔다.
   저장소·메모리·화면 입력칸은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachPrivacyCleanup(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const namingPrep = isNode ? require('../rules/naming-prep.js') : root.AIShrineNamingPrep;
  const api = factory(namingPrep);
  if (isNode) module.exports = api;
  root.AIShrinePrivacyCleanup = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildPrivacyCleanup(namingPrep) {
  'use strict';

  const parsePrepName = namingPrep.parsePrepName;

  /* host: keys { profileKey, prepKey, logKey, lastCallKey }, getProfileName(), getPrep(),
     getCurrentFullName(), getCurrentName(), getItem(key), setItem(key, value),
     getHistory(), clearMemory(), clearInputs(), onDone() */
  function createPrivacyCleanup({ host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    const keys = host.keys || {};

    function forgetStoredRealName() {
      const tokens = new Set();
      const addToken = (raw, minLen = 2) => {
        const value = String(raw || '').replace(/\s+/g, ' ').trim();
        if (!value) return;
        if (value.length >= minLen) tokens.add(value);
        const withoutNim = value.replace(/님$/, '').trim();
        if (withoutNim.length >= minLen) tokens.add(withoutNim);
        const parsed = parsePrepName(withoutNim);
        if (parsed.given && parsed.given.length >= minLen) tokens.add(parsed.given);
      };

      addToken(call('getProfileName'));
      const prep = call('getPrep') || { name: '', hanja: '' };
      addToken(prep.name);
      addToken(call('getCurrentFullName'));
      addToken(call('getCurrentName'));
      Array.from(String(prep.hanja || '')).forEach((ch) => {
        if (/[\u4e00-\u9fff]/.test(ch)) tokens.add(ch);
      });

      const list = Array.from(tokens).sort((a, b) => b.length - a.length);
      const scrub = (value) => {
        if (typeof value !== 'string' || !value) return value;
        return list.reduce((text, token) => text.split(token).join('○○'), value);
      };

      try {
        /* 이름 칸 비우기 — 생년월일·종류 등 나머지는 유지 */
        const rawProfile = call('getItem', keys.profileKey);
        if (rawProfile) {
          const next = Object.assign({}, JSON.parse(rawProfile), { name: '' });
          call('setItem', keys.profileKey, JSON.stringify(next));
        }
        const rawPrep = call('getItem', keys.prepKey);
        if (rawPrep) {
          const next = Object.assign({}, JSON.parse(rawPrep), { name: '', hanja: '' });
          call('setItem', keys.prepKey, JSON.stringify(next));
        }
        /* 대화록·지난 통화에 이미 남은 이름은 ○○로 가린다 */
        const rawLog = call('getItem', keys.logKey);
        if (rawLog && list.length) {
          const log = JSON.parse(rawLog);
          if (Array.isArray(log)) {
            let changed = false;
            log.forEach((entry) => {
              if (!entry || typeof entry !== 'object') return;
              ['user', 'answer', 'error'].forEach((key) => {
                if (typeof entry[key] === 'string') {
                  const masked = scrub(entry[key]);
                  if (masked !== entry[key]) {
                    entry[key] = masked;
                    changed = true;
                  }
                }
              });
            });
            if (changed) call('setItem', keys.logKey, JSON.stringify(log));
          }
        }
        const rawLast = call('getItem', keys.lastCallKey);
        if (rawLast && list.length) {
          const last = JSON.parse(rawLast);
          if (last && typeof last.topics === 'string') {
            const masked = scrub(last.topics);
            if (masked !== last.topics) {
              call('setItem', keys.lastCallKey, JSON.stringify(Object.assign({}, last, { topics: masked })));
            }
          }
        }
      } catch (error) {
        /* 저장소를 못 읽어도 통화 종료는 계속한다 */
      }

      /* 화면 입력칸과 메모리 기록도 비운다 */
      call('clearInputs');
      const history = call('getHistory');
      if (Array.isArray(history)) {
        history.forEach((m) => {
          if (m && typeof m.content === 'string') m.content = scrub(m.content);
        });
      }
      call('clearMemory');
      call('onDone');
    }

    return { forgetStoredRealName };
  }

  return { createPrivacyCleanup };
});
