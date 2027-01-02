/* 반려동물 이름 후보 고르기와 추천 이유(순수 규칙). 화면·음성·저장·네트워크를 모른다.
   대화 상태(state)는 인자로 받는다: { appearanceTags, personality, vibe, story, shownNames, lastRecommended, maxNameLength }.
   규칙: MODULARITY.md — 400줄 이하, DOM/window/localStorage 금지, 한 파일 = 한 책임 */
(function attachPetCandidates(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const petColor = isNode ? require('./pet-color.js') : root.AIShrinePetColor;
  const petNaming = isNode ? require('./pet-naming.js') : root.AIShrinePetNaming;
  const api = factory(petColor, petNaming);
  if (isNode) module.exports = api;
  root.AIShrinePetCandidates = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildPetCandidates(petColor, petNaming) {
  'use strict';

  const PET_LOOK_TAGS = petColor.PET_LOOK_TAGS;
  const petTagsFromText = petColor.petTagsFromText;
  const hasBatchim = petNaming.hasBatchim;
  const PET_REASON_FOCUS = petNaming.PET_REASON_FOCUS;
  const petMatchTags = petNaming.petMatchTags;
  const petStyleOfVibe = petNaming.petStyleOfVibe;
  const petStoryHint = petNaming.petStoryHint;
  const petSoftMood = petNaming.petSoftMood;

  /* 손님이 말한 겉모습을 짧은 말로(예: '주황 털', '황금색 털', '얼룩 무늬'). tags를 안 주면 state.appearanceTags */
  function petAppearanceLabel(tags, state) {
    const list = (tags === undefined || tags === null) ? ((state && state.appearanceTags) || []) : tags;
    if (!list || !list.length) return '';
    return list.map((tag) => {
      if (tag === '얼룩') return '얼룩 무늬';
      if (tag === '황금' || tag === '크림') return `${tag}색 털`;
      return `${tag} 털`;
    }).join(', ');
  }

  /* 추천·이유에 쓸 겉모습 태그: 손님이 말한 털색이 사진보다 우선 */
  function petLookTags(photo, state) {
    const appearanceTags = (state && state.appearanceTags) || [];
    if (appearanceTags.length) return appearanceTags.slice();
    return (photo && photo.tags ? photo.tags : []).filter((tag) => PET_LOOK_TAGS.includes(tag));
  }

  function petPreviewChips(candidates) {
    const chips = candidates.slice(0, 3).map((c) => ({ label: `▶ ${c.name} 불러보기`, action: 'preview', name: c.name }));
    chips.push({ label: '이름 카드', action: 'card' });
    chips.push({ label: '다른 이름', action: 'send', text: '다른 이름 추천해 주세요' });
    return chips;
  }

  function buildPetNameCandidates(data, kind, hintTextValue, photo, offset = 0, boostTags = [], state = {}) {
    const appearanceTags = state.appearanceTags || [];
    let list = data.pet || [];
    const shownNames = state.shownNames || [];
    /* 이미 보여준 이름은 빼고 고른다. 남는 이름이 거의 없을 때만 처음부터 다시 돈다 */
    if (shownNames.length) {
      const fresh = list.filter((item) => !shownNames.includes(item.name));
      if (fresh.length >= 4) list = fresh;
    }
    const photoTags = photo && photo.tags ? photo.tags : [];
    const lookTags = petLookTags(photo, state);
    const photoOnlyTags = lookTags.filter((tag) => !appearanceTags.includes(tag));
    const textTags = petTagsFromText(hintTextValue).filter((tag) => !photoTags.includes(tag) && !appearanceTags.includes(tag) && !boostTags.includes(tag));
    const answerTags = petMatchTags(state.personality, state.vibe);
    const storyHint = petStoryHint(state.story);
    const scored = list.map((item, order) => {
      let score = 0;
      /* 반려동물 이름은 부르기 쉬운 2~3음절 위주. 1음절(콩·밤)은 가끔 */
      const nameLen = Array.from(item.name || '').length;
      if (nameLen < 1 || nameLen > 4) return { item, order, score: -99 };
      /* "세 글자 말고" 같은 이름 길이 조건은 대화 내내 지킨다 */
      if (state.maxNameLength && nameLen > state.maxNameLength) return { item, order, score: -99 };
      if (nameLen === 2) score += 3;
      else if (nameLen === 3) score += 1.5;
      else if (nameLen === 1) score -= 3;
      else if (nameLen === 4) score -= 4;
      if (kind === 'cat' || kind === 'dog') {
        if (item.kind === kind) score += 2;
        else if (item.kind === 'both') score += 1;
        else score -= 10;
      }
      const tags = item.tags || [];
      const styles = item.styles || [];
      /* 손님이 말한 털색·무늬는 성격과 같은 세기(+6), 사진에서만 읽은 털색은 중간(+4) */
      if (appearanceTags.length) {
        appearanceTags.forEach((tag) => { if (tags.includes(tag)) score += 6; });
      } else {
        photoOnlyTags.forEach((tag) => { if (tags.includes(tag)) score += 4; });
      }
      textTags.forEach((tag) => { if (tags.includes(tag)) score += 4; });
      /* 항의하면서 새로 말한 조건(예: 주황색)은 가장 세게 반영한다 */
      boostTags.forEach((tag) => { if (tags.includes(tag)) score += 14; });
      answerTags.forEach((tag) => {
        if (tags.includes(tag)) score += 5;
        if (styles.includes(tag)) score += 3;
      });
      if (state.personality) {
        const p = state.personality;
        if (/활발/.test(p) && /활발|신나|씩씩|빠른|날렵|번개|탄탄/.test(item.mood)) score += 3;
        if (/장난/.test(p) && /장난|신나|활발|귀엽|엉뚱/.test(item.mood)) score += 3;
        if (/조용|순한/.test(p) && /조용|차분|순한|순둥/.test(item.mood)) score += 3;
        if (/도도/.test(p) && /우아|고급|새침|고양이/.test(item.mood)) score += 3;
        /* 겁이 많은 아이에게는 편안하고 부드러운 이름을 우선 고른다 */
        if (/겁|소심/.test(p) && petSoftMood(item)) score += 4;
      }
      if (storyHint.styles.some((s) => styles.includes(s))) score += 4;
      if (storyHint.tags.some((t) => tags.includes(t))) score += 3;
      return { item, order, score };
    }).filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score || a.order - b.order);
    if (!scored.length) return [];
    const start = ((offset % scored.length) + scored.length) % scored.length;
    const rankedList = scored.slice(start).concat(scored.slice(0, start)).map((x) => x.item);
    const pool = rankedList.slice(0, 12);
    const picked = pool.slice(0, 4);
    /* 털색·무늬 조건이 있으면 추천 3개 중 최소 2개는 그 조건에 맞는 이름으로 채운다.
       12개 안에 조건에 맞는 이름이 부족하면 뒤 순위에서도 찾아 채운다 */
    if (lookTags.length && picked.length >= 2) {
      const matches = (item) => lookTags.some((tag) => (item.tags || []).includes(tag));
      const target = Math.min(2, picked.length);
      const top3 = picked.slice(0, 3);
      let count = top3.filter(matches).length;
      if (count < target) {
        const extras = rankedList.slice(3).filter((item) => matches(item) && !top3.includes(item));
        for (let i = top3.length - 1; i >= 0 && count < target && extras.length; i -= 1) {
          if (matches(top3[i])) continue;
          top3[i] = extras.shift();
          count += 1;
        }
        return top3.concat(picked.filter((item) => !top3.includes(item))).slice(0, 4);
      }
    }
    return picked;
  }

  /* 이름 하나에 붙일 수 있는 이유 문장을 종류별로 모은다.
     실제로 맞는 것만 넣는다: 이름 뜻(mood)은 항상, 털색·성격·분위기는 조건이 맞을 때만 */
  function petReasonOptions(item, photo, state = {}) {
    const tags = item.tags || [];
    const styles = item.styles || [];
    const opts = { look: '', personality: '', vibe: '', mood: item.mood ? '이름 뜻이 잘 어울려요' : '부르기 좋은 이름이에요' };
    const matchedLook = petLookTags(photo, state).find((tag) => tags.includes(tag));
    if (matchedLook) {
      opts.look = matchedLook === '얼룩' ? '얼룩 무늬에 어울려요' : `${matchedLook === '황금' || matchedLook === '크림' ? `${matchedLook}색` : matchedLook} 털에 어울려요`;
    }
    const personality = state.personality || '';
    const personalityTags = petMatchTags(personality, '').filter((tag) => !PET_LOOK_TAGS.includes(tag));
    if (personality && /겁|소심/.test(personality)) {
      if (petSoftMood(item)) opts.personality = '겁이 많은 아이에게 편안하고 부드러운 이름이에요';
    } else if (personality && personalityTags.some((tag) => tags.includes(tag) || styles.includes(tag))) {
      opts.personality = `${personality} 성격에 어울려요`;
    }
    const vibe = state.vibe || '';
    if (vibe) {
      const style = petStyleOfVibe(vibe);
      if (style && styles.includes(style)) opts.vibe = `${vibe} 분위기에 어울려요`;
    }
    return opts;
  }

  function petReasonFor(item, photo, index = 0, used = null, state = {}) {
    const opts = petReasonOptions(item, photo, state);
    const start = PET_REASON_FOCUS[index % PET_REASON_FOCUS.length];
    const order = [start].concat(PET_REASON_FOCUS.filter((key) => key !== start));
    for (const key of order) {
      if (opts[key] && (!used || !used.has(opts[key]))) {
        if (used) used.add(opts[key]);
        return opts[key];
      }
    }
    /* 같은 문구를 이름마다 반복하지 않는다: 마지막에는 다른 문장으로 */
    const lastResort = [
      '이름 뜻이 잘 어울려요',
      '짧고 발음이 부드러워 부르기 편해요',
      '부르기 좋은 이름이에요',
    ];
    for (const line of lastResort) {
      if (!used || !used.has(line)) {
        if (used) used.add(line);
        return line;
      }
    }
    return opts.mood;
  }

  /* 반려동물 추천 답변: 이름 3개 + 이유 한 줄씩. 사연 문장은 인용하지 않는다 */
  function buildPetDirectReply({ kind, photo, candidates, offset = 0, objection = null, state = {} }) {
    if (!candidates.length) return '';
    const shown = candidates.slice(0, 3);
    const kindLabel = kind === 'cat' ? '고양이' : kind === 'dog' ? '강아지' : '반려동물';
    const first = !(state.shownNames && state.shownNames.length);
    const photoPart = first && !objection && photo && photo.label ? `사진 속 아이는 ${photo.label}이네요. ` : '';
    let lead;
    let closing = '이 중 마음에 드는 이름이 있으세요?';
    if (objection) {
      const rejected = objection.names || [];
      const condition = objection.condition || '';
      if (objection.kind === 'length') {
        lead = `${{ 2: '두 글자', 1: '한 글자' }[objection.maxLen] || `${objection.maxLen || 2}글자`} 이하로 다시 골라 봤어요.`;
        closing = '이 중 마음에 드는 이름이 있으세요?';
      } else if (objection.kind === 'repeat') {
        lead = `방금 하신 말씀을 제대로 못 들은 것 같아 죄송해요.${condition ? ` ${condition} 이런 이름은 어때요?` : ''}`;
      } else if (rejected.length) {
        const last = rejected[rejected.length - 1];
        lead = `죄송해요, ${rejected.join(', ')}${hasBatchim(last) ? '은' : '는'} 안 맞겠네요.${condition ? ` ${condition} 이런 이름은 어때요?` : ''}`;
      } else {
        lead = `죄송해요, 제가 잘못 골랐네요.${condition ? ` ${condition} 이런 이름은 어때요?` : ''}`;
      }
      closing = '이번엔 마음에 드는 이름이 있으세요?';
    } else if (first) {
      lead = `${kindLabel} 이름을 골라 봤어요.`;
    } else {
      lead = `${kindLabel} 이름을 다른 느낌으로 더 골라 봤어요.`;
    }
    const used = new Set();
    const list = shown.map((c, i) => {
      const particle = hasBatchim(c.name) ? '은' : '는';
      return `${c.name}(${c.mood})${particle} ${petReasonFor(c, photo, i, used, state)}`;
    }).join('. ');
    return `${photoPart}${lead} ${list}. ${closing}`;
  }

  return {
    petAppearanceLabel,
    petLookTags,
    petPreviewChips,
    buildPetNameCandidates,
    petReasonOptions,
    petReasonFor,
    buildPetDirectReply,
  };
});
