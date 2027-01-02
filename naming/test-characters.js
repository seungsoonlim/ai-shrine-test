/* 캐릭터 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-characters.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const seonnyeo = require(path.join(root, 'modules/characters/seonnyeo.js'));
const jakmyeong = require(path.join(root, 'modules/characters/jakmyeong.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* ── 1) 선녀보살 ── */
check('선녀보살: id·이름·도장·분야', seonnyeo.id === 'seonnyeo' && seonnyeo.name === '선녀보살' && seonnyeo.seal === '神' && seonnyeo.fields === '신점 · 사주 · 대운');
check('선녀보살: 방울 있음·목소리 기본·리그 seonnyeo', seonnyeo.hasBell === true && seonnyeo.ttsProfile === '' && seonnyeo.rig === 'seonnyeo');
check('선녀보살: 프롬프트 v13·핵심 규칙 포함', seonnyeo.promptVersion === 'v13' && seonnyeo.prompt.includes('너는 "선녀보살"이다') && seonnyeo.prompt.includes('[안전 규칙 — 항상 우선]') && seonnyeo.prompt.includes('109(자살예방상담)'));
check('선녀보살: 상태 문구 덮어쓰기 없음', Object.keys(seonnyeo.statusText).length === 0 && Object.keys(seonnyeo.dockHint).length === 0 && Object.keys(seonnyeo.micAria).length === 0);
check('선녀보살: 동결된 설정', Object.isFrozen(seonnyeo));

/* ── 2) 작명 선생 ── */
check('작명 선생: id·이름·도장·분야', jakmyeong.id === 'jakmyeong' && jakmyeong.name === '작명 선생' && jakmyeong.seal === '名' && jakmyeong.fields === '이름 · 한자 · 오행');
check('작명 선생: 방울 없음·목소리 jakmyeong·리그 jakmyeong', jakmyeong.hasBell === false && jakmyeong.ttsProfile === 'jakmyeong' && jakmyeong.rig === 'jakmyeong');
check('작명 선생: 프롬프트 v3·성씨 확인 규칙 포함', jakmyeong.promptVersion === 'v3' && jakmyeong.prompt.includes('너는 "작명 선생"이다') && jakmyeong.prompt.includes('**성씨 확인이 먼저다.**'));
check('작명 선생: 반려동물 전용 프롬프트가 따로 있음', typeof jakmyeong.petPrompt === 'string' && jakmyeong.petPrompt.includes('반려동물') && jakmyeong.petPrompt.includes('[이름 후보 — 반려동물]') && jakmyeong.petPrompt !== jakmyeong.prompt);
check('작명 선생: 인사말 3개', Array.isArray(jakmyeong.openers) && jakmyeong.openers.length === 3 && jakmyeong.openers[0].includes('작명 선생'));
check('작명 선생: 생각 중 상태 문구 3종', jakmyeong.statusText.thinking === '이름을 살펴보는 중…' && jakmyeong.dockHint.thinking === '이름 한 글자씩 짚어 보는 중…' && jakmyeong.micAria.thinking === '이름을 살펴보는 중');
check('작명 선생: 동결된 설정', Object.isFrozen(jakmyeong) && Object.isFrozen(jakmyeong.openers));

/* ── 3) 공통 모양: 두 캐릭터가 같은 키를 가진다 ── */
{
  const keys = ['id', 'name', 'seal', 'fields', 'line', 'prompt', 'promptVersion', 'hasBell', 'ttsProfile', 'rig', 'statusText', 'dockHint', 'micAria'];
  check('두 캐릭터가 같은 설정 키를 가진다', keys.every((k) => k in seonnyeo && k in jakmyeong), keys.filter((k) => !(k in seonnyeo) || !(k in jakmyeong)).join(','));
  check('캐릭터 id와 키 이름이 같다', seonnyeo.id === 'seonnyeo' && jakmyeong.id === 'jakmyeong');
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
