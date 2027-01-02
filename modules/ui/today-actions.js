/* 오늘 해 볼 일 3줄과 방울 소리로 듣기 버튼: 행동 고르기·체크 저장·방울+신경망TTS/브라우저TTS 재생·멈추기.
   저장소·소리 재생 API·설정은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachTodayActions(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineTodayActions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildTodayActions() {
  'use strict';

  /* 오늘 해 볼 일 3줄: 오행별로 작은 행동을 두고 날짜에 따라 돌려 보여 준다.
     거창한 목표가 아니라 바로 해 볼 수 있는 한 걸음만 담는다 */
  const ACTION_BY_ELEMENT = Object.freeze({
    목: [
      '아침에 창문 열고 숨 세 번 크게 들이마시기',
      '초록색 소품 하나를 눈에 보이는 곳에 두기',
      '가까운 나무나 풀을 5분 바라보기',
      '집에 있는 화분에 물 한 잔 주기',
    ],
    화: [
      '햇볕 드는 창가에 5분 서 보기',
      '따뜻한 차 한 잔 천천히 마시기',
      '안 쓰는 물건 하나 정리하기',
      '고마운 사람에게 안부 한 줄 보내기',
    ],
    토: [
      '미뤄 둔 일 하나만 골라 10분 손대기',
      '따뜻한 밥 한 끼 천천히 먹기',
      '가방 속 필요 없는 것 두 개 빼기',
      '지갑 정리하고 영수증 버리기',
    ],
    금: [
      '흰색 물건 하나를 잘 보이게 두기',
      '책상 위 먼지를 한 번 쓸어 내기',
      '겉옷 깃을 단정히 여미고 나서기',
      '감사한 일 한 가지 짧게 적기',
    ],
    수: [
      '물 한 잔 천천히 끝까지 마시기',
      '눈 감고 숨 세 번 고르기',
      '미뤄 둔 연락 하나 보내기',
      '잠들기 전 휴대폰 10분 멀리 두기',
    ],
  });

  function pickActions(element, dayIndex) {
    const pool = ACTION_BY_ELEMENT[element] || ACTION_BY_ELEMENT.토;
    const start = ((dayIndex % pool.length) + pool.length) % pool.length;
    return [0, 1, 2].map((offset) => pool[(start + offset) % pool.length]);
  }

  /* els: { actions, actionsList, listen }
     host: getStorageItem(key), setStorageItem(key, value), getDayIndex(),
           isTtsSupported(), getSpeechSynthesis(), createUtterance(text), speakableText(text),
           neuralTtsUrl(text), createAudio(url), getBellAudio(), config { TTS_LANG, TTS_RATE, TTS_PITCH, NEURAL_TTS_URL },
           setTimer(fn, ms), clearTimer(id) */
  function createTodayActions({ els, doc = typeof document !== 'undefined' ? document : null, host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    let listenText = '';
    let listenAudio = null;
    let listenTimer = null;
    let listenUtter = null;

    const make = (tag, className, text) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    function todayDoneKey() {
      const now = new Date();
      return `ai-shrine:today-actions:${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
    }

    function readDone() {
      try {
        const saved = JSON.parse(call('getStorageItem', todayDoneKey()) || '[]');
        return new Set(Array.isArray(saved) ? saved : []);
      } catch (error) {
        return new Set();
      }
    }

    function writeDone(set) {
      try {
        call('setStorageItem', todayDoneKey(), JSON.stringify([...set]));
      } catch (error) {
        /* 저장 공간이 없으면 이번 화면에서만 표시한다 */
      }
    }

    function setListenState(playing) {
      if (!els || !els.listen) return;
      els.listen.setAttribute('aria-pressed', String(playing));
      els.listen.textContent = playing ? '멈추기' : '방울 흔들어 듣기';
    }

    function stop() {
      if (listenTimer !== null) {
        call('clearTimer', listenTimer);
        listenTimer = null;
      }
      if (listenAudio) {
        const audio = listenAudio;
        listenAudio = null;
        audio.onended = null;
        audio.onerror = null;
        try {
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        } catch (error) {
          /* 이미 끝난 소리는 그대로 둔다 */
        }
      }
      if (call('isTtsSupported')) {
        try {
          const synth = call('getSpeechSynthesis');
          if (synth) synth.cancel();
        } catch (error) {
          /* 취소할 목소리가 없으면 넘어간다 */
        }
      }
      listenUtter = null;
      setListenState(false);
    }

    function speakBrowser(spoken) {
      if (!call('isTtsSupported')) {
        setListenState(false);
        return;
      }
      try {
        const utter = call('createUtterance', spoken);
        const config = host.config || {};
        utter.lang = config.TTS_LANG;
        utter.rate = config.TTS_RATE;
        utter.pitch = config.TTS_PITCH;
        listenUtter = utter;
        utter.onend = () => {
          if (listenUtter === utter) stop();
        };
        utter.onerror = () => {
          if (listenUtter === utter) stop();
        };
        call('getSpeechSynthesis').speak(utter);
      } catch (error) {
        setListenState(false);
      }
    }

    function start() {
      const spoken = call('speakableText', listenText) || '';
      if (!spoken) {
        setListenState(false);
        return;
      }
      setListenState(true);
      const bell = call('getBellAudio');
      if (bell) {
        try {
          bell.pause();
          bell.currentTime = 0;
          bell.volume = 0.6;
          const played = bell.play();
          if (played && typeof played.catch === 'function') played.catch(() => {});
        } catch (error) {
          /* 방울 소리가 안 나도 읽어 주기는 진행한다 */
        }
      }
      /* 방울이 잦아들 무렵에 목소리를 얹는다 */
      listenTimer = call('setTimer', () => {
        listenTimer = null;
        const config = host.config || {};
        if (config.NEURAL_TTS_URL) {
          const audio = call('createAudio', call('neuralTtsUrl', spoken));
          listenAudio = audio;
          audio.onended = () => {
            if (listenAudio === audio) stop();
          };
          audio.onerror = () => {
            if (listenAudio !== audio) return;
            listenAudio = null;
            speakBrowser(spoken);
          };
          let played;
          try {
            played = audio.play();
          } catch (error) {
            played = null;
          }
          if (played && typeof played.catch === 'function') {
            played.catch(() => {
              if (listenAudio !== audio) return;
              listenAudio = null;
              speakBrowser(spoken);
            });
          }
        } else {
          speakBrowser(spoken);
        }
      }, 1300);
    }

    function toggle() {
      if (listenTimer !== null || listenAudio || listenUtter) stop();
      else start();
    }

    function render(element, word, todayDay, elementText) {
      if (!els || !els.actions || !els.actionsList) return;
      const actions = pickActions(element, typeof call('getDayIndex') === 'number' ? call('getDayIndex') : 0);
      const done = readDone();
      els.actionsList.replaceChildren();
      actions.forEach((text, index) => {
        const item = make('button', 'action-item');
        item.type = 'button';
        item.setAttribute('aria-pressed', String(done.has(index)));
        item.append(
          make('span', 'action-check', '✓'),
          make('span', 'action-text', text),
        );
        item.addEventListener('click', () => {
          const next = item.getAttribute('aria-pressed') !== 'true';
          item.setAttribute('aria-pressed', String(next));
          const set = readDone();
          if (next) set.add(index);
          else set.delete(index);
          writeDone(set);
        });
        els.actionsList.append(item);
      });
      els.actions.hidden = false;
      listenText = `오늘은 ${todayDay}, ${elementText} 기운이 도는 날이에요. ${word || ''}`.trim();
    }

    return { render, toggle, start, stop, pickActions, isPlaying: () => Boolean(listenTimer !== null || listenAudio || listenUtter) };
  }

  return { ACTION_BY_ELEMENT, pickActions, createTodayActions };
});
