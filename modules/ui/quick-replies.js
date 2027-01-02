/* 빠른 답변 칩(버튼 목록) 그리기·클릭 처리. DOM 요소와 통화 콜백은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachQuickReplies(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineQuickReplies = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildQuickReplies() {
  'use strict';

  /* container: 칩을 넣을 DOM 요소, doc: document(또는 테스트용 가짜)
     isCallActive(), isSpeaking(), cancelSpeech(), onPreview(name), onCard(), onSend(text) */
  function createQuickReplies({ container, doc = typeof document !== 'undefined' ? document : null, isCallActive, isSpeaking, cancelSpeech, onPreview, onCard, onSend } = {}) {
    function hide() {
      if (!container) return;
      container.hidden = true;
      container.replaceChildren();
    }

    function show(options) {
      if (!container) return;
      container.replaceChildren();
      if (!options || !options.length) {
        container.hidden = true;
        return;
      }
      options.forEach((opt) => {
        const cfg = typeof opt === 'string' ? { label: opt, action: 'send', text: opt } : opt;
        const btn = doc.createElement('button');
        btn.className = 'quick-reply';
        if (cfg.label !== undefined) btn.textContent = cfg.label;
        btn.type = 'button';
        btn.addEventListener('click', () => {
          if (typeof isCallActive === 'function' && !isCallActive()) return;
          if (cfg.action === 'preview') {
            if (typeof isSpeaking === 'function' && isSpeaking() && typeof cancelSpeech === 'function') cancelSpeech();
            if (typeof onPreview === 'function') onPreview(cfg.name);
            return;
          }
          if (cfg.action === 'card') {
            if (typeof onCard === 'function') onCard();
            return;
          }
          hide();
          if (typeof isSpeaking === 'function' && isSpeaking() && typeof cancelSpeech === 'function') cancelSpeech();
          if (typeof onSend === 'function') onSend(cfg.text || cfg.label);
        });
        container.appendChild(btn);
      });
      container.hidden = false;
    }

    return { show, hide };
  }

  return { createQuickReplies };
});
