/* 입 모양 루프: 말하는 동안 글자 → 입 파츠 타임라인(또는 신경망 TTS 오디오 위치)에 맞춰 입을 바꾸고,
   방울 같은 소품을 잠깐 보여 주고 내려놓는다. 화면 상태 바꾸기는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachRigMouth(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const timeline = isNode ? require('./mouth-timeline.js') : root.AIShrineMouthTimeline;
  const api = factory(timeline);
  if (isNode) module.exports = api;
  root.AIShrineRigMouth = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildRigMouth(timeline) {
  'use strict';

  const buildMouthQueue = timeline.buildMouthQueue;
  const findMouthIndex = timeline.findMouthIndex;
  const mouthEntryAtRatio = timeline.mouthEntryAtRatio;

  /* host: isReducedMotion(), setPhotoState(name, value), setSpeaking(on), getRestingMouth(),
     setTimer(fn, ms), clearTimer(id) */
  function createMouthLoop({ host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    let timer = null;
    let propTimer = null;
    /* 지금 읽는 문장. 신경망 TTS는 오디오가 실제로 울릴 때까지 다문 입으로 기다린다 */
    let speechText = '';
    let audio = null;
    let audioPending = false;
    let queue = [];
    let queueSource = '';
    let queueIndex = 0;

    /* 현재 문장의 입 모양 목록을 준비한다 (문장이 바뀌면 처음부터) */
    function ensureQueue() {
      if (queueSource === speechText) return;
      queue = buildMouthQueue(speechText);
      queueSource = speechText;
      queueIndex = 0;
    }

    /* 브라우저 음성의 경계 알림(charIndex)이 오면 그 글자에 맞는 입 모양으로 건너뛴다 */
    function syncToChar(charIndex) {
      if (!speechText) return;
      ensureQueue();
      const idx = findMouthIndex(queue, charIndex);
      if (idx >= 0) queueIndex = idx;
    }

    /* 방울은 평소 손에 들지 않는다. 필요할 때만 잠깐 들어 보이고 다시 내려놓는다 */
    function hideProp() {
      if (propTimer !== null) {
        call('clearTimer', propTimer);
        propTimer = null;
      }
      call('setPhotoState', 'prop', 'none');
    }

    function showProp(kind, ms) {
      if (call('isReducedMotion')) return;
      if (propTimer !== null) call('clearTimer', propTimer);
      call('setPhotoState', 'prop', kind);
      propTimer = call('setTimer', () => {
        propTimer = null;
        call('setPhotoState', 'prop', 'none');
      }, ms);
    }

    function resetTimeline() {
      if (timer !== null) {
        call('clearTimer', timer);
        timer = null;
      }
      audio = null;
      audioPending = false;
      queue = [];
      queueSource = '';
      queueIndex = 0;
    }

    function stop() {
      resetTimeline();
      speechText = '';
      call('setSpeaking', false);
      call('setPhotoState', 'mouth', call('getRestingMouth'));
    }

    function step() {
      if (call('isReducedMotion')) return;
      if (!speechText || audioPending) {
        /* 문장이나 오디오가 아직 준비되지 않았으면 다문 입으로 잠깐 기다린다 */
        call('setPhotoState', 'mouth', 'closed');
        timer = call('setTimer', step, 60);
        return;
      }
      ensureQueue();
      if (!queue.length) {
        timer = call('setTimer', step, 90);
        return;
      }
      /* 신경망 TTS는 실제 오디오 재생 위치에 맞춰 입을 바꾼다 */
      if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
        const ratio = Math.min(1, Math.max(0, audio.currentTime / audio.duration));
        const entry = mouthEntryAtRatio(queue, ratio);
        call('setPhotoState', 'mouth', entry.shape);
        timer = call('setTimer', step, 45);
        return;
      }
      if (queueIndex >= queue.length) {
        /* 문장은 끝까지 읽었고 소리 꼬리만 남았을 때 */
        call('setPhotoState', 'mouth', 'closed');
        timer = call('setTimer', step, 100);
        return;
      }
      const next = queue[queueIndex];
      queueIndex += 1;
      call('setPhotoState', 'mouth', next.shape);
      timer = call('setTimer', step, next.ms);
    }

    function start() {
      /* 문장 정보(speechText)는 발화 쪽에서 먼저 넣어 두므로 여기서는 지우지 않는다 */
      resetTimeline();
      if (call('isReducedMotion')) {
        /* 움직임을 줄여 달라고 했으면 입을 번쩍이지 않고 다문 입 하나만 둔다 */
        call('setPhotoState', 'mouth', 'closed');
        return;
      }
      /* 말하는 동안 입은 발음 타임라인이 바꾼다 */
      call('setSpeaking', true);
      step();
    }

    /* 브라우저 TTS: 문장을 새로 받는다 */
    function setPart(part) {
      if (speechText !== part || audio) {
        speechText = part;
        queueSource = '';
      }
      audio = null;
      audioPending = false;
    }

    function setNeuralPending(part, nextAudio) {
      speechText = part;
      queueSource = '';
      audio = nextAudio;
      audioPending = true;
    }

    function setNeuralPlaying(part, nextAudio) {
      speechText = part;
      queueSource = '';
      audio = nextAudio;
      audioPending = false;
    }

    function setFallbackText(text) {
      speechText = text;
      queueSource = '';
    }

    function clearAudio() {
      audio = null;
      audioPending = false;
    }

    return {
      start, stop, resetTimeline, syncToChar, showProp, hideProp,
      setPart, setNeuralPending, setNeuralPlaying, setFallbackText, clearAudio,
      isRunning: () => timer !== null,
    };
  }

  return { createMouthLoop };
});
