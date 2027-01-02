/* 눈 깜빡임·숨쉬기 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-rig-idle.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { BLINK_MS, BREATHE_SEC, randomBetween, createRigIdle } = require(path.join(root, 'modules/ui/rig-idle.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv(options = {}) {
  const stats = { timers: [], cleared: 0, photo: {}, rand: options.rand === undefined ? 0.5 : options.rand };
  const el = () => {
    const props = {};
    return { props, style: { setProperty(k, v) { props[k] = v; } } };
  };
  const photoEls = [el(), el()];
  const host = {
    isReducedMotion: () => Boolean(options.reduced),
    setPhotoState: (name, value) => { stats.photo[name] = value; },
    setTimer: (fn, ms) => { stats.timers.push({ fn, ms }); return stats.timers.length; },
    clearTimer: () => { stats.cleared += 1; },
    random: () => stats.rand,
  };
  const ui = createRigIdle({ photoEls, host });
  return { ui, stats, photoEls };
}
const runNext = (stats) => { const t = stats.timers.shift(); if (t) t.fn(); return t; };

/* ── 1) 도우미 ── */
check('상수: 깜빡임 3~6초·120ms 유지, 숨쉬기 4~6초', BLINK_MS.min === 3000 && BLINK_MS.max === 6000 && BLINK_MS.hold === 120 && BREATHE_SEC.min === 4 && BREATHE_SEC.max === 6);
check('randomBetween은 양 끝 사이 값을 준다', randomBetween(2, 4, () => 0) === 2 && randomBetween(2, 4, () => 1) === 4 && randomBetween(2, 4, () => 0.5) === 3);

/* ── 2) 깜빡임 ── */
{
  const h = makeEnv({ rand: 0.5 });
  h.ui.startBlinkLoop();
  check('첫 예약: 3~6초 사이 무작위 간격', h.stats.timers.length === 1 && h.stats.timers[0].ms === 4500, JSON.stringify(h.stats.timers));
  runNext(h.stats);
  check('깜빡이면 120ms 동안 눈을 감는다', h.stats.photo.blink === 'true' && h.stats.timers.length === 1 && h.stats.timers[0].ms === 120);
  runNext(h.stats);
  check('120ms 뒤 눈을 뜨고 다시 예약한다', h.stats.photo.blink === 'false' && h.stats.timers.length === 1 && h.stats.timers[0].ms === 4500);
  h.ui.startBlinkLoop();
  check('이미 예약 중이면 또 잡지 않는다', h.stats.timers.length === 1);
  h.ui.stopBlinkLoop();
  check('멈추면 예약을 지운다', h.stats.cleared === 1);
  const reduced = makeEnv({ reduced: true });
  reduced.ui.startBlinkLoop();
  check('움직임 줄이기면 깜빡이지 않는다', reduced.stats.timers.length === 0);
  const twice = makeEnv();
  twice.ui.startBlinkLoop();
  twice.ui.scheduleBlink();
  check('예약을 새로 잡으면 이전 타이머를 지운다', twice.stats.cleared === 1 && twice.stats.timers.length === 2);
  const two = makeEnv();
  two.ui.startBlinkLoop();
  runNext(two.stats);
  const beforeStop = two.stats.cleared;
  two.ui.stopBlinkLoop();
  check('눈 감은 중에 멈추면 켜짐 타이머도 지운다', two.stats.cleared === beforeStop + 1);
}

/* ── 3) 숨쉬기 ── */
{
  const h = makeEnv({ rand: 0.5 });
  h.ui.randomizeBreathing();
  const [a, b] = h.photoEls;
  check('초상화마다 숨쉬기 주기·지연을 둔다', a.props['--breathe-duration'] === '5.00s' && b.props['--breathe-duration'] === '5.00s', JSON.stringify(a.props));
  check('지연은 주기의 마이너스 값(초)', a.props['--breathe-delay'] === `${(-5 * 0.5).toFixed(2)}s` && b.props['--breathe-delay'] === `${(-5 * 0.5).toFixed(2)}s`, a.props['--breathe-delay']);
  const varied = makeEnv({ rand: 0 });
  varied.ui.randomizeBreathing();
  check('난수가 바뀌면 주기도 바뀐다', varied.photoEls[0].props['--breathe-duration'] === '4.00s' && varied.photoEls[0].props['--breathe-delay'] === '0.00s', JSON.stringify(varied.photoEls[0].props));
  check('초상화가 없어도 오류 없이 넘어간다', (() => { const e = createRigIdle({ photoEls: [], host: {} }); e.randomizeBreathing(); e.startBlinkLoop(); e.stopBlinkLoop(); return true; })());
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
