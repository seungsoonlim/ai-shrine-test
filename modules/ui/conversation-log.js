/* 대화록(분석용 기록): 읽기·추가·통화 시간 표시·전체 내보내기(두 번 눌러 지우기), 남은 개수 안내.
   저장소·파일 내려받기·서버 기록 전송은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachConversationLog(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineConversationLog = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildConversationLog() {
  'use strict';

  function formatLogTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso || '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }

  /* els: { hint, clearBtn }
     host: logKey, logMax, getStorageItem(key), setStorageItem(key, value), removeStorageItem(key),
           getSessionId(), getCharacterName(), postLog(record), formatDuration(sec),
           BlobCtor, URLCtor, doc, openUrl(url), setTimer(fn, ms), getNow(), onHintRendered() */
  function createConversationLog({ els, host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    const key = host.logKey || 'ai-shrine:conversation-log';
    const max = typeof host.logMax === 'number' ? host.logMax : 300;
    let clearArmedUntil = 0;

    function read() {
      try {
        const raw = call('getStorageItem', key);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
      } catch (error) {
        return [];
      }
    }

    function syncHint() {
      if (!els || !els.hint) return;
      const count = read().length;
      if (els.clearBtn) els.clearBtn.disabled = count === 0;
      els.hint.textContent = count ? `이 브라우저에 남은 대화 ${count}개` : '아직 남은 대화가 없어요';
      call('onHintRendered');
    }

    /* 한 번의 주고받기(또는 오류)를 기록한다. 저장이 안 되어도 대화는 계속되어야 하므로 조용히 넘어간다 */
    function append(entry) {
      const record = Object.assign(
        { at: new Date().toISOString(), session: call('getSessionId'), character: call('getCharacterName') },
        entry,
      );
      try {
        const list = read();
        list.push(record);
        if (list.length > max) list.splice(0, list.length - max);
        call('setStorageItem', key, JSON.stringify(list));
      } catch (error) {
        /* 저장 공간 부족·차단: 기록만 건너뛴다 */
      }
      /* 로컬 서버(tts_server.py)로 열었으면 프로젝트 폴더 파일에도 남긴다. 배포 페이지에서는 조용히 실패한다 */
      call('postLog', record);
      syncHint();
    }

    /* 통화를 마칠 때 그 통화의 기록 모두에 통화 시간(초)을 붙인다. 대화록·분석에서 비용 계산의 기초로 쓴다 */
    function markSessionDuration(sessionId, durationSec) {
      try {
        const list = read();
        let changed = false;
        list.forEach((entry) => {
          if (entry.session === sessionId) {
            entry.durationSec = durationSec;
            changed = true;
          }
        });
        if (changed) call('setStorageItem', key, JSON.stringify(list));
      } catch (error) {
        /* 저장 실패해도 통화 종료는 계속한다 */
      }
    }

    function formatList(list) {
      const lines = [];
      let lastSession = null;
      list.forEach((entry) => {
        if (entry.session && entry.session !== lastSession) {
          lastSession = entry.session;
          const duration = Number(entry.durationSec) > 0 ? ` (통화 ${call('formatDuration', entry.durationSec)})` : '';
          lines.push(`===== 통화 ${formatLogTime(entry.session)}${duration} =====`);
        }
        lines.push(`[${formatLogTime(entry.at)}] 나: ${entry.user || ''}`);
        if (entry.answer) lines.push(`${entry.character || '선녀보살'}: ${entry.answer}`);
        if (entry.safety && entry.safety !== 'none') lines.push(`(안전 표시: ${entry.safety})`);
        if (entry.source) lines.push(`(경로: ${entry.source}${entry.prompt ? ` · 프롬프트 ${entry.prompt}` : ''})`);
        if (entry.error) lines.push(`(오류: ${entry.error})`);
        lines.push('');
      });
      return lines.join('\n');
    }

    function exportLog(sessionId, options = {}) {
      const all = read();
      /* 통화를 마칠 때 자동으로 부를 때는 이번 통화 것만, 버튼으로 부를 때는 전체를 내보낸다 */
      const list = sessionId ? all.filter((entry) => entry.session === sessionId) : all;
      if (!list.length) {
        if (els && els.hint && !options.auto) els.hint.textContent = '내려받을 대화가 아직 없어요. 통화를 한 번 한 뒤 다시 눌러 보세요';
        return;
      }
      const BlobCtor = host.BlobCtor;
      const URLUtil = host.URLCtor;
      const doc = host.doc;
      const blob = new BlobCtor([formatList(list)], { type: 'text/plain;charset=utf-8' });
      const url = URLUtil.createObjectURL(blob);
      const link = doc.createElement('a');
      link.href = url;
      link.download = `ai-shrine-대화록-${formatLogTime(new Date().toISOString()).replace(/[: ]/g, '-')}.txt`;
      doc.body.appendChild(link);
      link.click();
      link.remove();
      /* 모바일 브라우저는 download를 무시하고 아무 반응이 없을 수 있다: 새 탭에 글로 보여 준다 */
      if (!('download' in link)) call('openUrl', url);
      /* 바로 지우면 다운로드가 취소되는 브라우저가 있어 10초 뒤에 정리한다 */
      call('setTimer', () => URLUtil.revokeObjectURL(url), 10000);
      if (els && els.hint && !options.auto) els.hint.textContent = `대화록 ${list.length}개를 내려받았어요`;
    }

    /* 지우기는 되돌릴 수 없으니 두 번 눌러야 지운다 (3초 안에 다시 누르기) */
    function clear() {
      const now = typeof host.getNow === 'function' ? host.getNow() : Date.now();
      if (now > clearArmedUntil) {
        clearArmedUntil = now + 3000;
        if (els && els.hint) els.hint.textContent = '한 번 더 누르면 지워져요';
        return;
      }
      clearArmedUntil = 0;
      try {
        call('removeStorageItem', key);
      } catch (error) {
        /* 무시 */
      }
      syncHint();
    }

    return { read, append, markSessionDuration, formatList, exportLog, clear, syncHint };
  }

  return { formatLogTime, createConversationLog };
});
