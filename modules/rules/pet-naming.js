/* 반려동물 작명의 순수 규칙(성격·느낌·사연 해석, 이름 길이·질문 판별, 이름 매칭).
   화면·음성·저장·네트워크를 모른다. 대화 상태(직전 추천, petMaxNameLength 등)는 인자로 받는다.
   규칙: MODULARITY.md — 400줄 이하, DOM/window/localStorage 금지, 한 파일 = 한 책임 */
(function attachPetNaming(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const petColor = isNode ? require('./pet-color.js') : root.AIShrinePetColor;
  const api = factory(petColor);
  if (isNode) module.exports = api;
  root.AIShrinePetNaming = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildPetNaming(petColor) {
  'use strict';

  const PET_LOOK_TAGS = petColor.PET_LOOK_TAGS;
  const petTagsFromText = petColor.petTagsFromText;

  /* 느낌 단계에서 알아듣지 못했을 때(예: "Time all this"처럼 엉뚱하게 받아쓴 말) 다시 묻는다 */
  const PET_UNHEARD_REPLY = '잘 못 들었어요. 다시 말하거나 버튼을 눌러 주세요.';

  const PET_SKIP_RE = /^(잘\s*모르겠|모르겠|아무거나|알아서|건너뛰|없어요|없어|패스|스킵|상관없)/;

  /* 반려동물을 가리키는 말(사람 낱말과 구분해 pet 모드에서 자동으로 넘어가지 않게) */
  const PET_SUBJECT_RE = /(고양이|고양|냥이|냥냥|반려동물|반려견|반려묘|애완|강아지|강쥐|댕댕|멍멍|토끼|햄스터|앵무|물고기|거북이|고슴도치)/;

  function hasBatchim(word) {
    const text = String(word || '').trim();
    const ch = text.slice(-1);
    const code = ch.charCodeAt(0) - 0xac00;
    return code >= 0 && code <= 11171 && (code % 28) !== 0;
  }

  /* 추천 뒤 "다른 이름/별로/흔해/반복" 같은 반응이면 같은 후보를 다시 읽지 않고 다음 묶음으로 넘긴다 */
  const NEXT_NAME_RE = /(다른|다르|또|더|새로운|새\s|추가|다시|여러|많이|별로|흔하|식상|싫|말고|빼고|새로|반복|같은\s*(?:이름|말|거)|그\s*이름|이\s*이름|아니|말도\s*안)/;

  /* 추천에 반대하는 말(예: "겨울이는 안 어울리지 않냐"). 먼저 받아주고 다시 고른다.
     "어울리나요?" 같은 질문은 항의가 아니므로 여기 넣지 않는다 */
  const PET_OBJECTION_RE = /(안\s*(?:어울|맞|예쁘|좋|나아)|어울리지\s*않|맞지\s*않|말도\s*안|별로|싫|흔하|식상|뻔하|재미없|이상하|촌스럽|마음에\s*안|아니(?:야|에요|에여|지|라|라고|라구)|아닌\s*(?:데|것|거|가))/;

  /* 추천 뒤 "방금 말했는데 또 반복"처럼 못 들은 것을 항의하는 말. 사과하고 다시 추천한다 */
  const PET_COMPLAINT_RE = /(방금|아까|또\s*(?:물어|묻|반복|같은)|반복|같은\s*(?:말|질문|이야기)|왜\s*(?:또|자꾸)|안\s*들|못\s*들|제대로\s*(?:안|못))/;

  /* "이게 어울려?", "오래오래 살겠다는 뜻하고 어울리나요?" 같은 어울림 질문. 항의와 구분해 먼저 답한다 */
  const PET_SUITABILITY_RE = /(어울(?:리|려|린)|맞을까|맞나요|맞는지|맞아요|괜찮|어때|좋을까|같아요|같은가|같을까)/;

  const PET_NEGATIVE_RE = /(안\s*(?:어울|맞|예쁘|좋|나아)|어울리지\s*않|맞지\s*않|말도\s*안|별로|싫|이상하|아닌\s*(?:데|것|거|가)|아니(?:야|에요|에여|지|라|라고|라구))/;

  /* 추천을 바라는 말인지(질문 형식이어도 "이름 지어 줄래요?"는 추천 요청으로 본다) */
  const PET_RECOMMEND_RE = /(?:이름\s*(?:추천|지어|지워|골라|뽑아|보여|주|줘|해|좀|알려)|(?:다른|새|더|다음)\s*이름|(?:어떤|무슨|뭐가|좋은|예쁜|귀여운)\s*이름|추천해|지어\s*줄|지어\s*줘|지어\s*주|골라\s*줄|골라\s*줘|뽑아\s*줘|보여\s*줘|후보\s*(?:보여|주|줘)?|아무거나|알아서\s*지어)/;

  /* 추천 3개가 같은 이유를 반복하지 않도록 이름마다 '겉모습 → 성격 → 분위기 → 뜻' 순서를 돌려 쓴다 */
  const PET_REASON_FOCUS = ['look', 'personality', 'vibe', 'mood'];

  function detectPetKind(text) {
    const t = String(text || '');
    if (/(고양이|고양|냥이|냥냥|반려묘|야옹|치즈냥|삼색이|길냥)/.test(t)) return 'cat';
    if (/(강아지|강쥐|댕댕|멍멍|반려견|퍼피|시츄|포메|푸들|말티즈|치와와|코기|리트리버|진돗개|비숑|스피츠|테리어|믹스견)/.test(t)) return 'dog';
    return '';
  }

  function parsePetPersonality(text) {
    const t = String(text || '');
    if (/(장난|개구|엉뚱)/.test(t)) return '장난기 많은';
    if (/(도도|새침|독고|도도한)/.test(t)) return '도도한';
    if (/(겁|소심|무서|낯\s*가림|낯을\s*가림|조심성|불안)/.test(t)) return '겁이 많은';
    if (/(조용|차분|얌전|순한|순둥|순동|온순)/.test(t)) return '조용하고 순한';
    if (/(활발|신나|에너지|씩씩|뛰어|활동)/.test(t)) return '활발한';
    if (/(애교|귀엽|사랑)/.test(t)) return '애교 많은';
    return '';
  }

  /* 알아본 성격만 "OOO 아이군요"에 넣는다. 손님이 한 말을 그대로 끼워 넣지 않는다 */
  function petPersonalityPhrase(p) {
    const text = String(p || '').trim();
    const known = ['장난기 많은', '도도한', '조용하고 순한', '활발한', '애교 많은', '겁이 많은'];
    return known.includes(text) ? text : '';
  }

  /* "겁이 많은" 아이에게 어울리는 부드럽고 편안한 기색인지(이름 뜻·태그) */
  function petSoftMood(item) {
    if (!item) return false;
    if (/(조용|차분|순한|순둥|포근|부드|편안|동글|복슬|따뜻|온순|소곤)/.test(item.mood || '')) return true;
    const tags = item.tags || [];
    const styles = item.styles || [];
    return ['조용한', '복슬', '동글'].some((tag) => tags.includes(tag) || styles.includes(tag));
  }

  /* 느낌 단계는 버튼 항목이나 비슷한 말일 때만 받아들인다. 모르는 말(잘못 받아쓴 말)은 '' */
  function parsePetVibe(text) {
    const t = String(text || '');
    if (/(고급|우아|세련|품위|클래식|멋진|멋스)/.test(t)) return '고급스러운';
    if (/(웃긴|웃겨|재밌|재미|엉뚱|유머|코믹|재치|익살|장난스)/.test(t)) return '웃긴';
    if (/(자연|순수|맑|숲|바람|소박|수수|편안|담백)/.test(t)) return '자연스러운';
    if (/(외국|영어|서양|레오|루나|영문|해외)/.test(t)) return '외국 이름';
    if (/(귀엽|깜찍|큐트|사랑|예쁜|예뻐|이쁜|발랄)/.test(t)) return '귀여운';
    return '';
  }

  function petVibeRetryReply() {
    return `${PET_UNHEARD_REPLY} 귀엽고 깜찍한 느낌, 고급스러운 느낌, 웃긴 느낌, 자연스러운 느낌, 외국 이름 느낌 중에서 골라 주세요.`;
  }

  function petStyleOfVibe(vibe) {
    if (vibe === '귀여운') return '귀여움';
    if (vibe === '고급스러운') return '고급';
    if (vibe === '웃긴') return '웃김';
    if (vibe === '자연스러운') return '자연';
    if (vibe === '외국 이름') return '외국';
    return '';
  }

  function petMatchTags(personality, vibe) {
    const tags = [];
    if (personality) {
      if (/활발/.test(personality)) tags.push('활발한', '날렵', '밝은');
      if (/장난/.test(personality)) tags.push('활발한', '귀여운', '날렵');
      if (/조용|순한/.test(personality)) tags.push('조용한', '복슬', '하얀');
      if (/도도/.test(personality)) tags.push('고급', '조용한');
      if (/애교/.test(personality)) tags.push('귀여운', '밝은');
      /* 겁이 많은 아이에게는 편안하고 부드러운 기색(조용한·복슬·동글)을 고른다 */
      if (/겁|소심/.test(personality)) tags.push('조용한', '복슬', '동글');
    }
    if (vibe) {
      const style = petStyleOfVibe(vibe);
      if (style) tags.push(style);
    }
    return tags;
  }

  /* 사연 문장은 이름 재료로 자르지 않고, 분위기(스타일·태그)를 고르는 참고로만 쓴다 */
  function petStoryHint(story) {
    const s = String(story || '');
    const styles = [];
    const tags = [];
    if (!s || s === '없어요') return { styles, tags };
    if (/바람|자유|자연|숲|하늘|구름|산|들꽃/.test(s)) { styles.push('자연'); tags.push('밝은', '날렵'); }
    if (/건강|오래|장수|무병|튼튼|씩씩/.test(s)) { styles.push('자연'); tags.push('밝은', '활발한'); }
    if (/보물|소중|가족|사랑|첫|아기|귀엽|예쁘/.test(s)) { styles.push('귀여움'); tags.push('귀여운', '동글'); }
    if (/웃|재밌|재미|장난|엉뚱|유머/.test(s)) { styles.push('웃김'); tags.push('활발한'); }
    if (/고급|우아|품격|도도|세련/.test(s)) { styles.push('고급'); tags.push('고급', '조용한'); }
    return { styles: Array.from(new Set(styles)), tags: Array.from(new Set(tags)) };
  }

  /* '주황' 같은 말을 항의를 받아주는 문장에 넣을 말로 바꾼다 */
  function petTagPhrase(tag) {
    return {
      검은: '검은 털이면', 하얀: '하얀 털이면', 회색: '회색 털이면', 갈색: '갈색 털이면',
      황금: '황금색 털이면', 크림: '크림색 털이면', 주황: '주황빛 털이면', 노란: '노란 털이면', 얼룩: '얼룩 무늬면',
      동글: '동글동글하면', 복슬: '복슬복슬하면', 날렵: '날렵하면',
      귀여운: '귀여운 아이면', 밝은: '밝은 아이면', 조용한: '조용한 아이면', 활발한: '활발한 아이면',
    }[tag] || '';
  }

  /* 손님이 말한 털색·무늬만 뽑는다(예: "주황색인데" → ['주황']) */
  function parsePetAppearance(text) {
    return petTagsFromText(text).filter((tag) => PET_LOOK_TAGS.includes(tag));
  }

  /* "하얀 털은 별로"처럼 부정한 색은 원하는 조건으로 잡지 않는다 */
  function petConditionLookTags(text) {
    const t = String(text || '');
    return parsePetAppearance(text).filter((tag) => {
      const idx = t.indexOf(tag);
      if (idx < 0) return false;
      const tail = t.slice(idx + tag.length, idx + tag.length + 12);
      return !/^\s*(?:털|색|빛|무늬)?\s*(?:은|는|이|가|도)?\s*(?:별로|안\s*(?:어울|맞|예쁘|좋)|싫|말도\s*안)/.test(tail);
    });
  }

  /* 손님 말에 이름이 낱말로 나오는지(예: "리나는 안 맞아" O, "어울리나요" 속 '리나' X) */
  function petTextMentionsName(text, name) {
    const t = String(text || '');
    const n = String(name || '');
    if (!t || !n) return false;
    const isHangul = (ch) => /[가-힣]/.test(ch);
    const particleHead = /^(?:은|는|이|가|을|를|에|도|야|아|랑|와|과|의|로|만|부터|까지|처럼|같|하고|이랑|은요|는요|이요|가요)/;
    let idx = t.indexOf(n);
    while (idx >= 0) {
      const before = idx > 0 ? t[idx - 1] : '';
      const after = t.slice(idx + n.length);
      const beforeOk = !isHangul(before);
      const afterOk = !after || !isHangul(after[0]) || particleHead.test(after);
      if (beforeOk && afterOk) return true;
      idx = t.indexOf(n, idx + 1);
    }
    return false;
  }

  function petIsSuitabilityQuestion(text) {
    const t = String(text || '').trim();
    if (!t || PET_NEGATIVE_RE.test(t) || PET_COMPLAINT_RE.test(t)) return false;
    if (!PET_SUITABILITY_RE.test(t)) return false;
    if (/[?？]/.test(t)) return true;
    return /(?:어울(?:리|려|린)(?:나요|나|까|는지|는가)|맞(?:나요|을까|는지)|괜찮(?:나요|을까|은지)|어때요?|좋을까요?|같(?:은가요|을까|아)|(?:나요|까요|니|죠|는지|을까))\s*$/.test(t)
      || /(?:어울려|어울림|맞아|같아)\s*$/.test(t);
  }

  function petFindItem(data, name) {
    return ((data && Array.isArray(data.pet)) ? data.pet : []).find((item) => item.name === name) || null;
  }

  /* 이름 뜻(mood)에 담긴 낱말이 손님 말에 실제로 나오는지. 사연 단어를 그냥 잘라 쓰는 것과 구분한다 */
  function petMoodMatchesText(item, text) {
    const t = String(text || '');
    if (!t || !item || !item.mood) return false;
    return String(item.mood).split(/[\s,·]+/).some((raw) => {
      const word = raw.replace(/(한|인|이고|처럼|같은|하고)$/, '');
      return word.length >= 2 && t.includes(word);
    });
  }

  function petStoryMatchesItem(item, storyText) {
    const hint = petStoryHint(storyText);
    const tags = item.tags || [];
    const styles = item.styles || [];
    return hint.styles.some((s) => styles.includes(s)) || hint.tags.some((t) => tags.includes(t));
  }

  function petFindConditionMatches(condition, raw, data, { kind = '', maxNameLength = 0 } = {}, exclude = []) {
    const wantLook = petConditionLookTags(raw);
    const pool = (data && Array.isArray(data.pet)) ? data.pet : [];
    const scored = [];
    pool.forEach((item, order) => {
      if (exclude.includes(item.name)) return;
      if (kind === 'cat' || kind === 'dog') {
        if (item.kind !== kind && item.kind !== 'both') return;
      }
      const tags = item.tags || [];
      let score = 0;
      if (maxNameLength && Array.from(item.name || '').length > maxNameLength) return;
      if (condition === 'look') wantLook.forEach((tag) => { if (tags.includes(tag)) score += 10; });
      else if (condition === 'meaning') { if (petMoodMatchesText(item, raw)) score += 10; }
      else if (condition === 'story') { if (petStoryMatchesItem(item, raw)) score += 8; }
      else return;
      if (score <= 0) return;
      const len = Array.from(item.name || '').length;
      if (len === 2) score += 2;
      else if (len === 3) score += 1;
      scored.push({ item, order, score });
    });
    scored.sort((a, b) => b.score - a.score || a.order - b.order);
    return scored.slice(0, 3).map((x) => x.item);
  }

  /* "세 글자 말고" 같은 이름 길이 조건을 읽는다. 2면 두 글자 이하만 고른다. 대화 내내 기억한다 */
  function petParseLengthCap(text) {
    const t = String(text || '');
    if (/(?:세|3)\s*글자\s*(?:말고|빼고|제외|사절|는\s*(?:안|싫|말|필요|빼)|이?\s*안)|세\s*글자는\s*(?:안|싫|말고)|두\s*글자(?:로|만|이)|2\s*글자(?:로|만|이)|짧(?:은|게)\s*이름/.test(t)) return 2;
    return 0;
  }

  /* 추천을 바라는 말인지. recommendedFor는 app의 namingRecommendedFor('pet'이면 후속 표현도 추천 요청) */
  function petIsRecommendRequest(text, recommendedFor = '') {
    const t = String(text || '');
    if (PET_RECOMMEND_RE.test(t)) return true;
    if (PET_SKIP_RE.test(t)) return false;
    /* 질문으로 끝나면 추천 요청으로 보지 않는다(추천을 바라는 말은 위 PET_RECOMMEND_RE에서 이미 걸렀다) */
    if (/[?？]\s*$/.test(t)) return false;
    return recommendedFor === 'pet' && NEXT_NAME_RE.test(t);
  }

  /* 손님 말이 질문인지(질문이면 새 추천보다 답을 먼저 한다). 건너뛰기·추천 요청은 질문으로 보지 않는다 */
  function petIsQuestionText(text) {
    const t = String(text || '').trim();
    if (!t) return false;
    if (PET_SKIP_RE.test(t)) return false;
    if (PET_RECOMMEND_RE.test(t)) return false;
    if (/[?？]\s*$/.test(t)) return true;
    return /(?:맞아요|맞나요|맞지요|맞죠|있어요|있나요|있을까요|없어요|없나요|될까요|되나요|어때요|어떤가요|인가요|건가요|는지요|나요|까요|죠)\s*[.!~]*\s*$/.test(t);
  }

  /* 음식 이름으로 지으면 오래 산다는 속설을 묻는 말인지 */
  function petIsFoodNameQuestion(text) {
    const t = String(text || '');
    if (!/음식\s*이름|음식으로\s*(?:이름|지)|음식\s*이름으로/.test(t)) return false;
    return petIsQuestionText(t) || /(?:오래|장수|속설|근거|맞아|맞나|진짜|한다던데)/.test(t);
  }

  return {
    PET_UNHEARD_REPLY,
    PET_SKIP_RE,
    PET_SUBJECT_RE,
    hasBatchim,
    PET_OBJECTION_RE,
    PET_COMPLAINT_RE,
    PET_SUITABILITY_RE,
    PET_NEGATIVE_RE,
    PET_RECOMMEND_RE,
    NEXT_NAME_RE,
    PET_REASON_FOCUS,
    detectPetKind,
    parsePetPersonality,
    petPersonalityPhrase,
    petSoftMood,
    parsePetVibe,
    petVibeRetryReply,
    petStyleOfVibe,
    petMatchTags,
    petStoryHint,
    petTagPhrase,
    parsePetAppearance,
    petConditionLookTags,
    petTextMentionsName,
    petIsSuitabilityQuestion,
    petFindItem,
    petMoodMatchesText,
    petStoryMatchesItem,
    petFindConditionMatches,
    petParseLengthCap,
    petIsRecommendRequest,
    petIsQuestionText,
    petIsFoodNameQuestion,
  };
});
