/* 탭 전환: 탭 버튼 상태(aria-selected·tabIndex·포커스)와 패널 표시/스크롤을 맞춘다.
   탭 버튼·패널·렌더 콜백은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachTabs(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineTabs = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildTabs() {
  'use strict';

  /* buttons: 탭 버튼 배열(dataset.tab), panels: { 이름: 요소 }, tabNames: 허용 탭 이름 배열
     getActiveTab(), setActiveTab(name), onRendered(name) — 탭 뒤 내용을 그리는 콜백 */
  function createTabs({ buttons = [], panels = {}, tabNames = [], getActiveTab, setActiveTab, onRendered } = {}) {
    function setTab(name, options = {}) {
      const next = tabNames.includes(name) ? name : 'home';
      if (typeof setActiveTab === 'function') setActiveTab(next);
      buttons.forEach((btn) => {
        const selected = btn.dataset && btn.dataset.tab === next;
        btn.setAttribute('aria-selected', String(selected));
        btn.tabIndex = selected ? 0 : -1;
        if (selected && options.focus && typeof btn.focus === 'function') btn.focus({ preventScroll: true });
      });
      Object.entries(panels).forEach(([key, panel]) => {
        if (!panel) return;
        const selected = key === next;
        panel.hidden = !selected;
        if (selected && !options.keepScroll) panel.scrollTop = 0;
      });
      if (typeof onRendered === 'function') onRendered(next);
    }

    return { setTab };
  }

  return { createTabs };
});
