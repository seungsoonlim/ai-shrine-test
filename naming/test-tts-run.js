/* TTS 발화 묶음 정리 도우미 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-tts-run.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { detachUtterance, clearRunTimers, releaseRunMedia, notifyRunDone, notifySpeechStart } = require(path.join(root, 'modules/speech/tts-run.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

/* ── 1) detachUtterance ── */
{
  const u = { onstart: 1, onend: 2, onerror: 3, onboundary: 4, onpause: 5, onresume: 6 };
  detachUtterance(u);
  check('발화의 모든 이벤트를 끊는다', [u.onstart, u.onend, u.onerror, u.onboundary, u.onpause, u.onresume].every((v) => v === null));
  detachUtterance(null);
  check('빈 발화도 오류 없이 넘어간다', true);
}

/* ── 2) clearRunTimers ── */
{
  const cleared = [];
  const run = { timer: 11, guard: 22 };
  clearRunTimers(run, (id) => cleared.push(id));
  check('예약 타이머와 안전장치를 지운다', cleared.join(',') === '11,22' && run.timer === null && run.guard === null, JSON.stringify({ cleared, run }));
  clearRunTimers(null, () => {});
  check('run이 없어도 오류 없이 넘어간다', true);
}

/* ── 3) releaseRunMedia ── */
{
  const log = [];
  let aborted = 0;
  const audio1 = { onended: 1, onerror: 1, pause() { log.push('pause1'); }, removeAttribute() { log.push('remove1'); }, load() { log.push('load1'); } };
  const audio2 = { onended: 1, onerror: 1, pause() { log.push('pause2'); }, removeAttribute() { log.push('remove2'); }, load() { log.push('load2'); } };
  const run = {
    controller: { abort() { aborted += 1; } },
    audios: [audio1],
    audio: audio2,
    audioUrl: 'blob:abc',
  };
  releaseRunMedia(run, { revokeObjectUrl: (url) => log.push('revoke:' + url) });
  check('요청을 중단한다', aborted === 1 && run.controller === null);
  check('모든 오디오를 멈추고 주소를 지운다', log.filter((x) => x.startsWith('pause')).length === 2 && log.filter((x) => x.startsWith('remove')).length === 2 && log.filter((x) => x.startsWith('load')).length === 2, log.join(','));
  check('오디오 이벤트를 끊는다', audio1.onended === null && audio1.onerror === null && audio2.onended === null);
  check('오디오 목록을 비운다', run.audio === null && Array.isArray(run.audios) && run.audios.length === 0);
  check('오디오 주소를 해제하고 비운다', log.includes('revoke:blob:abc') && run.audioUrl === null, log.join(','));
  check('정리 중 오류가 나도 다음 정리를 막지 않는다', (() => {
    const bad = { onended: 1, pause() { throw new Error('x'); } };
    const r = { audios: [bad], audio: null, audioUrl: null };
    releaseRunMedia(r, {});
    return r.audios.length === 0;
  })());
  releaseRunMedia(null);
  check('run이 없어도 오류 없이 넘어간다', true);
}

/* ── 4) notifyRunDone ── */
{
  let done = 0;
  const run = { onDone: () => { done += 1; } };
  notifyRunDone(run);
  notifyRunDone(run);
  check('완료 알림은 한 번만 부른다', done === 1 && run.doneNotified === true && run.onDone === null, String(done));
  const badRun = { onDone: () => { throw new Error('boom'); } };
  notifyRunDone(badRun);
  check('완료 콜백 오류를 삼킨다', badRun.doneNotified === true);
}

/* ── 5) notifySpeechStart ── */
{
  let started = 0;
  const run = { onStart: () => { started += 1; } };
  notifySpeechStart(run);
  notifySpeechStart(run);
  check('첫 소리 알림은 한 번만 부른다', started === 1 && run.started === true && run.onStart === null, String(started));
  const badRun = { onStart: () => { throw new Error('boom'); } };
  notifySpeechStart(badRun);
  check('첫 소리 콜백 오류를 삼킨다', badRun.started === true);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
