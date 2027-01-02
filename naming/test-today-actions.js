/* 오늘 해 볼 일·듣기 버튼 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-today-actions.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { ACTION_BY_ELEMENT, pickActions, createTodayActions } = require(path.join(root, 'modules/ui/today-actions.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function el(tag, text) {
  const attrs = {};
  const listeners = {};
  return {
    tag, className: '', textContent: text || '', hidden: false, children: [], attrs, type: '',
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute(k, v) { attrs[k] = v; },
    getAttribute(k) { return attrs[k]; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    dispatch(type) { (listeners[type] || []).forEach((fn) => fn()); },
  };
}

function makeEnv(options = {}) {
  const doc = { createElement: (tag) => el(tag) };
  const els = { actions: el('div'), actionsList: el('div'), listen: el('button', '방울 흔들어 듣기') };
  const stats = { store: {}, timers: [], cleared: 0, spoken: [], canceled: 0, bellPlayed: 0, audios: [], utters: [] };
  const synth = { cancel() { stats.canceled += 1; }, speak(u) { stats.spoken.push(u.text); } };
  const host = {
    getStorageItem: (k) => stats.store[k],
    setStorageItem: (k, v) => { stats.store[k] = v; },
    getDayIndex: () => options.dayIndex === undefined ? 5 : options.dayIndex,
    isTtsSupported: () => options.tts !== false,
    getSpeechSynthesis: () => synth,
    createUtterance: (text) => { const u = { text }; stats.utters.push(u); return u; },
    speakableText: (text) => String(text || '').trim(),
    neuralTtsUrl: (text) => `https://tts/?q=${encodeURIComponent(text)}`,
    createAudio: (url) => {
      const a = {
        url, onended: null, onerror: null, paused: 0, loaded: 0,
        play() { return Promise.resolve(); },
        pause() { a.paused += 1; },
        removeAttribute() {},
        load() { a.loaded += 1; },
      };
      stats.audios.push(a);
      return a;
    },
    getBellAudio: () => (options.noBell ? null : {
      currentTime: 9, volume: 1,
      pause() { stats.bellPaused = (stats.bellPaused || 0) + 1; },
      play() { stats.bellPlayed += 1; return Promise.resolve(); },
    }),
    config: { TTS_LANG: 'ko-KR', TTS_RATE: 1.1, TTS_PITCH: 0.9, NEURAL_TTS_URL: options.neural === false ? '' : 'https://tts' },
    setTimer: (fn, ms) => { stats.timers.push({ fn, ms }); return stats.timers.length; },
    clearTimer: () => { stats.cleared += 1; },
  };
  const ui = createTodayActions({ els, doc, host });
  return { ui, els, stats };
}

(async () => {
  /* ── 1) 행동 고르기: 날짜에 따라 3개 돌려 보여 준다 ── */
  check('오행별 행동 4개씩', ACTION_BY_ELEMENT.목.length === 4 && ACTION_BY_ELEMENT.수.length === 4);
  check('날짜 번호로 3개를 고른다', pickActions('목', 0).join('|') === ACTION_BY_ELEMENT.목.slice(0, 3).join('|'));
  check('날짜 번호가 넘어가면 다시 처음으로 돈다', pickActions('목', 2).join('|') === [ACTION_BY_ELEMENT.목[2], ACTION_BY_ELEMENT.목[3], ACTION_BY_ELEMENT.목[0]].join('|'));
  check('모르는 오행이면 토로', pickActions('??', 0).join('|') === ACTION_BY_ELEMENT.토.slice(0, 3).join('|'));

  /* ── 2) 그리기·체크 ── */
  {
    const h = makeEnv({ dayIndex: 1 });
    h.ui.render('목', '천천히', '임오', '수(물)');
    check('행동 버튼 3개를 그리고 보여 준다', h.els.actions.hidden === false && h.els.actionsList.children.length === 3);
    const first = h.els.actionsList.children[0];
    check('버튼: 체크 표시·글자·aria-pressed=false', first.type === 'button' && first.children[0].textContent === '✓' && first.children[1].textContent === ACTION_BY_ELEMENT.목[1] && first.attrs['aria-pressed'] === 'false');
    first.dispatch('click');
    check('누르면 눌림 표시·저장소에 번호 저장', first.attrs['aria-pressed'] === 'true' && Object.values(h.stats.store)[0] === '[0]');
    first.dispatch('click');
    check('다시 누르면 해제', first.attrs['aria-pressed'] === 'false' && Object.values(h.stats.store)[0] === '[]');
    /* 다시 그려도 저장된 체크가 남는다 */
    const stored = makeEnv();
    stored.stats.store = {};
    stored.ui.render('화', '', '병신', '화(불)');
    stored.els.actionsList.children[2].dispatch('click');
    const again = makeEnv();
    again.stats.store = stored.stats.store;
    again.ui.render('화', '', '병신', '화(불)');
    check('다시 그려도 체크가 유지된다', again.els.actionsList.children[2].attrs['aria-pressed'] === 'true' && again.els.actionsList.children[0].attrs['aria-pressed'] === 'false');
    const noEls = createTodayActions({ els: null, host: {} });
    noEls.render('목', '', '', ''); noEls.stop(); noEls.toggle();
    check('요소가 없어도 오류 없이 넘어간다', true);
  }

  /* ── 3) 듣기: 방울 → 1.3초 뒤 신경망 TTS → 끝나면 멈춤 ── */
  {
    const h = makeEnv();
    h.ui.render('수', '차분히', '임오', '수(물)');
    h.ui.toggle();
    check('듣기 시작: 버튼을 멈추기로 바꾸고 방울을 흔든다', h.els.listen.textContent === '멈추기' && h.els.listen.attrs['aria-pressed'] === 'true' && h.stats.bellPlayed === 1);
    check('1.3초 뒤 목소리를 예약한다', h.stats.timers.length === 1 && h.stats.timers[0].ms === 1300 && h.ui.isPlaying() === true);
    h.stats.timers[0].fn();
    check('예약이 돌면 신경망 TTS 오디오를 재생한다', h.stats.audios.length === 1 && h.stats.audios[0].url.includes(encodeURIComponent('오늘은 임오, 수(물) 기운이 도는 날이에요. 차분히')));
    h.stats.audios[0].onended();
    check('재생이 끝나면 멈추고 버튼을 되돌린다', h.ui.isPlaying() === false && h.els.listen.textContent === '방울 흔들어 듣기' && h.els.listen.attrs['aria-pressed'] === 'false');
  }
  {
    const h = makeEnv();
    h.ui.render('수', '', '임오', '수(물)');
    h.ui.toggle();
    h.ui.toggle();
    check('다시 누르면 예약을 취소하고 멈춘다', h.stats.cleared === 1 && h.ui.isPlaying() === false && h.els.listen.textContent === '방울 흔들어 듣기');
  }

  /* ── 4) 신경망 TTS 실패 → 브라우저 TTS ── */
  {
    const h = makeEnv();
    h.ui.render('수', '', '임오', '수(물)');
    h.ui.toggle();
    h.stats.timers[0].fn();
    h.stats.audios[0].onerror();
    check('신경망 TTS가 실패하면 브라우저 TTS로 읽는다', h.stats.utters.length === 1 && h.stats.utters[0].lang === 'ko-KR' && h.stats.utters[0].rate === 1.1 && h.stats.utters[0].pitch === 0.9 && h.stats.spoken.length === 1 && h.ui.isPlaying() === true);
    h.stats.utters[0].onend();
    check('브라우저 TTS가 끝나면 멈춘다', h.ui.isPlaying() === false && h.els.listen.textContent === '방울 흔들어 듣기');
    const noBell = makeEnv({ neural: false, noBell: true });
    noBell.ui.render('수', '', '임오', '수(물)');
    noBell.ui.toggle();
    noBell.stats.timers[0].fn();
    check('신경망 TTS 주소가 없으면 바로 브라우저 TTS', noBell.stats.audios.length === 0 && noBell.stats.spoken.length === 1);
    noBell.ui.stop();
    check('멈추면 브라우저 목소리도 취소한다', noBell.stats.canceled === 1);
    const noTts = makeEnv({ tts: false, neural: false });
    noTts.ui.render('수', '', '임오', '수(물)');
    noTts.ui.toggle();
    noTts.stats.timers[0].fn();
    check('브라우저 TTS를 못 쓰면 버튼을 되돌린다', noTts.els.listen.textContent === '방울 흔들어 듣기' && noTts.ui.isPlaying() === false);
    const empty = makeEnv();
    empty.ui.toggle();
    check('읽을 내용이 없으면 재생하지 않는다', empty.stats.bellPlayed === 0 && empty.stats.timers.length === 0 && empty.els.listen.textContent === '방울 흔들어 듣기');
  }

  console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
})();
