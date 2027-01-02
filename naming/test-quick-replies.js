/* 빠른 답변 칩 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-quick-replies.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createQuickReplies } = require(path.join(root, 'modules/ui/quick-replies.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv(options = {}) {
  const hs = { callActive: options.callActive !== false, speaking: Boolean(options.speaking) };
  const calls = { preview: [], card: 0, send: [], cancel: 0 };
  const container = {
    hidden: false,
    children: [],
    replaceChildren() { this.children = []; },
    appendChild(node) { this.children.push(node); },
  };
  const doc = {
    createElement(tag) {
      const node = {
        tag, className: '', textContent: '', type: '', listeners: {},
        addEventListener(ev, fn) { this.listeners[ev] = fn; },
        click() { if (this.listeners.click) this.listeners.click(); },
      };
      return node;
    },
  };
  const ui = createQuickReplies({
    container, doc,
    isCallActive: () => hs.callActive,
    isSpeaking: () => hs.speaking,
    cancelSpeech: () => { calls.cancel += 1; },
    onPreview: (name) => { calls.preview.push(name); },
    onCard: () => { calls.card += 1; },
    onSend: (text) => { calls.send.push(text); },
  });
  return { ui, hs, calls, container };
}

/* ── 1) 보이기·숨기기 ── */
{
  const h = makeEnv();
  h.ui.show(['네', '아니요']);
  check('문자열 답변을 버튼으로 그린다', h.container.children.length === 2 && h.container.children[0].textContent === '네' && h.container.children[0].className === 'quick-reply' && h.container.children[0].type === 'button');
  check('보이면 hidden=false', h.container.hidden === false);
  h.ui.show([]);
  check('빈 목록이면 숨기고 버튼을 지운다', h.container.hidden === true && h.container.children.length === 0);
  h.ui.show([{ label: '▶ 미야 불러보기', action: 'preview', name: '미야' }]);
  h.ui.hide();
  check('hide는 숨기고 버튼을 지운다', h.container.hidden === true && h.container.children.length === 0);
  const empty = makeEnv();
  empty.ui.show(['네']);
  empty.ui.show(['아니요']);
  check('다시 그리면 이전 버튼은 지운다', empty.container.children.length === 1 && empty.container.children[0].textContent === '아니요');
}

/* ── 2) 클릭: 문자 보내기 ── */
{
  const h = makeEnv();
  h.ui.show(['네']);
  h.container.children[0].click();
  check('문자 답변 클릭 → 숨기고 그 문자를 보낸다', h.container.hidden === true && h.calls.send.join() === '네');
  check('말하는 중이 아니면 말을 끊지 않는다', h.calls.cancel === 0);
  h.hs.speaking = true;
  h.ui.show([{ label: '좋아요', action: 'send', text: '좋아요!' }]);
  h.container.children[0].click();
  check('말하는 중이면 끊고 보낸다', h.calls.cancel === 1 && h.calls.send[h.calls.send.length - 1] === '좋아요!' && h.container.hidden === true);
  h.ui.show(['네']);
  h.hs.callActive = false;
  h.container.children[0].click();
  check('통화 중이 아니면 클릭을 무시한다', h.calls.send.length === 2);
}

/* ── 3) 클릭: 미리 듣기·이름 카드 ── */
{
  const h = makeEnv({ speaking: true });
  h.ui.show([{ label: '▶ 미야 불러보기', action: 'preview', name: '미야' }]);
  h.container.children[0].click();
  check('불러보기 클릭 → 말 끊고 미리 듣기', h.calls.preview.join() === '미야' && h.calls.cancel === 1);
  check('불러보기는 칩을 그대로 둔다', h.container.hidden === false && h.container.children.length === 1);
  h.hs.speaking = false;
  h.ui.show([{ label: '이름 카드', action: 'card' }]);
  h.container.children[0].click();
  check('이름 카드 클릭 → 카드 열기, 말 안 끊김', h.calls.card === 1 && h.calls.cancel === 1);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
