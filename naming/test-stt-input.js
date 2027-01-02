/* 음성 인식 입력 보조 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-stt-input.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { collectRecognitionResults, createSilenceTimer, sttErrorMessage, sttNeedsCompose } = require(path.join(root, 'modules/speech/stt-input.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function results(items) {
  const list = items.map((item) => {
    const arr = [{ transcript: item.text }];
    arr.isFinal = Boolean(item.final);
    return arr;
  });
  return list;
}

/* ── 1) collectRecognitionResults ── */
{
  const r = collectRecognitionResults(results([{ text: '안녕', final: true }, { text: '하세요', final: true }]));
  check('최종 결과 여러 개는 공백으로 잇는다', r.transcript === '안녕 하세요' && r.interim === '' && r.liveText === '안녕 하세요', JSON.stringify(r));
}
{
  const r = collectRecognitionResults(results([{ text: '오늘 날씨', final: false }]));
  check('중간 결과는 interim으로 모은다', r.transcript === '' && r.interim === '오늘 날씨' && r.liveText === '오늘 날씨', JSON.stringify(r));
}
{
  const r = collectRecognitionResults(results([{ text: '오늘', final: true }, { text: ' 날씨가 좋아요', final: false }]));
  check('최종+중간이 섞이면 합쳐 보여 준다', r.transcript === '오늘' && r.interim === '날씨가 좋아요' && r.liveText === '오늘 날씨가 좋아요', JSON.stringify(r));
}
check('빈 입력·잘못된 값이면 빈 문장', collectRecognitionResults(null).liveText === '' && collectRecognitionResults([]).liveText === '');
check('transcript가 없는 결과는 건너뛴다', collectRecognitionResults(results([{ text: '', final: false }, { text: '공백  정리', final: true }])).liveText === '공백 정리');

/* ── 2) createSilenceTimer ── */
{
  let time = 0;
  let seq = 1;
  const timers = new Map();
  const calls = [];
  const timer = createSilenceTimer({
    setTimeoutFn: (fn, delay) => {
      const id = seq;
      seq += 1;
      timers.set(id, { fn: () => { timers.delete(id); fn(); }, delay });
      return id;
    },
    clearTimeoutFn: (id) => { timers.delete(id); },
    onSilence: () => calls.push(time),
  });
  timer.arm(3000);
  check('arm하면 타이머가 하나 걸린다', timer.hasPending() === true && timers.size === 1 && Array.from(timers.values())[0].delay === 3000);
  const first = Array.from(timers.values())[0];
  time = 1000;
  first.fn();
  check('시간이 되면 onSilence를 부른다', calls.length === 1 && calls[0] === 1000, JSON.stringify(calls));
  check('울린 뒤에는 대기 상태가 아니다', timer.hasPending() === false);
  timer.arm(3000);
  timer.arm(12000);
  check('다시 arm하면 이전 타이머를 지우고 새로 건다', timers.size === 1 && Array.from(timers.values())[0].delay === 12000);
  timer.clear();
  check('clear하면 타이머를 지운다', timers.size === 0 && timer.hasPending() === false);
  const before = calls.length;
  timer.arm(500);
  timer.clear();
  check('clear한 뒤에는 울리지 않는다', calls.length === before && timers.size === 0);
}

/* ── 3) 오류 문구·문자 입력창 조건 ── */
{
  const copy = { noSpeech: 'no', permissionDenied: 'perm', audioCapture: 'cap', sttNetwork: 'net', sttGeneric: 'gen' };
  check('no-speech → noSpeech 문구', sttErrorMessage('no-speech', copy) === 'no');
  check('not-allowed·service-not-allowed → permissionDenied', sttErrorMessage('not-allowed', copy) === 'perm' && sttErrorMessage('service-not-allowed', copy) === 'perm');
  check('audio-capture → audioCapture', sttErrorMessage('audio-capture', copy) === 'cap');
  check('network → sttNetwork', sttErrorMessage('network', copy) === 'net');
  check('기타 코드 → sttGeneric', sttErrorMessage('unknown', copy) === 'gen' && sttErrorMessage('', copy) === 'gen');
  check('권한·장치 오류만 문자 입력창을 연다', sttNeedsCompose('not-allowed') === true && sttNeedsCompose('service-not-allowed') === true && sttNeedsCompose('audio-capture') === true && sttNeedsCompose('no-speech') === false && sttNeedsCompose('network') === false);
}
console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
