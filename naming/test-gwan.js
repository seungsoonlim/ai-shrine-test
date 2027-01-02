/* 관상 비율 규칙 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-gwan.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const {
  GWAN_P, GWAN_BROW, GWAN_EYE, GWAN_FEATURES, GWAN_TYPES, createGwanRules,
} = require(path.join(root, 'modules/rules/gwan.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}
const close = (a, b) => Math.abs(a - b) < 1e-6;

const NORMS = {
  metrics: {
    '얼굴 세로/가로': { p25: 1.2, p75: 1.6 },
    '턱 폭/얼굴 폭': { p25: 0.6, p75: 0.8 },
    '삼정:아래': { p25: 30, p75: 40 },
    '코 길이/얼굴 세로': { p25: 0.1, p75: 0.15 },
    '입 폭/얼굴 폭': { p25: 0.4, p75: 0.55 },
    '눈 간격/얼굴 폭': { p25: 0.2, p75: 0.3 },
  },
};

function makeRules(norms = NORMS) {
  return createGwanRules({ host: { getNorms: () => norms } });
}

function makeLandmarks() {
  const lm = new Array(468).fill(0).map(() => ({ x: 0.5, y: 0.5 }));
  const set = (index, x, y) => { lm[index] = { x, y }; };
  set(GWAN_P.forehead, 0.5, 0.1);
  set(GWAN_P.glabella, 0.5, 0.3);
  set(GWAN_P.noseTip, 0.5, 0.4);
  set(GWAN_P.subnasale, 0.5, 0.5);
  set(GWAN_P.chin, 0.5, 0.7);
  set(GWAN_P.cheekL, 0.3, 0.4);
  set(GWAN_P.cheekR, 0.7, 0.4);
  set(GWAN_P.jawL, 0.35, 0.6);
  set(GWAN_P.jawR, 0.65, 0.6);
  set(GWAN_P.eyeOuterL, 0.35, 0.35);
  set(GWAN_P.eyeInnerL, 0.45, 0.35);
  set(GWAN_P.eyeInnerR, 0.55, 0.35);
  set(GWAN_P.eyeOuterR, 0.65, 0.35);
  set(GWAN_P.mouthL, 0.4, 0.55);
  set(GWAN_P.mouthR, 0.6, 0.55);
  GWAN_BROW.forEach((index) => set(index, 0.5, 0.33));
  return lm;
}

/* ── 1) 상수 표 ── */
check('얼굴 점 표 15개·눈썹 10점·눈 4점', Object.keys(GWAN_P).length === 15 && GWAN_BROW.length === 10 && GWAN_EYE.length === 4 && GWAN_P.forehead === 10 && GWAN_P.chin === 152);
check('특징 문구 6가지(높음·낮음)', Object.keys(GWAN_FEATURES).length === 6 && GWAN_FEATURES['입 폭/얼굴 폭'].높음 === '입이 큰 편' && GWAN_FEATURES['입 폭/얼굴 폭'].낮음 === '입이 작은 편');
check('얼굴형 5가지', Object.keys(GWAN_TYPES).length === 5 && GWAN_TYPES.목.title.includes('차분하고') && GWAN_TYPES.금.label === '금(金)형');

/* ── 2) 높음/보통/낮음 ── */
{
  const r = makeRules();
  check('기준표 경계값: 25% 아래는 낮음, 75% 위는 높음, 사이는 보통', r.gwanBandFor('얼굴 세로/가로', 1.2) === '보통' && r.gwanBandFor('얼굴 세로/가로', 1.61) === '높음' && r.gwanBandFor('얼굴 세로/가로', 1.19) === '낮음');
  check('모르는 비율이거나 기준표가 없으면 빈 값', r.gwanBandFor('없는 비율', 1) === '' && makeRules(null).gwanBandFor('얼굴 세로/가로', 1.5) === '');
}

