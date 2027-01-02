/* 작명 시작 시트 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-jakmyeong-sheet.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createJakmyeongSheet } = require(path.join(root, 'modules/ui/jakmyeong-sheet.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv() {
  const els = {
    sheet: { hidden: true },
    title: { textContent: '' },
    lead: { textContent: '' },
    go: { textContent: '' },
    nameBlock: { hidden: true },
    petBlock: { hidden: true },
  };
  const started = [];
  const ui = createJakmyeongSheet({ els, onStart: (mode) => started.push(mode) });
  return { ui, els, started };
}

{
  const h = makeEnv();
  h.ui.open('person');
  check('사람 작명: 제목·버튼 문구·이름 칸만 보임', h.els.sheet.hidden === false && h.els.title.textContent === '이름 작명 전에' && h.els.go.textContent === '작명 선생에게 전화' && h.els.nameBlock.hidden === false && h.els.petBlock.hidden === true);
  check('사람 작명 안내 문구에 개명·같은 글자 안내', h.els.lead.textContent.includes('개명 상담이면') && h.els.lead.textContent.includes('같은 글자는 피해'));
  h.ui.open('pet');
  check('반려동물 작명: 제목·버튼 문구·반려동물 칸만 보임', h.els.title.textContent === '반려동물 이름 짓기' && h.els.go.textContent === '반려동물 이름 지으러 전화' && h.els.nameBlock.hidden === true && h.els.petBlock.hidden === false);
  check('반려동물 안내 문구에 기기 안·저장 안 함', h.els.lead.textContent.includes('이 기기 안에서') && h.els.lead.textContent.includes('저장하지 않아요'));
  check('모르는 모드면 사람 작명으로', (() => { const e = makeEnv(); e.ui.open('weird'); return e.ui.getMode() === 'person'; })());
  h.ui.close();
  check('close → 시트 숨김', h.els.sheet.hidden === true);
  h.ui.open('pet');
  h.ui.start();
  check('start → 시트 닫고 현재 모드로 통화 시작', h.els.sheet.hidden === true && h.started.join() === 'pet');
  const noEls = createJakmyeongSheet({ els: null, onStart: () => {} });
  noEls.open('pet'); noEls.close(); noEls.start();
  check('요소가 없어도 오류 없이 넘어간다', true);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
