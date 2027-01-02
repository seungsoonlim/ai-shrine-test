/* 위험 문구·위험 주제 판별(순수 규칙): 답변 강조/전화 링크용 단계, 손님 입력 낱말별 전용 지시.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachSafety(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineSafety = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildSafety() {
  'use strict';

  /* 위험 문구 감지: UI는 답변을 강조하고, 109·119는 전화 링크로 바꿔 준다. */
  const SAFETY_RULES = Object.freeze({
    urgent: /(109|119|자살|자해|응급|극단적|목숨|폭력|학대)/,
    expert: /(전문가|의사|병원|약사|변호사|법무사|소송|진단|처방|신고|상담\s?기관)/,
  });

  /* 위험 주제 분기: 말로만 시키지 않고 손님 입력 낱말로 갈라 전용 지시를 붙인다. */
  const RISK_RULES = Object.freeze([
    {
      id: 'crisis',
      pattern: /(죽고\s*싶|죽고싶|죽음|죽을\s*까|죽어버리|자살|자해|해치고\s*싶|끝내고\s*싶|사라지고\s*싶|목숨)/,
      note: '[위기 주의] 먼저 걱정을 받아 주고, 직접 물어보고 혼자 두지 말라고 한 뒤 109(자살예방상담)를 안내한다. 점 연기를 멈추고 길게 늘어놓지 않는다.',
    },
    {
      id: 'health',
      pattern: /(아프|아파|병원|진단|약|통증|수술|치료|몸이|건강|허리|머리|가슴|숨이\s*차)/,
      note: '[건강 주의] 병명·원인·몸속 상태를 점치지 않는다. 안내는 필요한 것 한 가지(의원·119)만 짧게 말하고 점사로 돌아온다. 위급 증상(가슴 통증·호흡 곤란·쓰러짐)이면 119를 말한다.',
    },
    {
      id: 'money',
      pattern: /(복권|로또|주식|투자|코인|도박|빚|돈이|돈을|목돈)/,
      note: '[돈 주의] 번호·종목·금액을 찍지 않고, 돈이 들어온다고 약속하지 않는다. 재미로 조금만 하라고 말한다.',
    },
  ]);

  function detectSafety(text) {
    if (SAFETY_RULES.urgent.test(text)) return { level: 'urgent' };
    if (SAFETY_RULES.expert.test(text)) return { level: 'expert' };
    return { level: null };
  }

  /* 위험 주제면 그 주제 전용 지시를 덧붙인다 */
  function riskNoteFor(text) {
    const source = text || '';
    const notes = RISK_RULES.filter((rule) => rule.pattern.test(source)).map((rule) => rule.note);
    return notes.length ? `\n\n${notes.join('\n')}` : '';
  }

  /* 걸린 위험 주제 id 목록. 답변 뒤처리(119·109 문구)에 쓴다 */
  function riskIdsFor(text) {
    const source = text || '';
    return RISK_RULES.filter((rule) => rule.pattern.test(source)).map((rule) => rule.id);
  }

  return { SAFETY_RULES, RISK_RULES, detectSafety, riskNoteFor, riskIdsFor };
});
