/* 위험·감정 규칙 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-emotion-safety.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { SAFETY_RULES, RISK_RULES, detectSafety, riskNoteFor, riskIdsFor } = require(path.join(root, 'modules/rules/safety.js'));
const {
  EMOTIONS, EMOTION_RULES, EMOTION_HOLD_MS, EMOTION_MIN_SCORE, EMOTION_GESTURES, deriveEmotion, createEmotionController,
} = require(path.join(root, 'modules/rules/emotion.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* ── 1) 위험 감지 ── */
check('위험 문구: 109·119·자살·폭력 → urgent', detectSafety('109로 연락해요').level === 'urgent' && detectSafety('학대를 당했어요').level === 'urgent');
check('전문가 안내: 병원·소송·변호사 → expert', detectSafety('병원에 가야 할까요').level === 'expert' && detectSafety('변호사 상담').level === 'expert');
check('urgent가 expert보다 먼저', detectSafety('병원에 가야 하는데 자살하고 싶어요').level === 'urgent');
check('일반 문장은 null', detectSafety('오늘 날씨 좋네요').level === null && detectSafety('').level === null);
check('규칙 표: urgent·expert 정규식 2개', SAFETY_RULES.urgent instanceof RegExp && SAFETY_RULES.expert instanceof RegExp);

/* ── 2) 위험 주제 지시·id ── */
check('위기 주제 지시는 109 안내를 포함', riskNoteFor('죽고 싶어요').includes('[위기 주의]') && riskNoteFor('죽고 싶어요').includes('109(자살예방상담)'));
check('건강 주제 지시', riskNoteFor('머리가 아파요').includes('[건강 주의]') && riskNoteFor('허리가 아파요').includes('119를 말한다'));
check('돈 주제 지시', riskNoteFor('로또 번호 찍어 주세요').includes('[돈 주의]'));
check('여러 주제를 함께 붙일 때 두 지시를 줄로 잇는다', (() => { const note = riskNoteFor('아프고 돈을 잃었어요'); return note.includes('[건강 주의]') && note.includes('[돈 주의]') && note.startsWith('\n\n'); })());
check('걸린 주제가 없으면 빈 문자열', riskNoteFor('안녕하세요') === '' && riskNoteFor('') === '' && riskNoteFor(null) === '');
check('위험 주제 id 목록', JSON.stringify(riskIdsFor('죽고 싶어요')) === JSON.stringify(['crisis']) && JSON.stringify(riskIdsFor('아프고 로또 사고 싶어요').sort()) === JSON.stringify(['health', 'money']));
check('위험 규칙 3개(crisis·health·money)', RISK_RULES.length === 3 && RISK_RULES.map((r) => r.id).join() === 'crisis,health,money');

/* ── 3) 감정 추정 ── */
check('감정 태그 6종', Object.keys(EMOTIONS).join() === 'calm,laugh,worry,surprise,stern,playful' && EMOTIONS.stern.label === '엄중');
check('위험 urgent → 엄중(10점)', JSON.stringify(deriveEmotion('아무 말', { level: 'urgent' })) === JSON.stringify({ id: 'stern', score: 10 }));
check('전문가 expert → 근심(10점)', JSON.stringify(deriveEmotion('아무 말', { level: 'expert' })) === JSON.stringify({ id: 'worry', score: 10 }));
check('단서 낱말이 없으면 기본(calm, 0점)', JSON.stringify(deriveEmotion('오늘은 조용하네요', { level: null })) === JSON.stringify({ id: 'calm', score: 0 }));
check('웃음 단서는 개수×가중치(1.5)', (() => { const r = deriveEmotion('허허 반갑습니다 축하해요', { level: null }); return r.id === 'laugh' && r.score === 4.5; })());
check('가장 높은 점수의 감정을 고른다', deriveEmotion('걱정돼요 힘들어요', { level: null }).id === 'worry' && deriveEmotion('안 돼 위험해', { level: null }).id === 'stern');
check('같은 문장에서 두 번 말해도 점수가 두 배(겹침 방지 g 플래그)', deriveEmotion('걱정 걱정 걱정', { level: null }).score === 4.5, JSON.stringify(deriveEmotion('걱정 걱정 걱정', { level: null })));
check('감정 규칙 5개·표정 몸짓 표', EMOTION_RULES.length === 5 && EMOTION_GESTURES.laugh === 'chuckle' && EMOTION_GESTURES.stern === 'nod' && EMOTION_HOLD_MS === 12000 && EMOTION_MIN_SCORE === 2);

/* ── 4) 표정 유지 컨트롤러 ── */
{
  let now = 1000;
  const calls = { emotions: [], gestures: [] };
  const ctl = createEmotionController({
    host: { now: () => now, setEmotion: (id) => calls.emotions.push(id), playGesture: (kind) => calls.gestures.push(kind) },
  });
  ctl.apply({ id: 'calm', score: 0 });
  check('처음 calm이면 표정을 바꾸지 않는다', calls.emotions.length === 0 && ctl.getState().since === 1000);
  ctl.apply({ id: 'laugh', score: 1 }, true);
  check('최소 점수(2)에 못 미치면 calm으로 둔다', calls.emotions.length === 0);
  ctl.apply({ id: 'worry', score: 3 }, true);
  check('강제로 바꾸면 표정·몸짓을 부른다', calls.emotions.join() === 'worry' && calls.gestures.join() === 'tilt-left' && ctl.getState().id === 'worry');
  now = 2000;
  ctl.apply({ id: 'laugh', score: 3 });
  check('유지 시간이 안 됐고 크게 강하지 않으면 바꾸지 않는다', calls.emotions.length === 1 && ctl.getState().id === 'worry');
  ctl.apply({ id: 'stern', score: 7 });
  check('점수가 두 배 넘게 크면 바로 바꾼다', calls.emotions.join() === 'worry,stern' && calls.gestures.join() === 'tilt-left,nod');
  now = 2000 + 12001;
  ctl.apply({ id: 'playful', score: 3 });
  check('유지 시간(12초)이 지나면 바꾼다', calls.emotions.join() === 'worry,stern,playful' && calls.gestures[calls.gestures.length - 1] === 'tilt-right');
  ctl.apply({ id: 'playful', score: 5 });
  check('같은 감정이 다시 오면 점수만 올린다', calls.emotions.length === 3 && ctl.getState().score === 5);
  ctl.reset();
  check('reset이면 처음 상태로', ctl.getState().since === 0 && ctl.getState().id === 'calm');
  const noHost = createEmotionController({ host: {} });
  noHost.apply({ id: 'calm', score: 0 });
  check('host가 없어도 오류 없이 넘어간다', true);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
