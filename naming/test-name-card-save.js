/* 이름 카드 저장·공유 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-name-card-save.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createNameCardSaver } = require(path.join(root, 'modules/ui/name-card-save.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv(options = {}) {
  const stats = { share: 0, shareArgs: null, anchors: [], clicked: 0, appended: 0, removed: 0, revoked: [], timers: [] };
  const canvas = {
    toBlob: options.toBlob !== undefined ? options.toBlob : (cb) => cb({ blob: true }),
  };
  const doc = {
    body: { appendChild(node) { stats.appended += 1; node.appended = true; } },
    createElement(tag) {
      const node = { tag, click() { stats.clicked += 1; }, remove() { stats.removed += 1; } };
      stats.anchors.push(node);
      return node;
    },
  };
  const nav = {
    canShare: options.canShare !== undefined ? options.canShare : () => false,
    share: options.share || (async (data) => { stats.share += 1; stats.shareArgs = data; }),
  };
  const urlUtil = {
    createObjectURL: (blob) => 'blob:card',
    revokeObjectURL: (url) => stats.revoked.push(url),
  };
  class FileCtor { constructor(parts, name, opts) { this.parts = parts; this.name = name; this.type = opts.type; } }
  const saver = createNameCardSaver({
    canvas,
    getCard: () => options.card === undefined ? { name: '미야', mood: '조용한' } : options.card,
    doc, navigatorObj: nav, FileCtor, URLUtil: urlUtil,
    setTimer: (fn, ms) => { stats.timers.push({ fn, ms }); },
  });
  return { saver, stats };
}

(async () => {
  /* ── 1) 카드·캔버스가 없으면 아무것도 안 함 ── */
  {
    const h = makeEnv({ card: null });
    await h.saver.save();
    check('카드가 없으면 저장하지 않는다', h.stats.clicked === 0 && h.stats.timers.length === 0 && h.stats.share === 0);
  }
  {
    const h = makeEnv({ toBlob: (cb) => cb(null) });
    await h.saver.save();
    check('PNG 변환 결과가 없으면 아무것도 안 함', h.stats.clicked === 0 && h.stats.share === 0);
  }

  /* ── 2) 공유 지원: 파일로 공유하고 내려받지는 않는다 ── */
  {
    const h = makeEnv({ canShare: () => true });
    await h.saver.save();
    check('공유가 되면 share를 부른다', h.stats.share === 1);
    check('공유 제목·문구·파일 이름', h.stats.shareArgs.title === '미야 이름 카드' && h.stats.shareArgs.text === '미야 - 조용한' && h.stats.shareArgs.files[0].name === 'ai-shrine-미야-이름카드.png');
    check('공유하면 다운로드 링크를 누르지 않는다', h.stats.clicked === 0);
  }

  /* ── 3) 공유를 취소하면 저장으로 넘어가지 않는다 ── */
  {
    const h = makeEnv({
      canShare: () => true,
      share: async () => { const e = new Error('cancel'); e.name = 'AbortError'; throw e; },
    });
    await h.saver.save();
    check('공유 취소(AbortError)면 다운로드하지 않는다', h.stats.clicked === 0);
  }

  /* ── 4) 공유 미지원·실패: PNG 내려받기 ── */
  {
    const h = makeEnv({ canShare: () => false });
    await h.saver.save();
    const a = h.stats.anchors[0];
    check('공유 미지원이면 링크를 눌러 내려받는다', h.stats.clicked === 1 && h.stats.appended === 1 && h.stats.removed === 1);
    check('내려받기 파일 이름·주소', a.download === 'ai-shrine-미야-이름카드.png' && a.href === 'blob:card');
    check('10초 뒤 오브젝트 URL을 해제한다', h.stats.timers.length === 1 && h.stats.timers[0].ms === 10000);
    h.stats.timers[0].fn();
    check('해제 콜백이 주소를 지운다', h.stats.revoked.join() === 'blob:card');
  }
  {
    const h = makeEnv({ canShare: () => true, share: async () => { throw new Error('boom'); } });
    await h.saver.save();
    check('공유가 오류로 실패하면 내려받기로 넘어간다', h.stats.clicked === 1);
  }

  console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
})();
