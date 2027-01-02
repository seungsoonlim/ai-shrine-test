/* 관상 시트 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-gwan-sheet.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createGwanSheet } = require(path.join(root, 'modules/ui/gwan-sheet.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function makeEnv(options = {}) {
  const stats = { stopped: 0, paused: 0, prepared: 0, portrait: null, drawn: 0, closedBitmap: 0, canvasSize: null };
  const track = { stop() { stats.stopped += 1; } };
  const stream = { getTracks: () => [track] };
  const video = Object.assign({
    videoWidth: 640, videoHeight: 480, srcObject: null,
    play: async () => {},
    pause() { stats.paused += 1; },
  }, options.video || {});
  const els = {
    sheet: { hidden: true },
    video,
    shotBtn: { disabled: false },
    status: { textContent: '' },
  };
  const doc = {
    createElement(tag) {
      return {
        tag, width: 0, height: 0, ctx: null,
        getContext() {
          return { drawImage: (...a) => { stats.drawn += 1; stats.canvasSize = [a[3], a[4]]; } };
        },
      };
    },
  };
  const host = {
    hasCamera: () => options.hasCamera !== false,
    getUserMedia: async () => { if (options.cameraError) throw new Error('denied'); return stream; },
    prepareLandmarker: () => { stats.prepared += 1; return Promise.resolve(); },
    getLandmarker: async () => ({ detect: () => (options.noFace ? { faceLandmarks: [] } : { faceLandmarks: [[{ x: 1 }]] }) }),
    createBitmap: async () => ({ close() { stats.closedBitmap += 1; } }),
    measure: (landmarks, w, h) => ({ w, h }),
    summarize: (ratios) => `요약:${ratios.w}x${ratios.h}`,
    onPortrait: (summary) => { stats.portrait = summary; },
  };
  const ui = createGwanSheet({ els, doc, host });
  return { ui, els, stats, video };
}

(async () => {
  /* ── 1) 열기: 카메라 준비 → 미리보기 → 촬영 버튼 활성 ── */
  {
    const h = makeEnv();
    await h.ui.open();
    check('시트를 보이고 상태 문구를 바꾼다', h.els.sheet.hidden === false && h.els.status.textContent === '얼굴을 화면 가운데에 맞추고 촬영을 눌러 주세요');
    check('얼굴 감지 모델을 미리 불러 둔다', h.stats.prepared === 1);
    check('카메라 영상을 비디오에 붙이고 play를 부른다', h.video.srcObject && h.video.srcObject.getTracks().length === 1);
    check('촬영 버튼이 활성화된다', h.els.shotBtn.disabled === false && h.ui.isOpen() === true);
    check('열 때 촬영 버튼을 먼저 막는다', (() => {
      const e = makeEnv(); const states = []; e.els.shotBtn = { get disabled() { return states[states.length - 1]; }, set disabled(v) { states.push(v); } };
      e.ui.open(); return states[0] === true;
    })());
  }
  {
    const h = makeEnv({ hasCamera: false });
    await h.ui.open();
    check('카메라가 없는 브라우저면 안내', h.els.status.textContent === '이 브라우저에서는 카메라를 쓸 수 없어요. 사진 없이 전화해 주세요.' && h.els.shotBtn.disabled === true);
    const denied = makeEnv({ cameraError: true });
    await denied.ui.open();
    check('카메라 권한을 거절하면 안내', denied.els.status.textContent === '카메라를 쓸 수 없어요. 사진 없이 전화해 주세요.');
    const noEls = createGwanSheet({ els: null, host: {} });
    await noEls.open(); noEls.close(); await noEls.takeShot();
    check('요소가 없어도 오류 없이 넘어간다', true);
  }

  /* ── 2) 촬영: 비율 요약 → 시트 닫고 통화 시작 콜백 ── */
  {
    const h = makeEnv();
    await h.ui.open();
    await h.ui.takeShot();
    check('영상 비율 그대로 캔버스에 그리고 비트맵을 만든다', h.stats.drawn === 1 && h.stats.canvasSize[0] === 640 && h.stats.canvasSize[1] === 480);
    check('비트맵은 바로 닫는다', h.stats.closedBitmap === 1);
    check('요약을 콜백으로 넘긴다', h.stats.portrait === '요약:640x480');
    check('시트를 닫고 카메라를 멈춘다', h.els.sheet.hidden === true && h.stats.stopped === 1 && h.stats.paused === 1 && h.video.srcObject === null);
    check('닫으면 촬영 버튼을 다시 연다', h.els.shotBtn.disabled === false && h.ui.isOpen() === false);
  }

  /* ── 3) 얼굴을 못 찾았을 때 ── */
  {
    const h = makeEnv({ noFace: true });
    await h.ui.open();
    await h.ui.takeShot();
    check('얼굴을 못 찾으면 안내하고 다시 찍게 한다', h.els.status.textContent === '얼굴을 찾지 못했어요. 얼굴을 맞춘 뒤 다시 찍어 주세요.' && h.els.shotBtn.disabled === false && h.els.sheet.hidden === false && h.stats.portrait === null);
  }

  /* ── 4) 촬영 조건이 안 맞을 때 ── */
  {
    const h = makeEnv();
    await h.ui.open();
    h.els.shotBtn.disabled = true;
    await h.ui.takeShot();
    check('버튼이 막혀 있으면 찍지 않는다', h.stats.drawn === 0);
    const noVideo = makeEnv({ video: { videoWidth: 0 } });
    await noVideo.ui.open();
    await noVideo.ui.takeShot();
    check('영상이 아직 없으면 찍지 않는다', noVideo.stats.drawn === 0);
    const bad = makeEnv({ noFace: true });
    await bad.ui.open();
    bad.ui.setStatus('직접 바꾼 문구');
    check('setStatus는 상태 글자를 바꾼다', bad.els.status.textContent === '직접 바꾼 문구');
    bad.els.video = null;
    bad.ui.close();
    check('비디오가 없어도 닫기는 오류 없이', bad.els.sheet.hidden === true);
  }

  console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
})();
