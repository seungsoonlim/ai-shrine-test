/* 리그 동작 클립 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-rig-motion.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const {
  GESTURE_GAP_MS, GESTURE_ALIASES, IDLE_GESTURES, LISTEN_GESTURES, SPEAK_GESTURES, THINK_GESTURES,
  pickRandom, normalizeClipTrack, evalClipTrack, createMotionController,
} = require(path.join(root, 'modules/ui/rig-motion.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeTarget() {
  const classes = new Set();
  return {
    root: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), list: () => [...classes] } },
    upper: { style: { transform: '' } },
    head: { style: { transform: '' } },
    classes,
  };
}

const CLIPS = {
  nod: { dur: 400, tracks: { head: [[0, 0], [0.5, 10], [1, 0]] } },
  'nod-double': { dur: 600, tracks: { head: [[0, 0], [0.5, 10], [1, 0]] } },
  'tilt-left': { dur: 500, tracks: { head: [[0, 0], [0.5, -8], [1, 0]] } },
  'tilt-right': { dur: 500, tracks: { head: [[0, 0], [0.5, 8], [1, 0]] } },
  sway: { dur: 700, tracks: { upper: [[0, 0, 0, 0], [0.5, 2, 0, 0], [1, 0, 0, 0]] } },
  'lean-in': { dur: 500, tracks: { upper: [[0, 0, 0, 0], [0.5, 0, 0, 3], [1, 0, 0, 0]] } },
};

function makeEnv(options = {}) {
  const targets = [makeTarget()];
  const stats = { frames: [], cancelled: 0, timers: [], cleared: 0, now: options.now === undefined ? 10000 : options.now };
  const host = {
    getClips: () => CLIPS,
    getTargets: () => targets,
    isReducedMotion: () => Boolean(options.reduced),
    isBlocked: () => Boolean(options.blocked),
    now: () => stats.now,
    requestFrame: (fn) => { stats.frames.push(fn); return stats.frames.length; },
    cancelFrame: () => { stats.cancelled += 1; },
    setTimeoutFn: (fn, ms) => { stats.timers.push({ fn, ms }); return stats.timers.length; },
    clearTimeoutFn: () => { stats.cleared += 1; },
    getState: () => options.state || 'idle',
    isCallActive: () => options.callActive !== false,
    isHidden: () => Boolean(options.hidden),
    random: () => 0,
  };
  const ui = createMotionController({ host });
  return { ui, targets, stats, host };
}

/* ── 1) 도우미 ── */
check('무작위 고르기', pickRandom(['a', 'b', 'c'], () => 0.5) === 'b' && pickRandom(['a', 'b'], () => 0.99) === 'b');
check('키프레임 빈칸을 기본 자세로 채운다', JSON.stringify(normalizeClipTrack([[0, 5], [1]])) === JSON.stringify([[0, 5, 0, 0, 1], [1, 0, 0, 0, 1]]));
const NOD_KEYS = normalizeClipTrack([[0, 0], [0.5, 10], [1, 0]]);
check('eval: 시작 전·끝 이후는 양 끝 값', JSON.stringify(evalClipTrack(NOD_KEYS, -1)) === '[0,0,0,1]' && JSON.stringify(evalClipTrack(NOD_KEYS, 2)) === '[0,0,0,1]');
check('eval: 가운데는 부드럽게 이어 최고점을 지난다', (() => { const mid = evalClipTrack(NOD_KEYS, 0.25); const top = evalClipTrack(NOD_KEYS, 0.5); return Math.abs(top[0] - 10) < 1e-6 && mid[0] > 0 && mid[0] < 10; })());
check('eval: scale을 안 준 채널은 1', evalClipTrack(normalizeClipTrack([[0, 0], [1, 0]]), 0.5)[3] === 1);

/* ── 2) 클립 트랙 캐시 ── */
{
  const h = makeEnv();
  const c1 = h.ui.clipTracks('nod');
  const c2 = h.ui.clipTracks('nod');
  check('클립을 [t,r,x,y,s]로 맞춰 돌려주고 같은 객체를 캐시한다', c1 === c2 && c1.dur === 400 && c1.tracks.head[1][1] === 10 && c1.tracks.head[1][4] === 1, JSON.stringify(c1));
  check('없는 클립은 null', h.ui.clipTracks('없음') === null);
  check('tracks 없는 클립도 null', (() => { const e = makeEnv(); e.host.getClips = () => ({ broken: { dur: 100 } }); return e.ui.clipTracks('broken') === null; })());
}

