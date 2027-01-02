/* 고전 발췌 참고자료(순수 규칙): 아주 작은 BM25로 질문·사주 태그에 맞는 고전 구절을 두 개 이내로 골라 붙인다.
   사주 계산·고전 자료는 app이 넘긴다.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachClassicsNotes(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const sajuNotes = isNode ? require('./saju-notes.js') : root.AIShrineSajuNotes;
  const api = factory(sajuNotes);
  if (isNode) module.exports = api;
  root.AIShrineClassicsNotes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildClassicsNotes(sajuNotes) {
  'use strict';

  const TOPIC_RULES = sajuNotes.TOPIC_RULES;

  /* 아주 작은 BM25: 고전 발췌를 질문과 견줘 순위를 매긴다 (외부 검색 엔진 없이) */
  function tokenize(text) {
    return String(text || '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
  }

  function bm25Scores(docs, query) {
    const tokenized = docs.map((doc) => tokenize(doc));
    const avgLen = tokenized.reduce((sum, tokens) => sum + tokens.length, 0) / (tokenized.length || 1);
    const docFreq = new Map();
    tokenized.forEach((tokens) => {
      new Set(tokens).forEach((token) => docFreq.set(token, (docFreq.get(token) || 0) + 1));
    });
    const queryTokens = Array.from(new Set(tokenize(query)));
    return tokenized.map((tokens) => {
      const counts = new Map();
      tokens.forEach((token) => counts.set(token, (counts.get(token) || 0) + 1));
      let score = 0;
      queryTokens.forEach((token) => {
        const tf = counts.get(token) || 0;
        if (!tf) return;
        const df = docFreq.get(token) || 0;
        const idf = Math.log(1 + (tokenized.length - df + 0.5) / (df + 0.5));
        score += idf * ((tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * tokens.length) / (avgLen || 1))));
      });
      return score;
    });
  }

  /* host: computeInfo(), getClassics() */
  function createClassicsNotes({ host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);

    /* 사주·질문에 맞는 고전 구절을 두 개 이내로 골라 붙인다 */
    function classicsReferenceNote(question) {
      const info = call('computeInfo');
      const classics = Array.isArray(call('getClassics')) ? call('getClassics') : [];
      if (!classics.length) return '';

      const tags = new Set();
      if (info) {
        tags.add(`일간:${info.dayElement}`);
        const byCount = Object.entries(info.counts).sort((a, b) => b[1] - a[1]);
        byCount.forEach(([element, count], index) => {
          if (!count) tags.add(`빈오행:${element}`);
          else if (index === 0 || count >= 3) tags.add(`오행:${element}`);
        });
      }
      TOPIC_RULES.forEach(([topic, pattern]) => {
        if (pattern.test(question || '')) tags.add(`주제:${topic}`);
      });

      const docs = classics.map(
        (entry) => `${entry.chapter} ${entry.ko} ${entry.original} ${entry.tags.join(' ')}`,
      );
      const bm25 = bm25Scores(docs, question || '');
      const ranked = classics
        .map((entry, index) => {
          /* 질문 주제가 맞는 고전을 오행 성질보다 먼저 보여 준다 */
          const tagScore = entry.tags.reduce((sum, tag) => {
            if (!tags.has(tag)) return sum;
            return sum + (tag.startsWith('주제:') ? 2.5 : 1);
          }, 0);
          return { entry, index, score: tagScore + bm25[index] };
        })
        .filter((item) => item.score > 0.3)
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, 2);
      if (!ranked.length) return '';

      const lines = ranked
        .map(({ entry }) => `- 《${entry.source}·${entry.chapter}》 "${entry.original}" → 요지: ${entry.ko}`)
        .join('\n');
      return `\n\n[고전 발췌]\n${lines}\n위 고전은 해석의 뿌리다. 그대로 외우듯 인용하지 말고 뜻만 선녀보살 말투로 풀어라. 원문에 없는 사실은 지어내지 마라.`;
    }

    return { classicsReferenceNote };
  }

  return { tokenize, bm25Scores, createClassicsNotes };
});
