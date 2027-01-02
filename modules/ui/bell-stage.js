/* 방울 연출: 방울 영상(무음)을 프레임 위에 겹쳐 재생하고, 영상이 실제로 시작한 순간 기준으로 방울 소리를 예약한다.
   신내림(초상화 흔들림) 연출의 켜고 끄기와 끝나는 타이머도 맡는다.
   영상 목록·소리·화면 상태는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachBellStage(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineBellStage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildBellStage() {
  'use strict';

  /* 방울 연출 길이(2.3초). 영상에서 손이 방울을 들어 흔들기 시작하는 시점에 맞춰 소리를 울린다
     (open 6초 영상: 1.2초쯤, trance 3초 영상: 0.7초쯤) */
  const BELL_SHOW_MS = 2300;
  const BELL_SOUND_DELAY_MS = 1200;
  const BELL_TRANCE_SOUND_DELAY_MS = 700;
  const BELL_SOUND_FALLBACK_MS = 1800;

  /* host: isReducedMotion(), getVideos(), getAudio(), isMuted(), isCallActive(), hasBell(),
     getPossessionMs(), setChanneling(on), hideProp(), showProp(kind, ms), stopMotionClip(),
     setTimer(fn, ms), clearTimer(id) */
  function createBellStage({ host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    let bellSoundTimer = null;
    let bellSoundFallbackTimer = null;
    let bellSoundDone = false;
    let bellSoundDelayPending = BELL_SOUND_DELAY_MS;
    let possessionTimer = null;

    function clearBellSoundFallback() {
      if (bellSoundFallbackTimer !== null) {
        call('clearTimer', bellSoundFallbackTimer);
        bellSoundFallbackTimer = null;
      }
    }

    function scheduleBellSound(delay) {
      if (bellSoundDone || bellSoundTimer !== null) return;
      bellSoundTimer = call('setTimer', () => {
        bellSoundTimer = null;
        startBellSound();
      }, delay);
    }

    /* 영상이 실제 재생을 시작하면 그 시점 기준으로 소리를 예약한다 */
    function onBellVideoPlaying() {
      if (bellSoundDone || bellSoundTimer !== null) return;
      clearBellSoundFallback();
      scheduleBellSound(bellSoundDelayPending);
    }

    function stopBellSound() {
      if (bellSoundTimer !== null) {
        call('clearTimer', bellSoundTimer);
        bellSoundTimer = null;
      }
      clearBellSoundFallback();
      bellSoundDone = false;
      const audio = call('getAudio');
      if (audio) {
        try {
          audio.pause();
        } catch (error) {
          /* 멈출 소리가 없으면 그대로 둔다 */
        }
      }
    }

    function startBellSound() {
      const audio = call('getAudio');
      if (!audio || call('isMuted')) return;
      bellSoundDone = true;
      try {
        audio.pause();
        audio.currentTime = 0;
        audio.volume = 0.65;
        const played = audio.play();
        if (played && typeof played.catch === 'function') played.catch(() => {});
      } catch (error) {
        /* 소리가 안 나도 점사는 그대로 진행한다 */
      }
    }

    /* 방울 영상: 프레임 위에 겹쳐 재생하고, 끝나면 서서히 감춘다.
       소리는 영상이 실제로 재생 시작(playing)한 시점에서 흔들기 구간만큼 뒤에 울린다 */
    function playBellVideo(kind = 'open', soundDelay = 0) {
      if (call('isReducedMotion')) return false;
      const activeClass = kind === 'trance' ? 'is-trance-video' : 'is-bell-video';
      let playedAny = false;
      bellSoundDelayPending = soundDelay;
      (call('getVideos') || []).filter((item) => item.kind === kind).forEach(({ el, video }) => {
        try {
          video.muted = true;
          video.currentTime = 0;
          const played = video.play();
          if (played && typeof played.catch === 'function') {
            played.catch(() => {
              /* 영상이 끝내 안 나오면 소리만이라도 바로 울린다 */
              clearBellSoundFallback();
              startBellSound();
            });
          }
          playedAny = true;
        } catch (error) {
          /* 영상이 안 나와도 방울 소리와 점사는 그대로 진행한다 */
        }
        el.classList.add(activeClass);
      });
      if (playedAny) {
        /* 영상이 너무 늦게 뜨는 경우: 1.8초 안에 재생이 시작되지 않으면 소리만 먼저 울린다 */
        clearBellSoundFallback();
        bellSoundFallbackTimer = call('setTimer', () => {
          bellSoundFallbackTimer = null;
          if (!bellSoundDone) startBellSound();
        }, BELL_SOUND_FALLBACK_MS);
      }
      return playedAny;
    }

    function hideBellVideo() {
      stopBellSound();
      (call('getVideos') || []).forEach(({ el, video }) => {
        el.classList.remove('is-bell-video', 'is-trance-video');
        try {
          video.pause();
        } catch (error) {
          /* 이미 멈춘 영상은 그대로 둔다 */
        }
      });
    }

    /* mode: 'open'(통화 시작 → open 영상) · 'channel'(신령님을 부를 때 → trance 영상) */
    function ringBell(mode) {
      const audio = call('getAudio');
      if (!call('isCallActive') || call('isMuted') || !audio || !call('hasBell')) return;
      stopBellSound();
      const kind = mode === 'channel' ? 'trance' : 'open';
      const delay = kind === 'trance' ? BELL_TRANCE_SOUND_DELAY_MS : BELL_SOUND_DELAY_MS;
      if (playBellVideo(kind, delay)) return;
      /* 움직임을 줄이는 설정이면 영상 없이 소리만 바로 울린다 */
      startBellSound();
    }

    function endPossession() {
      if (possessionTimer !== null) {
        call('clearTimer', possessionTimer);
        possessionTimer = null;
      }
      call('setChanneling', false);
      call('hideProp');
    }

    /* 말을 마치고 보낸 순간: 방울을 짧게 흔들고 초상화가 잠깐 신을 받는다.
       방울은 0.6초쯤만 들고 흔든 뒤 내려놓는다(화면 흔들림은 POSSESSION_MS 동안) */
    function beginPossession() {
      if (!call('isCallActive') || !call('hasBell')) return;
      endPossession();
      ringBell('channel');
      call('stopMotionClip');
      call('setChanneling', true);
      call('showProp', 'bell', BELL_SHOW_MS);
      possessionTimer = call('setTimer', () => {
        possessionTimer = null;
        call('setChanneling', false);
      }, call('getPossessionMs'));
    }

    return {
      playBellVideo, hideBellVideo, ringBell, beginPossession, endPossession,
      onBellVideoPlaying, stopBellSound, startBellSound, clearBellSoundFallback,
      isPossessing: () => possessionTimer !== null,
    };
  }

  return { BELL_SHOW_MS, BELL_SOUND_DELAY_MS, BELL_TRANCE_SOUND_DELAY_MS, BELL_SOUND_FALLBACK_MS, createBellStage };
});
