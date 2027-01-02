/* 작명 글자 규칙(순수): 성씨·본관 한자, 받아쓰기 보정, 성씨·본관 찾기, 성씨 한자 후보, 초성·소리오행, 뜻 단서.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachNamingText(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineNamingText = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildNamingText() {
  'use strict';

  /* 성씨 한자 후보(앞의 것이 가장 흔한 표기). 획수·뜻은 naming/hanja.json에서 읽는다 */
  const SURNAME_HANJA = Object.freeze({
    김: ['金'], 이: ['李'], 박: ['朴'], 최: ['崔'], 정: ['鄭', '丁', '程'], 강: ['姜', '康', '江'],
    조: ['趙', '曺'], 윤: ['尹'], 장: ['張', '章'], 임: ['林', '任'], 한: ['韓'], 오: ['吳'], 서: ['徐'],
    신: ['申', '辛'], 권: ['權'], 황: ['黃'], 안: ['安'], 송: ['宋'], 전: ['全', '田', '錢'], 홍: ['洪'],
    유: ['柳', '劉', '兪'], 고: ['高'], 문: ['文'], 양: ['梁', '楊'], 손: ['孫'], 배: ['裵'], 백: ['白'],
    허: ['許'], 남: ['南'], 심: ['沈'], 노: ['盧', '魯'], 하: ['河'], 곽: ['郭'], 성: ['成'], 차: ['車'],
    주: ['朱', '周'], 우: ['禹'], 구: ['具'], 나: ['羅'], 민: ['閔'], 류: ['柳', '劉'], 진: ['陳', '秦', '晋'],
    지: ['池', '智'], 엄: ['嚴'], 채: ['蔡'], 원: ['元', '袁'], 천: ['千'], 방: ['方', '房'], 공: ['孔', '公'],
    현: ['玄'], 함: ['咸'], 변: ['卞', '邊'], 염: ['廉'], 여: ['呂', '余'], 추: ['秋'], 석: ['石'], 선: ['宣'],
    설: ['薛'], 동: ['董', '東'], 명: ['明'], 마: ['馬'], 길: ['吉'], 연: ['延', '燕'], 위: ['魏'], 표: ['表'],
    도: ['都', '陶'], 소: ['蘇'], 남궁: ['南宮'], 황보: ['皇甫'], 제갈: ['諸葛'], 선우: ['鮮于'], 사공: ['司空'],
    서문: ['西門'], 독고: ['獨孤'],
  });
  const SURNAME_PATTERN = Object.keys(SURNAME_HANJA).sort((a, b) => b.length - a.length).join('|');
  /* 본관 → 성씨 한자. 임씨는 풍천·장흥 등이 任(맡길 임), 나주·평택 등은 林(수풀 임)이라 본관에 따라 사격·수리가 달라진다 */
  const SURNAME_CLAN = Object.freeze({
    풍천: { 임: '任' }, 장흥: { 임: '任' }, 곡성: { 임: '任' }, 과천: { 임: '任' }, 회덕: { 임: '任' },
    진주: { 임: '任', 강: '姜', 정: '鄭' }, 함풍: { 임: '任' },
    나주: { 임: '林' }, 평택: { 임: '林' }, 울진: { 임: '林' }, 예천: { 임: '林', 권: '權' },
    조양: { 임: '林' }, 옥야: { 임: '林' },
    전주: { 이: '李', 최: '崔', 류: '柳' }, 경주: { 김: '金', 이: '李', 최: '崔', 정: '鄭', 손: '孫', 박: '朴' },
    김해: { 김: '金' }, 안동: { 김: '金', 권: '權' }, 광산: { 김: '金' }, 의성: { 김: '金' },
    밀양: { 박: '朴', 손: '孫' }, 반남: { 박: '朴' }, 고령: { 박: '朴' },
    파평: { 윤: '尹' }, 해주: { 최: '崔' }, 연일: { 정: '鄭' }, 동래: { 정: '鄭' }, 하동: { 정: '鄭' },
    풍산: { 홍: '洪' }, 남양: { 홍: '洪' }, 달성: { 서: '徐' }, 이천: { 서: '徐' },
    한양: { 조: '趙' }, 풍양: { 조: '趙' }, 창녕: { 조: '曺' }, 남평: { 문: '文' },
    여흥: { 민: '閔' }, 제주: { 고: '高' }, 진성: { 이: '李' }, 성주: { 이: '李' },
    한산: { 이: '李' }, 덕수: { 이: '李' }, 연안: { 이: '李' },
  });

  function detectClanInText(raw) {
    const text = String(raw || '');
    for (const [clan, map] of Object.entries(SURNAME_CLAN)) {
      const idx = text.indexOf(clan);
      if (idx < 0) continue;
      const names = Object.keys(map).sort((a, b) => b.length - a.length).join('|');
      const tail = text.slice(idx + clan.length, idx + clan.length + 8);
      const hit = tail.match(new RegExp(`^\\s*(${names})\\s*(?:씨|시)?`));
      if (hit && map[hit[1]]) return { clan, surname: hit[1], hanja: map[hit[1]] };
    }
    return null;
  }

  const HANGUL_INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

  /* 받아쓰기 오류 보정. '장명진 해주세요'는 '작명 해주세요'로 잘못 적히기 쉬워 요청 문맥에서만 고친다 */
  function normalizeJakmyeongSpeech(raw) {
    let text = String(raw || '');
    text = text
      .replace(/계명/g, '개명')
      .replace(/(?:개념|계념)\s*좀/g, '개명 좀')
      .replace(/개명정하고/g, '개명 좀 하고')
      .replace(/펑션/g, '성은')
      .replace(/넘게\s*한지/g, '넘게 산 지')
      .replace(/(\d+\s*년)\s*한지/g, '$1 산 지');
    /* 성씨 '임씨'를 받아쓰기가 '임시'로 적는 일이 잦다. 성씨 뒤 '시'만 '씨'로 고친다 */
    const clanPattern = Object.keys(SURNAME_CLAN).sort((a, b) => b.length - a.length).join('|');
    text = text
      .replace(new RegExp(`(${SURNAME_PATTERN})\\s*시\\s*역`, 'g'), '$1씨요')
      .replace(new RegExp(`(${clanPattern})\\s*(${SURNAME_PATTERN})\\s*시(?=[\\s,.!?]|$)`, 'g'), '$1 $2씨')
      .replace(new RegExp(`(^|[\\s,.!?])(${SURNAME_PATTERN})\\s*시(?=\\s*(?:요|예요|이에요|에요|입니다|이라고|라고|라구))`, 'g'), '$1$2씨')
      .replace(new RegExp(`(^|[\\s,.!?])(${SURNAME_PATTERN})\\s*시(?=[\\s,.!?]|$)`, 'g'), '$1$2씨');
    text = text.replace(/장명진\s*(?=(?:좀\s*)?(?:해\s*주|해\s*줘|해\s*봐|해보|하자|해(?:\s|$)|해\s*보세요))/g, '작명 ');
    return text;
  }

  function detectSurnameInText(raw) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    const direct = text.match(new RegExp(`^(?:저는\\s*|제\\s*성은\\s*)?(${SURNAME_PATTERN})(?:\\s*씨)?(?:요|입니다|이에요|예요|이오|라고|라구)?[.!?]?$`));
    if (direct && SURNAME_HANJA[direct[1]]) return direct[1];
    const patterns = [
      new RegExp(`(?:성씨|성이|성은|성을|성\\s*좀|성)\\s*(?:은|는|이|가)?\\s*(${SURNAME_PATTERN})(?=\\s|씨|이|가|요|입니다|예요|이에요|라고|라구|[,.!?]|$)`, 'g'),
      new RegExp(`(?:^|[\\s,.!?])(${SURNAME_PATTERN})\\s*씨(?:요|입니다|예요|이에요|인가요|인가|야|지|가)?(?=\\s|[,.!?]|$)`, 'g'),
      new RegExp(`(?:^|[\\s,.!?])(${SURNAME_PATTERN})\\s*(?:이라고|라구|라고)(?=\\s|[,.!?]|$)`, 'g'),
    ];
    for (const re of patterns) {
      let match;
      while ((match = re.exec(text))) {
        if (SURNAME_HANJA[match[1]]) return match[1];
      }
    }
    return '';
  }

  function surnameOptions(surname, hanjaMap, preferredHanja = '') {
    const list = (SURNAME_HANJA[surname] || []).slice();
    if (preferredHanja && list.includes(preferredHanja)) {
      list.splice(list.indexOf(preferredHanja), 1);
      list.unshift(preferredHanja);
    }
    return list.map((str) => {
      const chars = Array.from(str).map((ch) => {
        const entry = hanjaMap[ch];
        return entry && entry.w ? { ch, m: entry.m || [], w: entry.w, j: entry.j || '' } : null;
      }).filter(Boolean);
      if (chars.length !== Array.from(str).length) return null;
      return {
        hanja: str,
        chars,
        strokes: chars.reduce((sum, c) => sum + c.w, 0),
        meaning: chars.flatMap((c) => c.m).join(' '),
        element: chars.map((c) => c.j || '미정').join('·'),
      };
    }).filter(Boolean);
  }

  function initialConsonantOf(syllable) {
    const code = syllable.charCodeAt(0) - 0xac00;
    if (!(code >= 0 && code <= 11171)) return '';
    return HANGUL_INITIALS[Math.floor(code / 588)] || '';
  }

  function soundElementOf(syllable, sound) {
    const byConsonant = sound && sound.choseong && sound.choseong.byConsonant;
    if (!byConsonant) return '';
    return byConsonant[initialConsonantOf(syllable)] || '';
  }

  const MEANING_HINTS = Object.freeze([
    [/밝|빛|환한|빛나는|환하게/, /밝|빛|환|휘|명|광|상서|예쁠/],
    [/지혜|슬기|똑똑|총명|현명/, /지혜|슬기|총명|어질|알|깨달|생각|뜻/],
    [/어진|착한|선한|덕|인자/, /어질|착할|선할|덕|인자|베풀/],
    [/강한|굳센|용기|씩씩|힘/, /굳셀|강할|힘쓸|용기|씩씩|이룰|빼어날/],
    [/편안|평안|평화|안정/, /편안|평안|편할|뜰|정할/],
    [/재물|돈|복(?=[이가을은도만받줄])|부자|풍요|넉넉/, /복|재물|재주|넉넉|풍성|풍채|富|裕|源/],
    [/성공|출세|명예|높은|높게/, /이룰|성공|출세|높을|빼어날|뛰어날|클|상서|영화/],
    [/건강|장수|오래|튼튼/, /건강|튼튼|굳셀|오래|장수|길|영/],
    [/아름|예쁜|곱|우아/, /아름|고울|예쁠|우아|곱|상서|빛/],
    [/맑|깨끗|청순|순수/, /맑|깨끗|청|순|정|상서/],
    [/바른|정직|곧은|정도/, /바를|곧을|정직|정할|상서/],
    [/꿈|희망|소망|바람/, /꿈|바랄|희망|소망|원할|생각/],
    [/사랑/, /사랑|아낄/],
    [/지킴|보호|도움|돕는/, /도울|지킬|보호|지킬|수풀/],
    [/넓은|큰|대범|웅장/, /클|넓을|큰|웅장|뜰|높을/],
    [/자유|여유/, /노닐|자유|한가|여유|펼/],
    [/자연|하늘(?:처럼|같| 기운|빛)|물(?:처럼|같| 기운|결)|산(?:처럼|같| 기운|의|을|이|은|도)|별(?:처럼|같|빛|의|을|이|은)/, /하늘|물|산|별|뜰|여름|가을/],
    [/빼어난|뛰어난|재능|재주/, /빼어날|뛰어날|재주|재능|준걸|슬기/],
  ]);

  const PURE_NAME_RE = /(순우리말|순한글|한글\s*이름|한글로\s*(?:만|지|해))/;

  return {
    SURNAME_HANJA,
    SURNAME_CLAN,
    detectClanInText,
    normalizeJakmyeongSpeech,
    detectSurnameInText,
    surnameOptions,
    initialConsonantOf,
    soundElementOf,
    MEANING_HINTS,
    PURE_NAME_RE,
  };
});
