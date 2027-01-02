/* 오늘의 기운 규칙 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-today-luck.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const luck = require(path.join(root, 'modules/rules/today-luck.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* ── 1) 오행 자료 ── */
check('오행 관계: 상생 목→화, 상극 목→토, 이전 화←목, 극하는 오행 목←금', luck.ELEMENT_NEXT.목 === '화' && luck.ELEMENT_OVERCOMES.목 === '토' && luck.ELEMENT_PREV.화 === '목' && luck.ELEMENT_OVERCOMER.목 === '금' && luck.ELEMENT_OVERCOMES.수 === '화');
check('오행 순서·색 5종(이름·예시·팔레트·태그)', luck.ELEMENT_ORDER === '수목화토금' && Object.keys(luck.COLOR_BY_ELEMENT).length === 5 && luck.COLOR_BY_ELEMENT.수.name === '검푸른색' && luck.COLOR_BY_ELEMENT.목.palette.length === 3 && luck.COLOR_BY_ELEMENT.화.tags.includes('니트'));
check('오행별 뜻·점 색(ELEMENT_META)', Object.keys(luck.ELEMENT_META).length === 5 && luck.ELEMENT_META.수.label === '물' && luck.ELEMENT_META.금.dot === '#e8e4d8');
check('자리·시진·숫자 표', Object.keys(luck.PLACE_BY_ELEMENT).length === 5 && luck.PLACE_BY_ELEMENT.목.length === 2 && luck.PLACE_TIPS.length === 3 && luck.TIME_BY_ELEMENT.수[0].key === '해시' && luck.NUMBER_BY_ELEMENT.수.join() === '1,6');

/* ── 2) 날짜에 따라 돌려 고르기 ── */
check('시진: 날짜 번호에 따라 두 개를 번갈아 고른다', luck.pickTimeSlot('목', 0).key === '묘시' && luck.pickTimeSlot('목', 1).key === '인시' && luck.pickTimeSlot('목', -1).key === '인시');
check('시진: 모르는 오행이면 null', luck.pickTimeSlot('없음', 0) === null);
check('자리: 날짜 번호에 따라 두 자리를 번갈아 고른다', luck.pickPlace('목', 0).dir === '동쪽' && luck.pickPlace('목', 1).dir === '동남쪽' && luck.pickPlace('금', 0).spot === '해 지는 창가');
check('한마디: 오행별 두 문장을 번갈아 고른다', luck.pickWord('수', 0).includes('흐름을 타기 좋은 날') && luck.pickWord('수', 1).includes('지혜가 스며드는 날') && luck.pickWord('없음', 0) === '');
check('숫자: 입기 좋은 오행 수 + 오늘 일진 오행 수(날짜로 고른다)', JSON.stringify(luck.pickNumbers('목', '목', 0)) === JSON.stringify([3, 7]) && JSON.stringify(luck.pickNumbers('목', '금', 0)) === JSON.stringify([3, 9]), JSON.stringify(luck.pickNumbers('목', '목', 0)));
check('숫자: 모르는 오행이면 빈 목록', luck.pickNumbers('없음', '목', 0).length === 0);

/* ── 3) 오늘 날짜 번호 ── */
{
  const now = new Date();
  const expected = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  check('todayDayIndex는 오늘 자정 기준 날짜 번호', luck.todayDayIndex() === expected);
}

/* ── 4) 오늘의 시간 ── */
{
  const day = luck.todayDayIndex();
  check('오행도 입기 좋은 색도 없으면 null', luck.todayTimeInfo('', null) === null);
  const plain = luck.todayTimeInfo('수', null);
  const slot = luck.pickTimeSlot('수', day);
  check('오늘 일진 오행만 있으면 그 오행 시진·한마디·숫자', plain.line === `오늘 수 기운이 도는 ${slot.label}(${slot.key})에 중요한 걸 꺼내 보세요.` && plain.word === luck.pickWord('수', day) && Array.isArray(plain.nums), JSON.stringify(plain));
  const better = { goodElement: '목', needed: '수', todayElement: '금', relation: 'clash' };
  const withColor = luck.todayTimeInfo('수', better);
  const good = luck.pickTimeSlot('목', day);
  const avoid = luck.pickTimeSlot(luck.ELEMENT_OVERCOMER.목, day);
  check('좋은 오행 기준 시진 + 피할 오행 시진에는 쉬어 가기', withColor.line.includes(`오늘 목 기운이 도는 ${good.label}(${good.key})`) && withColor.line.includes(`${avoid.label}${avoid.label.endsWith('시') ? '는' : '은'} 살짝 쉬어 가요.`), withColor.line);
}

