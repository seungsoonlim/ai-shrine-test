/* 관상 비율 규칙(순수): 얼굴 점 좌표에서 비율 10가지(삼정·얼굴 세로가로·눈·코·입·턱·눈썹)를 재고,
   기준표(백분위)로 높음/보통/낮음을 정해 얼굴형과 한 문장 관상 요약을 만든다.
   기준표는 app이 넘긴다.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachGwan(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineGwan = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildGwan() {
  'use strict';

  /* 얼굴 점 번호(MediaPipe 얼굴 468점 기준) */
  const GWAN_P = Object.freeze({
    forehead: 10, glabella: 168, noseTip: 4, subnasale: 2, chin: 152,
    cheekL: 234, cheekR: 454, jawL: 172, jawR: 397,
    eyeOuterL: 33, eyeInnerL: 133, eyeInnerR: 362, eyeOuterR: 263,
    mouthL: 61, mouthR: 291,
  });
  const GWAN_BROW = Object.freeze([70, 63, 105, 66, 107, 300, 293, 334, 296, 336]);
  const GWAN_EYE = Object.freeze([33, 133, 362, 263]);
  const GWAN_FEATURES = Object.freeze({
    '눈 간격/얼굴 폭': { 높음: '눈 사이가 넓은 편', 낮음: '눈 사이가 좁은 편' },
    '눈 길이/얼굴 폭': { 높음: '눈매가 긴 편', 낮음: '눈매가 짧고 오밀조밀한 편' },
    '코 길이/얼굴 세로': { 높음: '코가 긴 편', 낮음: '코가 짧은 편' },
    '입 폭/얼굴 폭': { 높음: '입이 큰 편', 낮음: '입이 작은 편' },
    '턱 폭/얼굴 폭': { 높음: '턱이 넓은 편', 낮음: '턱이 좁은 편' },
    '눈썹 높이/얼굴 세로': { 높음: '눈썹이 높은 편', 낮음: '눈썹이 눈에 가까운 편' },
  });
  const GWAN_TYPES = Object.freeze({
    목: { label: '목(木)형', title: '차분하고 생각이 깊어 보이는 인상' },
    화: { label: '화(火)형', title: '표현이 살아 있고 재빠른 인상' },
    토: { label: '토(土)형', title: '넉넉하고 믿음 가는 인상' },
    금: { label: '금(金)형', title: '단단하고 정돈된 인상' },
    수: { label: '수(水)형', title: '부드럽고 융통성 있는 인상' },
  });

  /* host: getNorms() → { metrics: { '비율 이름': { p25, p75 } } } */
  function createGwanRules({ host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);

    function gwanBandFor(metric, value) {
      const norms = call('getNorms');
      const norm = norms && norms.metrics && norms.metrics[metric];
      if (!norm) return '';
      if (value < norm.p25) return '낮음';
      if (value > norm.p75) return '높음';
      return '보통';
    }

    function gwanFaceType(r) {
      const shape = gwanBandFor('얼굴 세로/가로', r['얼굴 세로/가로']);
      const jaw = gwanBandFor('턱 폭/얼굴 폭', r['턱 폭/얼굴 폭']);
      const lower = gwanBandFor('삼정:아래', r['삼정:아래']);
      if (shape === '높음') return '목';
      if (shape === '낮음') return jaw === '높음' || lower === '높음' ? '토' : '수';
      if (jaw === '높음' || lower === '높음') return '토';
      if (jaw === '낮음') return '화';
      return '금';
    }

    function gwanMeasure(landmarks, width, height) {
      const px = (point) => ({ x: point.x * width, y: point.y * height });
      const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const p = {};
      Object.entries(GWAN_P).forEach(([key, index]) => {
        p[key] = px(landmarks[index]);
      });
      const faceWidth = dist(p.cheekL, p.cheekR);
      const faceHeight = dist(p.forehead, p.chin);
      const upper = dist(p.forehead, p.glabella);
      const middle = dist(p.glabella, p.subnasale);
      const lower = dist(p.subnasale, p.chin);
      const total = upper + middle + lower;
      const eyeLength = (dist(p.eyeOuterL, p.eyeInnerL) + dist(p.eyeOuterR, p.eyeInnerR)) / 2;
      const eyeY = GWAN_EYE.reduce((sum, index) => sum + px(landmarks[index]).y, 0) / GWAN_EYE.length;
      const browY = GWAN_BROW.reduce((sum, index) => sum + px(landmarks[index]).y, 0) / GWAN_BROW.length;
      return {
        '삼정:이마': (upper / total) * 100,
        '삼정:중안': (middle / total) * 100,
        '삼정:아래': (lower / total) * 100,
        '얼굴 세로/가로': faceHeight / faceWidth,
        '눈 간격/얼굴 폭': dist(p.eyeInnerL, p.eyeInnerR) / faceWidth,
        '눈 길이/얼굴 폭': eyeLength / faceWidth,
        '코 길이/얼굴 세로': dist(p.glabella, p.noseTip) / faceHeight,
        '입 폭/얼굴 폭': dist(p.mouthL, p.mouthR) / faceWidth,
        '턱 폭/얼굴 폭': dist(p.jawL, p.jawR) / faceWidth,
        '눈썹 높이/얼굴 세로': Math.abs(eyeY - browY) / faceHeight,
      };
    }

    function gwanSummaryFromRatios(r) {
      const type = GWAN_TYPES[gwanFaceType(r)];
      const sam = [['이마', r['삼정:이마']], ['중안부(눈썹~코끝)', r['삼정:중안']], ['아래(코끝~턱)', r['삼정:아래']]];
      const top = sam.slice().sort((a, b) => b[1] - a[1])[0];
      const notable = Object.entries(GWAN_FEATURES)
        .map(([metric, phrases]) => {
          const band = gwanBandFor(metric, r[metric]);
          return band !== '보통' && phrases[band] ? phrases[band] : null;
        })
        .filter(Boolean)
        .slice(0, 2);
      const parts = [
        `전체 인상은 '${type.title}'(${type.label})`,
        `삼정 중 ${top[0]}가 가장 김`,
        notable.length ? `두드러진 점은 ${notable.join(', ')}` : '비율은 전반적으로 고른 편',
      ];
      return `${parts.join('. ')}.`;
    }

    return { gwanBandFor, gwanFaceType, gwanMeasure, gwanSummaryFromRatios };
  }

  return { GWAN_P, GWAN_BROW, GWAN_EYE, GWAN_FEATURES, GWAN_TYPES, createGwanRules };
});
