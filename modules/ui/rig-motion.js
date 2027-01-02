/* 파츠 인형 동작 클립: 키프레임을 부드럽게 이어 리그 파츠를 rAF로 움직이고,
   7~14초마다 지금 상황(대기·듣기·말하기·생각)에 어울리는 몸짓을 한 번씩 한다.
   리그 요소·클립 데이터·rAF·상태는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachRigMotion(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineRigMotion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildRigMotion() {
  'use strict';

  const GESTURE_GAP_MS = Object.freeze({ min: 7000, max: 14000 });
  /* 예전 몸짓 이름(문장 부호·감정 처리에서 부르는 이름)을 클립 이름으로 이어 준다 */
  const GESTURE_ALIASES = Object.freeze({
    nod: ['nod', 'nod', 'nod-double'],
    tilt: ['tilt-left', 'tilt-right'],
  });
  const IDLE_GESTURES = Object.freeze([
    'sway', 'sway', 'nod', 'nod', 'nod-double', 'tilt-left', 'tilt-left', 'tilt-right', 'tilt-right',
    'lean-in',
  ]);
  const LISTEN_GESTURES = Object.freeze(['nod', 'nod', 'nod-double', 'tilt-left', 'tilt-right', 'sway']);
  const SPEAK_GESTURES = Object.freeze(['nod', 'tilt-left', 'tilt-right', 'sway']);
  const THINK_GESTURES = Object.freeze(['tilt-left', 'tilt-right', 'lean-in', 'sway']);

  function pickRandom(list, rand = Math.random) {
    return list[Math.floor(rand() * list.length)];
  }

  /* 키프레임을 [t, r, x, y, s] 다섯 칸으로 맞춘다 (빠진 값은 기본 자세: 0, 0, 0, 1) */
  function normalizeClipTrack(keys) {
    return keys.map((key) => [key[0], key[1] || 0, key[2] || 0, key[3] || 0, key.length > 4 ? key[4] : 1]);
  }

  /* 키프레임 사이를 부드럽게 잇는다: 양 끝은 멈춰 있고, 가운데는 앞뒤 흐름(속도)이 이어지는 곡선 */
  function evalClipTrack(keys, t) {
    if (t <= keys[0][0]) return keys[0].slice(1);
    const last = keys[keys.length - 1];
    if (t >= last[0]) return last.slice(1);
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1][0] <= t) i += 1;
    const k0 = keys[Math.max(0, i - 1)];
    const k1 = keys[i];
    const k2 = keys[i + 1];
    const k3 = keys[Math.min(keys.length - 1, i + 2)];
    const dt = k2[0] - k1[0];
    const u = (t - k1[0]) / dt;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const out = [0, 0, 0, 1];
    for (let c = 1; c <= 4; c += 1) {
      const p1 = k1[c];
      const p2 = k2[c];
      const p0 = i === 0 ? p1 : k0[c];
      const p3 = i + 1 === keys.length - 1 ? p2 : k3[c];
      const m1 = i === 0 ? 0 : ((p2 - p0) / (k2[0] - k0[0])) * dt;
      const m2 = i + 1 === keys.length - 1 ? 0 : ((p3 - p1) / (k3[0] - k1[0])) * dt;
      out[c - 1] = h00 * p1 + h10 * m1 + h01 * p2 + h11 * m2;
    }
    return out;
  }

  function clearClipPose(targets) {
    targets.forEach((t) => {
      t.root.classList.remove('is-clipping');
      [t.upper, t.head].forEach((el) => {
        if (el) el.style.transform = '';
      });
    });
  }

  function applyClipPose(targets, pose) {
    const put = (el, values, withScale) => {
      if (!el || !values) return;
      const r = values[0];
      const x = values[1];
      const y = values[2];
      const s = values[3];
      el.style.transform =
        `translate(${x.toFixed(3)}%, ${y.toFixed(3)}%) rotate(${r.toFixed(3)}deg)` +
        (withScale ? ` scale(${s.toFixed(4)})` : '');
    };
    targets.forEach((t) => {
      put(t.upper, pose.upper, true);
      put(t.head, pose.head, true);
    });
  }

  /* host: getClips(), getTargets(), isReducedMotion(), isBlocked(), now(),
     requestFrame(fn), cancelFrame(id), setTimeoutFn(fn, ms), clearTimeoutFn(id),
     getState(), isCallActive(), isHidden(), random() */
  function createMotionController({ host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    const random = () => (typeof host.random === 'function' ? host.random() : Math.random());
    const randomBetween = (min, max) => min + random() * (max - min);
    let gestureTimer = null;
    let lastGestureAt = 0;
    let clipRaf = null;
    const clipTrackCache = new Map();

    function clipTracks(name) {
      if (clipTrackCache.has(name)) return clipTrackCache.get(name);
      const clips = call('getClips') || {};
      const clip = clips[name];
      if (!clip || (!Array.isArray(clip.tracks) && typeof clip.tracks !== 'object')) return null;
      const normalized = { dur: clip.dur, tracks: {} };
      Object.keys(clip.tracks).forEach((channel) => {
        normalized.tracks[channel] = normalizeClipTrack(clip.tracks[channel]);
      });
      clipTrackCache.set(name, normalized);
      return normalized;
    }

    function stopMotionClip() {
      if (clipRaf !== null) {
        call('cancelFrame', clipRaf);
        clipRaf = null;
      }
      clearClipPose(call('getTargets') || []);
    }

    /* 클립 하나를 처음부터 끝까지 재생한다. 새 클립을 틀면 이전 클립은 바로 대신한다 */
    function playMotionClip(name) {
      if (call('isReducedMotion')) return false;
      const clip = clipTracks(name);
      if (!clip) return false;
      if (clipRaf !== null) {
        call('cancelFrame', clipRaf);
        clipRaf = null;
      }
      const targets = call('getTargets') || [];
      targets.forEach((t) => t.root.classList.add('is-clipping'));
      const startedAt = call('now');
      const frame = (ts) => {
        const t = Math.max(0, ts - startedAt);
        const pose = {};
        Object.keys(clip.tracks).forEach((channel) => {
          pose[channel] = evalClipTrack(clip.tracks[channel], Math.min(t, clip.dur));
        });
        applyClipPose(targets, pose);
        if (t >= clip.dur) {
          clipRaf = null;
          clearClipPose(targets);
          return;
        }
        clipRaf = call('requestFrame', frame);
      };
      clipRaf = call('requestFrame', frame);
      return true;
    }

    function playGesture(kind) {
      if (call('isReducedMotion')) return;
      if (call('isBlocked')) return;
      const now = call('now');
      if (now - lastGestureAt < 900) return;
      const name = GESTURE_ALIASES[kind] ? pickRandom(GESTURE_ALIASES[kind], random) : kind;
      if (!clipTracks(name)) return;
      lastGestureAt = now;
      playMotionClip(name);
    }

    /* 통화 중에 7~14초 사이마다 지금 상황(듣기·말하기·생각·대기)에 어울리는 몸짓을 한 번씩 한다 */
    function startGestureLoop() {
      if (call('isReducedMotion')) return;
      if (gestureTimer !== null) return;
      const step = () => {
        if (call('isCallActive') && !call('isHidden') && !call('isBlocked')) {
          const state = call('getState');
          const pool =
            state === 'listening' ? LISTEN_GESTURES : state === 'speaking' ? SPEAK_GESTURES : state === 'thinking' ? THINK_GESTURES : IDLE_GESTURES;
          playGesture(pickRandom(pool, random));
        }
        gestureTimer = call('setTimeoutFn', step, randomBetween(GESTURE_GAP_MS.min, GESTURE_GAP_MS.max));
      };
      gestureTimer = call('setTimeoutFn', step, randomBetween(5000, 9000));
    }

    function stopGestureLoop() {
      if (gestureTimer !== null) {
        call('clearTimeoutFn', gestureTimer);
        gestureTimer = null;
      }
    }

    return { clipTracks, stopMotionClip, playMotionClip, playGesture, startGestureLoop, stopGestureLoop };
  }

  return {
    GESTURE_GAP_MS,
    GESTURE_ALIASES,
    IDLE_GESTURES,
    LISTEN_GESTURES,
    SPEAK_GESTURES,
    THINK_GESTURES,
    pickRandom,
    normalizeClipTrack,
    evalClipTrack,
    createMotionController,
  };
});
