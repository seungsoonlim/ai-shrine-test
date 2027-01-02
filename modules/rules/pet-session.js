/* 반려동물 작명 통화의 진행 규칙(질문 단계·추천·어울림 답·음식 속설·턴 결과).
   화면·음성·저장·네트워크를 모른다. 대화 상태(state)는 app이 만들어 인자로 넘기고, 모듈은 그 객체만 읽고 고친다.
   규칙: MODULARITY.md — 400줄 이하, DOM/window/localStorage 금지, 한 파일 = 한 책임 */
(function attachPetSession(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const petColor = isNode ? require('./pet-color.js') : root.AIShrinePetColor;
  const petNaming = isNode ? require('./pet-naming.js') : root.AIShrinePetNaming;
  const petCandidates = isNode ? require('./pet-candidates.js') : root.AIShrinePetCandidates;
  const api = factory(petColor, petNaming, petCandidates);
  if (isNode) module.exports = api;
  root.AIShrinePetSession = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildPetSession(petColor, petNaming, petCandidates) {
  'use strict';

  const PET_LOOK_TAGS = petColor.PET_LOOK_TAGS;
  const petTagsFromText = petColor.petTagsFromText;
  const {
    PET_SKIP_RE, PET_SUBJECT_RE, PET_OBJECTION_RE, PET_COMPLAINT_RE, hasBatchim,
    parsePetPersonality, parsePetVibe, petVibeRetryReply, petConditionLookTags, petTagPhrase,
    petTextMentionsName, petIsSuitabilityQuestion, petFindItem, petMoodMatchesText,
    petStoryMatchesItem, petFindConditionMatches, petParseLengthCap, petIsRecommendRequest, petIsQuestionText,
    petIsFoodNameQuestion, petStoryHint, petPersonalityPhrase,
  } = petNaming;
  const {
    petAppearanceLabel, petPreviewChips, buildPetNameCandidates, petReasonOptions,
    petReasonFor, buildPetDirectReply,
  } = petCandidates;

  /* pet 모듈이 공유하는 대화 상태 모양. app이 이 객체 하나를 만들어 함께 넘긴다 */
  function createPetState() {
    return {
      stage: 0,
      personality: '',
      vibe: '',
      appearanceTags: [],
      story: '',
      shownNames: [],
      lastRecommended: [],
      maxNameLength: 0,
      skipped: { personality: false, vibe: false, story: false },
      recommendedFor: '',
      offset: 0,
    };
  }

  function resetPetState(state) {
    const fresh = createPetState();
    Object.keys(fresh).forEach((key) => { state[key] = fresh[key]; });
    return state;
  }

  /* 다음에 물어볼 질문 단계. 이미 답했거나 건너뛴 단계는 건너뛴다. 0이면 추천할 차례 */
  function petNextQuestion(state) {
    if (!state.personality && !state.skipped.personality) return 1;
    if (!state.vibe && !state.skipped.vibe) return 2;
    if (!state.story && !state.skipped.story) return 3;
    return 0;
  }

  function petPersonalityAck(state) {
    if (!state.personality) return '';
    const phrase = petPersonalityPhrase(state.personality);
    return phrase ? `${phrase} 아이군요. ` : '그런 성격이시군요. ';
  }

  function petQuestionChips(step) {
    if (step === 1) return ['활발한 편이에요', '조용한 편이에요', '장난기 많아요', '도도해요', '순둥해요', '잘 모르겠어요'];
    if (step === 2) return ['귀엽고 깜찍한 느낌', '고급스러운 느낌', '웃긴 느낌', '자연스러운 느낌', '외국 이름 느낌', '잘 모르겠어요'];
    return ['없어요', '바람처럼 자유롭게', '보물처럼 소중하게', '가족이 다 같이 부르기 좋게', '밝고 귀엽게'];
  }

  function buildPetQuestionReply(step, kind, photo, state) {
    const kindLabel = kind === 'cat' ? '고양이' : kind === 'dog' ? '강아지' : '반려동물';
    if (step === 1) {
      const photoPart = photo && photo.label ? `사진 속 아이는 ${photo.label}이네요. ` : '';
      return `${photoPart}${kindLabel} 이름을 지어 드릴게요. 먼저, 이 아이는 평소에 어떤 성격인가요? 말로 하셔도 되고 아래에서 골라도 돼요.`;
    }
    if (step === 2) {
      const ack = petPersonalityAck(state);
      return `${ack}어떤 느낌의 이름이 좋으세요? 귀엽고 깜찍한 느낌, 고급스러운 느낌, 웃긴 느낌, 자연스러운 느낌, 외국 이름 느낌 중에서 골라 주셔도 돼요.`;
    }
    const ackParts = [];
    if (state.personality) ackParts.push(petPersonalityAck(state).trim());
    if (state.vibe) ackParts.push(`${state.vibe} 느낌이 좋겠어요.`);
    const lookLabel = petAppearanceLabel(undefined, state);
    if (lookLabel) ackParts.push(`${lookLabel}${hasBatchim(lookLabel) ? '이군요.' : '군요.'}`);
    const ack = ackParts.length ? `${ackParts.join(' ')} ` : '';
    return `${ack}마지막으로, 이름에 담고 싶은 사연이 있나요? "바람처럼 자유롭게"처럼 한 마디면 충분해요. 없으면 없어요를 눌러 주세요.`;
  }

  /* "어울리나요?" 질문에 코드가 먼저 답한다. 추천은 직전 3개 안에서만 보고,
     딱 맞는 이름이 없으면 솔직히 말한 뒤 뜻·털색·사연이 맞는 이름을 다시 고른다 */
  function petSuitabilityAnswer(text, data, { kind = '', photo = null, state, lastPetCard = null } = {}) {
    const raw = String(text || '');
    const lastRecommended = state.lastRecommended || [];
    const lastNames = lastRecommended.length
      ? lastRecommended.slice()
      : ((lastPetCard && Array.isArray(lastPetCard.cards)) ? lastPetCard.cards.map((c) => c.name) : []);
    if (!lastNames.length) return null;
    const lastItems = lastNames.map((n) => petFindItem(data, n)).filter(Boolean);
    const mentionItem = lastNames.map((n) => ({ name: n, item: petFindItem(data, n) })).find((x) => petTextMentionsName(raw, x.name));
    const mentioned = mentionItem ? mentionItem.name : '';
    const wantLook = petConditionLookTags(raw);
    const storyHint = petStoryHint(raw);
    const hasMeaningWord = /(뜻|의미)/.test(raw);
    let condition = '';
    if (wantLook.length) condition = 'look';
    else if (hasMeaningWord || (lastItems.length && lastItems.some((item) => petMoodMatchesText(item, raw)))) condition = 'meaning';
    else if (storyHint.tags.length || storyHint.styles.length) condition = 'story';
    const conditionLabel = condition === 'look' ? petAppearanceLabel(wantLook)
      : condition === 'meaning' ? '그 뜻'
      : condition === 'story' ? '말씀하신 사연'
      : '지금 아이';
    const conditionParticle = condition === 'meaning' ? '과' : condition === '' ? '와' : '에';
    const particleOf = (name, withBatchim, without) => (hasBatchim(name) ? withBatchim : without);
    const explainFor = (item) => {
      if (condition === 'look') {
        const hit = wantLook.find((tag) => (item.tags || []).includes(tag));
        return hit ? `${petAppearanceLabel([hit])}${conditionParticle} 어울려요` : '';
      }
      if (condition === 'meaning') {
        return petMoodMatchesText(item, raw) ? `${item.mood}라는 뜻이에요` : '';
      }
      if (condition === 'story') return petStoryMatchesItem(item, raw) ? '말씀하신 사연의 분위기에 어울려요' : '';
      const opts = petReasonOptions(item, photo, state);
      return opts.look || opts.personality || opts.vibe || '';
    };
    const fitsItem = (item) => {
      if (!item) return false;
      if (condition === 'look') return wantLook.some((tag) => (item.tags || []).includes(tag));
      if (condition === 'meaning') return petMoodMatchesText(item, raw);
      if (condition === 'story') return petStoryMatchesItem(item, raw);
      const opts = petReasonOptions(item, photo, state);
      return Boolean(opts.look || opts.personality || opts.vibe || petStoryMatchesItem(item, state.story));
    };
    const recommendMatches = (lead) => {
      const matches = petFindConditionMatches(condition, raw, data, { kind, maxNameLength: state.maxNameLength }, lastNames);
      if (matches.length) {
        const names = matches.map((m) => m.name);
        const last = names[names.length - 1];
        const moodText = matches.slice(0, 2).map((m) => `${m.name}(${m.mood})`).join(', ');
        const reply = `${lead} ${moodText}${particleOf(last, '은', '는')} ${conditionLabel}${conditionParticle} 잘 어울려요. 이런 이름은 어때요?`;
        state.recommendedFor = 'pet';
        names.forEach((n) => { if (!state.shownNames.includes(n)) state.shownNames.push(n); });
        state.lastRecommended = names.slice();
        return { askStep: 0, reply, chips: petPreviewChips(matches), candidates: matches, rememberCard: true };
      }
      const reply = `${lead} 지금 이름 자료에는 ${conditionLabel}${conditionParticle} 딱 맞는 이름이 없어요. 다른 느낌으로 다시 골라 볼까요?`;
      return { askStep: 0, reply, chips: [], candidates: [], rememberCard: false };
    };

    /* 1) 직전에 추천한 이름을 콕 집어 물은 경우 */
    if (mentioned) {
      const item = mentionItem.item || { name: mentioned, mood: '', tags: [], styles: [] };
      const fit = fitsItem(item);
      const nameWithParticle = `${mentioned}${particleOf(mentioned, '은', '는')}`;
      if (fit) {
        const why = explainFor(item);
        let reply = `네, ${nameWithParticle} ${conditionLabel}${conditionParticle} 잘 어울려요.`;
        if (why) reply += ` ${mentioned}${particleOf(mentioned, '은', '는')} ${why}.`;
        reply += ' 다른 이름도 더 볼까요?';
        return { askStep: 0, reply, chips: petPreviewChips(lastItems.length ? lastItems : [item]), candidates: lastItems.length ? lastItems : [item], rememberCard: false };
      }
      return recommendMatches(`솔직히 말씀드리면 ${nameWithParticle} ${conditionLabel}${conditionParticle} 잘 안 맞아요.`);
    }

    /* 2) 이름을 콕 집지 않고 물은 경우: 직전 3개 중 맞는 이름을 먼저 찾는다 */
    const fits = lastItems.filter(fitsItem);
    if (fits.length) {
      const names = fits.map((item) => item.name);
      const last = names[names.length - 1];
      const first = fits[0];
      const why = explainFor(first);
      let reply = `네, ${names.join(', ')}${particleOf(last, '은', '는')} ${conditionLabel}${conditionParticle} 잘 어울려요.`;
      if (why) reply += ` ${first.name}(${first.mood || '이름'})${particleOf(first.name, '은', '는')} ${why}.`;
      reply += ' 다른 이름도 더 볼까요?';
      return { askStep: 0, reply, chips: petPreviewChips(lastItems), candidates: lastItems, rememberCard: false };
    }
    if (condition) {
      return recommendMatches(`솔직히 말씀드리면 지금 추천한 ${lastNames.join(', ')} 중에는 ${conditionLabel}${conditionParticle} 딱 맞는 이름은 없어요.`);
    }
    /* 조건이 없는 막연한 질문은 추천한 이름의 뜻으로 답한다 */
    const first = lastItems[0] || { name: lastNames[0], mood: '' };
    const reply = `네, ${first.name}(${first.mood || '이름'})${particleOf(first.name, '은', '는')} 지금 아이와 잘 어울려요. 다른 이름도 더 볼까요?`;
    return { askStep: 0, reply, chips: petPreviewChips(lastItems), candidates: lastItems, rememberCard: false };
  }

  /* 음식 이름 속설: 속설이라고 솔직히 말하고 콩이·호두·보리를 추천한다(질문에 답이 먼저) */
  function petFoodSuperstitionAnswer(data, photo, state) {
    const foods = ['콩이', '호두', '보리'].map((name) => petFindItem(data, name)).filter(Boolean);
    if (!foods.length) return null;
    const used = new Set();
    const list = foods.map((c, i) => {
      const particle = hasBatchim(c.name) ? '은' : '는';
      return `${c.name}(${c.mood})${particle} ${petReasonFor(c, photo, i, used, state)}`;
    }).join('. ');
    const oldLine = /(오래|장수|건강)/.test(String(state.story || '')) ? ' 예부터 음식 이름을 지어 주면 오래 산다는 말도 있어요.' : '';
    const reply = `그런 속설은 있지만 과학적 근거는 없어요.${oldLine} 그래도 그런 이름을 찾으신다면 ${list}. 이런 이름은 어때요?`;
    return { foods, reply };
  }

  /* 반려동물 작명 한 턴 처리(화면·모델과 분리된 대화 규칙).
     pet 모드 통화에서는 이 함수만 타므로 사람 작명·성씨·한자·사주 코드로 넘어가지 않는다.
     단계는 성격(1) → 느낌(2) → 사연(3) → 추천(4) 순서로만 움직인다.
     답은 어느 단계에서든 저장하고, 같은 질문을 두 번 묻지 않는다 */
  function petTurnResult(text, data, { kind = '', photo = null, hintText = '', state, lastPetCard = null } = {}) {
    const rawText = String(text || '');
    const trimmed = rawText.trim();
    const petSkip = PET_SKIP_RE.test(trimmed);
    const previousStage = state.stage;
    let petVibeUnheard = false;

    /* 0) "세 글자 말고" 같은 이름 길이 조건은 기억해 두고 대화 내내 지킨다 */
    const parsedLengthCap = petParseLengthCap(rawText);
    const lengthChanged = Boolean(parsedLengthCap && parsedLengthCap !== state.maxNameLength);
    if (lengthChanged) {
      state.maxNameLength = parsedLengthCap;
      state.offset = 0;
    }

    /* 0.1) 어느 답에든 털색·무늬가 나오면 함께 저장한다(따로 묻는 질문은 없다) */
    const lookTags = petConditionLookTags(rawText);
    if (!state.appearanceTags.length && lookTags.length) state.appearanceTags = lookTags;

    /* 0.2) 음식 이름으로 지으면 오래 산다는 속설 질문: 속설이라고 답을 먼저 하고 콩이·호두·보리를 추천한다 */
    if (petIsFoodNameQuestion(rawText)) {
      const foodAnswer = petFoodSuperstitionAnswer(data, photo, state);
      if (foodAnswer) {
        state.stage = 4;
        state.recommendedFor = 'pet';
        foodAnswer.foods.forEach((c) => { if (!state.shownNames.includes(c.name)) state.shownNames.push(c.name); });
        state.lastRecommended = foodAnswer.foods.map((c) => c.name);
        return { askStep: 0, reply: foodAnswer.reply, chips: petPreviewChips(foodAnswer.foods), candidates: foodAnswer.foods, rememberCard: true };
      }
    }

    const petWantsRecommendation = petIsRecommendRequest(rawText, state.recommendedFor);

    /* 0.3) 아직 질문 단계인데 손님이 질문하면 답부터 하도록 AI에 맡긴다(조건은 참고 자료에 함께 준다). 단계는 그대로 */
    if (previousStage <= 2 && !petSkip && petIsQuestionText(rawText)) {
      return { askStep: 0, reply: '', chips: [], candidates: [], rememberCard: false };
    }

    /* 1) 지금 물어본 단계의 답을 반드시 저장한다. 저장했거나 건너뛰면 그 단계는 두 번 묻지 않는다 */
    if (previousStage <= 1) {
      if (!state.personality) {
        const p = parsePetPersonality(rawText);
        if (petSkip) state.skipped.personality = true;
        else if (p) state.personality = p;
        else if (trimmed && !PET_SUBJECT_RE.test(trimmed) && !petWantsRecommendation) state.personality = trimmed.slice(0, 20);
        else state.skipped.personality = true;
      }
      if (!state.vibe) {
        const v = parsePetVibe(rawText);
        if (v) state.vibe = v;
      }
    } else if (previousStage === 2) {
      /* 느낌 단계: 버튼 항목이나 비슷한 말만 저장한다. 알아듣지 못한 말은 저장하지 않고 다시 묻는다 */
      if (!state.vibe) {
        const v = parsePetVibe(rawText);
        if (petSkip) state.skipped.vibe = true;
        else if (v) state.vibe = v;
        else if (petWantsRecommendation) state.skipped.vibe = true;
        else petVibeUnheard = true;
      }
    } else if (previousStage === 3) {
      /* 사연 단계: 어떤 말이 들어와도 저장하고 추천으로 넘어간다 */
      if (petSkip) state.skipped.story = true;
      else if (trimmed) state.story = trimmed.slice(0, 60);
      else state.skipped.story = true;
    }
    if (petWantsRecommendation && previousStage < 4) {
      /* 먼저 추천을 바라면 남은 질문은 건너뛰고 바로 추천한다 */
      if (!state.personality) state.skipped.personality = true;
      if (!state.vibe) state.skipped.vibe = true;
      if (!state.story) state.skipped.story = true;
    }

    /* 1.5) 느낌 단계에서 알아듣지 못했으면 단계를 그대로 두고 다시 묻는다(엉뚱한 말을 저장·반복하지 않음) */
    if (previousStage === 2 && petVibeUnheard) {
      state.stage = 2;
      return {
        askStep: 2,
        reply: petVibeRetryReply(),
        chips: petQuestionChips(2),
        candidates: [],
        rememberCard: false,
      };
    }

    /* 2) 아직 질문할 단계가 남았으면 다음 질문 하나만 묻는다 */
    if (previousStage < 4) {
      const next = petNextQuestion(state);
      state.stage = next > 0 ? next : 4;
      if (next > 0) {
        return {
          askStep: next,
          reply: buildPetQuestionReply(next, kind, photo, state),
          chips: petQuestionChips(next),
          candidates: [],
          rememberCard: false,
        };
      }
    }

    const recommend = (objection) => {
      const boostTags = objection ? objection.boostTags : [];
      const candidates = buildPetNameCandidates(data, kind, hintText, photo, state.offset, boostTags, state);
      if (!candidates.length) return null;
      const reply = buildPetDirectReply({ kind, photo, candidates, offset: state.offset, objection, state });
      state.recommendedFor = 'pet';
      candidates.slice(0, 3).forEach((c) => { if (!state.shownNames.includes(c.name)) state.shownNames.push(c.name); });
      state.lastRecommended = candidates.slice(0, 3).map((c) => c.name);
      return { askStep: 0, reply, chips: petPreviewChips(candidates), candidates, rememberCard: true };
    };

    /* 3) 추천 뒤 항의(이름이 안 맞다 / 방금 말했는데 또 반복한다)에는 한 문장으로 사과하고 다시 추천한다 */
    const petComplaint = state.recommendedFor === 'pet' && PET_COMPLAINT_RE.test(rawText);
    const petObjection = previousStage === 4 && state.recommendedFor === 'pet' && (petComplaint || PET_OBJECTION_RE.test(rawText));
    if (petObjection) {
      const petObjectionLook = petConditionLookTags(rawText);
      const petObjectionTags = petTagsFromText(rawText).filter((tag) => !PET_LOOK_TAGS.includes(tag) || petObjectionLook.includes(tag));
      if (petObjectionLook.length) state.appearanceTags = petObjectionLook;
      /* 거절한 이름은 직전에 추천한 3개 안에서만 찾는다(단어 속 글자를 이름으로 보지 않는다) */
      const petRejected = state.lastRecommended.filter((n) => petTextMentionsName(rawText, n));
      petRejected.forEach((n) => { if (!state.shownNames.includes(n)) state.shownNames.push(n); });
      const objection = {
        names: petRejected,
        condition: petTagPhrase(petObjectionTags[0] || ''),
        kind: petComplaint && !petRejected.length && !petObjectionLook.length ? 'repeat' : (petRejected.length ? 'name' : 'generic'),
        boostTags: petObjectionTags,
      };
      const result = recommend(objection);
      if (result) return result;
    }

    /* 3.5) "어울리나요?" 질문은 항의가 아니므로 먼저 답한다(단어 속 글자를 이름으로 보지 않는다).
       "어떤 이름이 좋을까요?"처럼 추천을 바라는 말은 추천으로 넘긴다 */
    if (previousStage === 4 && state.recommendedFor === 'pet' && !petWantsRecommendation && petIsSuitabilityQuestion(rawText)) {
      const answer = petSuitabilityAnswer(rawText, data, { kind, photo, state, lastPetCard });
      if (answer) return answer;
    }

    /* 4) 첫 추천(모든 질문을 마쳤을 때), "다른 이름" 요청, 이름 길이 조건이 바뀌었을 때 새로 고른다.
       질문이면 여기서 추천하지 않고 AI가 질문에 먼저 답하게 둔다 */
    if (previousStage < 4 || petWantsRecommendation || lengthChanged) {
      const lengthObjection = lengthChanged
        ? { names: [], condition: '', kind: 'length', maxLen: state.maxNameLength, boostTags: [] }
        : null;
      const result = recommend(lengthObjection);
      if (result) return result;
    }

    /* 5) "미야로 정할까요?" 같은 말은 모델이 마지막 후보를 보며 대답한다 */
    return { askStep: 0, reply: '', chips: [], candidates: [], rememberCard: false };
  }

  return {
    createPetState,
    resetPetState,
    petNextQuestion,
    petPersonalityAck,
    petQuestionChips,
    buildPetQuestionReply,
    petSuitabilityAnswer,
    petFoodSuperstitionAnswer,
    petTurnResult,
  };
});
