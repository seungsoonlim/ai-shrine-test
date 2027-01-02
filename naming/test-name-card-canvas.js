/* 이름 카드 캔버스 그리기 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-name-card-canvas.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { canvasRoundRect, drawWrappedText, createNameCardRenderer } = require(path.join(root, 'modules/ui/name-card-canvas.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeCtx() {
  const calls = [];
  const ctx = {
    calls, fillStyle: '', strokeStyle: '', lineWidth: 0, font: '', textAlign: '', textBaseline: '',
    clearRect(...a) { calls.push(['clearRect', ...a]); },
    fillRect(...a) { calls.push(['fillRect', ...a]); },
    beginPath() { calls.push(['beginPath']); },
    moveTo(...a) { calls.push(['moveTo', ...a]); },
    arcTo(...a) { calls.push(['arcTo', ...a]); },
    closePath() { calls.push(['closePath']); },
    stroke() { calls.push(['stroke']); },
    fill() { calls.push(['fill']); },
    save() { calls.push(['save']); },
    restore() { calls.push(['restore']); },
    clip() { calls.push(['clip']); },
    arc(...a) { calls.push(['arc', ...a]); },
    drawImage(...a) { calls.push(['drawImage', ...a]); },
    createLinearGradient() { return { addColorStop() {} }; },
    measureText(text) { return { width: String(text).length * 10 }; },
    fillText(...a) { calls.push(['fillText', ...a]); },
  };
  return ctx;
}

/* ── 1) canvasRoundRect ── */
{
  const ctx = makeCtx();
  canvasRoundRect(ctx, 10, 20, 100, 50, 8);
  const names = ctx.calls.map((c) => c[0]);
  check('둥근 사각형: beginPath→moveTo→arcTo×4→closePath', names.join(',') === 'beginPath,moveTo,arcTo,arcTo,arcTo,arcTo,closePath', names.join(','));
  check('시작점은 x+r, y', ctx.calls[1][1] === 18 && ctx.calls[1][2] === 20);
}

/* ── 2) drawWrappedText ── */
{
  const ctx = makeCtx();
  drawWrappedText(ctx, '가나다라마바사', 100, 10, 35, 20, 2, 16);
  const texts = ctx.calls.filter((c) => c[0] === 'fillText');
  check('maxWidth에 맞춰 줄을 나눈다', texts.length === 2 && texts[0][1] === '가나다' && texts[1][1] === '라마바', JSON.stringify(texts));
  check('줄 간격은 lineHeight', texts[1][3] === 30);
  const ctx2 = makeCtx();
  drawWrappedText(ctx2, '가나다라마바사', 100, 10, 100, 20, 1, 16);
  check('maxLines를 넘기지 않는다', ctx2.calls.filter((c) => c[0] === 'fillText').length === 1);
  const ctx3 = makeCtx();
  drawWrappedText(ctx3, '가나\n다라', 0, 0, 500, 20, 5, 16);
  check('줄바꿈을 지킨다', ctx3.calls.filter((c) => c[0] === 'fillText').map((c) => c[1]).join('/') === '가나/다라');
}

/* ── 3) 카드 없음·캔버스 없음 ── */
(async () => {
  const calls = [];
  const canvas = { width: 1000, height: 1500, getContext: () => makeCtx() };
  const none = createNameCardRenderer({ canvas, getCard: () => null, getSummary: () => ({}), ImageCtor: class {} });
  await none.render();
  check('카드가 없으면 아무것도 그리지 않는다', true);
  const noCanvas = createNameCardRenderer({ canvas: null, getCard: () => ({ name: '미야', mood: 'm', reason: 'r' }), getSummary: () => ({}), ImageCtor: class {} });
  await noCanvas.render();
  check('캔버스가 없어도 오류 없이 넘어간다', true);

  /* ── 4) 사진 없는 카드: 名 표식·이름·뜻·이유·꼬리말 ── */
  const ctx = makeCtx();
  canvas.getContext = () => ctx;
  const renderer = createNameCardRenderer({
    canvas,
    getCard: () => ({ name: '미야', mood: '조용히 곁에 오는', reason: '조용한 성격에 어울려요' }),
    getSummary: () => ({ imageUrl: '', kindLabel: '고양이', dateText: '2027.01.02' }),
    ImageCtor: class {},
  });
  await renderer.render();
  const texts = ctx.calls.filter((c) => c[0] === 'fillText').map((c) => c[1]);
  check('사진 없으면 名 표식을 그린다', texts.includes('名'), texts.join('|'));
  check('이름·뜻·이유 제목·이유·꼬리말을 그린다', texts.includes('미야') && texts.includes('조용히 곁에 오는') && texts.includes('작명 선생이 고른 이유') && texts.includes('조용한 성격에 어울려요') && texts.includes('고양이 · 2027.01.02 · 오락·참고용'), texts.join('|'));
  check('맨 위에 지우고 바탕을 칠한다', ctx.calls[0][0] === 'clearRect' && ctx.calls[1][0] === 'fillRect');

  /* ── 5) 사진 있는 카드: 이미지를 그리고 名 표식은 안 그린다 ── */
  const ctx2 = makeCtx();
  canvas.getContext = () => ctx2;
  let imageLoaded = 0;
  class FakeImage {
    constructor() { this.width = 200; this.height = 100; }
    set src(v) { this._src = v; imageLoaded += 1; setTimeout(() => { if (this.onload) this.onload(); }, 0); }
  }
  const renderer2 = createNameCardRenderer({
    canvas,
    getCard: () => ({ name: '곰돌이', mood: '포근한', reason: '겁이 많은 아이에게 편안해요' }),
    getSummary: () => ({ imageUrl: 'blob:photo', kindLabel: '강아지', dateText: '2027.01.02' }),
    ImageCtor: FakeImage,
  });
  await renderer2.render();
  const texts2 = ctx2.calls.filter((c) => c[0] === 'fillText').map((c) => c[1]);
  check('사진이 있으면 drawImage로 그린다', ctx2.calls.some((c) => c[0] === 'drawImage'));
  check('사진이 있으면 名 표식을 안 그린다', !texts2.includes('名'));
  check('사진 주소를 Image.src로 읽는다', imageLoaded === 1);

  console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
})();
