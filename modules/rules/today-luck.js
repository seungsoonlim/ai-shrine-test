/* 오늘의 기운 규칙(순수): 오행별 색·자리·시진·숫자·한마디 데이터와 날짜에 따라 돌려 고르기, 오늘의 자리·시간·코디 문장.
   날짜 번호·입기 좋은 색 결정(todayColorInfo)은 app이 한다.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachTodayLuck(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineTodayLuck = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildTodayLuck() {
  'use strict';

  /* 오행 색: 전통 오방색 계열. 색 배속은 학파와 거의 상관없이 같다 */
  const COLOR_BY_ELEMENT = Object.freeze({
    목: { name: '청록색', examples: '청색·연두·초록', palette: ['#2f7d5b', '#8ac9a8', '#dcebd5'], tags: ['가디건', '셔츠', '니트'] },
    화: { name: '붉은색', examples: '빨강·분홍·자주', palette: ['#c94a3f', '#e88b7d', '#f6d6cf'], tags: ['니트', '후드', '스카프'] },
    토: { name: '누런색', examples: '노랑·베이지·갈색', palette: ['#b98a3e', '#d9b877', '#f0e2c4'], tags: ['트렌치', '면바지', '가방'] },
    금: { name: '흰색', examples: '흰색·은색·금색', palette: ['#f2efe6', '#d7d3c6', '#b8b2a2'], tags: ['셔츠', '코트', '가방'] },
    수: { name: '검푸른색', examples: '검정·남색·파랑', palette: ['#2b3a5c', '#5b6f96', '#cfd7e6'], tags: ['재킷', '니트', '가방'] },
  });
  const ELEMENT_ORDER = '수목화토금';
  /* 상생: 목→화→토→금→수→목 · 상극: 목→토→수→화→금→목 */
  const ELEMENT_NEXT = Object.freeze({ 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' });
  const ELEMENT_OVERCOMES = Object.freeze({ 목: '토', 토: '수', 수: '화', 화: '금', 금: '목' });
  const ELEMENT_PREV = Object.freeze({ 목: '수', 화: '목', 토: '화', 금: '토', 수: '금' });
  const ELEMENT_OVERCOMER = Object.freeze({ 목: '금', 화: '수', 토: '목', 금: '화', 수: '토' });

  /* 명당 자리(가벼운 풍수 통설): 오행 방위 목=동·화=남·토=중앙·금=서·수=북.
     같은 오행이라도 날짜에 따라 두 자리를 번갈아 쓰고, 아래 팁도 3개를 돌려 매일 달라지게 한다 */
  const PLACE_BY_ELEMENT = Object.freeze({
    목: [
      { dir: '동쪽', spot: '해 뜨는 창가' },
      { dir: '동남쪽', spot: '집 왼쪽 창가' },
    ],
    화: [
      { dir: '남쪽', spot: '햇살 드는 쪽' },
      { dir: '남동쪽', spot: '환한 거실 쪽' },
    ],
    토: [
      { dir: '집 가운데', spot: '방 한복판' },
      { dir: '남서쪽', spot: '마루나 거실 가운데' },
    ],
    금: [
      { dir: '서쪽', spot: '해 지는 창가' },
      { dir: '서북쪽', spot: '조용한 방 구석' },
    ],
    수: [
      { dir: '북쪽', spot: '조용한 안쪽' },
      { dir: '북동쪽', spot: '문에서 먼 쪽' },
    ],
  });
  const PLACE_TIPS = [
    '책상은 문이 보이는 자리로.',
    '앉을 때 등은 벽 쪽이 마음 놓여요.',
    '출입문 바로 앞은 비워 두면 좋아요.',
  ];

  /* 오늘의 시간(시진)·한마디: 오행별 시진 두 개(같은 오행 지지)를 날짜에 따라 번갈아 쓴다 */
  const TIME_BY_ELEMENT = Object.freeze({
    목: [
      { key: '묘시', label: '아침 5~7시' },
      { key: '인시', label: '이른 아침 3~5시' },
    ],
    화: [
      { key: '사시', label: '오전 9~11시' },
      { key: '오시', label: '낮 11~1시' },
    ],
    토: [
      { key: '진시', label: '오전 7~9시' },
      { key: '미시', label: '오후 1~3시' },
    ],
    금: [
      { key: '신시', label: '오후 3~5시' },
      { key: '유시', label: '저녁 5~7시' },
    ],
    수: [
      { key: '해시', label: '밤 9~11시' },
      { key: '자시', label: '밤 11~1시' },
    ],
  });

  function pickTimeSlot(element, day) {
    const list = TIME_BY_ELEMENT[element];
    if (!Array.isArray(list) || !list.length) return null;
    return list[Math.abs(day) % list.length] || null;
  }

  function pickPlace(element, day) {
    const list = PLACE_BY_ELEMENT[element];
    if (!Array.isArray(list) || !list.length) return null;
    return list[Math.abs(day) % list.length] || null;
  }
  const WORD_BY_ELEMENT = Object.freeze({
    목: [
      '새로운 걸 하나 시작하기 좋은 날이에요. 미뤄 둔 연락 하나만 해 보세요.',
      '뻗어 나가는 기운이 있는 날이에요. 작은 계획 하나를 적어 두면 좋아요.',
    ],
    화: [
      '표현이 잘 통하는 날이에요. 고맙다는 말 한마디를 먼저 꺼내 보세요.',
      '열정이 살아나는 날이에요. 웃는 얼굴로 먼저 인사해 보세요.',
    ],
    토: [
      '중심을 잡기 좋은 날이에요. 책상 한쪽만 정리해도 마음이 놓여요.',
      '묵묵히 쌓는 기운이 도는 날이에요. 하나만 끝까지 마무리해 보세요.',
    ],
    금: [
      '정리하고 결단하기 좋은 날이에요. 미룬 결정 하나만 딱 정해 보세요.',
      '단단하게 다듬는 기운이 있는 날이에요. 안 쓰는 물건 하나를 정리해 보세요.',
    ],
    수: [
      '흐름을 타기 좋은 날이에요. 조급해하지 말고 하나만 천천히 해 보세요.',
      '지혜가 스며드는 날이에요. 잠깐 멈춰 숨을 고르면 길이 보여요.',
    ],
  });
  /* 날짜 번호로 한마디를 고른다(오행마다 두 문장을 번갈아 쓴다) */
  function pickWord(element, day) {
    const list = WORD_BY_ELEMENT[element];
    if (!Array.isArray(list) || !list.length) return typeof list === 'string' ? list : '';
    return list[Math.abs(day) % list.length] || '';
  }
  /* 오늘의 숫자: 입기 좋은 오행의 수 하나 + 오늘 일진 오행의 수 하나를 날짜에 맞춰 고른다.
     두 오행이 같으면 같은 수끼리 순서만 바뀌어 고정처럼 보이므로, 그날은 다음 오행의 수를 보탠다 */
  function pickNumbers(goodElement, todayElement, day) {
    const good = NUMBER_BY_ELEMENT[goodElement] || [];
    if (!good.length) return [];
    const baseToday = todayElement || goodElement;
    const secondElement = baseToday !== goodElement ? baseToday : ELEMENT_NEXT[baseToday] || goodElement;
    const secondList = NUMBER_BY_ELEMENT[secondElement] || good;
    const first = good[Math.abs(day) % good.length];
    const second = secondList[Math.abs(day + 1) % secondList.length];
    return first === second ? [first] : [first, second];
  }
  /* 오행 수(하도): 수 1·6, 화 2·7, 목 3·8, 금 4·9, 토 5·10 */
  const NUMBER_BY_ELEMENT = Object.freeze({
    목: [3, 8],
    화: [2, 7],
    토: [5, 10],
    금: [4, 9],
    수: [1, 6],
  });

  function todayTimeInfo(todayElement, better) {
    const day = todayDayIndex();
    if (better) {
      /* 오늘 일진 관계까지 반영된 입기 좋은 오행(goodElement)을 기준으로 시간·숫자·한마디를 고른다 */
      const element = better.goodElement || better.needed;
      const good = pickTimeSlot(element, day);
      if (!good) return null;
      const avoid = pickTimeSlot(ELEMENT_OVERCOMER[element], day);
      let line = `오늘 ${element} 기운이 도는 ${good.label}(${good.key})에 중요한 걸 꺼내 보세요.`;
      if (avoid) line += ` ${eunNeun(avoid.label)} 살짝 쉬어 가요.`;
      return {
        line,
        word: pickWord(element, day),
        nums: pickNumbers(element, todayElement || element, day),
      };
    }
    if (!todayElement) return null;
    const slot = pickTimeSlot(todayElement, day);
    if (!slot) return null;
    return {
      line: `오늘 ${todayElement} 기운이 도는 ${slot.label}(${slot.key})에 중요한 걸 꺼내 보세요.`,
      word: pickWord(todayElement, day),
      nums: pickNumbers(todayElement, todayElement, day),
    };
  }

  /* 오늘의 자리 한 줄: 손님에게 필요한 오행의 방위(없으면 오늘 기운을 받아 주는 방향). 해석은 가볍게, 단정하지 않는다 */
  function todayPlaceInfo(todayElement, better) {
    const day = todayDayIndex();
    const tip = PLACE_TIPS[Math.abs(day) % PLACE_TIPS.length];
    if (better) {
      const targetElement = better.goodElement || better.needed;
      const good = pickPlace(targetElement, day);
      if (!good) return null;
      let line = '';
      if (better.relation === 'boost') {
        line = `오늘 ${better.todayElement} 기운이 ${better.needed} 기운을 북돋아요. ${good.dir}, ${good.spot} 자리가 좋아요.`;
      } else if (better.relation === 'clash') {
        const avoid = pickPlace(better.todayElement, day);
        const avoidDir = avoid ? `${avoid.dir}${avoid.dir.endsWith('데') ? '는' : '은'}` : '그 방향은';
        line = `오늘 ${better.todayElement} 기운이 세니 ${avoidDir} 쉬어 가요. 자리는 ${good.dir}(${good.spot})이 편해요.`;
      } else {
        line = `오늘은 ${good.dir}, ${good.spot}에 앉아 ${targetElement} 기운을 받아 보세요.`;
      }
      return { line, tip };
    }
    if (!todayElement) return null;
    const next = ELEMENT_NEXT[todayElement];
    const target = pickPlace(next || todayElement, day);
    if (!target) return null;
    return { line: `오늘 ${todayElement} 기운을 받아 주는 곳은 ${target.dir}. ${target.spot}에 앉아 보세요.`, tip };
  }

  /* 오늘 일진과 손님 사주를 견줘 '오늘의 색'을 정한다 (용신 단정 대신 '부족한 오행 보완').
     손님에게 부족한 오행(needed)이 '고정색'이고, 오늘 일진과의 관계에 따라 '오늘의 색'이 날마다 바뀐다.
     - same: 오늘=필요 / boost: 오늘→필요 / reverse: 필요→오늘 / clash: 오늘⇢필요 / overcome: 필요⇢오늘
     피할 색은 고정색(needed)을 극하는 오행으로, 날에 상관없이 고정이다. */
  /* 오늘 일진 관계에 맞춘 코디 한 줄 제안 */
  function coordiLine(better) {
    if (!better || !better.good) return '';
    const name = better.good.name;
    const tag = (better.good.tags && better.good.tags[0]) || '옷';
    if (better.relation === 'same') return `오늘 같은 기운이 겹쳐요. ${name} ${tag} 하나면 충분해요.`;
    if (better.relation === 'boost') return `오늘 ${better.todayElement} 기운이 받쳐 줘요. ${name} ${tag} 하나를 눈에 띄게.`;
    if (better.relation === 'reverse') return `오늘은 ${name} ${tag}처럼 하나로 묶어 입기 좋은 날이에요.`;
    if (better.relation === 'clash') return `오늘은 ${name} ${euroRo(tag)} 한 겹 받쳐 주면 마음이 놓여요.`;
    return `오늘은 ${name} ${euroRo(tag)} 가볍게 기운을 보태 보세요.`;
  }

  /* 오행별 짧은 뜻과 색 견본 (오늘의 색 점 표시에 쓴다) */
  const ELEMENT_META = Object.freeze({
    목: { label: '나무', desc: '뻗어 나가는 성장과 시작', dot: '#43b581' },
    화: { label: '불', desc: '환하게 피어나는 열정과 표현', dot: '#ff6b5e' },
    토: { label: '땅', desc: '묵묵히 쌓이는 중심과 포용', dot: '#e0b25a' },
    금: { label: '쇠', desc: '단단하게 다듬는 결단과 수확', dot: '#e8e4d8' },
    수: { label: '물', desc: '흘러 스며드는 지혜와 흐름', dot: '#5b8def' },
  });

  /* 날짜(자정 기준)를 하루에 1씩 늘어나는 번호로 바꾼다.
     날짜가 바뀌면 숫자·한마디·자리 팁이 매일 돌아가도록 쓰인다 */
  function todayDayIndex() {
    const now = new Date();
    return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  }

  /* 받침 유무에 맞춰 조사를 붙인다 (예: 셔츠로 / 가디건으로) */
  function hasFinalConsonant(word) {
    const text = String(word || '').trim();
    if (!text) return false;
    const code = text.charCodeAt(text.length - 1);
    return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
  }

  function euroRo(word) {
    return `${word}${hasFinalConsonant(word) ? '으로' : '로'}`;
  }

  function eunNeun(word) {
    return `${word}${hasFinalConsonant(word) ? '은' : '는'}`;
  }

  return {
    COLOR_BY_ELEMENT,
    ELEMENT_ORDER,
    ELEMENT_NEXT,
    ELEMENT_OVERCOMES,
    ELEMENT_PREV,
    ELEMENT_OVERCOMER,
    PLACE_BY_ELEMENT,
    PLACE_TIPS,
    TIME_BY_ELEMENT,
    WORD_BY_ELEMENT,
    NUMBER_BY_ELEMENT,
    pickTimeSlot,
    pickPlace,
    pickWord,
    pickNumbers,
    todayTimeInfo,
    todayPlaceInfo,
    coordiLine,
    ELEMENT_META,
    todayDayIndex,
    hasFinalConsonant,
    euroRo,
    eunNeun,
  };
});
