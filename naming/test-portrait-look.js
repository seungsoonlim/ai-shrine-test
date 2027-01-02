/* 그림 방식(사진 ↔ 옛 그림) 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-portrait-look.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { LOOK_PHOTO, LOOK_INK, normalizeLook, createPortraitLook } = require(path.join(root, 'modules/ui/portrait-look.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function btn(lookBtn) {
  return { dataset: { lookBtn }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
}
function makeEnv(options = {}) {
  const shell = { dataset: {} };
  const toggles = [btn('switch'), btn(LOOK_PHOTO), btn(LOOK_INK)];
  const stats = { store: options.store || {}, writes: [] };
  const ui = createPortraitLook({
    shell, toggles, storageKey: 'aishindang.look',
    host: {
      readStorage: (k) => (options.readThrows ? (() => { throw new Error('blocked'); })() : stats.store[k]),
      writeStorage: (k, v) => { stats.writes.push([k, v]); stats.store[k] = v; },
    },
  });
  return { ui, shell, toggles, stats };
}

/* ── 1) 정규화 ── */
check('ink만 옛 그림, 나머지는 사진', normalizeLook('ink') === 'ink' && normalizeLook('photo') === 'photo' && normalizeLook('이상한값') === 'photo' && normalizeLook(null) === 'photo');
check('상수 값', LOOK_PHOTO === 'photo' && LOOK_INK === 'ink');

/* ── 2) 읽기 ── */
{
  const h = makeEnv({ store: { 'aishindang.look': 'ink' } });
  check('저장된 옛 그림 값을 읽는다', h.ui.read() === 'ink');
  const empty = makeEnv();
  check('저장된 값이 없으면 새 이미지', empty.ui.read() === 'photo');
  const broken = makeEnv({ readThrows: true });
  let ok = false;
  try { ok = broken.ui.read() === 'photo'; } catch (error) { ok = false; }
  check('저장소를 못 읽으면 새 이미지로 시작한다', ok);
  check('읽기는 현재 상태를 바꾸지 않는다', empty.ui.get() === 'photo');
}

/* ── 3) 적용 ── */
{
  const h = makeEnv();
  h.ui.apply('ink');
  check('셸에 data-look을 단다', h.shell.dataset.look === 'ink' && h.ui.get() === 'ink');
  check('전환 버튼: aria-label·data-state', h.toggles[0].attrs['aria-label'] === '새 이미지로 바꾸기' && h.toggles[0].dataset.state === 'ink');
  check('선택 버튼: aria-pressed', h.toggles[1].attrs['aria-pressed'] === 'false' && h.toggles[2].attrs['aria-pressed'] === 'true');
  h.ui.apply('photo');
  check('사진으로 바꾸면 버튼·라벨도 되돌아간다', h.toggles[0].attrs['aria-label'] === '옛 그림으로 바꾸기' && h.toggles[0].dataset.state === 'photo' && h.toggles[1].attrs['aria-pressed'] === 'true' && h.toggles[2].attrs['aria-pressed'] === 'false');
  check('apply는 저장하지 않는다', h.stats.writes.length === 0);
}

/* ── 4) 바꾸고 저장·토글 ── */
{
  const h = makeEnv();
  h.ui.set('ink');
  check('set: 적용하고 저장한다', h.shell.dataset.look === 'ink' && JSON.stringify(h.stats.writes) === JSON.stringify([['aishindang.look', 'ink']]));
  h.ui.toggle();
  check('toggle: 사진으로 돌아가며 저장', h.ui.get() === 'photo' && h.stats.writes[1][1] === 'photo');
  h.ui.toggle();
  check('다시 toggle: 옛 그림', h.ui.get() === 'ink' && h.stats.writes[2][1] === 'ink');
  check('set에 모르는 값이면 사진으로 저장', (() => { const e = makeEnv(); e.ui.set('xx'); return e.ui.get() === 'photo' && e.stats.writes[0][1] === 'photo'; })());
  const empty = createPortraitLook({});
  empty.apply('photo');
  empty.toggle();
  check('요소·host가 없어도 오류 없이 넘어간다', empty.get() === 'ink');
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
