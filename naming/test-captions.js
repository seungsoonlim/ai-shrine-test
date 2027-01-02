/* 자막 표시 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-captions.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createCaptions } = require(path.join(root, 'modules/ui/captions.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function classList() {
  const set = new Set();
  return {
    add: (...c) => c.forEach((x) => set.add(x)),
    remove: (...c) => c.forEach((x) => set.delete(x)),
    toggle: (c, force) => {
      if (force === undefined) { if (set.has(c)) { set.delete(c); return false; } set.add(c); return true; }
      if (force) set.add(c); else set.delete(c);
      return Boolean(force);
    },
    contains: (c) => set.has(c),
    list: () => Array.from(set).sort(),
  };
}
function el() {
  return {
    hidden: false, textContent: '', className: '', href: '', attrs: {}, scrollTop: 0, scrollHeight: 100, clientHeight: 100, offsetWidth: 10,
    classList: classList(), children: [],
    setAttribute(k, v) { this.attrs[k] = v; },
    replaceChildren(...args) { this.children = args; },
  };
}
const COPY = { heardMe: '나', heardLive: '듣는 중', hotline109: '109 전화', hotline119: '119 전화', safetyUrgent: '긴급', safetyExpert: '전문가' };

function makeEnv(options = {}) {
  const els = {
    captions: el(), captionSpeakerName: el(), heard: el(), heardLabel: el(), heardText: el(), resayBtn: el(),
    subtitle: el(), captionError: el(), errorText: el(), retryBtn: el(), safetyNote: el(), safetyText: el(),
  };
  const doc = {
    createDocumentFragment() { return { children: [], appendChild(n) { this.children.push(n); } }; },
    createTextNode(text) { return { text }; },
    createElement(tag) { const n = el(); n.tag = tag; return n; },
  };
  const ui = createCaptions({ doc, els, copy: COPY, sttSupported: options.sttSupported !== false });
  return { ui, els, doc };
}

/* ── 1) '나'의 말 표시 ── */
{
  const env = makeEnv();
  env.ui.setHeard('안녕하세요', 'user');
  check('내 말: 보이고 라벨 "나", 다시 말하기 보임', env.els.heard.hidden === false && env.els.heardLabel.textContent === '나' && env.els.heardText.textContent === '안녕하세요' && env.els.resayBtn.hidden === false);
  env.ui.setHeard('듣는 말', 'live');
  check('듣는 중: 라벨 "듣는 중", is-live, 다시 말하기 숨김', env.els.heardLabel.textContent === '듣는 중' && env.els.heard.classList.contains('is-live') && env.els.resayBtn.hidden === true);
  env.ui.setHeard('', 'user');
  check('빈 말: heard·resayBtn 숨김', env.els.heard.hidden === true && env.els.resayBtn.hidden === true);
  const noStt = makeEnv({ sttSupported: false });
  noStt.ui.setHeard('안녕', 'user');
  check('STT 미지원이면 다시 말하기 숨김', noStt.els.resayBtn.hidden === true);
}

/* ── 2) 일반 자막·오버플로 ── */
{
  const env = makeEnv();
  env.els.captions.scrollTop = 50;
  env.ui.renderPlain('점사 자막');
  check('renderPlain: 자막 표시·오류·안전 숨김·클래스 정리', env.els.subtitle.hidden === false && env.els.subtitle.textContent === '점사 자막' && env.els.captionError.hidden === true && env.els.safetyNote.hidden === true && !env.els.captions.classList.contains('is-interim') && !env.els.captions.classList.contains('is-thinking') && !env.els.captions.classList.contains('is-safety'));
  check('renderPlain: 맨 위로 스크롤', env.els.captions.scrollTop === 0);
  env.els.captions.scrollHeight = 200;
  env.els.captions.clientHeight = 100;
  env.els.captions.scrollTop = 0;
  env.ui.syncOverflow();
  check('넘치면 is-overflow 켜고 맨 위면 at-end 끔', env.els.captions.classList.contains('is-overflow') === true && env.els.captions.classList.contains('at-end') === false);
  env.els.captions.scrollTop = 100;
  env.ui.syncOverflow();
  check('맨 아래까지 스크롤하면 at-end 켬', env.els.captions.classList.contains('at-end') === true);
}

