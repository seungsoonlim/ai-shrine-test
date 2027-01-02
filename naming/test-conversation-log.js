/* 대화록 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-conversation-log.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { formatLogTime, createConversationLog } = require(path.join(root, 'modules/ui/conversation-log.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv(options = {}) {
  const stats = { store: {}, posted: [], exports: [], revoked: [], timers: [], opened: [], clicks: 0, hinted: 0, now: options.now || 100000, id: 0 };
  const doc = {
    body: { appendChild() {} },
    createElement(tag) {
      return {
        tag, href: '', download: '', appended: false,
        click() { stats.clicks += 1; },
        remove() {},
      };
    },
  };
  class BlobCtor { constructor(parts, opts) { this.parts = parts; this.type = opts.type; stats.lastBlob = this; } }
  const URLCtor = {
    createObjectURL: (blob) => { stats.lastUrl = `blob:${stats.exports.length + 1}`; return stats.lastUrl; },
    revokeObjectURL: (url) => stats.revoked.push(url),
  };
  const els = { hint: { textContent: '', disabled: false }, clearBtn: { disabled: true } };
  let prep = {};
  const host = {
    logKey: 'ai-shrine:conversation-log',
    logMax: options.logMax || 300,
    getStorageItem: (k) => stats.store[k],
    setStorageItem: (k, v) => { stats.store[k] = v; },
    removeStorageItem: (k) => { delete stats.store[k]; },
    getSessionId: () => options.session !== undefined ? options.session : '세션1',
    getCharacterName: () => '작명 선생',
    postLog: (record) => stats.posted.push(record),
    formatDuration: (sec) => `${sec}초`,
    BlobCtor, URLCtor, doc,
    openUrl: (url) => stats.opened.push(url),
    setTimer: (fn, ms) => { stats.timers.push({ fn, ms }); },
    getNow: () => stats.now,
    onHintRendered: () => { stats.hinted += 1; },
  };
  const ui = createConversationLog({ els, host });
  return { ui, els, stats, setNow: (n) => { stats.now = n; } };
}

/* ── 0) 시간 표시 ── */
{
  const iso = new Date(2027, 0, 2, 9, 5, 7).toISOString();
  check('시각은 YYYY-MM-DD HH:MM:SS', formatLogTime(iso) === '2027-01-02 09:05:07', formatLogTime(iso));
  check('잘못된 시각은 원래 글자', formatLogTime('이상한') === '이상한' && formatLogTime('') === '');
}

/* ── 1) 추가·안내 ── */
{
  const h = makeEnv();
  h.els.clearBtn.disabled = true;
  h.ui.syncHint();
  check('비었을 때 안내·지우기 버튼 막힘', h.els.hint.textContent === '아직 남은 대화가 없어요' && h.els.clearBtn.disabled === true && h.stats.hinted === 1);
  h.ui.append({ user: '안녕', answer: '어서 오세요', source: '대화' });
  const list = JSON.parse(h.stats.store['ai-shrine:conversation-log']);
  check('추가하면 세션·캐릭터·시각이 붙는다', list.length === 1 && list[0].session === '세션1' && list[0].character === '작명 선생' && typeof list[0].at === 'string' && list[0].user === '안녕', JSON.stringify(list[0]));
  check('기록을 서버로도 보낸다', h.stats.posted.length === 1 && h.stats.posted[0].user === '안녕');
  check('추가하면 안내 문구·버튼이 갱신된다', h.els.hint.textContent === '이 브라우저에 남은 대화 1개' && h.els.clearBtn.disabled === false && h.stats.hinted === 2);
  const full = makeEnv({ logMax: 2 });
  full.ui.append({ user: 'a' }); full.ui.append({ user: 'b' }); full.ui.append({ user: 'c' });
  const capped = JSON.parse(full.stats.store['ai-shrine:conversation-log']);
  check('최대 개수를 넘기면 오래된 것부터 버린다', capped.length === 2 && capped[0].user === 'b' && capped[1].user === 'c');
  const broken = makeEnv();
  broken.stats.store['ai-shrine:conversation-log'] = '깨진 json';
  check('저장된 값이 깨졌으면 빈 목록', broken.ui.read().length === 0);
  const notArr = makeEnv();
  notArr.stats.store['ai-shrine:conversation-log'] = '{"a":1}';
  check('배열이 아니면 빈 목록', notArr.ui.read().length === 0);
}

/* ── 2) 통화 시간 붙이기 ── */
{
  const h = makeEnv();
  h.ui.append({ user: 'a' });
  h.ui.markSessionDuration('세션1', 62);
  h.ui.markSessionDuration('다른세션', 10);
  const list = JSON.parse(h.stats.store['ai-shrine:conversation-log']);
  check('같은 세션 기록에만 통화 시간을 붙인다', list[0].durationSec === 62);
  const other = makeEnv();
  other.ui.append({ user: 'a' });
  other.ui.markSessionDuration('없는세션', 5);
  const list2 = JSON.parse(other.stats.store['ai-shrine:conversation-log']);
  check('해당 세션이 없으면 아무것도 바꾸지 않는다', list2[0].durationSec === undefined);
}

