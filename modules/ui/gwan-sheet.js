/* 관상(얼굴 보기) 시트: 카메라 준비·촬영·얼굴 비율 요약·시트 닫기.
   카메라·얼굴 감지 모델·측정은 app이 넘긴다(사진은 기기 안에서만 보고 바로 버린다).
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachGwanSheet(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineGwanSheet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildGwanSheet() {
  'use strict';

  /* els: { sheet, video, shotBtn, status }
     host: hasCamera(), getUserMedia(), prepareLandmarker(), getLandmarker(),
           createBitmap(canvas), measure(landmarks, w, h), summarize(ratios), onPortrait(summary) */
  function createGwanSheet({ els, doc = typeof document !== 'undefined' ? document : null, host = {} } = {}) {
    let stream = null;
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);

    function setStatus(text) {
      if (els && els.status) els.status.textContent = text;
    }

    function stopCamera() {
      if (stream) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch (error) {
            /* 이미 멈춘 트랙은 그대로 둔다 */
          }
        });
        stream = null;
      }
      if (els && els.video) {
        try {
          els.video.pause();
        } catch (error) {
          /* 멈출 영상이 없으면 그대로 둔다 */
        }
        els.video.srcObject = null;
      }
    }

    function close() {
      stopCamera();
      if (els && els.sheet) els.sheet.hidden = true;
      if (els && els.shotBtn) els.shotBtn.disabled = false;
    }

    async function open() {
      if (!els || !els.sheet) return;
      els.sheet.hidden = false;
      if (els.shotBtn) els.shotBtn.disabled = true;
      setStatus('카메라를 준비하고 있어요…');
      /* 얼굴 감지 모델은 처음에 몇 초 걸리므로 시트를 여는 동안 미리 불러 둔다 */
      const prepared = call('prepareLandmarker');
      if (prepared && typeof prepared.catch === 'function') prepared.catch(() => {});
      if (!call('hasCamera')) {
        setStatus('이 브라우저에서는 카메라를 쓸 수 없어요. 사진 없이 전화해 주세요.');
        return;
      }
      try {
        stream = await call('getUserMedia');
        if (!els.video) return;
        els.video.srcObject = stream;
        await els.video.play();
        setStatus('얼굴을 화면 가운데에 맞추고 촬영을 눌러 주세요');
        if (els.shotBtn) els.shotBtn.disabled = false;
      } catch (error) {
        setStatus('카메라를 쓸 수 없어요. 사진 없이 전화해 주세요.');
      }
    }

    async function takeShot() {
      if (!els || !els.video || !els.video.videoWidth || !els.shotBtn || els.shotBtn.disabled) return;
      els.shotBtn.disabled = true;
      setStatus('얼굴을 보고 있어요…');
      try {
        const w = els.video.videoWidth;
        const h = els.video.videoHeight;
        const image = doc.createElement('canvas');
        image.width = w;
        image.height = h;
        image.getContext('2d').drawImage(els.video, 0, 0, w, h);
        const bitmap = await call('createBitmap', image);
        const landmarker = await call('getLandmarker');
        const result = landmarker.detect(bitmap);
        const landmarks = result.faceLandmarks && result.faceLandmarks[0];
        /* 사진은 여기서 바로 버린다(저장·전송하지 않는다). 남기는 건 비율 요약 한 문장뿐 */
        if (typeof bitmap.close === 'function') bitmap.close();
        image.width = 0;
        image.height = 0;
        if (!landmarks) {
          setStatus('얼굴을 찾지 못했어요. 얼굴을 맞춘 뒤 다시 찍어 주세요.');
          els.shotBtn.disabled = false;
          return;
        }
        const summary = call('summarize', call('measure', landmarks, w, h));
        close();
        call('onPortrait', summary);
      } catch (error) {
        setStatus('얼굴을 보지 못했어요. 다시 찍거나 사진 없이 전화해 주세요.');
        els.shotBtn.disabled = false;
      }
    }

    return { open, close, takeShot, setStatus, isOpen: () => Boolean(els && els.sheet && !els.sheet.hidden) };
  }

  return { createGwanSheet };
});
