/* 자막 표시(점괘 자막·'나'의 말·안내·오류·핫라인 링크). DOM 요소와 문구는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachCaptions(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineCaptions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildCaptions() {
  'use strict';

  /* els: { captions, captionSpeakerName, heard, heardLabel, heardText, resayBtn, subtitle, captionError,
            errorText, retryBtn, safetyNote, safetyText }
     copy: COPY 문구, sttSupported: 음성 인식 지원 여부 */
  function createCaptions({ doc = typeof document !== 'undefined' ? document : null, els, copy = {}, sttSupported = false } = {}) {
    function syncOverflow() {
      if (!els || !els.captions) return;
      const overflowing = els.captions.scrollHeight > els.captions.clientHeight + 2;
      els.captions.classList.toggle('is-overflow', overflowing);
      els.captions.classList.toggle('at-end', els.captions.scrollTop + els.captions.clientHeight >= els.captions.scrollHeight - 4);
    }

    function scrollTop() {
      if (!els || !els.captions) return;
      els.captions.scrollTop = 0;
      syncOverflow();
    }

    /* '나'의 말 표시. text가 비면 숨기고, 듣는 중이면 "다시 말하기"를 숨긴다 */
    function setHeard(text, mode = 'user') {
      if (!text) {
        els.heard.hidden = true;
        els.resayBtn.hidden = true;
        return;
      }
      els.heard.hidden = false;
      els.heard.classList.toggle('is-live', mode === 'live');
      els.heardLabel.textContent = mode === 'live' ? copy.heardLive : copy.heardMe;
      els.heardText.textContent = text;
      /* 인식된 '나'의 말일 때만 "다시 말하기"를 보여 준다(듣는 중에는 보이지 않는다) */
      els.resayBtn.hidden = !sttSupported || mode === 'live';
    }

    function renderPlain(text) {
      els.captionError.hidden = true;
      els.safetyNote.hidden = true;
      els.captions.classList.remove('is-interim', 'is-thinking', 'is-safety');
      els.subtitle.hidden = false;
      els.subtitle.textContent = text;
      scrollTop();
    }

    /* 109·119는 전화 걸기 링크로 바꿔 준다 */
    function renderAnswerText(text) {
      const hotlinePattern = /(109|119)/g;
      const fragment = doc.createDocumentFragment();
      let cursor = 0;
      let match = hotlinePattern.exec(text);

      while (match !== null) {
        if (match.index > cursor) {
          fragment.appendChild(doc.createTextNode(text.slice(cursor, match.index)));
        }
        const number = match[1];
        const link = doc.createElement('a');
        link.className = 'hotline-link';
        link.href = `tel:${number}`;
        link.textContent = number;
        link.setAttribute('aria-label', number === '109' ? copy.hotline109 : copy.hotline119);
        fragment.appendChild(link);
        cursor = match.index + number.length;
        match = hotlinePattern.exec(text);
      }

      if (cursor < text.length) {
        fragment.appendChild(doc.createTextNode(text.slice(cursor)));
      }
      els.subtitle.replaceChildren(fragment);
    }

    /* 점괘 자막이 처음 나타날 때 아주 짧게 떠오르게 한다 (같은 클래스로 애니메이션을 다시 튼다) */
    function replayReveal() {
      els.subtitle.classList.remove('is-revealing');
      void els.subtitle.offsetWidth;
      els.subtitle.classList.add('is-revealing');
    }

    function renderAnswer(answer, safety) {
      els.captionError.hidden = true;
      els.subtitle.hidden = false;
      els.captions.classList.remove('is-interim', 'is-thinking');
      els.captions.classList.toggle('is-safety', Boolean(safety && safety.level));

      if (safety && safety.level) {
        els.safetyText.textContent = safety.level === 'urgent' ? copy.safetyUrgent : copy.safetyExpert;
        els.safetyNote.hidden = false;
      } else {
        els.safetyNote.hidden = true;
      }

      renderAnswerText(answer);
      replayReveal();
      scrollTop();
    }

    function beginTurn(text, speakerName) {
      els.captionError.hidden = true;
      els.subtitle.hidden = false;
      els.captions.classList.remove('is-interim', 'is-safety');
      els.captions.classList.add('is-thinking');
      els.safetyNote.hidden = true;
      els.captionSpeakerName.textContent = speakerName;
      setHeard(text, 'user');
      scrollTop();
    }

    function restoreInterim(speakerName, lastUserText) {
      els.captions.classList.remove('is-interim', 'is-thinking');
      els.captionSpeakerName.textContent = speakerName;
      if (lastUserText) {
        setHeard(lastUserText, 'user');
      } else {
        els.heard.hidden = true;
      }
      syncOverflow();
    }

    function showError(message, forText, speakerName) {
      els.captions.classList.remove('is-interim', 'is-thinking', 'is-safety');
      els.captionSpeakerName.textContent = speakerName;
      if (forText) setHeard(forText, 'user');
      els.safetyNote.hidden = true;
      els.subtitle.hidden = true;
      els.errorText.textContent = message;
      els.retryBtn.hidden = !forText;
      els.captionError.hidden = false;
      scrollTop();
    }

    function hideError() {
      els.captionError.hidden = true;
      els.subtitle.hidden = false;
    }

    return { syncOverflow, scrollTop, setHeard, renderPlain, renderAnswerText, replayReveal, renderAnswer, beginTurn, restoreInterim, showError, hideError };
  }

  return { createCaptions };
});
