/* 음성 합성·인식을 위한 글 다듬기(순수 함수): 읽기 좋게 바꾸기, 문장 나누기, 문장 사이 쉼, STT 받아쓰기 보정.
   화면·음성 장치·저장을 직접 쓰지 않는다. 한자 읽기 표(map)와 길이 설정은 인자로 받는다.
   규칙: MODULARITY.md — modules/speech/, 400줄 이하 */
(function attachSpeechText(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineSpeechText = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildSpeechText() {
  'use strict';

  /* STT 오인식 보정. 실제 녹음에서 확인된 오류만 규칙으로 넣는다 */
  const STT_FIXES = [
    /* "취업운이 궁금해요" → "취업은이 궁금해요" */
    [/(취업|재물|연애|금전|건강)은이(?=\s|$|[.!?])/, '$1운이'],
    /* "취업운 좀 봐주세요" → "취업은 좀 봐주세요" */
    [/(취업|재물|연애|금전|건강)은(?=\s+(?:궁금|좀|봐|볼까|좋|나쁘|어때))/, '$1운'],
    /* 브라우저 STT가 "취업운"을 알아듣지 못하고 만든 단어 */
    [/최여분/g, '취업운'],
    /* 문장 첫머리의 "쟤"는 "제"의 오인식 */
    [/^쟤(?=\s)/, '제'],
    /* "그녀가 바람폈어요"를 "나 그녀가 잘못했어요"로 잘못 들었다(실제 통화 녹음) */
    [/(?:나\s+)?그녀가\s+잘못했어요/g, '그녀가 바람폈어요'],
  ];

  function fixSttText(text) {
    let fixed = text;
    for (const [pattern, replacement] of STT_FIXES) {
      fixed = fixed.replace(pattern, replacement);
    }
    return fixed;
  }

  /* TTS가 한자를 중국어 독음으로 읽지 않도록, 화면 자막과 별개로 읽을 문장에서 한자를 한글 독음으로 바꾼다.
     이름 뒤 (林俊序)는 읽지 않고, 俊(준걸 준)은 안의 뜻 '준걸 준'만 읽는다 */
  function hanjaReadingForSpeech(block, hanjaMap) {
    if (!hanjaMap) return '';
    return Array.from(block).map((ch) => {
      const entry = hanjaMap[ch];
      return entry && Array.isArray(entry.r) && entry.r.length ? entry.r[0] : '';
    }).join('');
  }

  /* 읽기 전에 글을 소리 내기 좋은 모양으로 다듬는다 */
  function speakableText(text, hanjaMap) {
    return String(text || '')
      .replace(/(?<!\d)119(?!\d)/g, '일일구') // 응급 번호는 숫자가 아니라 이름으로 읽는다
      .replace(/(?<!\d)109(?!\d)/g, '일공구')
      .replace(/\([\u4e00-\u9fff\u3400-\u4dbf]+\)/g, '') // 이름 뒤 한자 묶음은 읽지 않는다
      .replace(/[\u4e00-\u9fff\u3400-\u4dbf]+\(([^)]+)\)/g, '$1') // 俊(준걸 준) → 준걸 준
      .replace(/```[\s\S]*?```/g, ' ') // 코드 묶음은 읽지 않는다
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // 링크는 글자만 읽는다
      .replace(/(^|\n)\s*[-*•·]\s+/g, '$1 ') // 목록 기호
      .replace(/[*_`~#>|]+/g, ' ') // 마크다운 기호
      .replace(/[()[\]{}<>〈〉「」『』《》（）［］｛｝【】]/g, ' ') // 괄호는 기호만 지우고 안의 말은 남긴다
      .replace(/[\u{1F000}-\u{1FAFF}\u{1F1E6}-\u{1F1FF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, ' ') // 이모지·그림문자
      .replace(/…+/g, '…')
      .replace(/[\u4e00-\u9fff\u3400-\u4dbf]+/g, (block) => hanjaReadingForSpeech(block, hanjaMap)) // 남은 한자는 한글 독음으로
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* 한 번에 읽기엔 긴 문장을 한 호흡씩 쉬어 갈 수 있게 문장 단위로 나눈다 */
  function splitSentences(text, longChars = 72) {
    if (!text) return [];
    const rough = text.match(/[^.!?。！？…]+[.!?。！？…]*["'”’)\]]*/g) || [text];

    /* "어머." 처럼 너무 짧은 토막은 앞 문장에 붙인다 */
    const merged = [];
    rough.forEach((raw) => {
      const piece = raw.trim();
      if (!piece) return;
      if (merged.length && piece.length < 6) merged[merged.length - 1] = `${merged[merged.length - 1]} ${piece}`;
      else merged.push(piece);
    });

    const parts = [];
    merged.forEach((sentence) => {
      if (sentence.length <= longChars) {
        parts.push(sentence);
        return;
      }
      /* 긴 문장은 쉼표·꼬리표 근처에서 한 호흡씩 나눈다 */
      const chunks = sentence.match(/[^,，、;；]+[,，、;；]?/g) || [sentence];
      let buffer = '';
      chunks.forEach((chunk) => {
        if (buffer && buffer.length + chunk.length > longChars) {
          parts.push(buffer.trim());
          buffer = chunk;
        } else {
          buffer += chunk;
        }
      });
      if (buffer.trim()) parts.push(buffer.trim());
    });

    return parts.filter(Boolean);
  }

  /* 문장 끝 표시에 따라 쉼의 길이를 살짝 다르게 준다 */
  function pauseAfter(part, baseMs = 300) {
    if (/[?？]\s*$/.test(part)) return baseMs + 140; // 되묻는 말 뒤엔 조금 더
    if (/…\s*$/.test(part)) return baseMs + 140;
    if (/[!！]\s*$/.test(part)) return baseMs + 60;
    return baseMs;
  }

  return {
    STT_FIXES,
    fixSttText,
    hanjaReadingForSpeech,
    speakableText,
    splitSentences,
    pauseAfter,
  };
});
