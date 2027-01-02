/* 오늘의 색 결정(순수 규칙): 오늘 일진과 손님 사주를 견줘 관계(같음·북돋움·역방향·누름·눌림)를 정하고
   입기 좋은 색·피할 색·프롬프트용 문장을 만든다. 만세력 계산·사주는 app이 넘긴다.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachTodayColor(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const todayLuck = isNode ? require('./today-luck.js') : root.AIShrineTodayLuck;
  const api = factory(todayLuck);
  if (isNode) module.exports = api;
  root.AIShrineTodayColor = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildTodayColor(todayLuck) {
  'use strict';

  const {
    COLOR_BY_ELEMENT, ELEMENT_ORDER, ELEMENT_NEXT, ELEMENT_OVERCOMES, ELEMENT_PREV, ELEMENT_OVERCOMER,
    todayPlaceInfo, todayTimeInfo,
  } = todayLuck;

  /* host: getSajuLib(), getTodayInput(), computeInfo() */
  function createTodayColor({ host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);

    /* 오늘 일진과 손님 사주를 견줘 '오늘의 색'을 정한다 (용신 단정 대신 '부족한 오행 보완').
       손님에게 부족한 오행(needed)이 '고정색'이고, 오늘 일진과의 관계에 따라 '오늘의 색'이 날마다 바뀐다.
       - same: 오늘=필요 / boost: 오늘→필요 / reverse: 필요→오늘 / clash: 오늘⇢필요 / overcome: 필요⇢오늘
       피할 색은 고정색(needed)을 극하는 오행으로, 날에 상관없이 고정이다. */
    function todayColorInfo(info) {
      const sajuLib = call('getSajuLib');
      if (!info || !sajuLib) return null;

      const needed = Object.entries(info.counts).sort(
        (a, b) => a[1] - b[1] || ELEMENT_ORDER.indexOf(a[0]) - ELEMENT_ORDER.indexOf(b[0]),
      )[0][0];

      let todayElement = '';
      try {
        const today = sajuLib.calculateFourPillars(call('getTodayInput'));
        todayElement = today.dayElement.stem;
      } catch (error) {
        return null;
      }

      let relation = 'same';
      let goodElement = needed;
      if (todayElement === needed) {
        relation = 'same';
        goodElement = needed;
      } else if (ELEMENT_NEXT[todayElement] === needed) {
        relation = 'boost';
        goodElement = needed;
      } else if (ELEMENT_NEXT[needed] === todayElement) {
        relation = 'reverse';
        goodElement = todayElement;
      } else if (ELEMENT_OVERCOMES[todayElement] === needed) {
        relation = 'clash';
        goodElement = ELEMENT_PREV[needed];
      } else {
        relation = 'overcome';
        goodElement = todayElement;
      }
      const good = COLOR_BY_ELEMENT[goodElement];
      const avoidElement = ELEMENT_OVERCOMER[needed];
      const bad = COLOR_BY_ELEMENT[avoidElement] || null;
      return { needed, todayElement, goodElement, good, bad, avoidElement: bad ? avoidElement : '', relation };
    }

    function colorNote() {
      const info = call('computeInfo');
      const better = todayColorInfo(info);
      const sajuLib = call('getSajuLib');
      let todayElement = better ? better.todayElement : '';
      if (!todayElement && sajuLib) {
        try {
          todayElement = sajuLib.calculateFourPillars(call('getTodayInput')).dayElement.stem || '';
        } catch (error) {
          todayElement = '';
        }
      }
      const place = todayElement ? todayPlaceInfo(todayElement, better) : null;
      const extra = todayElement ? todayTimeInfo(todayElement, better) : null;
      const extraLines = extra
        ? `\n[오늘의 시간] ${extra.line}\n[오늘의 숫자] ${(extra.nums || []).join(', ')}\n[오늘의 한마디] ${extra.word}`
        : '';
      if (!better) {
        if (!place && !extra) return '';
        let text = '';
        if (place) text += `\n[오늘의 자리] ${place.line}`;
        text += extraLines;
        return `\n\n${text.replace(/^\n/, '')}\n자리·방향·시간·숫자·한마디는 그 주제가 나올 때만 한 줄로 가볍게 쓴다. 매 답변에 붙이지 않는다.`;
      }

      const fixedColor = COLOR_BY_ELEMENT[better.needed];
      let line = `[오늘의 색] 손님에게 필요한 오행은 ${better.needed}(부족). 고정색: ${fixedColor ? fixedColor.name : ''}(${fixedColor ? fixedColor.examples : ''}).`;
      if (better.bad) line += ` 피할 색(고정): ${better.bad.name}(${better.bad.examples}).`;
      line += ` 오늘의 색: ${better.good.name}(${better.good.examples}).`;
      if (better.relation === 'same') {
        line += ` 오늘 일진도 ${better.todayElement} 기운이라 같은 기운이 겹친다.`;
      } else if (better.relation === 'boost') {
        line += ` 오늘 일진(${better.todayElement})이 그 기운을 북돋우니 특히 좋다.`;
      } else if (better.relation === 'reverse') {
        line += ` 오늘 일진(${better.todayElement})은 손님이 필요한 기운이 키워 주는 기운이라 오늘은 ${better.good.name}이 좋다.`;
      } else if (better.relation === 'clash') {
        line += ` 오늘 일진(${better.todayElement})이 그 기운을 누르니, ${better.good.name}으로 받친다.`;
      } else {
        line += ` 오늘 일진(${better.todayElement})이 필요한 기운에 눌리는 날이라 ${better.good.name}으로 오늘 기운을 도와준다.`;
      }
      if (place) line += `\n[오늘의 자리] ${place.line}`;
      line += extraLines;
      return `\n\n${line}\n색은 옷차림·행운·하루를 여는 말에서만 한 줄로 가볍게 쓴다. 자리·시간·숫자·한마디는 그 주제가 나올 때만 한 줄로. 매 답변에 붙이지 않는다.`;
    }

    return { todayColorInfo, colorNote };
  }

  return { createTodayColor };
});
