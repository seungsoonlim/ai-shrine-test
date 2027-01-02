/* 기록 탭: 이 브라우저에 남은 대화(최근 것이 위)를 목록으로 그린다.
   저장소 읽기·시간 표시는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachRecordList(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineRecordList = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildRecordList() {
  'use strict';

  /* els: { list }, doc: document(또는 가짜), getList(): 대화록 배열, formatTime(at): 표시 문자열 */
  function createRecordList({ els, doc = typeof document !== 'undefined' ? document : null, getList, formatTime } = {}) {
    function make(tag, className, text) {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    }

    function render() {
      if (!els || !els.list) return;
      const raw = typeof getList === 'function' ? getList() : [];
      const list = Array.isArray(raw) ? raw : [];
      if (!list.length) {
        els.list.replaceChildren(make('p', 'record-empty', '통화를 마치면 여기에 지난 이야기가 쌓여요.'));
        return;
      }
      els.list.replaceChildren();
      list
        .slice()
        .reverse()
        .forEach((entry) => {
          if (!entry || typeof entry !== 'object') return;
          const item = make('article', 'record-item');
          const meta = make('div', 'record-meta');
          meta.append(make('span', 'record-time', typeof formatTime === 'function' ? formatTime(entry.at) : ''));
          if (entry.source === '인사') meta.append(make('span', '', '첫 인사'));
          item.append(meta);
          if (entry.user && entry.user !== '(통화 시작)') {
            item.append(make('p', 'record-text', `나: ${entry.user}`));
          }
          if (entry.answer) {
            item.append(make('p', 'record-text', `${entry.character || '선녀보살'}: ${entry.answer}`));
          } else if (entry.error) {
            item.append(make('p', 'record-text is-error', '이 말에는 답을 받지 못했어요.'));
          }
          els.list.append(item);
        });
    }

    return { render };
  }

  return { createRecordList };
});
