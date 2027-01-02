/* TTS 문장 계획 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-tts-utterance.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { buildUtterancePlan, gestureForPart, neuralGuardMs } = require(path.join(root, 'modules/speech/tts-utterance.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

const near = (a, b) => Math.abs(a - b) < 1e-9;

/* ── 1) 높낮이·속도 흔들기 ── */
const p0 = buildUtterancePlan('첫 문장이에요.', 0, { rate: 0.85, pitch: 0.8 });
const p1 = buildUtterancePlan('둘째 문장이에요.', 1, { rate: 0.85, pitch: 0.8 });
const p2 = buildUtterancePlan('셋째 문장이에요.', 2, { rate: 0.85, pitch: 0.8 });
check('index 0: rate −0.006, pitch −0.012', near(p0.rate, 0.844) && near(p0.pitch, 0.788), JSON.stringify(p0));
check('index 1: 기본값 그대로', near(p1.rate, 0.85) && near(p1.pitch, 0.8), JSON.stringify(p1));
check('index 2: rate +0.006, pitch +0.012', near(p2.rate, 0.856) && near(p2.pitch, 0.812), JSON.stringify(p2));
const pHigh = buildUtterancePlan('문장', 2, { rate: 1.4, pitch: 1.4 });
check('높낮이·속도는 1.4를 넘지 않는다', pHigh.rate <= 1.4 && pHigh.pitch <= 1.4, JSON.stringify(pHigh));
const pLow = buildUtterancePlan('문장', 0, { rate: 0.6, pitch: 0.6 });
check('높낮이·속도는 0.6 밑으로 내려가지 않는다', pLow.rate >= 0.6 && pLow.pitch >= 0.6, JSON.stringify(pLow));
check('같은 index는 같은 계획을 돌려준다', JSON.stringify(buildUtterancePlan('같은', 1)) === JSON.stringify(buildUtterancePlan('같은', 1)));

/* ── 2) 몸짓 ── */
check('물음표 문장은 고개 기울이기', gestureForPart('어떤 느낌이 좋으세요?') === 'tilt');
check('느낌표 문장은 끄덕이기', gestureForPart('정말 좋아요!') === 'nod');
check('보통 문장은 몸짓 없음', gestureForPart('그렇지요.') === '');
check('물음표가 느낌표보다 먼저다', gestureForPart('정말? 좋아!') === 'tilt');
check('문장 계획에 몸짓이 들어 있다', buildUtterancePlan('좋으세요?', 0).gesture === 'tilt');

/* ── 3) 안전장치 시간 ── */
check('짧은 문장 안전장치 최소 6000ms', buildUtterancePlan('짧은 문장', 0).guardMs === 6000);
check('긴 문장은 길이에 비례한다', buildUtterancePlan('가'.repeat(4), 0).guardMs === 6000 && buildUtterancePlan('가'.repeat(20), 0).guardMs === 20 * 520 + 3000);
check('신경망 안전장치 최소 9000ms', neuralGuardMs('짧게') === 9000);
check('신경망 안전장치는 길이에 비례한다', neuralGuardMs('가'.repeat(20)) === 20 * 520 + 4000);

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