/* ── 5) 오늘의 자리 ── */
{
  const day = luck.todayDayIndex();
  const tip = luck.PLACE_TIPS[Math.abs(day) % luck.PLACE_TIPS.length];
  check('오행도 색도 없으면 null', luck.todayPlaceInfo('', null) === null);
  const plain = luck.todayPlaceInfo('수', null);
  const next = luck.pickPlace(luck.ELEMENT_NEXT.수, day);
  check('오늘 일진 오행을 받아 주는 방향(다음 오행)', plain.line === `오늘 수 기운을 받아 주는 곳은 ${next.dir}. ${next.spot}에 앉아 보세요.` && plain.tip === tip, JSON.stringify(plain));
  const boost = luck.todayPlaceInfo('금', { goodElement: '목', needed: '수', todayElement: '금', relation: 'boost' });
  const good = luck.pickPlace('목', day);
  check('boost: 북돋아요 + 좋은 자리', boost.line.includes('오늘 금 기운이 수 기운을 북돋아요.') && boost.line.includes(`${good.dir}, ${good.spot} 자리가 좋아요.`), boost.line);
  const clash = luck.todayPlaceInfo('금', { goodElement: '목', needed: '수', todayElement: '금', relation: 'clash' });
  const avoid = luck.pickPlace('금', day);
  check('clash: 피할 방향(은/는) + 좋은 자리', clash.line.includes(`오늘 금 기운이 세니 ${avoid.dir}은 쉬어 가요.`) && clash.line.includes(`자리는 ${good.dir}(${good.spot})이 편해요.`), clash.line);
  const other = luck.todayPlaceInfo('금', { goodElement: '목', needed: '수', todayElement: '금', relation: 'same' });
  check('그 밖의 관계: 좋은 자리 안내', other.line === `오늘은 ${good.dir}, ${good.spot}에 앉아 목 기운을 받아 보세요.`);
}

/* ── 6) 코디 한 줄 ── */
{
  const good = { name: '청록색', tags: ['가디건'] };
  const base = { good, todayElement: '금' };
  check('색이 없으면 빈 문자열', luck.coordiLine(null) === '' && luck.coordiLine({ relation: 'same' }) === '');
  check('same: 하나면 충분해요', luck.coordiLine({ ...base, relation: 'same' }).includes('오늘 같은 기운이 겹쳐요. 청록색 가디건 하나면 충분해요.'));
  check('boost: 하나를 눈에 띄게', luck.coordiLine({ ...base, relation: 'boost' }).includes('오늘 금 기운이 받쳐 줘요. 청록색 가디건 하나를 눈에 띄게.'));
  check('reverse: 하나로 묶어 입기', luck.coordiLine({ ...base, relation: 'reverse' }).includes('청록색 가디건처럼 하나로 묶어 입기 좋은 날이에요.'));
  check('clash: 받침 조사(으로/로)', luck.coordiLine({ ...base, relation: 'clash' }).includes('청록색 가디건으로 한 겹 받쳐 주면 마음이 놓여요.') && luck.coordiLine({ ...base, good: { name: '흰색', tags: ['셔츠'] }, relation: 'clash' }).includes('흰색 셔츠로 한 겹 받쳐 주면'));
  check('overcome: 가볍게 보태 보세요', luck.coordiLine({ ...base, relation: 'overcome' }).includes('청록색 가디건으로 가볍게 기운을 보태 보세요.'));
  check('태그가 없으면 "옷"', luck.coordiLine({ good: { name: '흰색' }, relation: 'same' }).includes('흰색 옷 하나면 충분해요.'));
}

/* ── 7) 받침 조사 도우미 ── */
check('받침 유무', luck.hasFinalConsonant('가디건') === true && luck.hasFinalConsonant('셔츠') === false && luck.hasFinalConsonant('') === false && luck.hasFinalConsonant('A') === false);
check('으로/로, 은/는', luck.euroRo('가디건') === '가디건으로' && luck.euroRo('셔츠') === '셔츠로' && luck.eunNeun('가디건') === '가디건은' && luck.eunNeun('셔츠') === '셔츠는');

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
