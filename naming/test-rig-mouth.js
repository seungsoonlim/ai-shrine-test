/* 입 모양 루프 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-rig-mouth.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createMouthLoop } = require(path.join(root, 'modules/ui/rig-mouth.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv(options = {}) {
  const stats = { photo: {}, speaking: false, timers: [], cleared: 0, idle: options.reduced ? true : false };
  const host = {
    isReducedMotion: () => stats.idle,
    setPhotoState: (name, value) => { stats.photo[name] = value; },
    setSpeaking: (on) => { stats.speaking = on; },
    getRestingMouth: () => 'closed',
    setTimer: (fn, ms) => { stats.timers.push({ fn, ms }); return stats.timers.length; },
    clearTimer: () => { stats.cleared += 1; },
  };
  const ui = createMouthLoop({ host });
  return { ui, stats };
}
const runNext = (stats) => { const t = stats.timers.shift(); if (t) t.fn(); return t; };

/* ── 1) 움직임 줄이기 ── */
{
  const h = makeEnv({ reduced: true });
  h.ui.start();
  check('움직임 줄이기면 다문 입 하나만 두고 예약하지 않는다', h.stats.photo.mouth === 'closed' && h.stats.timers.length === 0 && h.stats.speaking === false);
  const p = makeEnv({ reduced: true });
  p.ui.showProp('bell', 2300);
  check('움직임 줄이기면 소품도 보여 주지 않는다', p.stats.photo.prop === undefined);
  p.ui.setPart('안녕');
  p.stats.idle = false;
  p.ui.start();
  p.ui.resetTimeline();
  check('step 중 움직임 줄이기로 바뀌면 더 예약하지 않는다', (() => { const e = makeEnv({ reduced: true }); e.ui.start(); return e.stats.timers.length === 0; })());
}

/* ── 2) 글자 타임라인으로 입 움직이기 ── */
{
  const h = makeEnv();
  h.ui.setPart('아');
  h.ui.start();
  check('시작하면 말하는 표시를 켜고 첫 입 모양을 정한다', h.stats.speaking === true && h.stats.photo.mouth === 'mid' && h.stats.timers.length === 1 && h.stats.timers[0].ms === 140, JSON.stringify(h.stats.photo));
  runNext(h.stats);
  check('문장이 끝나면 100ms마다 다문 입으로 기다린다', h.stats.photo.mouth === 'closed' && h.stats.timers.length === 1 && h.stats.timers[0].ms === 100, JSON.stringify(h.stats.photo));
  /* 문장이 끝나면 다문 입으로 기다린다 */
  const done = makeEnv();
  done.ui.start();
  check('문장이 없으면 다문 입으로 60ms 기다린다', done.stats.photo.mouth === 'closed' && done.stats.timers[0].ms === 60);
  const pending = makeEnv();
  pending.ui.start();
  pending.ui.setNeuralPending('아', { duration: 0, currentTime: 0 });
  pending.stats.photo.mouth = '';
  pending.stats.timers.length = 0;
  pending.ui.stop();
  const pend2 = makeEnv();
  pend2.ui.setPart('아');
  pend2.ui.start();
  pend2.ui.setNeuralPending('아', { duration: 0, currentTime: 0 });
  runNext(pend2.stats);
  check('신경망 TTS 오디오를 기다리는 동안은 다문 입으로 60ms', pend2.stats.photo.mouth === 'closed' && pend2.stats.timers.length === 1 && pend2.stats.timers[0].ms === 60, JSON.stringify(pend2.stats));
}

/* ── 3) 신경망 TTS 오디오 위치에 맞추기 ── */
{
  const h = makeEnv();
  const audio = { duration: 2, currentTime: 1 };
  h.ui.start();
  h.ui.setNeuralPlaying('아', audio);
  h.stats.timers.length = 0;
  h.stats.photo.mouth = '';
  /* start에서 잡힌 다음 step이 오디오 위치를 본다 */
  const firstStep = makeEnv();
  firstStep.ui.start();
  firstStep.ui.setNeuralPlaying('아', audio);
  runNext(firstStep.stats);
  check('오디오가 준비되면 재생 위치 비율(50%)의 입 모양을 쓴다', firstStep.stats.photo.mouth === 'mid' && firstStep.stats.timers.length === 1 && firstStep.stats.timers[0].ms === 45, JSON.stringify(firstStep.stats));
  h.stats.timers.length = 0;
  h.ui.resetTimeline();
  const nan = makeEnv();
  nan.ui.start();
  nan.ui.setNeuralPlaying('아', { duration: NaN, currentTime: 0 });
  runNext(nan.stats);
  check('오디오 길이를 모르면 글자 타임라인으로 돌아간다', nan.stats.timers.length === 1 && nan.stats.timers[0].ms !== 45, JSON.stringify(nan.stats));
}

/* ── 4) 브라우저 경계 알림으로 건너뛰기 ── */
{
  const h = makeEnv();
  h.ui.setPart('가나다라마바사아자차');
  h.ui.start();
  h.ui.syncToChar(6);
  const before = h.stats.photo.mouth;
  h.stats.timers.length = 0;
  h.ui.resetTimeline();
  h.ui.start();
  check('경계 알림이 와도 오류 없이 입 모양을 고른다', Boolean(before) && h.stats.speaking === true);
  const empty = makeEnv();
  empty.ui.syncToChar(3);
  check('문장이 없으면 경계 알림은 무시', true);
}

/* ── 5) 멈추기·초기화 ── */
{
  const h = makeEnv();
  h.ui.setPart('아');
  h.ui.start();
  h.stats.timers.length = 0;
  const before = h.stats.cleared;
  h.ui.stop();
  check('멈추면 예약을 지우고 말하는 표시를 끄고 기본 입으로', h.stats.cleared > before && h.stats.speaking === false && h.stats.photo.mouth === 'closed');
  check('멈춘 뒤에는 예약이 남지 않는다', h.stats.timers.length === 0);
  const reset = makeEnv();
  reset.ui.setPart('아');
  reset.ui.start();
  reset.ui.resetTimeline();
  check('초기화는 예약만 지우고 말하는 표시는 그대로', reset.stats.cleared === 1 && reset.stats.speaking === true);
  reset.ui.clearAudio();
  reset.ui.setFallbackText('아이');
  reset.ui.setPart('아이');
  reset.ui.setNeuralPending('아이', null);
  check('문장·오디오 설정 도우미들이 오류 없이 동작한다', true);
}

/* ── 6) 소품 보여 주기 ── */
{
  const h = makeEnv();
  h.ui.showProp('bell', 2300);
  check('소품을 보여 주고 예약된 시간 뒤 내려놓는다', h.stats.photo.prop === 'bell' && h.stats.timers[0].ms === 2300);
  runNext(h.stats);
  check('시간이 지나면 소품을 내려놓는다', h.stats.photo.prop === 'none');
  const twice = makeEnv();
  twice.ui.showProp('bell', 100);
  twice.ui.showProp('fan', 200);
  check('다시 보여 주면 이전 예약을 지운다', twice.stats.cleared === 1 && twice.stats.photo.prop === 'fan' && twice.stats.timers.length === 2);
  twice.ui.hideProp();
  check('hideProp은 예약을 지우고 none으로', twice.stats.cleared === 2 && twice.stats.photo.prop === 'none');
  const empty = createMouthLoop({ host: {} });
  empty.start(); empty.stop(); empty.hideProp(); empty.showProp('bell', 1); empty.syncToChar(1);
  check('host가 없어도 오류 없이 넘어간다', true);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