/* ── 3) 내보내기: 전체 내려받기·통화 것만·빈 목록 안내 ── */
{
  const h = makeEnv();
  h.ui.exportLog();
  check('기록이 없으면 안내하고 내려받지 않는다', h.els.hint.textContent === '내려받을 대화가 아직 없어요. 통화를 한 번 한 뒤 다시 눌러 보세요' && h.stats.clicks === 0);
  h.stats.store['ai-shrine:conversation-log'] = JSON.stringify([
    { at: new Date(2027, 0, 2, 9, 0, 0).toISOString(), session: 's1', durationSec: 62, user: '질문', answer: '답', character: '선녀보살', safety: 'ok', source: '대화', prompt: 'p' },
    { at: new Date(2027, 0, 2, 9, 0, 5).toISOString(), session: 's2', user: '질문2', error: '시간 초과' },
  ]);
  h.ui.exportLog();
  const text = h.stats.lastBlob.parts[0];
  check('내보내기: 통화 머리글·시간·나·답·안전·경로·오류를 적는다', text.includes('===== 통화') && text.includes('(통화 62초)') && text.includes('나: 질문') && text.includes('선녀보살: 답') && text.includes('(안전 표시: ok)') && text.includes('(경로: 대화 · 프롬프트 p)') && text.includes('나: 질문2') && text.includes('(오류: 시간 초과)'), text);
  check('내보내기: 파일 이름·클릭·안내 문구', h.stats.lastUrl === 'blob:1' && h.els.hint.textContent === '대화록 2개를 내려받았어요' && h.stats.clicks === 1 && h.stats.lastBlob.type === 'text/plain;charset=utf-8');
  check('내보내기: 10초 뒤 주소를 해제한다', h.stats.timers.length === 1 && h.stats.timers[0].ms === 10000);
  h.stats.timers[0].fn();
  check('해제 콜백이 주소를 지운다', h.stats.revoked.join() === 'blob:1');
  h.ui.exportLog('s1', { auto: true });
  check('세션을 주면 그 통화 것만·자동이면 안내 문구를 안 바꾼다', h.stats.lastBlob.parts[0].includes('질문') && !h.stats.lastBlob.parts[0].includes('질문2') && h.els.hint.textContent === '대화록 2개를 내려받았어요');
  /* download 속성이 없는 링크면 새 탭으로 연다 */
  const env2 = makeEnv();
  env2.stats.store['ai-shrine:conversation-log'] = JSON.stringify([{ user: 'a' }]);
  const mod = require(path.join(root, 'modules/ui/conversation-log.js'));
  const oldLink = new Proxy({ click() {}, remove() {} }, {
    set(target, prop, value) { if (prop !== 'download') target[prop] = value; return true; },
    has(target, prop) { if (prop === 'download') return false; return prop in target; },
  });
  const ui2 = mod.createConversationLog({
    els: { hint: env2.els.hint, clearBtn: env2.els.clearBtn },
    host: {
      logKey: 'ai-shrine:conversation-log',
      getStorageItem: (k) => env2.stats.store[k],
      setStorageItem: (k, v) => { env2.stats.store[k] = v; },
      getSessionId: () => 's', getCharacterName: () => 'c', postLog: () => {}, formatDuration: (s) => String(s),
      BlobCtor: class { constructor(p) { this.parts = p; } },
      URLCtor: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
      doc: { body: { appendChild() {} }, createElement: () => oldLink },
      openUrl: (url) => env2.stats.opened.push(url),
      setTimer: () => {},
      getNow: () => 0,
    },
  });
  ui2.exportLog();
  check('download를 지원하지 않는 링크면 새 탭으로 연다', env2.stats.opened.join() === 'blob:x');
}

/* ── 4) 지우기: 두 번 눌러야 지운다 ── */
{
  const h = makeEnv({ now: 1000 });
  h.ui.append({ user: 'a' });
  h.ui.clear();
  check('한 번 누르면 안내만 하고 남겨 둔다', h.els.hint.textContent === '한 번 더 누르면 지워져요' && h.ui.read().length === 1);
  h.setNow(2000);
  h.ui.clear();
  check('3초 안에 다시 누르면 지운다·안내 갱신', h.ui.read().length === 0 && h.els.hint.textContent === '아직 남은 대화가 없어요' && h.els.clearBtn.disabled === true);
  h.ui.append({ user: 'b' });
  h.setNow(6000);
  h.ui.clear();
  check('3초가 지나면 다시 두 번 눌러야 한다', h.els.hint.textContent === '한 번 더 누르면 지워져요' && h.ui.read().length === 1);
  const noEls = createConversationLog({ els: null, host: {} });
  noEls.append({}); noEls.clear(); noEls.exportLog(); noEls.syncHint(); noEls.markSessionDuration('s', 1);
  check('요소와 host가 없어도 오류 없이 넘어간다', true);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
