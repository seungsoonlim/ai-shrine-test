/* 반려동물 이름 카드 이미지 저장·공유: 캔버스를 PNG로 만들어 공유하거나 내려받는다.
   브라우저 API(canvas·File·navigator·URL·document)는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachNameCardSave(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineNameCardSave = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildNameCardSave() {
  'use strict';

  /* canvas: 캔버스 요소, getCard(): { name, mood } 또는 null
     doc, navigatorObj, FileCtor, URLUtil, setTimer(fn, ms) */
  function createNameCardSaver({ canvas, getCard, doc, navigatorObj, FileCtor, URLUtil, setTimer } = {}) {
    async function save() {
      const card = typeof getCard === 'function' ? getCard() : null;
      if (!canvas || !card) return;
      const filename = `ai-shrine-${card.name}-이름카드.png`;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;
      try {
        const file = new FileCtor([blob], filename, { type: 'image/png' });
        if (navigatorObj.canShare && navigatorObj.canShare({ files: [file] })) {
          await navigatorObj.share({ files: [file], title: `${card.name} 이름 카드`, text: `${card.name} - ${card.mood}` });
          return;
        }
      } catch (error) {
        /* 공유를 취소했거나 지원하지 않으면 저장으로 넘어간다 */
        if (error && error.name === 'AbortError') return;
      }
      const url = URLUtil.createObjectURL(blob);
      const link = doc.createElement('a');
      link.href = url;
      link.download = filename;
      doc.body.appendChild(link);
      link.click();
      link.remove();
      if (typeof setTimer === 'function') setTimer(() => URLUtil.revokeObjectURL(url), 10000);
    }

    return { save };
  }

  return { createNameCardSaver };
});
