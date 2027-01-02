/* 작명 자료 불러오기 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-naming-data.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { FILES, EMPTY_DATA, createNamingLoader } = require(path.join(root, 'modules/ui/naming-data.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

const RESPONSES = {
  'naming/hanja.json': { chars: { 가: { w: 5, m: ['아름다울'], j: '목' } } },
  'naming/suri81.json': { numbers: [{ class: '길', name: '두목운' }] },
  'naming/sound.json': { choseong: { byConsonant: { ㄱ: '목' } } },
  'naming/given-names.json': { names: [{ name: '서준', g: 'm', hanja: [['瑞', '俊']] }], pure: ['하늘'], plain: [{ name: '이든' }] },
  'naming/pet-names.json': { names: [{ name: '미야', mood: '조용한' }] },
};

function makeEnv(options = {}) {
  const stats = { calls: [], loaded: [] };
  const host = {
    fetchJson: (url) => {
      stats.calls.push(url);
      if (options.failUrl === url) return Promise.reject(new Error('network'));
      if (options.throwUrl === url) throw new Error('sync');
      if (options.empty) return Promise.resolve(null);
      return Promise.resolve(options.responses ? options.responses[url] : RESPONSES[url]);
    },
    onLoaded: (data) => stats.loaded.push(data),
  };
  const loader = createNamingLoader({ host });
  return { loader, stats };
}

(async () => {
  /* ── 1) 파일 목록·정상 적재 ── */
  check('파일 5개를 순서대로 부른다', FILES.join(',') === 'naming/hanja.json,naming/suri81.json,naming/sound.json,naming/given-names.json,naming/pet-names.json');
  const h = makeEnv();
  const data = await h.loader.load();
  check('자료를 필요한 모양으로 정리한다', data.hanja.가.w === 5 && data.suri[0].class === '길' && data.sound.choseong.byConsonant.ㄱ === '목' && data.given[0].name === '서준' && data.pure[0] === '하늘' && data.plain[0].name === '이든' && data.pet[0].name === '미야', JSON.stringify(Object.keys(data)));
  check('다섯 파일을 각각 한 번씩 부른다', h.stats.calls.length === 5 && h.stats.calls.join('|') === FILES.join('|'));
  check('적재되면 onLoaded로 알려 준다', h.stats.loaded.length === 1 && h.stats.loaded[0] === data && h.loader.getCache() === data);

  /* ── 2) 한 번만 불러온다 ── */
  const p1 = h.loader.load();
  const p2 = h.loader.load();
  await p1;
  check('두 번째 호출은 같은 약속을 돌려주고 다시 부르지 않는다', p1 === p2 && h.stats.calls.length === 5 && h.stats.loaded.length === 1);

  /* ── 3) 일부 실패·빈 값 ── */
  {
    const f = makeEnv({ failUrl: 'naming/hanja.json', throwUrl: 'naming/sound.json' });
    const d = await f.loader.load();
    check('일부 파일이 실패해도 나머지로 채운다', JSON.stringify(d.hanja) === '{}' && d.sound === null && d.suri.length === 1 && d.given.length === 1, JSON.stringify(d));
  }
  {
    const e = makeEnv({ empty: true });
    const d = await e.loader.load();
    check('응답이 비어 있으면 모두 기본값', JSON.stringify(d) === JSON.stringify(EMPTY_DATA) || (Object.keys(d.hanja).length === 0 && d.suri.length === 0 && d.given.length === 0 && d.pure.length === 0 && d.plain.length === 0 && d.pet.length === 0 && d.sound === null), JSON.stringify(d));
  }
  {
    const bad = makeEnv({ responses: { 'naming/hanja.json': {}, 'naming/suri81.json': {}, 'naming/given-names.json': { names: 'x', pure: 'y', plain: 0 }, 'naming/pet-names.json': { names: {} } } });
    const d = await bad.loader.load();
    check('모양이 다른 값은 배열로 강제하지 않고 빈 값으로', d.suri.length === 0 && d.given.length === 0 && d.pure.length === 0 && d.plain.length === 0 && d.pet.length === 0, JSON.stringify(d));
  }

  /* ── 4) host가 없거나 reset ── */
  {
    const noHost = createNamingLoader({ host: {} });
    const d = await noHost.load();
    check('fetch 함수가 없으면 빈 자료를 돌려준다', Object.keys(d).length === 7 && Object.keys(d.hanja).length === 0 && d.pet.length === 0);
    const r = makeEnv();
    await r.loader.load();
    r.loader.reset();
    check('reset하면 캐시·약속을 비운다', r.loader.getCache() === null);
    await r.loader.load();
    check('reset 뒤 다시 부르면 파일을 다시 받는다', r.stats.calls.length === 10 && r.stats.loaded.length === 2);
  }

  console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
})();
