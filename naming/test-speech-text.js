/* 말할 글 다듬기·문장 나누기·쉼·STT 받아쓰기 보정 모듈 검사.
   실행: ai-shrine 폴더에서 `node naming/test-speech-text.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const speechText = require(path.join(root, 'modules/speech/speech-text.js'));
const { speakableText, splitSentences, pauseAfter, fixSttText, hanjaReadingForSpeech } = speechText;

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

const hanja = { 林: { r: ['임', '림'] }, 俊: { r: ['준'] }, 瑞: { r: ['서'] } };

/* ── 1) speakableText: 번호·한자·마크다운·이모지 ── */
check('119/109는 이름으로 읽는다', speakableText('바로 119와 109로 연락해') === '바로 일일구와 일공구로 연락해', speakableText('바로 119와 109로 연락해'));
check('숫자 안의 119는 바꾸지 않는다', speakableText('번호 2119야') === '번호 2119야', speakableText('번호 2119야'));
check('이름 뒤 한자 묶음 (林俊瑞)는 읽지 않는다', speakableText('임서준(林俊瑞)입니다', hanja) === '임서준입니다', speakableText('임서준(林俊瑞)입니다', hanja));
check('俊(준걸 준)은 괄호 안 뜻만 읽는다', speakableText('俊(준걸 준)은 좋다', hanja) === '준걸 준은 좋다', speakableText('俊(준걸 준)은 좋다', hanja));
check('한자 map이 있으면 독음으로 읽는다', speakableText('林俊瑞', hanja) === '임준서', speakableText('林俊瑞', hanja));
check('한자 map이 없으면 한자는 빼고 읽는다', speakableText('林俊瑞 반가워', null) === '반가워', speakableText('林俊瑞 반가워', null));
check('마크다운 기호·링크·이모지는 정리한다', speakableText('**굵게** [링크](https://a.b) 😀') === '굵게 링크', speakableText('**굵게** [링크](https://a.b) 😀'));
check('목록 기호는 지운다', speakableText('- 첫째\n- 둘째') === '첫째 둘째', speakableText('- 첫째\n- 둘째'));

/* ── 2) splitSentences: 짧은 토막 합치기·긴 문장 나누기 ── */
const merged = splitSentences('기운이 좋아 보이는구먼. 어머. 반갑습니다 오늘도.');
check('짧은 토막("어머.")은 앞 문장에 붙인다', merged.length === 2 && merged[0] === '기운이 좋아 보이는구먼. 어머.', merged.join(' | '));
const two = splitSentences('첫 번째 문장이다. 두 번째 문장도 길다.');
check('문장 단위로 나눈다', two.length === 2 && two[0] === '첫 번째 문장이다.' && two[1] === '두 번째 문장도 길다.', JSON.stringify(two));
const longText = '오늘은 날씨가 좋아요, 바람도 시원해요, 그래서 산책하기 좋아요, 저녁에는 공기도 차분해요.';
const longParts = splitSentences(longText, 20);
check('긴 문장은 longChars 안에서 나눈다', longParts.length >= 3 && longParts.every((p) => p.length <= 20), JSON.stringify(longParts));
check('빈 문자열은 빈 배열', splitSentences('').length === 0);
check('긴 문장은 기본 72자 기준으로 나눈다', splitSentences(longText).length >= 1 && splitSentences(longText).every((p) => p.length <= 72), JSON.stringify(splitSentences(longText)));

/* ── 3) pauseAfter: 문장 끝 표시에 따라 쉼 ── */
check('되묻는 말(?) 뒤엔 base+140', pauseAfter('어떻게 지내시나요?', 300) === 440);
check('말줄임(…) 뒤엔 base+140', pauseAfter('그래서…', 300) === 440);
check('느낌표(!) 뒤엔 base+60', pauseAfter('정말 좋아요!', 300) === 360);
check('보통 문장은 base 그대로', pauseAfter('그렇지요.', 300) === 300);

/* ── 4) fixSttText: 실제 녹음 오인식 보정 ── */
check('"취업은이 궁금해요" → "취업운이 궁금해요"', fixSttText('취업은이 궁금해요') === '취업운이 궁금해요', fixSttText('취업은이 궁금해요'));
check('"취업은 좀 봐주세요" → "취업운 좀 봐주세요"', fixSttText('취업은 좀 봐주세요') === '취업운 좀 봐주세요', fixSttText('취업은 좀 봐주세요'));
check('"최여분" → "취업운"', fixSttText('최여분이 궁금해요') === '취업운이 궁금해요', fixSttText('최여분이 궁금해요'));
check('문장 첫머리 "쟤" → "제"', fixSttText('쟤 이리 와') === '제 이리 와', fixSttText('쟤 이리 와'));
check('"나 그녀가 잘못했어요" → "그녀가 바람폈어요"', fixSttText('나 그녀가 잘못했어요') === '그녀가 바람폈어요', fixSttText('나 그녀가 잘못했어요'));
check('정상 문장은 건드리지 않는다', fixSttText('취업은 어떻게 됐어') === '취업은 어떻게 됐어', fixSttText('취업은 어떻게 됐어'));
check('hanjaReadingForSpeech: map 없으면 빈 문자열', hanjaReadingForSpeech('林', null) === '');

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
