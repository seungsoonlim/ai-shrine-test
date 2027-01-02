/* 반려동물 이름 카드 캔버스 그리기: 종이 바탕·테두리·사진(또는 名 표식)·이름·뜻·이유·꼬리말.
   캔버스 요소·카드 데이터·Image 생성자는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachNameCardCanvas(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineNameCardCanvas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildNameCardCanvas() {
  'use strict';

  function canvasRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawWrappedText(ctx, text, cx, y, maxWidth, lineHeight, maxLines, fontSize) {
    const chars = Array.from(String(text || ''));
    let line = '';
    let lineIndex = 0;
    const lines = [];
    chars.forEach((ch) => {
      if (ch === '\n') { lines.push(line); line = ''; return; }
      const next = line + ch;
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else {
        line = next;
      }
    });
    if (line) lines.push(line);
    lines.slice(0, maxLines).forEach((ln) => {
      ctx.fillText(ln, cx, y + lineIndex * lineHeight);
      lineIndex += 1;
    });
  }

  /* canvas: 캔버스 요소, getCard(): { name, mood, reason } 또는 null,
     getSummary(): { imageUrl, kindLabel, dateText }, ImageCtor: new Image() 대체(테스트용) */
  function createNameCardRenderer({ canvas, getCard, getSummary, ImageCtor } = {}) {
    async function render() {
      const card = typeof getCard === 'function' ? getCard() : null;
      if (!canvas || !card) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const summary = (typeof getSummary === 'function' ? getSummary() : {}) || {};
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      /* 종이 바탕과 테두리 */
      ctx.fillStyle = '#f7f3ea';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#d8cbb3';
      ctx.lineWidth = 4;
      canvasRoundRect(ctx, 34, 34, W - 68, H - 68, 30);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(185, 138, 74, 0.5)';
      ctx.lineWidth = 2;
      canvasRoundRect(ctx, 52, 52, W - 104, H - 104, 22);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#7a6a52';
      ctx.font = '600 30px "Malgun Gothic", "Noto Sans KR", sans-serif';
      ctx.fillText('AI 신당 · 작명 선생', W / 2, 120);

      /* 사진 영역(있으면 사진, 없으면 종이 표식) */
      const px = 120, py = 170, pw = W - 240, ph = 560;
      ctx.save();
      canvasRoundRect(ctx, px, py, pw, ph, 26);
      ctx.clip();
      let drewImage = false;
      if (summary.imageUrl) {
        try {
          const img = new ImageCtor();
          const loaded = await new Promise((resolve) => {
            img.onload = () => resolve(true);
            img.onerror = () => resolve(false);
            img.src = summary.imageUrl;
          });
          if (loaded) {
            const scale = Math.max(pw / img.width, ph / img.height);
            const dw = img.width * scale;
            const dh = img.height * scale;
            ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
            drewImage = true;
          }
        } catch (error) {
          /* 사진을 못 그리면 아래 기본 영역으로 */
        }
      }
      if (!drewImage) {
        const grad = ctx.createLinearGradient(px, py, px + pw, py + ph);
        grad.addColorStop(0, '#efe6d5');
        grad.addColorStop(1, '#e6d9c2');
        ctx.fillStyle = grad;
        ctx.fillRect(px, py, pw, ph);
        ctx.fillStyle = '#c9b99c';
        ctx.beginPath();
        ctx.arc(W / 2, py + ph / 2, 96, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbf8f1';
        ctx.font = '700 110px "Batang", "Noto Serif KR", serif';
        ctx.textBaseline = 'middle';
        ctx.fillText('名', W / 2, py + ph / 2 + 8);
        ctx.textBaseline = 'alphabetic';
      }
      ctx.restore();

      /* 이름: 2~4음절이 카드 폭에 맞게 크기 조절 */
      let nameSize = 156;
      ctx.fillStyle = '#1c1a17';
      do {
        ctx.font = `700 ${nameSize}px "Batang", "Noto Serif KR", serif`;
        if (ctx.measureText(card.name).width <= 820) break;
        nameSize -= 10;
      } while (nameSize > 80);
      ctx.fillText(card.name, W / 2, 900);

      ctx.fillStyle = '#5d5142';
      ctx.font = '500 42px "Malgun Gothic", "Noto Sans KR", sans-serif';
      drawWrappedText(ctx, card.mood || '', W / 2, 975, 820, 54, 2, 42);

      ctx.fillStyle = '#8a5a1a';
      ctx.font = '600 34px "Malgun Gothic", "Noto Sans KR", sans-serif';
      ctx.fillText('작명 선생이 고른 이유', W / 2, 1085);
      ctx.fillStyle = '#3a332b';
      ctx.font = '400 34px "Malgun Gothic", "Noto Sans KR", sans-serif';
      drawWrappedText(ctx, card.reason || '', W / 2, 1142, 800, 48, 3, 34);

      ctx.fillStyle = '#8b7d68';
      ctx.font = '400 26px "Malgun Gothic", "Noto Sans KR", sans-serif';
      ctx.fillText(`${summary.kindLabel || ''} · ${summary.dateText || ''} · 오락·참고용`, W / 2, H - 82);
    }

    return { render };
  }

  return { canvasRoundRect, drawWrappedText, createNameCardRenderer };
});
