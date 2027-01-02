/* 눈 깜빡임·숨쉬기(초상화 대기 동작): 3~6초마다 120ms 눈 감기, 초상화마다 4~6초 숨쉬기 주기.
   화면 상태 바꾸기·타이머는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachRigIdle(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineRigIdle = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildRigIdle() {
  'use strict';

  /* 눈 깜빡임: 3~6초 사이 무작위 간격으로 120ms 동안 눈을 감는다 */
  const BLINK_MS = Object.freeze({ min: 3000, max: 6000, hold: 120 });
  /* 숨쉬기 주기(초) */
  const BREATHE_SEC = Object.freeze({ min: 4, max: 6 });

  function randomBetween(min, max, rand = Math.random) {
    return min + rand() * (max - min);
  }

  /* host: isReducedMotion(), setPhotoState(name, value), setTimer(fn, ms), clearTimer(id), random() */
  function createRigIdle({ photoEls = [], host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    const rand = () => (typeof host.random === 'function' ? host.random() : Math.random());
    let blinkTimer = null;
    let blinkOffTimer = null;

    function scheduleBlink() {
      if (blinkTimer !== null) call('clearTimer', blinkTimer);
      blinkTimer = call('setTimer', () => {
        blinkTimer = null;
        call('setPhotoState', 'blink', 'true');
        blinkOffTimer = call('setTimer', () => {
          blinkOffTimer = null;
          call('setPhotoState', 'blink', 'false');
          scheduleBlink();
        }, BLINK_MS.hold);
      }, randomBetween(BLINK_MS.min, BLINK_MS.max, rand));
    }

    function startBlinkLoop() {
      if (call('isReducedMotion')) return;
      if (blinkTimer !== null || blinkOffTimer !== null) return;
      scheduleBlink();
    }

    /* 숨쉬기: 초상화마다 4~6초 사이의 주기를 무작위로 준다 */
    function randomizeBreathing() {
      photoEls.forEach((el) => {
        const cycle = randomBetween(BREATHE_SEC.min, BREATHE_SEC.max, rand);
        el.style.setProperty('--breathe-duration', `${cycle.toFixed(2)}s`);
        el.style.setProperty('--breathe-delay', `${(-cycle * rand()).toFixed(2)}s`);
      });
    }

    function stopBlinkLoop() {
      if (blinkTimer !== null) {
        call('clearTimer', blinkTimer);
        blinkTimer = null;
      }
      if (blinkOffTimer !== null) {
        call('clearTimer', blinkOffTimer);
        blinkOffTimer = null;
      }
    }

    return { startBlinkLoop, randomizeBreathing, scheduleBlink, stopBlinkLoop };
  }

  return { BLINK_MS, BREATHE_SEC, randomBetween, createRigIdle };
});
