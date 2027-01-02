/* 방울 연출 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-bell-stage.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const {
  BELL_SHOW_MS, BELL_SOUND_DELAY_MS, BELL_TRANCE_SOUND_DELAY_MS, BELL_SOUND_FALLBACK_MS, createBellStage,
} = require(path.join(root, 'modules/ui/bell-stage.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv(options = {}) {
  const stats = { timers: [], cleared: 0, channeling: false, propShown: [], propHidden: 0, stoppedClip: 0, audio: null, videos: [] };
  const classes = new Set();
  const makeVideo = (kind) => {
    const v = {
      kind, currentTime: 9, muted: false, played: 0, paused: 0,
      play() { v.played += 1; return options.playFails && v.played === 1 ? Promise.reject(new Error('no')) : Promise.resolve(); },
      pause() { v.paused += 1; },
    };
    return v;
  };
  const audio = options.noAudio ? null : {
    currentTime: 5, volume: 1, played: 0, paused: 0,
    play() { audio.played += 1; return Promise.resolve(); },
    pause() { audio.paused += 1; },
  };
  const openVideo = makeVideo('open');
  const tranceVideo = makeVideo('trance');
  const videos = options.noVideos ? [] : [
    { el: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } }, video: openVideo, kind: 'open' },
    { el: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } }, video: tranceVideo, kind: 'trance' },
  ];
  stats.videos = { openVideo, tranceVideo };
  const host = {
    isReducedMotion: () => Boolean(options.reduced),
    getVideos: () => videos,
    getAudio: () => audio,
    isMuted: () => Boolean(options.muted),
    isCallActive: () => options.callActive !== false,
    hasBell: () => options.hasBell !== false,
    getPossessionMs: () => 5000,
    setChanneling: (on) => { stats.channeling = on; },
    hideProp: () => { stats.propHidden += 1; },
    showProp: (kind, ms) => { stats.propShown.push([kind, ms]); },
    stopMotionClip: () => { stats.stoppedClip += 1; },
    setTimer: (fn, ms) => { stats.timers.push({ fn, ms }); return stats.timers.length; },
    clearTimer: () => { stats.cleared += 1; },
  };
  const ui = createBellStage({ host });
  stats.audio = audio;
  stats.classes = classes;
  return { ui, stats, videos };
}
const runNext = (stats) => { const t = stats.timers.shift(); if (t) t.fn(); return t; };

(async () => {
/* ── 1) 상수 ── */
check('연출 시간 상수', BELL_SHOW_MS === 2300 && BELL_SOUND_DELAY_MS === 1200 && BELL_TRANCE_SOUND_DELAY_MS === 700 && BELL_SOUND_FALLBACK_MS === 1800);

/* ── 2) 방울 영상 재생 ── */
{
  const h = makeEnv();
  const played = h.ui.playBellVideo('open', 1200);
  check('open 영상만 재생하고 표시 클래스를 단다', played === true && h.stats.videos.openVideo.played === 1 && h.stats.videos.tranceVideo.played === 0 && h.stats.classes.has('is-bell-video') && !h.stats.classes.has('is-trance-video'));
  check('영상 시간을 처음으로 되돌리고 무음으로', h.stats.videos.openVideo.currentTime === 0 && h.stats.videos.openVideo.muted === true);
  check('영상이 늦게 뜰 때를 대비해 1.8초 뒤 소리 예약', h.stats.timers.length === 1 && h.stats.timers[0].ms === 1800);
  const trance = makeEnv();
  trance.ui.playBellVideo('trance', 700);
  check('trance 영상은 is-trance-video 클래스', trance.stats.classes.has('is-trance-video') && trance.stats.videos.tranceVideo.played === 1);
  const reduced = makeEnv({ reduced: true });
  check('움직임 줄이기면 영상을 재생하지 않는다', reduced.ui.playBellVideo('open', 1200) === false && reduced.stats.timers.length === 0);
  const noVideos = makeEnv({ noVideos: true });
  check('방울 영상이 없으면 재생하지 않고 소리 예약도 안 함', noVideos.ui.playBellVideo('open', 1200) === false && noVideos.stats.timers.length === 0);
}