/* ── 3) 클립 재생: 프레임마다 자세 적용, 끝나면 원래대로 ── */
{
  const h = makeEnv({ now: 1000 });
  const started = h.ui.playMotionClip('nod');
  check('재생하면 is-clipping 클래스를 붙이고 첫 프레임을 예약한다', started === true && h.targets[0].classes.has('is-clipping') && h.stats.frames.length === 1);
  h.stats.frames[0](1200);
  check('중간 프레임: 머리를 회전·이동·크기로 옮긴다', h.targets[0].head.style.transform.startsWith('translate(') && h.targets[0].head.style.transform.includes('rotate(') && h.targets[0].head.style.transform.includes('scale('), h.targets[0].head.style.transform);
  check('다음 프레임을 또 예약한다', h.stats.frames.length === 2);
  h.stats.frames[1](1400);
  check('끝나면 자세를 지우고 클래스를 뗀다', h.targets[0].head.style.transform === '' && h.targets[0].upper.style.transform === '' && !h.targets[0].classes.has('is-clipping') && h.stats.frames.length === 2);
  const reduced = makeEnv({ reduced: true });
  check('움직임 줄이기면 재생하지 않는다', reduced.ui.playMotionClip('nod') === false && reduced.stats.frames.length === 0);
  const noClip = makeEnv();
  check('없는 클립이면 재생하지 않는다', noClip.ui.playMotionClip('없음') === false && noClip.stats.frames.length === 0);
  /* 새 클립이 이전 클립을 대신한다 */
  const swap = makeEnv();
  swap.ui.playMotionClip('nod');
  swap.ui.playMotionClip('tilt-left');
  check('새 클립을 틀면 이전 rAF를 취소한다', swap.stats.cancelled === 1 && swap.stats.frames.length === 2);
  /* 멈추기 */
  const stop = makeEnv();
  stop.ui.playMotionClip('nod');
  stop.ui.stopMotionClip();
  check('멈추면 rAF를 취소하고 자세를 지운다', stop.stats.cancelled === 1 && !stop.targets[0].classes.has('is-clipping'));
  stop.ui.stopMotionClip();
  check('이미 멈춘 상태에서 또 멈춰도 오류 없음', stop.stats.cancelled === 1);
}

/* ── 4) 몸짓: 별명·간격·차단 ── */
{
  const h = makeEnv({ now: 10000 });
  h.ui.playGesture('tilt');
  check('별명(tilt)은 tilt-left로 이어 재생한다', h.stats.frames.length === 1 && h.targets[0].classes.has('is-clipping'));
  const again = makeEnv({ now: 10500 });
  again.ui.playGesture('tilt');
  again.stats.now = 10800;
  again.ui.playGesture('nod');
  check('0.9초 안에는 같은 몸짓을 다시 하지 않는다', again.stats.frames.length === 1, String(again.stats.frames.length));
  again.stats.now = 11500;
  again.ui.playGesture('nod');
  check('0.9초가 지나면 다시 한다', again.stats.frames.length === 2);
  const blocked = makeEnv({ blocked: true });
  blocked.ui.playGesture('nod');
  check('신내림 중에는 몸짓을 하지 않는다', blocked.stats.frames.length === 0);
  const unknown = makeEnv();
  unknown.ui.playGesture('없는몸짓');
  check('없는 몸짓이면 아무것도 안 한다', unknown.stats.frames.length === 0 && unknown.stats.cancelled === 0);
}

/* ── 5) 몸짓 반복 예약: 상황별 목록·통화 중에만 ── */
{
  const idle = makeEnv({ state: 'idle', now: 1000 });
  idle.ui.startGestureLoop();
  check('처음에는 5~9초 뒤에 시작하도록 예약', idle.stats.timers.length === 1 && idle.stats.timers[0].ms === 5000);
  idle.ui.startGestureLoop();
  check('이미 예약돼 있으면 다시 잡지 않는다', idle.stats.timers.length === 1);
  idle.stats.timers[0].fn();
  check('통화 중이면 몸짓을 하고 다음 간격(7~14초)을 예약', idle.stats.timers.length === 2 && idle.stats.frames.length === 1 && idle.stats.timers[1].ms === GESTURE_GAP_MS.min);
  idle.ui.stopGestureLoop();
  check('멈추면 예약을 취소한다', idle.stats.cleared === 1);
  idle.ui.stopGestureLoop();
  check('이미 멈췄으면 다시 취소하지 않는다', idle.stats.cleared === 1);
  const off = makeEnv({ callActive: false, now: 1000 });
  off.ui.startGestureLoop();
  off.stats.timers[0].fn();
  check('통화 중이 아니면 몸짓을 하지 않고 예약만 이어 간다', off.stats.frames.length === 0 && off.stats.timers.length === 2);
  const hidden = makeEnv({ hidden: true, now: 1000 });
  hidden.ui.startGestureLoop();
  hidden.stats.timers[0].fn();
  check('탭이 숨겨져 있으면 하지 않는다', hidden.stats.frames.length === 0);
  const states = ['listening', 'speaking', 'thinking', 'idle'];
  states.forEach((state) => {
    const e = makeEnv({ state, now: 1000 });
    e.ui.startGestureLoop();
    e.stats.timers[0].fn();
    check(`상황(${state}) 목록에서 몸짓을 고른다`, e.stats.frames.length === 1);
  });
  const reduced = makeEnv({ reduced: true });
  reduced.ui.startGestureLoop();
  check('움직임 줄이기면 반복 예약도 하지 않는다', reduced.stats.timers.length === 0);
  const pools = { IDLE_GESTURES, LISTEN_GESTURES, SPEAK_GESTURES, THINK_GESTURES, GESTURE_ALIASES };
  check('상황별 목록이 비어 있지 않다', Object.values(pools).every((v) => (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0)));
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
