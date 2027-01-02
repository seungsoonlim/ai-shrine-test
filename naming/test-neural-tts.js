/* 신경망 TTS 오디오 캐시 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-neural-tts.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createNeuralTts } = require(path.join(root, 'modules/speech/neural-tts.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv(options = {}) {
  const created = [];
  const makeAudio = () => {
    const audio = {
      preload: '', src: '', loaded: 0, paused: 0, removed: 0,
      load() { this.loaded += 1; },
      pause() { this.paused += 1; },
      removeAttribute() { this.removed += 1; },
    };
    created.push(audio);
    return audio;
  };
  const tts = createNeuralTts({
    ttsUrl: options.ttsUrl === undefined ? 'https://tts.example/tts' : options.ttsUrl,
    audioFactory: makeAudio,
    getVoiceProfile: () => options.profile || '',
    isMuted: () => Boolean(options.muted),
    getParts: options.getParts || ((text) => String(text || '').split('|').filter(Boolean)),
  });
  return { tts, created };
}

/* ── 1) URL 만들기 ── */
{
  const { tts } = makeEnv({ profile: 'jakmyeong' });
  const url = tts.urlFor('안녕 세상', 'jakmyeong');
  const parsed = new URL(url);
  check('URL에 text와 voice를 붙인다', parsed.searchParams.get('text') === '안녕 세상' && parsed.searchParams.get('voice') === 'jakmyeong', url);
  const noVoice = tts.urlFor('안녕', '');
  check('목소리 프로필이 없으면 voice를 빼고 보낸다', !noVoice.includes('voice='), noVoice);
}

/* ── 2) 미리 받기 ── */
{
  const { tts, created } = makeEnv({ profile: 'jakmyeong' });
  tts.prefetch('첫 문장|둘째 문장|첫 문장');
  const first = created[0];
  check('문장마다 오디오를 하나씩 받아 둔다', created.length === 2 && tts.size() === 2, `${created.length}/${tts.size()}`);
  check('오디오는 preload=auto·load()로 미리 받는다', first.preload === 'auto' && first.loaded === 1);
  check('미리 받은 오디오 주소는 캐릭터 목소리 프로필을 쓴다', first.src.includes('voice=jakmyeong'), first.src);
  tts.prefetch('첫 문장');
  check('이미 받아 둔 문장은 다시 받지 않는다', created.length === 2 && tts.size() === 2, `${created.length}`);
}
{
  const { tts, created } = makeEnv({ muted: true });
  tts.prefetch('첫 문장');
  check('음소거면 미리 받지 않는다', created.length === 0 && tts.size() === 0);
}
{
  const { tts, created } = makeEnv({ ttsUrl: '' });
  tts.prefetch('첫 문장');
  check('TTS 주소가 없으면 미리 받지 않는다', created.length === 0 && tts.size() === 0);
}

/* ── 3) 꺼내 쓰기 ── */
{
  const { tts, created } = makeEnv({ profile: 'jakmyeong' });
  tts.prefetch('첫 문장|둘째 문장');
  const cached = tts.take('첫 문장');
  check('미리 받은 오디오를 꺼내 쓴다', cached === created[0] && tts.size() === 1, `${tts.size()}`);
  const again = tts.take('첫 문장');
  check('한 번 꺼낸 문장은 새 오디오를 만든다', again !== cached && tts.size() === 1, `${created.length}`);
  check('새 오디오에도 주소·preload를 설정한다', again.preload === 'auto' && again.src.includes('voice=jakmyeong'), again.src);
}

/* ── 4) 비우기 ── */
{
  const { tts, created } = makeEnv();
  tts.prefetch('첫 문장|둘째 문장');
  tts.clear();
  check('clear는 오디오를 멈추고 주소를 지우고 캐시를 비운다',
    tts.size() === 0 && created.every((a) => a.paused === 1 && a.removed === 1), JSON.stringify(created.map((a) => [a.paused, a.removed])));
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
