/* 작명 글자 규칙 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-naming-text.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const {
  SURNAME_HANJA, SURNAME_CLAN, detectClanInText, normalizeJakmyeongSpeech, detectSurnameInText,
  surnameOptions, initialConsonantOf, soundElementOf, MEANING_HINTS, PURE_NAME_RE,
} = require(path.join(root, 'modules/rules/naming-text.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* ── 1) 성씨·본관 자료 ── */
check('성씨 한자: 김·이·임·남궁', JSON.stringify(SURNAME_HANJA.김) === JSON.stringify(['金']) && SURNAME_HANJA.임.join() === '林,任' && SURNAME_HANJA.남궁.join() === '南宮');
check('본관: 풍천은 任, 나주는 林', SURNAME_CLAN.풍천.임 === '任' && SURNAME_CLAN.나주.임 === '林' && SURNAME_CLAN.경주.김 === '金');

/* ── 2) 본관 찾기 ── */
check('본관+성씨를 찾는다', JSON.stringify(detectClanInText('풍천 임씨입니다')) === JSON.stringify({ clan: '풍천', surname: '임', hanja: '任' }));
check('본관만 있고 성씨가 없으면 null', detectClanInText('풍천에 살아요') === null && detectClanInText('') === null);
check('본관 뒤 다른 글자는 무시', detectClanInText('나주 임시') && detectClanInText('나주 임시').hanja === '林');

/* ── 3) 받아쓰기 보정 ── */
check('계명 → 개명', normalizeJakmyeongSpeech('계명 좀 하고 싶어요') === '개명 좀 하고 싶어요');
check('개념 좀 → 개명 좀', normalizeJakmyeongSpeech('개념 좀 해주세요') === '개명 좀 해주세요');
check('펑션 → 성은', normalizeJakmyeongSpeech('펑션은 김입니다') === '성은은 김입니다');
check('임시 → 임씨', normalizeJakmyeongSpeech('임시예요') === '임씨예요' && normalizeJakmyeongSpeech('임시역') === '임씨요');
check('본관+임시 → 본관 임씨', normalizeJakmyeongSpeech('풍천 임시') === '풍천 임씨');
check('장명진 해주세요 → 작명 해주세요', normalizeJakmyeongSpeech('장명진 해주세요') === '작명 해주세요');
check('그냥 문장의 장명진은 그대로', normalizeJakmyeongSpeech('장명진이라는 사람') === '장명진이라는 사람');
check('넘게 한지 → 넘게 산 지 / 5년 한지 → 5년 산 지', normalizeJakmyeongSpeech('결혼한 지 넘게 한지') === '결혼한 지 넘게 산 지' && normalizeJakmyeongSpeech('5년 한지') === '5년 산 지');

/* ── 4) 성씨 찾기 ── */
check('"임씨예요" → 임', detectSurnameInText('임씨예요') === '임');
check('"제 성은 김입니다" → 김', detectSurnameInText('제 성은 김입니다') === '김');
check('"성씨가 박이에요" → 박', detectSurnameInText('성씨가 박이에요') === '박');
check('"남궁이라고 해요" → 남궁', detectSurnameInText('남궁이라고 해요') === '남궁');
check('성씨가 없으면 빈 값', detectSurnameInText('안녕하세요') === '' && detectSurnameInText('') === '');
check('성씨 단어가 아닌 일반 문장은 오인하지 않는다', detectSurnameInText('이거 얼마예요') === '');

/* ── 5) 성씨 한자 후보 ── */
{
  const hanjaMap = {
    金: { w: 8, m: ['쇠'], j: '금' },
    李: { w: 7, m: ['오얏'], j: '목' },
    林: { w: 8, m: ['수풀'], j: '목' },
    任: { w: 6, m: ['맡길'], j: '화' },
  };
  const list = surnameOptions('임', hanjaMap, '任');
  check('고른 한자를 맨 앞으로 보낸다', list.length === 2 && list[0].hanja === '任' && list[1].hanja === '林');
  check('후보에 획수·뜻·오행을 붙인다', list[0].strokes === 6 && list[0].meaning === '맡길' && list[0].element === '화' && list[0].chars[0].ch === '任', JSON.stringify(list[0]));
  check('획수 없는 한자 글자는 건너뛴다', surnameOptions('김', { 金: { m: ['쇠'] } }).length === 0);
  check('모르는 성씨는 빈 목록', surnameOptions('없음', hanjaMap).length === 0);
}

/* ── 6) 초성·소리오행 ── */
check('초성: 가→ㄱ, 까→ㄲ, 하→ㅎ', initialConsonantOf('가') === 'ㄱ' && initialConsonantOf('까') === 'ㄲ' && initialConsonantOf('하') === 'ㅎ');
check('한글이 아니면 빈 값', initialConsonantOf('A') === '' && initialConsonantOf('') === '');
check('소리오행: 초성표에서 찾는다', soundElementOf('가', { choseong: { byConsonant: { ㄱ: '목', ㅎ: '수' } } }) === '목' && soundElementOf('하', { choseong: { byConsonant: { ㄱ: '목', ㅎ: '수' } } }) === '수');
check('소리 자료가 없으면 빈 값', soundElementOf('가', null) === '' && soundElementOf('가', {}) === '');

/* ── 7) 뜻 단서·순우리말 정규식 ── */
check('뜻 단서 목록: 18쌍이고 [언제, 무엇] 정규식', MEANING_HINTS.length === 18 && MEANING_HINTS.every((pair) => pair[0] instanceof RegExp && pair[1] instanceof RegExp));
check('"지혜"를 넣으면 지혜 관련 단서가 걸린다', MEANING_HINTS.some(([when, what]) => when.test('지혜로운 아이') && what.test('총명')));
check('순우리말 요청을 찾는다', PURE_NAME_RE.test('순우리말로 지어 주세요') && !PURE_NAME_RE.test('한자 뜻으로 지어 주세요'));

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
