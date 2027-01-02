/* 프로필 칩 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-profile-chip.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { profileChipLabel, createProfileChip } = require(path.join(root, 'modules/ui/profile-chip.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* ── 1) 문구 만들기 ── */
check('이름이 있으면 이름을 보여 준다', JSON.stringify(profileChipLabel({ name: ' 승순 ', date: '1970-05-06' })) === JSON.stringify({ hasProfile: true, text: '승순' }));
check('이름이 비어 있으면 생년월일', JSON.stringify(profileChipLabel({ name: '  ', date: '1970-05-06', calendar: '양력' })) === JSON.stringify({ hasProfile: true, text: '1970.5.6' }));
check('음력 생일은 "음 "을 붙인다', profileChipLabel({ date: '1970-05-06', calendar: '음력' }).text === '음 1970.5.6');
check('음력 윤달이면 " 윤달"을 붙인다', profileChipLabel({ date: '1970-05-06', calendar: '음력', leap: true }).text === '음 1970.5.6 윤달');
check('양력 leap 값은 무시한다', profileChipLabel({ date: '1970-05-06', calendar: '양력', leap: true }).text === '1970.5.6');
check('날짜가 없으면 "생년월일 넣기"', JSON.stringify(profileChipLabel({})) === JSON.stringify({ hasProfile: false, text: '생년월일 넣기' }));
check('잘못된 값이어도 안내 문구', profileChipLabel(null).text === '생년월일 넣기' && profileChipLabel({ date: '이상한날' }).hasProfile === false);

/* ── 2) 그리기 ── */
function makeEnv(profile) {
  const classes = new Set();
  const els = {
    chip: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } },
    text: { textContent: '' },
  };
  const ui = createProfileChip({ els, getProfile: () => profile });
  return { ui, els, classes };
}
{
  const h = makeEnv({ name: '승순' });
  h.ui.render();
  check('이름이 있으면 has-profile 클래스·이름 글자', h.classes.has('has-profile') && h.els.text.textContent === '승순');
  const h2 = makeEnv({});
  h2.ui.render();
  check('프로필이 없으면 has-profile 제거·"생년월일 넣기"', !h2.classes.has('has-profile') && h2.els.text.textContent === '생년월일 넣기');
  const h3 = makeEnv({ date: '2001-12-31' });
  h3.ui.render();
  check('생일만 있으면 점으로 잇는다', h3.classes.has('has-profile') && h3.els.text.textContent === '2001.12.31');
  const noEls = createProfileChip({ els: null, getProfile: () => ({}) });
  noEls.render();
  check('요소가 없어도 오류 없이 넘어간다', true);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
