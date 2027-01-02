/* 작명 준비 저장소·이름 해석 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-naming-prep.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { parsePrepName, hanjaOptionsForSyllable, createPrepStore } = require(path.join(root, 'modules/rules/naming-prep.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* ── 1) 이름 나누기 ── */
{
  check('성씨+이름을 나눈다(김민수)', JSON.stringify(parsePrepName('김민수')) === JSON.stringify({ name: '김민수', surname: '김', given: '민수', surnameFound: true }));
  check('띄어쓰기는 지운다', parsePrepName(' 김 민 수 ').name === '김민수');
  check('두 글자 성씨(남궁민수)', (() => { const p = parsePrepName('남궁민수'); return p.surname === '남궁' && p.given === '민수' && p.surnameFound; })());
  check('성씨가 자료에 없으면 통째로 이름으로 본다', (() => { const p = parsePrepName('없음이름'); return p.surname === '' && p.given === '없음이름' && p.surnameFound === false; })());
  check('한 글자·너무 길이·한글 아님은 빈 성씨', parsePrepName('김').surname === '' && parsePrepName('김민수서준').surname === '' && parsePrepName('AB').surname === '' && parsePrepName('').name === '');
}

/* ── 2) 음절별 한자 후보 ── */
{
  const hanjaMap = {
    金: { w: 8, m: ['쇠'], r: ['김'], j: '금' },
    林: { w: 8, m: ['수풀'], r: ['임'], j: '목' },
    任: { w: 6, m: ['맡길'], r: ['임'], j: '화' },
    敏: { w: 11, m: ['민첩'], r: ['민'], j: '수' },
    民: { w: 5, m: ['백성'], r: ['민'], j: '수' },
    珉: { w: 9, m: ['옥돌'], r: ['민'], j: '금' },
    무: { w: 4, m: ['없음'], j: '토' },
  };
  check('성씨 음절이면 성씨 한자만 돌려준다', JSON.stringify(hanjaOptionsForSyllable('김', hanjaMap, true, '김', null)) === JSON.stringify(['金']));
  check('성씨 한자가 자료에 없으면 빈 목록', hanjaOptionsForSyllable('김', {}, true, '김', null).length === 0);
  check('이름 음절이면 독음이 맞는 한자 후보', (() => { const list = hanjaOptionsForSyllable('민', hanjaMap, false, '김', null); return list.length === 3 && list.includes('敏') && list.includes('民') && list.includes('珉'); })());
  check('이름 음절: 독음 자료(r) 없는 한자는 제외', hanjaOptionsForSyllable('무', hanjaMap, false, '김', null).length === 0);
  check('이름 목록에 자주 나오는 한자를 먼저 보여 준다(최대 8개)', (() => {
    const data = { given: [{ hanja: [['珉', '民']] }, { hanja: [['珉', '民']] }, { hanja: [['珉', '敏']] }] };
    const list = hanjaOptionsForSyllable('민', hanjaMap, false, '김', data);
    return list[0] === '珉' && list[1] === '民' && data._hanjaPop instanceof Map;
  })());
  check('자주 쓰는 한자가 같으면 획수가 적은 것부터', (() => {
    const map = { 가: { w: 9, m: ['a'], r: ['민'], j: '목' }, 나: { w: 4, m: ['b'], r: ['민'], j: '목' } };
    return hanjaOptionsForSyllable('민', map, false, '', null)[0] === '나';
  })());
  check('후보는 8개까지만', (() => {
    const map = {};
    for (let i = 0; i < 12; i += 1) map[`글${i}`] = { w: i + 1, m: ['뜻'], r: ['민'], j: '목' };
    return hanjaOptionsForSyllable('민', map, false, '', null).length === 8;
  })());
}

/* ── 3) 저장소 ── */
{
  const store = new Map();
  const prep = createPrepStore({
    storageKey: 'ai-shrine:jakmyeong-prep',
    host: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
    },
  });
  check('빈 저장소면 기본 모양', JSON.stringify(prep.read()) === JSON.stringify({ name: '', hanja: '', petKind: '' }));
  prep.save({ name: '김민수', hanja: '金民秀', petKind: 'cat' });
  check('저장하면 읽어서 돌려준다', prep.read().name === '김민수' && prep.read().hanja === '金民秀' && prep.read().petKind === 'cat');
  prep.save({ petKind: 'dog' });
  check('일부만 고치면 나머지는 유지', prep.read().name === '김민수' && prep.read().petKind === 'dog');
  store.set('ai-shrine:jakmyeong-prep', JSON.stringify({ name: '아주아주긴이름입니다', hanja: '一二三四五六七八九十', petKind: 5 }));
  check('이름·한자는 8자까지, 종류는 문자열로', prep.read().name.length === 8 && prep.read().hanja.length === 8 && prep.read().petKind === '5', JSON.stringify(prep.read()));
  store.set('ai-shrine:jakmyeong-prep', '깨진 json');
  check('저장된 값이 깨졌으면 기본값', prep.read().name === '');
  const broken = createPrepStore({ storageKey: 'k', host: { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } } });
  broken.save({ name: 'x' });
  check('저장소가 막혀도 오류 없이 넘어간다', broken.read().name === '');
  const noHost = createPrepStore({ storageKey: 'k' });
  check('host가 없어도 기본값', noHost.read().name === '' && noHost.save({ name: 'x' }) === undefined);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