/* ── 3) 얼굴형 고르기 ── */
{
  const r = makeRules();
  const typeFor = (ratios) => r.gwanFaceType({
    '얼굴 세로/가로': 1.5, '턱 폭/얼굴 폭': 0.7, '삼정:아래': 35,
    ...ratios,
  });
  check('세로가 길면 목형', typeFor({ '얼굴 세로/가로': 1.7 }) === '목');
  check('세로가 짧고 턱·아래가 넓으면 토형', typeFor({ '얼굴 세로/가로': 1.1, '턱 폭/얼굴 폭': 0.9 }) === '토' && typeFor({ '얼굴 세로/가로': 1.1, '삼정:아래': 45 }) === '토');
  check('세로가 짧고 턱·아래가 보통이면 수형', typeFor({ '얼굴 세로/가로': 1.1 }) === '수');
  check('세로 보통에 턱·아래 넓으면 토형', typeFor({ '턱 폭/얼굴 폭': 0.9 }) === '토' && typeFor({ '삼정:아래': 45 }) === '토');
  check('세로 보통에 턱이 좁으면 화형', typeFor({ '턱 폭/얼굴 폭': 0.5 }) === '화');
  check('모두 보통이면 금형', typeFor({}) === '금');
}

/* ── 4) 비율 재기 ── */
{
  const r = makeRules();
  const m = r.gwanMeasure(makeLandmarks(), 100, 100);
  check('비율 10가지를 잰다', Object.keys(m).length === 10);
  check('삼정은 3등분(33.333%)', close(m['삼정:이마'], 100 / 3) && close(m['삼정:중안'], 100 / 3) && close(m['삼정:아래'], 100 / 3), JSON.stringify(m));
  check('얼굴 세로/가로 = 60/40 = 1.5', close(m['얼굴 세로/가로'], 1.5));
  check('눈 간격·눈 길이 = 10/40 = 0.25', close(m['눈 간격/얼굴 폭'], 0.25) && close(m['눈 길이/얼굴 폭'], 0.25));
  check('코 길이 = 10/60', close(m['코 길이/얼굴 세로'], 10 / 60));
  check('입 폭 = 20/40 = 0.5, 턱 폭 = 30/40 = 0.75', close(m['입 폭/얼굴 폭'], 0.5) && close(m['턱 폭/얼굴 폭'], 0.75));
  check('눈썹 높이 = 2/60', close(m['눈썹 높이/얼굴 세로'], 2 / 60));
  const scaled = r.gwanMeasure(makeLandmarks(), 200, 200);
  check('가로·세로를 같은 배율로 키우면 비율은 같다', close(scaled['얼굴 세로/가로'], m['얼굴 세로/가로']) && close(scaled['삼정:이마'], m['삼정:이마']));
}

/* ── 5) 한 문장 요약 ── */
{
  const r = makeRules();
  const base = {
    '삼정:이마': 40, '삼정:중안': 35, '삼정:아래': 25,
    '얼굴 세로/가로': 1.5, '턱 폭/얼굴 폭': 0.7,
  };
  const plain = r.gwanSummaryFromRatios(base);
  check('특징이 없으면 고른 편 문장', plain === "전체 인상은 '단단하고 정돈된 인상'(금(金)형). 삼정 중 이마가 가장 김. 비율은 전반적으로 고른 편.", plain);
  const notable = r.gwanSummaryFromRatios({ ...base, '입 폭/얼굴 폭': 0.6, '코 길이/얼굴 세로': 0.2 });
  check('두드러진 점을 먼저 나온 비율 순서대로 2개까지', notable === "전체 인상은 '단단하고 정돈된 인상'(금(金)형). 삼정 중 이마가 가장 김. 두드러진 점은 코가 긴 편, 입이 큰 편.", notable);
  const many = r.gwanSummaryFromRatios({ ...base, '입 폭/얼굴 폭': 0.3, '코 길이/얼굴 세로': 0.2, '눈 간격/얼굴 폭': 0.35, '눈 길이/얼굴 폭': 0.1 });
  check('특징이 많아도 2개만', (many.match(/, /g) || []).length === 1, many);
  const low = r.gwanSummaryFromRatios({ ...base, '입 폭/얼굴 폭': 0.3 });
  check('낮음 특징도 문구로', low.includes('입이 작은 편'), low);
  const noNorms = makeRules(null).gwanSummaryFromRatios({ '삼정:이마': 10, '삼정:중안': 20, '삼정:아래': 70 });
  check('기준표가 없어도 가장 긴 삼정만 말한다', noNorms.includes('삼정 중 아래(코끝~턱)가 가장 김') && noNorms.includes('비율은 전반적으로 고른 편'), noNorms);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