/* ── 3) 영상 재생 시작 → 소리 예약 → 소리 재생 ── */
{
  const h = makeEnv();
  h.ui.playBellVideo('open', 1200);
  h.stats.timers.length = 0;
  h.ui.onBellVideoPlaying();
  check('재생이 시작되면 그 시점 기준(1.2초)으로 소리를 예약한다', h.stats.timers.length === 1 && h.stats.timers[0].ms === 1200);
  h.ui.onBellVideoPlaying();
  check('이미 예약돼 있으면 다시 잡지 않는다', h.stats.timers.length === 1);
  runNext(h.stats);
  check('예약 시간이 되면 방울 소리를 울린다(볼륨 0.65·처음으로)', h.stats.audio.played === 1 && h.stats.audio.volume === 0.65 && h.stats.audio.currentTime === 0);
  const muted = makeEnv({ muted: true });
  muted.ui.playBellVideo('open', 1200);
  muted.stats.timers.length = 0;
  muted.ui.onBellVideoPlaying();
  runNext(muted.stats);
  check('음소거 상태면 소리를 내지 않는다', muted.stats.audio.played === 0);
}

/* ── 4) 영상 실패·늦음 fallback ── */
{
  const h = makeEnv({ playFails: true });
  h.ui.playBellVideo('open', 1200);
  await new Promise((r) => setTimeout(r, 0));
  check('영상 재생이 거부되면 소리를 바로 울린다', h.stats.audio.played === 1);
  const slow = makeEnv();
  slow.ui.playBellVideo('open', 1200);
  runNext(slow.stats);
  check('1.8초 안에 영상이 안 뜨면 소리를 먼저 울린다', slow.stats.audio.played === 1);
}

/* ── 5) hideBellVideo ── */
{
  const h = makeEnv();
  h.ui.playBellVideo('open', 1200);
  const beforeHide = h.stats.cleared;
  h.ui.hideBellVideo();
  check('숨기면 표시 클래스를 떼고 영상을 멈춘다', !h.stats.classes.has('is-bell-video') && !h.stats.classes.has('is-trance-video') && h.stats.videos.openVideo.paused === 1 && h.stats.videos.tranceVideo.paused === 1);
  check('숨기면 소리 예약·재생 상태를 되돌린다', h.stats.cleared > beforeHide && h.stats.audio.paused >= 1);
}

/* ── 6) ringBell: 조건·영상 우선·영상 없으면 소리만 ── */
{
  const h = makeEnv();
  h.ui.ringBell('open');
  check('ringBell(open): open 영상을 재생한다', h.stats.videos.openVideo.played === 1 && h.stats.classes.has('is-bell-video'));
  const noVideos = makeEnv({ noVideos: true });
  noVideos.ui.ringBell('channel');
  check('방울 영상이 없으면 소리만 바로 울린다', noVideos.stats.audio.played === 1);
  const off = makeEnv({ callActive: false });
  off.ui.ringBell('open');
  check('통화 중이 아니면 울리지 않는다', off.stats.videos.openVideo.played === 0 && off.stats.audio.played === 0);
  const noBell = makeEnv({ hasBell: false });
  noBell.ui.ringBell('open');
  check('방울 없는 캐릭터면 울리지 않는다', noBell.stats.videos.openVideo.played === 0 && noBell.stats.audio.played === 0);
  const noAudio = makeEnv({ noAudio: true });
  noAudio.ui.ringBell('open');
  check('소리 객체가 없으면 울리지 않는다', noAudio.stats.videos.openVideo.played === 0);
}

/* ── 7) 신내림 연출 켜고 끄기 ── */
{
  const h = makeEnv();
  h.ui.beginPossession();
  check('시작: 방울(신내림)·몸짓 멈춤·화면 흔들림·방울 소품', h.stats.videos.tranceVideo.played === 1 && h.stats.stoppedClip === 1 && h.stats.channeling === true && h.stats.propShown[0][0] === 'bell' && h.stats.propShown[0][1] === 2300);
  check('흔들림 시간(5초) 타이머를 잡는다', h.ui.isPossessing() === true && h.stats.timers.some((t) => t.ms === 5000));
  const endTimer = h.stats.timers.length - 1;
  h.stats.timers[endTimer].fn();
  check('시간이 지나면 흔들림이 멈춘다', h.stats.channeling === false && h.ui.isPossessing() === false);
  h.ui.beginPossession();
  const clearedBeforeEnd = h.stats.cleared;
  h.ui.endPossession();
  check('중간에 끄면 타이머를 지우고 흔들림·소품을 끈다', h.stats.channeling === false && h.stats.cleared > clearedBeforeEnd && h.stats.propHidden >= 1);
  const off = makeEnv({ callActive: false });
  off.ui.beginPossession();
  check('통화 중이 아니면 신내림 연출을 시작하지 않는다', off.stats.channeling === false && off.stats.videos.tranceVideo.played === 0);
  const none = makeEnv({ noVideos: true, noAudio: true });
  none.ui.beginPossession();
  none.ui.endPossession();
  none.ui.hideBellVideo();
  none.ui.onBellVideoPlaying();
  check('영상·소리·host가 없어도 오류 없이 넘어간다', true);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
})();
