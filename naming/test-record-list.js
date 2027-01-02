/* 기록 목록 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-record-list.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createRecordList } = require(path.join(root, 'modules/ui/record-list.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function node(tag) {
  return {
    tag, className: '', textContent: '', children: [],
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
  };
}
function makeEnv(list) {
  let data = list;
  const doc = { createElement: (tag) => node(tag) };
  const els = { list: node('div') };
  const ui = createRecordList({ els, doc, getList: () => data, formatTime: (at) => `[${at}]` });
  return { ui, els, setData(n) { data = n; } };
}
const texts = (n, out = []) => {
  if (n.textContent) out.push(n.textContent);
  (n.children || []).forEach((c) => texts(c, out));
  return out;
};

/* ── 1) 빈 목록 ── */
{
  const h = makeEnv([]);
  h.ui.render();
  check('기록이 없으면 안내 문장 하나', h.els.list.children.length === 1 && h.els.list.children[0].textContent === '통화를 마치면 여기에 지난 이야기가 쌓여요.' && h.els.list.children[0].className === 'record-empty');
  const noEls = createRecordList({ els: null });
  noEls.render();
  check('요소가 없어도 오류 없이 넘어간다', true);
}

/* ── 2) 목록: 최근 것이 위, 시간·인사·나·답·오류 ── */
{
  const h = makeEnv([
    { at: '1', source: '인사', user: '(통화 시작)', answer: '어서 오게', character: '선녀보살' },
    { at: '2', source: '대화', user: '안녕하세요', answer: '반가워요', character: '작명 선생' },
    { at: '3', source: '대화', user: '질문', error: 'timeout' },
  ]);
  h.ui.render();
  const items = h.els.list.children;
  check('최근 항목이 맨 위에 온다', items.length === 3 && texts(items[0]).includes('[3]') && texts(items[2]).includes('[1]'), JSON.stringify(items.map((x) => texts(x))));
  const recent = texts(items[0]);
  check('오류 항목: 사용자 말과 오류 안내', recent.includes('나: 질문') && recent.includes('이 말에는 답을 받지 못했어요.'));
  const mid = texts(items[1]);
  check('대화 항목: 나·캐릭터 이름·답', mid.includes('나: 안녕하세요') && mid.includes('작명 선생: 반가워요'));
  const first = texts(items[2]);
  check('인사 항목: "첫 인사" 표시·(통화 시작)은 나 표시 안 함', first.includes('첫 인사') && !first.some((t) => t.includes('(통화 시작)')) && first.includes('선녀보살: 어서 오게'), JSON.stringify(first));
  check('대화 항목의 시간 표시', texts(items[1]).includes('[2]'));
  check('캐릭터 이름이 없으면 선녀보살로 표시', (() => { const e = makeEnv([{ at: '5', user: 'x', answer: 'y' }]); e.ui.render(); return texts(e.els.list.children[0]).includes('선녀보살: y'); })());
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
