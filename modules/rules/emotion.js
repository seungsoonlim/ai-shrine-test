/* 표정 감정 추정(순수 규칙): 답변 낱말 점수로 감정 태그를 고르고, 잦은 왕복을 막기 위해 일정 시간 유지한다.
   표정 바꾸기·몸짓은 app이 넘긴다.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachEmotion(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineEmotion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildEmotion() {
  'use strict';

  /* 감정 태그: LLM 답변의 낱말을 단서로 추정한다. 나중에 LLM이 직접 태그를 주면 이 표만 바꾸면 된다. */
  const EMOTIONS = Object.freeze({
    calm: { label: '기본' },
    laugh: { label: '웃음' },
    worry: { label: '근심' },
    surprise: { label: '놀람' },
    stern: { label: '엄중' },
    playful: { label: '농담' },
  });

  const EMOTION_RULES = Object.freeze([
    { id: 'stern', pattern: /(안 돼|아니야|그건 아니|말려|끊어|멈춰|함부로|분명히|조심해야|위험해)/g, weight: 2 },
    { id: 'worry', pattern: /(걱정|힘들|어렵|막막|울고|울었|울어|울지|울음|운다|우는|슬프|아프|불안|두렵|무섭|지치|외롭|괴로|답답|애쓰)/g, weight: 1.5 },
    /* "어허·아이고"는 이제 점집 추임새로 흔하게 나오므로 놀람 표정의 단서에서 뺀다 */
    { id: 'surprise', pattern: /(어머|세상에|놀라|뜻밖|그럴 수가|이럴 수가|말도 안 되)/g, weight: 1.4 },
    { id: 'playful', pattern: /(농담|장난|까불|히히|호호|키득|웃기|멋지|신기하)/g, weight: 1.3 },
    { id: 'laugh', pattern: /(허허|호호|하하|웃|기쁘|반갑|좋겠|축하|재밌|괜찮|기대|잘 풀)/g, weight: 1.5 },
  ]);

  /* 표정은 점수로 고르되, 잦은 왕복을 막기 위해 일정 시간은 유지한다 */
  const EMOTION_HOLD_MS = 12000;
  const EMOTION_MIN_SCORE = 2;

  function deriveEmotion(text, safety) {
    const level = safety && safety.level;
    if (level === 'urgent') return { id: 'stern', score: 10 };
    if (level === 'expert') return { id: 'worry', score: 10 };

    let best = { id: 'calm', score: 0 };
    EMOTION_RULES.forEach((rule) => {
      const matches = text.match(rule.pattern);
      const score = matches ? matches.length * rule.weight : 0;
      if (score > best.score) best = { id: rule.id, score };
    });
    return best;
  }

  const EMOTION_GESTURES = Object.freeze({
    laugh: 'chuckle',
    playful: 'tilt-right',
    surprise: 'lean-back',
    worry: 'tilt-left',
    stern: 'nod',
  });

  /* host: now(), setEmotion(id), playGesture(kind) */
  function createEmotionController({ host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    const emotionHold = { id: 'calm', score: 0, since: 0 };

    /* 새 표정이 확실히 더 강하거나, 지금 표정을 오래 유지했을 때만 바꾼다 */
    function apply(next, force = false) {
      const now = call('now');
      if (!emotionHold.since) emotionHold.since = now;
      /* 약한 단서 하나로 표정이 바뀌지 않게, 최소 점수에 못 미치면 무표정으로 둔다 */
      const target = next.id !== 'calm' && next.score < EMOTION_MIN_SCORE ? { id: 'calm', score: 0 } : next;
      if (target.id === emotionHold.id) {
        emotionHold.score = Math.max(emotionHold.score, target.score);
        return;
      }
      const held = now - emotionHold.since;
      const clearlyStronger = target.score > Math.max(emotionHold.score * 2, emotionHold.score + 2);
      if (!force && held < EMOTION_HOLD_MS && !clearlyStronger) return;
      emotionHold.id = target.id;
      emotionHold.score = target.score;
      emotionHold.since = now;
      call('setEmotion', target.id);
      /* 표정이 바뀔 때 몸짓도 한 번 따라 바꾼다 */
      if (EMOTION_GESTURES[target.id]) call('playGesture', EMOTION_GESTURES[target.id]);
    }

    return { apply, getState: () => Object.assign({}, emotionHold), reset: () => { emotionHold.id = 'calm'; emotionHold.score = 0; emotionHold.since = 0; } };
  }

  return { EMOTIONS, EMOTION_RULES, EMOTION_HOLD_MS, EMOTION_MIN_SCORE, EMOTION_GESTURES, deriveEmotion, createEmotionController };
});
