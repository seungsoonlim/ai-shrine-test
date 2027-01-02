/* 아바타 리그 장착·표정: 파츠 좌표·표정 세트·방울 영상 요소를 만들고, 감정에 맞춰 눈썹·눈·입을 바꾼다.
   화면 요소·현재 캐릭터·방울 영상 재생 콜백은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachRigMount(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineRigMount = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildRigMount() {
  'use strict';

  /* options: doc, photoEls, callPhotoEl, getActiveCharacter(), onBellVideoPlaying(event) */
  function createRigMounter(options = {}) {
    const doc = options.doc || (typeof document !== 'undefined' ? document : null);
    const photoEls = options.photoEls || [];
    const callPhotoEl = options.callPhotoEl || null;
    const getActiveCharacter = options.getActiveCharacter || (() => ({}));
    const onBellVideoPlaying = options.onBellVideoPlaying;

    const RIG_CANVAS = Object.freeze({ w: 756, h: 1344 });
    /* [x, y, 너비, 높이] — 원본 756×1344 안에서 파츠가 차지하는 자리 */
    const RIG_PARTS = Object.freeze({
      bg: [0, 0, 756, 1344],
      neck: [250, 635, 259, 284],
      torso: [39, 642, 684, 702],
      'hair-back': [152, 211, 434, 452],
      head: [152, 211, 434, 730],
      'eye-white': [262, 453, 233, 38],
      iris: [275, 458, 207, 30],
      'eyes-half': [233, 427, 290, 95],
      'eyes-closed': [228, 381, 302, 149],
      'eyes-smile': [231, 421, 294, 108],
      'brows-laugh': [231, 374, 295, 113],
      'brows-worry': [235, 356, 287, 109],
      'brows-serious': [237, 370, 283, 118],
      /* 입은 작고 담백한 6종 + 웃음 1종: 다문(closed=머리 기본)·살짝(small)·중간(mid)·납작(wide)·둥근(o)·오무린(u)·활짝웃음(smile) */
      'mouth-small': [298, 575, 158, 77],
      'mouth-mid': [312, 577, 133, 101],
      'mouth-wide': [304, 585, 146, 46],
      'mouth-o': [317, 561, 123, 136],
      'mouth-u': [312, 563, 132, 130],
      'mouth-smile': [242, 540, 273, 155],
      'hair-side': [176, 274, 401, 355],
      'hair-front': [176, 211, 401, 303],
      /* 책상 위에 두 팔을 얹은 기본 자세와, 방울 들 때 오른손만 책상에 둔 자세.
         팔이 몸통과 끊기지 않도록 y 820부터 덮고 위쪽 100px은 부드럽게 섞는다 */
      rest: [0, 820, 756, 524],
      bellpose: [0, 820, 756, 524],
      /* 방울을 위로 든 왼팔(방울 뭉치가 손 위): 손이 막대를 자연스럽게 쥔 파츠 */
      'arm-bell': [0, 600, 256, 505],
    });

    /* 감정별 표정 세트: 입은 말하지 않을 때만 이 값을 쓴다 */
    const RIG_EXPRESSIONS = Object.freeze({
      calm: { brows: 'default', eyes: 'open', mouth: 'closed' },
      laugh: { brows: 'laugh', eyes: 'smile', mouth: 'smile' },
      worry: { brows: 'worry', eyes: 'half', mouth: 'closed' },
      surprise: { brows: 'laugh', eyes: 'open', mouth: 'o' },
      stern: { brows: 'serious', eyes: 'open', mouth: 'closed' },
      playful: { brows: 'laugh', eyes: 'half', mouth: 'smile' },
    });
    let rigExpression = RIG_EXPRESSIONS.calm;

    function applyRigExpression(emotion) {
      rigExpression = RIG_EXPRESSIONS[emotion] || RIG_EXPRESSIONS.calm;
      photoEls.forEach((el) => {
        el.dataset.brows = rigExpression.brows;
        el.dataset.eyes = rigExpression.eyes;
        /* 말하는 중이면 입은 발음 타임라인이 맡는다 */
        if (!el.classList.contains('is-speaking')) el.dataset.mouth = rigExpression.mouth;
      });
    }

    /* 그림을 바꾼 조각의 캐시 버전 */
    const RIG_PART_VERSIONS = Object.freeze({
      'arm-bell': '7',
      rest: '2',
      bellpose: '2',
    });

    /* 방울 영상(무음 — 소리는 기존 방울 wav가 맡는다). 방울 소리 나는 순간 프레임 위로 겹쳐 재생한다.
       · open: 통화 시작(6초) — 방울을 들어 손목만으로 흔들고 내려놓는다
       · trance: 신내림(3초) — 무당처럼 팔 전체를 크게 들어 흔든다 */
    const BELL_VIDEO_URL = 'assets/video/bell-shake-v5.mp4';
    const BELL_TRANCE_VIDEO_URL = 'assets/video/bell-trance-v1.mp4';
    const bellVideos = [];

    function createRigLayer(name, className) {
      const rect = RIG_PARTS[name];
      const img = doc.createElement('img');
      img.className = `rig-layer ${className}`;
      img.dataset.rig = name;
      /* 바뀐 조각은 캐시된 옛 그림이 남지 않게 버전을 붙인다 */
      const partVersion = RIG_PART_VERSIONS[name];
      img.src = `assets/rig/${name}.webp${partVersion ? `?v=${partVersion}` : ''}`;
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      img.width = RIG_CANVAS.w;
      img.height = RIG_CANVAS.h;
      img.style.left = `${((rect[0] / RIG_CANVAS.w) * 100).toFixed(3)}%`;
      img.style.top = `${((rect[1] / RIG_CANVAS.h) * 100).toFixed(3)}%`;
      img.style.width = `${((rect[2] / RIG_CANVAS.w) * 100).toFixed(3)}%`;
      img.style.height = `${((rect[3] / RIG_CANVAS.h) * 100).toFixed(3)}%`;
      return img;
    }

    function clearBellVideosFor(el) {
      for (let i = bellVideos.length - 1; i >= 0; i -= 1) {
        if (bellVideos[i].el === el) bellVideos.splice(i, 1);
      }
    }

    function mountSeonnyeoRig(el) {
      const frame = el.querySelector('.photo-frame');
      if (!frame) return;
      frame.replaceChildren();
      clearBellVideosFor(el);
      el.dataset.character = 'seonnyeo';

      const add = (parent, name, className) => {
        const img = createRigLayer(name, className);
        parent.appendChild(img);
        return img;
      };

      /* 뒤에서 앞으로: 배경 → [상반신 묶음: 목 → 한복 → 머리(머리카락·표정) → 양팔] */
      add(frame, 'bg', 'rig-bg').fetchPriority = 'high';

      /* 상반신 묶음: 동작 클립이 몸통 기울기(무게중심 이동·앞으로 당기기)를 한 번에 줄 수 있게 감싼다 */
      const upper = doc.createElement('div');
      upper.className = 'rig-upper';
      frame.appendChild(upper);

      add(upper, 'neck', 'rig-neck');
      add(upper, 'torso', 'rig-torso');

      const head = doc.createElement('div');
      head.className = 'rig-head';
      add(head, 'hair-back', 'rig-hair rig-hair-back');
      add(head, 'head', 'rig-head-base').fetchPriority = 'high';
      add(head, 'eye-white', 'rig-eye-white');
      add(head, 'iris', 'rig-iris');
      ['half', 'smile', 'closed'].forEach((state) => {
        add(head, `eyes-${state}`, `rig-eye rig-eye-${state}`);
      });
      ['laugh', 'worry', 'serious'].forEach((state) => {
        add(head, `brows-${state}`, `rig-brow rig-brow-${state}`);
      });
      ['small', 'mid', 'wide', 'o', 'u', 'smile'].forEach((shape) => {
        add(head, `mouth-${shape}`, `rig-mouth rig-mouth-${shape}`);
      });
      add(head, 'hair-side', 'rig-hair rig-hair-side');
      add(head, 'hair-front', 'rig-hair rig-hair-front');
      upper.appendChild(head);

      /* 기본 자세(팔 얹음) → 방울 들 때의 자세(오른손은 책상 위, 왼손만 방울 듦) → 방울 든 왼팔 */
      add(frame, 'rest', 'rig-rest');
      add(frame, 'bellpose', 'rig-bellpose');

      const arm = doc.createElement('div');
      arm.className = 'rig-arm rig-arm-bell';
      add(arm, 'arm-bell', 'rig-arm-img');
      frame.appendChild(arm);

      /* 방울 영상(무음): 방울 소리가 나는 순간에만 현재 프레임 위로 겹쳐 재생한다.
         open=통화 시작(손목만), trance=신내림(팔 전체를 크게) */
      const addBellVideo = (src, kind, extraClass) => {
        const video = doc.createElement('video');
        video.className = `rig-video ${extraClass}`;
        video.src = src;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.setAttribute('playsinline', '');
        video.setAttribute('aria-hidden', 'true');
        video.addEventListener('ended', () => {
          el.classList.remove('is-bell-video', 'is-trance-video');
        });
        /* 영상이 실제로 재생 시작한 순간을 기준으로 방울 소리를 예약한다 */
        video.addEventListener('playing', (event) => {
          if (typeof onBellVideoPlaying === 'function') onBellVideoPlaying(event);
        });
        frame.appendChild(video);
        bellVideos.push({ el, video, kind });
      };
      addBellVideo(BELL_VIDEO_URL, 'open', 'rig-video-bell');
      addBellVideo(BELL_TRANCE_VIDEO_URL, 'trance', 'rig-video-trance');

      const glowA = doc.createElement('span');
      glowA.className = 'candle-glow candle-a';
      glowA.setAttribute('aria-hidden', 'true');
      const glowB = doc.createElement('span');
      glowB.className = 'candle-glow candle-b';
      glowB.setAttribute('aria-hidden', 'true');
      frame.append(glowA, glowB);

      el.dataset.brows = rigExpression.brows;
      el.dataset.eyes = rigExpression.eyes;
      el.dataset.mouth = rigExpression.mouth;
      el.dataset.prop = 'none';
      el.dataset.blink = 'false';
    }

    /* 파츠 좌표 [x,y,w,h]를 그대로 %로 얹는 공용 레이어 만들기 */
    function createLayerFrom(rect, src, className) {
      const img = doc.createElement('img');
      img.className = `rig-layer ${className}`;
      img.src = src;
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      img.width = RIG_CANVAS.w;
      img.height = RIG_CANVAS.h;
      img.style.left = `${((rect[0] / RIG_CANVAS.w) * 100).toFixed(3)}%`;
      img.style.top = `${((rect[1] / RIG_CANVAS.h) * 100).toFixed(3)}%`;
      img.style.width = `${((rect[2] / RIG_CANVAS.w) * 100).toFixed(3)}%`;
      img.style.height = `${((rect[3] / RIG_CANVAS.h) * 100).toFixed(3)}%`;
      return img;
    }

    /* 작명 선생: 합성 얼굴 패치 7종(감정)과 입 8종을 같은 756×1344 좌표에 얹는다 */
    function mountJakmyeongRig(el) {
      const frame = el.querySelector('.photo-frame');
      if (!frame) return;
      frame.replaceChildren();
      clearBellVideosFor(el);
      el.dataset.character = 'jakmyeong';

      const add = (parent, file, rect, className) => {
        const img = createLayerFrom(rect, `assets/rig/jakmyeong/${file}?v=4`, className);
        parent.appendChild(img);
        return img;
      };

      add(frame, 'bg.webp', [0, 0, 756, 1344], 'rig-bg').fetchPriority = 'high';

      const upper = doc.createElement('div');
      upper.className = 'rig-upper';
      frame.appendChild(upper);

      add(upper, 'torso.webp', [24, 594, 714, 552], 'rig-torso');

      const head = doc.createElement('div');
      head.className = 'rig-head';
      upper.appendChild(head);

      add(head, 'head.webp', [246, 243, 267, 422], 'rig-head-base').fetchPriority = 'high';
      ['calm', 'laugh', 'worry', 'surprise', 'stern', 'playful', 'blink'].forEach((emotion) => {
        add(head, `face-${emotion}.webp`, [276, 405, 198, 118], `rig-jm-face rig-jm-face-${emotion}`);
      });
      /* 기존 입 파츠 이름(small·mid·wide·o·u·smile·closed)에 작명 선생 입 모양을 맞춰 끼운다 */
      [['closed', 'closed'], ['small', 'half'], ['mid', 'e'], ['wide', 'i'], ['o', 'o'], ['u', 'u'], ['smile', 'smile']]
        .forEach(([shape, file]) => {
          add(head, `mouth-${file}.webp`, [318, 532, 144, 76], `rig-mouth rig-mouth-${shape}`);
        });

      el.dataset.brows = rigExpression.brows;
      el.dataset.eyes = rigExpression.eyes;
      el.dataset.mouth = rigExpression.mouth;
      el.dataset.prop = 'none';
      el.dataset.blink = 'false';
    }

    function mountCallRig() {
      if (!callPhotoEl) return;
      if (getActiveCharacter().rig === 'jakmyeong') mountJakmyeongRig(callPhotoEl);
      else mountSeonnyeoRig(callPhotoEl);
    }

    function mountPhotoRigs() {
      photoEls.forEach((el) => mountSeonnyeoRig(el));
    }

    return {
      bellVideos,
      applyRigExpression,
      createRigLayer,
      clearBellVideosFor,
      mountSeonnyeoRig,
      createLayerFrom,
      mountJakmyeongRig,
      mountCallRig,
      mountPhotoRigs,
      getRigExpression: () => rigExpression,
    };
  }

  return { createRigMounter };
});
