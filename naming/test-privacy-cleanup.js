/* 이름·한자 지우기 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-privacy-cleanup.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createPrivacyCleanup } = require(path.join(root, 'modules/ui/privacy-cleanup.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv(options = {}) {
  const store = new Map(Object.entries(options.store || {}));
  const stats = { clearedInputs: 0, clearedMemory: 0, done: 0 };
  const history = options.history || [];
  let summary = options.summary || '';
  let lastNote = options.lastNote || '';
  const cleanup = createPrivacyCleanup({
    host: {
      keys: { profileKey: 'ai-shrine:guest-profile', prepKey: 'ai-shrine:jakmyeong-prep', logKey: 'ai-shrine:conversation-log', lastCallKey: 'ai-shrine:last-call' },
      getProfileName: () => { const raw = store.get('ai-shrine:guest-profile'); return raw ? JSON.parse(raw).name : ''; },
      getPrep: () => {
        const raw = store.get('ai-shrine:jakmyeong-prep');
        const obj = raw ? JSON.parse(raw) : {};
        return { name: obj.name || '', hanja: obj.hanja || '' };
      },
      getCurrentFullName: () => options.fullName || '',
      getCurrentName: () => options.givenName || '',
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      getHistory: () => history,
      clearMemory: () => { stats.clearedMemory += 1; summary = ''; lastNote = ''; },
      clearInputs: () => { stats.clearedInputs += 1; },
      onDone: () => { stats.done += 1; },
    },
  });
  return { cleanup, store, history, stats, getSummary: () => summary, getLastNote: () => lastNote };
}

/* ── 1) 이름·한자가 남아 있을 때 ── */
{
  const h = makeEnv({
    store: {
      'ai-shrine:guest-profile': JSON.stringify({ name: '임승순', date: '1970-05-06', time: '09:30', gender: 'female' }),
      'ai-shrine:jakmyeong-prep': JSON.stringify({ name: '임동수', hanja: '東洙', petKind: 'cat' }),
      'ai-shrine:conversation-log': JSON.stringify([
        { user: '내 이름은 임동수예요', answer: '동수님 반가워요. 승순님도요.' },
        { user: '오늘 날씨 좋죠', answer: '그렇네요.' },
      ]),
      'ai-shrine:last-call': JSON.stringify({ at: 's1', topics: '임동수 / 밥 / 산책' }),
    },
    history: [
      { role: 'user', content: '내 이름은 임동수예요' },
      { role: 'assistant', content: '동수님 반가워요' },
    ],
    summary: '임동수 이야기', lastNote: '임동수',
  });
  h.cleanup.forgetStoredRealName();
  const profile = JSON.parse(h.store.get('ai-shrine:guest-profile'));
  check('프로필 이름 칸을 비우고 나머지는 유지', profile.name === '' && profile.date === '1970-05-06' && profile.time === '09:30' && profile.gender === 'female');
  const prep = JSON.parse(h.store.get('ai-shrine:jakmyeong-prep'));
  check('작명 준비: 이름·한자 비우고 반려동물 종류 유지', prep.name === '' && prep.hanja === '' && prep.petKind === 'cat');
  const log = JSON.parse(h.store.get('ai-shrine:conversation-log'));
  check('대화록 사용자 말·답변의 이름을 ○○로 가림', log[0].user === '내 이름은 ○○예요' && log[0].answer === '○○님 반가워요. ○○님도요.');
  check('이름 없는 대화는 그대로', log[1].user === '오늘 날씨 좋죠' && log[1].answer === '그렇네요.');
  check('지난 통화 기억의 이름을 가림', JSON.parse(h.store.get('ai-shrine:last-call')).topics === '○○ / 밥 / 산책');
  check('메모리 대화 기록의 이름을 가림', h.history[0].content === '내 이름은 ○○예요' && h.history[1].content === '○○님 반가워요');
  check('요약·지난 통화 메모·입력칸 정리·뒤처리 콜백', h.stats.clearedMemory === 1 && h.getSummary() === '' && h.getLastNote() === '' && h.stats.clearedInputs === 1 && h.stats.done === 1);
  check('저장소 어디에도 이름·한자가 남지 않는다', !/임동수|동수|임승순|승순|東|洙/.test(Array.from(h.store.values()).join('\n')), Array.from(h.store.values()).join('\n'));
}

/* ── 2) 저장된 이름이 없을 때 ── */
{
  const h = makeEnv({
    store: {
      'ai-shrine:conversation-log': JSON.stringify([{ user: '안녕하세요', answer: '어서 오세요' }]),
    },
  });
  let ok = true;
  try { h.cleanup.forgetStoredRealName(); } catch (error) { ok = false; }
  check('저장된 이름이 없어도 오류 없음', ok);
  check('프로필·준비 키를 새로 만들지 않는다', !h.store.has('ai-shrine:guest-profile') && !h.store.has('ai-shrine:jakmyeong-prep'));
  check('대화록은 그대로 둔다', JSON.parse(h.store.get('ai-shrine:conversation-log'))[0].user === '안녕하세요');
}

/* ── 3) 저장소 오류·오류 기록 가림 · 이름 부분(이름만 있는 토큰) ── */
{
  const h = makeEnv({
    store: {
      'ai-shrine:conversation-log': JSON.stringify([{ user: '질문', error: '동수 때문' }]),
      'ai-shrine:jakmyeong-prep': JSON.stringify({ name: '임동수', hanja: '', petKind: '' }),
    },
  });
  h.cleanup.forgetStoredRealName();
  check('오류 칸도 이름을 가린다', JSON.parse(h.store.get('ai-shrine:conversation-log'))[0].error === '○○ 때문');
  const broken = createPrivacyCleanup({
    host: {
      keys: { profileKey: 'p', prepKey: 'k', logKey: 'l', lastCallKey: 'c' },
      getProfileName: () => '임승순',
      getPrep: () => ({ name: '', hanja: '' }),
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
      getHistory: () => [],
      clearMemory: () => {},
      clearInputs: () => {},
      onDone: () => {},
    },
  });
  let ok = true;
  try { broken.forgetStoredRealName(); } catch (error) { ok = false; }
  check('저장소가 막혀도 오류 없이 넘어간다', ok);
  const noHost = createPrivacyCleanup({ host: {} });
  let ok2 = true;
  try { noHost.forgetStoredRealName(); } catch (error) { ok2 = false; }
  check('host가 없어도 오류 없이 넘어간다', ok2);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
