/* 입 모양 타임라인 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-mouth-timeline.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { buildMouthQueue, findMouthIndex, mouthEntryAtRatio, MOUTH_MS } = require(path.join(root, 'modules/ui/mouth-timeline.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* ── 1) 한글 음절 → 입 모양 ── */
{
  const q = buildMouthQueue('가');
  check('"가"는 중간 벌린 입(mid) 하나', q.length === 1 && q[0].shape === 'mid' && q[0].ms === MOUTH_MS.vowel && q[0].ci === 0, JSON.stringify(q));
  check('"마"는 입술 다묾(closed) 뒤 mid', q.length === 1 && q[0].shape === 'mid');
  const ma = buildMouthQueue('마');
  check('"마"는 ㅁ 받침 없음 → 다묾+mid 두 항목', ma.length === 2 && ma[0].shape === 'closed' && ma[0].ms === MOUTH_MS.lip && ma[1].shape === 'mid', JSON.stringify(ma));
  const gam = buildMouthQueue('감');
  check('"감"은 mid 뒤 받침 ㅁ이 다묾(closed)', gam.length === 2 && gam[0].shape === 'mid' && gam[1].shape === 'closed' && gam[1].ms === MOUTH_MS.coda, JSON.stringify(gam));
  const go = buildMouthQueue('고');
  check('"고"는 둥근 입(o)', go[0].shape === 'o');
  const gu = buildMouthQueue('구');
  check('"구"는 오무린 입(u)', gu[0].shape === 'u');
  const gat = buildMouthQueue('갓');
  check('받침 ㅅ은 작은 입(small)', gat[gat.length - 1].shape === 'small' && gat[gat.length - 1].ms === MOUTH_MS.coda);
}

/* ── 2) 문장부호·공백·기호 ── */
{
  const stop = buildMouthQueue('.');
  check('마침표는 다문 입·stop 시간', stop.length === 1 && stop[0].shape === 'closed' && stop[0].ms === MOUTH_MS.stop);
  const comma = buildMouthQueue(',');
  check('쉼표는 다문 입·comma 시간', comma[0].shape === 'closed' && comma[0].ms === MOUTH_MS.comma);
  const gap = buildMouthQueue(' ');
  check('공백은 다문 입·gap 시간', gap[0].shape === 'closed' && gap[0].ms === MOUTH_MS.gap);
  const digit = buildMouthQueue('1');
  check('숫자·영문은 small·120ms', digit[0].shape === 'small' && digit[0].ms === 120);
  check('빈 문자열은 빈 목록', buildMouthQueue('').length === 0);
}

/* ── 3) 원문 위치(ci)와 글자 경계 동기화 ── */
{
  const q = buildMouthQueue('가나 다');
  check('ci는 원문에서 글자의 위치', q[0].ci === 0 && q[1].ci === 1 && q[q.length - 1].ci === 3, JSON.stringify(q.map((x) => [x.shape, x.ci])));
  check('charIndex 0 → 첫 항목', findMouthIndex(q, 0) === 0);
  check('charIndex 1 → 둘째 글자 첫 항목', findMouthIndex(q, 1) === 1);
  check('charIndex가 끝을 넘으면 -1', findMouthIndex(q, 99) === -1);
}

/* ── 4) 오디오 재생 비율에 맞는 입 모양 ── */
{
  const q = buildMouthQueue('가나다라');
  check('비율 0 → 첫 항목', mouthEntryAtRatio(q, 0) === q[0]);
  check('비율 1 → 마지막 항목', mouthEntryAtRatio(q, 1) === q[q.length - 1]);
  check('비율은 0~1로 잘린다', mouthEntryAtRatio(q, -1) === q[0] && mouthEntryAtRatio(q, 9) === q[q.length - 1]);
  check('빈 queue는 null', mouthEntryAtRatio([], 0.5) === null);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