/* ── 3) 점괘 자막: 109·119 전화 링크 ── */
{
  const env = makeEnv();
  env.ui.renderAnswerText('바로 119와 109로 연락해요.');
  const kids = env.els.subtitle.children[0].children;
  check('텍스트와 링크를 순서대로 만든다', kids.length === 5, JSON.stringify(kids.map((k) => k.text || k.tag)));
  check('119는 tel:119 링크·aria-label', kids[1].tag === 'a' && kids[1].href === 'tel:119' && kids[1].textContent === '119' && kids[1].attrs['aria-label'] === '119 전화');
  check('109는 tel:109 링크', kids[3].tag === 'a' && kids[3].href === 'tel:109' && kids[3].attrs['aria-label'] === '109 전화');
  check('앞뒤 글자는 텍스트 노드', kids[0].text === '바로 ' && kids[4].text === '로 연락해요.');
}

/* ── 4) renderAnswer: 안전 안내·떠오름 애니메이션 ── */
{
  const env = makeEnv();
  env.ui.renderAnswer('도움이 필요해요', { level: 'urgent' });
  check('안전 urgent: 안전 문구·표시 켜고 is-safety', env.els.safetyNote.hidden === false && env.els.safetyText.textContent === '긴급' && env.els.captions.classList.contains('is-safety'));
  check('자막 떠오름 클래스(is-revealing)', env.els.subtitle.classList.contains('is-revealing'));
  const env2 = makeEnv();
  env2.ui.renderAnswer('평소 답', { level: null });
  check('안전 없음: safetyNote 숨김·is-safety 끔', env2.els.safetyNote.hidden === true && env2.els.captions.classList.contains('is-safety') === false);
  check('안전 expert 문구', (() => { const e = makeEnv(); e.ui.renderAnswer('x', { level: 'expert' }); return e.els.safetyText.textContent === '전문가'; })());
}

/* ── 5) 턴 시작·중간 결과 복구 ── */
{
  const env = makeEnv();
  env.ui.beginTurn('내가 한 말', '작명 선생');
  check('beginTurn: thinking·말 표시·화자 이름·안전 숨김', env.els.captions.classList.contains('is-thinking') && env.els.heardText.textContent === '내가 한 말' && env.els.captionSpeakerName.textContent === '작명 선생' && env.els.safetyNote.hidden === true);
  env.ui.restoreInterim('선녀보살', '내가 한 말');
  check('restoreInterim: 클래스 정리·화자 이름·내 말 복구', !env.els.captions.classList.contains('is-thinking') && env.els.captions.contains === undefined && env.els.captionSpeakerName.textContent === '선녀보살' && env.els.heardText.textContent === '내가 한 말');
  env.ui.restoreInterim('선녀보살', '');
  check('restoreInterim: 내 말이 없으면 heard 숨김', env.els.heard.hidden === true);
}

/* ── 6) 오류 표시·숨기기 ── */
{
  const env = makeEnv();
  env.ui.showError('연결이 끊겼어요', '내 말', '작명 선생');
  check('showError: 오류 문구·다시 시도·자막 숨김', env.els.captionError.hidden === false && env.els.errorText.textContent === '연결이 끊겼어요' && env.els.retryBtn.hidden === false && env.els.subtitle.hidden === true && env.els.safetyNote.hidden === true);
  env.ui.showError('오류', null, '작명 선생');
  check('다시 시도할 말이 없으면 retry 버튼 숨김', env.els.retryBtn.hidden === true);
  env.ui.hideError();
  check('hideError: 오류 숨기고 자막 다시 보임', env.els.captionError.hidden === true && env.els.subtitle.hidden === false);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
