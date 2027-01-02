/* 브라우저 TTS 목소리 고르기 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-voice-picker.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { koreanVoiceScore, pickKoreanVoice } = require(path.join(root, 'modules/speech/voice-picker.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* ── 1) 점수: 온라인·신경망 계열이 먼저 ── */
check('Chrome "Google 한국의"가 가장 높다', koreanVoiceScore({ name: 'Google 한국의' }) === 8, String(koreanVoiceScore({ name: 'Google 한국의' })));
check('Edge SunHi Online이 그다음', koreanVoiceScore({ name: 'Microsoft SunHi Online (Natural) - Korean (Korea)' }) === 7);
check('Windows 기본 목소리는 낮은 점수', koreanVoiceScore({ name: 'Microsoft Heami - Korean (Korea)' }) === 1, String(koreanVoiceScore({ name: 'Microsoft Heami - Korean (Korea)' })));
check('모르는 목소리는 0점', koreanVoiceScore({ name: 'SomeVoice' }) === 0);

/* ── 2) 고르기: 한국어만, 점수 우선, 없으면 ko-KR, 그래도 없으면 첫 한국어 ── */
const list = [
  { name: 'Microsoft Heami - Korean (Korea)', lang: 'ko-KR' },
  { name: 'Google 한국의', lang: 'ko-KR' },
  { name: 'English Voice', lang: 'en-US' },
];
check('한국어 목소리 중 점수가 가장 높은 것을 고른다', pickKoreanVoice(list) === list[1], pickKoreanVoice(list) && pickKoreanVoice(list).name);
check('한국어 목소리가 없으면 null', pickKoreanVoice([{ name: 'English Voice', lang: 'en-US' }]) === null);
check('빈 목록·잘못된 값이면 null', pickKoreanVoice([]) === null && pickKoreanVoice(null) === null);
const noScore = [{ name: '아무개', lang: 'ko' }, { name: '다른이', lang: 'ko-KR' }];
check('점수가 모두 0이면 ko-KR 목소리를 고른다', pickKoreanVoice(noScore) === noScore[1], pickKoreanVoice(noScore) && pickKoreanVoice(noScore).name);
const onlyOne = [{ name: '아무개', lang: 'ko' }];
check('한국어 목소리가 하나면 그것을 고른다', pickKoreanVoice(onlyOne) === onlyOne[0]);
check('영어 en-US 목소리는 후보에서 뺀다', pickKoreanVoice([{ name: 'Google US English', lang: 'en-US' }, { name: 'SunHi Online', lang: 'ko-KR' }]).name === 'SunHi Online');

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
