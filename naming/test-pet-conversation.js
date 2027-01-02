/* 반려동물 작명 통화를 마이크 없이 문장 목록으로 끝까지 돌려 보는 테스트.
   실행: ai-shrine 폴더에서 `node naming/test-pet-conversation.js`
   통과 기준(작명 선생 검토 요청):
   - 통화 시작 때 pet 모드로 고정되고, '아이' 같은 사람 낱말이 나와도 모드가 바뀌지 않는다
   - pet 모드에서는 사람 작명·사주·한자·성씨 코드가 한 번도 실행되지 않는다
   - 단계는 성격 → 느낌 → 사연 → 추천 순서이고, 같은 질문을 두 번 묻지 않는다
   - 사연 단계에 어떤 말이 들어와도 저장하고 추천으로 넘어간다
   - 추천 뒤 항의에는 한 문장으로 사과하고 다른 이름으로 다시 추천한다
   - 거절한 이름은 직전 추천 3개 안에서만 찾고, "어울리나요" 속 '리나' 같은 글자를 이름으로 보지 않는다
   - "어울리나요?" 질문에는 항의(사과) 대신 먼저 답하고, 딱 맞는 이름이 없으면 뜻을 풀이해 다시 고른다
   - 흰 배경 동물 사진은 배경을 빼고 황금·크림을 주황과 구분하며, 옅은 가슴·배 털을 얼룩으로 세지 않는다
   - 털색 보정 버튼으로 고친 색이 다음 추천에 바로 반영된다 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const petData = JSON.parse(fs.readFileSync(path.join(root, 'naming/pet-names.json'), 'utf8')).names;

function extractFn(name) {
  const startRe = new RegExp(`\\n  (?:async )?function ${name}\\(`);
  const m = startRe.exec(src);
  if (!m) throw new Error('fn not found: ' + name);
  const start = m.index + 1;
  const rest = src.slice(start);
  const endMatch = /\r?\n  \}\r?\n/.exec(rest);
  if (!endMatch) throw new Error('fn end not found: ' + name);
  return rest.slice(0, endMatch.index + endMatch[0].length);
}

function extractConst(name) {
  const m = new RegExp(`\\n  const ${name} = [^\\n]+;`).exec(src);
  if (!m) throw new Error('const not found: ' + name);
  return m[0].trim();
}

/* app.js에서 반려동물 대화에 필요한 함수·상수·상태만 뽑아 vm 안에서 앱과 같은 순서로 돌린다 */
const fnNames = [
  'hasBatchim', 'rgbToHsl', 'classifyPetRgb', 'analyzePetPixels', 'petPhotoLabelFromTags',
  'petTagsFromText', 'petMatchTags', 'petStyleOfVibe', 'petStoryHint', 'petTagPhrase',
  'parsePetPersonality', 'parsePetVibe', 'petVibeRetryReply', 'parsePetAppearance', 'petConditionLookTags', 'petAppearanceLabel', 'petLookTags',
  'buildPetNameCandidates', 'petReasonOptions', 'petReasonFor', 'buildPetDirectReply',
  'buildPetQuestionReply', 'petQuestionChips', 'petPreviewChips', 'petNextQuestion', 'detectPetKind',
  'petTextMentionsName', 'petIsSuitabilityQuestion', 'petFindItem', 'petMoodMatchesText', 'petStoryMatchesItem',
  'petFindConditionMatches', 'petSuitabilityAnswer',
  'beginPetConversation', 'isPetCall', 'wantsPetSubject', 'petTurnResult', 'petReferenceNote', 'namingReferenceNote',
];
const constNames = [
  'PET_LOOK_TAGS', 'PET_REASON_FOCUS', 'PET_SKIP_RE', 'PET_UNHEARD_REPLY', 'PET_OBJECTION_RE', 'PET_COMPLAINT_RE',
  'PET_SUITABILITY_RE', 'PET_NEGATIVE_RE', 'PET_PALE_TAGS', 'PET_PHOTO_COLOR_CHOICES',
  'NEXT_NAME_RE', 'PET_SUBJECT_RE', 'HUMAN_BABY_RE', 'NAMING_QUESTION_RE',
];

const code = `
let activeCharacterId = 'jakmyeong';
let history = [];
let namingCallMode = '';
let namingSubject = '';
let namingSurname = '';
let namingClan = '';
let namingClanHanja = '';
let namingCurrentName = '';
let namingCurrentFullName = '';
let namingCurrentHanja = '';
let namingDirectReply = '';
let namingRecommendedFor = '';
let namingOffset = 0;
let namingFilterKey = '';
let petChatStage = 0;
let petPersonality = '';
let petVibe = '';
let petAppearanceTags = [];
let petStory = '';
let petShownNames = [];
let petLastRecommended = [];
let petSkipped = { personality: false, vibe: false, story: false };
let lastPetCard = null;
let prepPetPhoto = null;
let prepPetKind = 'cat';
${constNames.map(extractConst).join('\n')}
${fnNames.map(extractFn).join('\n')}
globalThis.__api = {
  get state() {
    return {
      activeCharacterId, namingCallMode, namingSubject, namingSurname, namingDirectReply, namingRecommendedFor,
      petChatStage, petPersonality, petVibe, petAppearanceTags, petStory, petShownNames, petLastRecommended, petSkipped, lastPetCard, history,
    };
  },
  set state(v) {
    if ('activeCharacterId' in v) activeCharacterId = v.activeCharacterId;
    if ('namingCallMode' in v) namingCallMode = v.namingCallMode;
    if ('namingSubject' in v) namingSubject = v.namingSubject;
    if ('namingSurname' in v) namingSurname = v.namingSurname;
    if ('prepPetPhoto' in v) prepPetPhoto = v.prepPetPhoto;
    if ('prepPetKind' in v) prepPetKind = v.prepPetKind;
    if ('history' in v) history = v.history;
  },
  get prepPhoto() { return prepPetPhoto; },
  set prepPhoto(v) { prepPetPhoto = v; },
  beginPetConversation, namingReferenceNote, wantsPetSubject, buildPetQuestionReply, petQuestionChips,
  buildPetNameCandidates, buildPetDirectReply, petConditionLookTags, petReasonOptions, petReasonFor, petTextMentionsName,
  petIsSuitabilityQuestion, petMoodMatchesText, petPhotoLabelFromTags, classifyPetRgb, analyzePetPixels, parsePetVibe,
  PET_PHOTO_COLOR_CHOICES, PET_LOOK_TAGS, PET_REASON_FOCUS,
};
`;

const sandbox = {
  loadedData: { pet: petData, hanja: {} },
  ui: { chips: [], cards: [], replies: [] },
};
sandbox.loadNamingData = async () => sandbox.loadedData;
sandbox.showQuickReplies = (options) => { sandbox.ui.chips = Array.isArray(options) ? options.slice() : []; };
sandbox.hideQuickReplies = () => { sandbox.ui.chips = []; };
sandbox.rememberPetCard = (kind, photo, candidates) => { sandbox.ui.cards.push(candidates.slice(0, 3).map((c) => c.name)); };

/* 사람 작명·사주·한자·성씨 코드가 pet 통화에서 실행되면 바로 잡히도록 함정을 둔다 */
const personCalls = [];
['computeSajuInfo', 'neededElementsFromSaju', 'readStoredProfile', 'guestProfileNote', 'buildNameCandidates',
  'detectClanInText', 'detectSurnameInText', 'applyJakmyeongPrepToCall', 'namingGenderContext', 'namingAgeBand',
  'namingClanFromText'].forEach((name) => {
  sandbox[name] = () => {
    personCalls.push(name);
    throw new Error('pet 통화에서 사람 작명 코드 실행: ' + name);
  };
});

vm.runInNewContext(code, sandbox);
const api = sandbox.__api;

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

const FORBIDDEN_RE = /(사주|한자|성씨|성함|본관|오행|획수|81\s*수리|수리|개명|출생|태어난|사람\s*이름)/;
const PET_NAME_SET = new Set(petData.map((x) => x.name));

function askSections(reply) {
  return (reply.match(/[^.!?]*\?/g) || []).map((s) => s.trim().replace(/\s+/g, ' '));
}

function namesInReply(reply) {
  const names = [];
  PET_NAME_SET.forEach((name) => {
    if (Array.from(name).length >= 2 && reply.includes(`${name}(`)) names.push(name);
  });
  return Array.from(new Set(names));
}

async function simulateCall(utterances, { photo = null } = {}) {
  sandbox.ui.chips = [];
  sandbox.ui.cards = [];
  api.state = { history: [], activeCharacterId: 'jakmyeong', namingCallMode: '', namingSubject: '', namingSurname: '', prepPetPhoto: photo };
  api.beginPetConversation();
  const kind = (photo && photo.kind) || 'cat';
  const messages = [{ speaker: '선생', text: `어서 오세요. 반려동물 이름을 지어 드리는 작명 선생입니다. ${api.buildPetQuestionReply(1, kind, photo)}`, chips: api.petQuestionChips(1) }];
  const turns = [];
  for (const text of utterances) {
    api.state.history = api.state.history.concat([{ role: 'user', content: text }]);
    const petCall = api.state.namingCallMode === 'pet' && api.state.activeCharacterId === 'jakmyeong';
    if (!petCall) personCalls.push('petCall=false');
    await api.namingReferenceNote(text);
    const reply = api.state.namingDirectReply;
    const snapshot = {
      user: text,
      reply,
      stage: api.state.petChatStage,
      mode: api.state.namingCallMode,
      candidates: namesInReply(reply),
      chips: sandbox.ui.chips.slice(),
      state: api.state,
    };
    turns.push(snapshot);
    if (reply) {
      api.state.history = api.state.history.concat([{ role: 'assistant', content: reply }]);
      messages.push({ speaker: '선생', text: reply, chips: snapshot.chips });
    }
  }
  return { messages, turns, greeting: messages[0].text };
}

(async () => {
  /* ── 1) 검토에서 지정한 4문장 전체 대화 ── */
  const utterances = [
    '순동해요',
    '귀엽고 깜찍한 느낌',
    '그냥 항상 건강하고 오래오래 살았으면 좋겠어요',
    '아이 방금 말했는데 또 반복하게 해요',
  ];
  const { messages, turns, greeting } = await simulateCall(utterances);
  console.log('── 대화 기록 ──');
  messages.forEach((m) => console.log(`${m.speaker}: ${m.text}`));
  console.log('─────────────');

  check('시작 인사 첫 질문: 성격', greeting.includes('어떤 성격인가요'), greeting);
  check('1번 답: 순동해요 → 성격 저장', turns[0].state.petPersonality === '조용하고 순한', turns[0].state.petPersonality);
  check('1번 뒤: 같은 질문 반복 없이 느낌 질문', turns[0].stage === 2 && turns[0].reply.includes('어떤 느낌의 이름이 좋으세요') && !turns[0].reply.includes('성격인가요'), turns[0].reply);
  check('2번 답: 귀엽고 깜찍한 느낌 → 분위기 저장', turns[1].state.petVibe === '귀여운', turns[1].state.petVibe);
  check('2번 뒤: 같은 질문 반복 없이 사연 질문', turns[1].stage === 3 && turns[1].reply.includes('사연이 있나요') && !turns[1].reply.includes('느낌의 이름이 좋으세요'), turns[1].reply);
  check('3번 답: 사연을 어떤 말이든 저장', turns[2].state.petStory.includes('건강') && turns[2].state.petStory.includes('오래'), turns[2].state.petStory);
  check('3번 뒤: 추천으로 넘어감(질문 반복 없음)', turns[2].stage === 4 && turns[2].candidates.length === 3 && turns[2].reply.includes('이 중 마음에 드는 이름이 있으세요?'), turns[2].reply);
  check('3번 답: 추천 이름 3개 모두 pet-names.json 출신', turns[2].candidates.length === 3 && turns[2].candidates.every((n) => PET_NAME_SET.has(n)), turns[2].candidates.join(', '));
  check('4번 답: 항의에 한 문장 사과', turns[3].reply.includes('죄송해요') && (turns[3].reply.match(/죄송/g) || []).length === 1, turns[3].reply);
  check('4번 답: 다른 이름 3개로 다시 추천', turns[3].candidates.length === 3 && turns[3].candidates.every((n) => PET_NAME_SET.has(n) && !turns[2].candidates.includes(n)), `${turns[2].candidates.join(',')} → ${turns[3].candidates.join(',')}`);
  check('4번 답: 질문 반복 없음(사연·성격·느낌 다시 묻지 않음)', !/어떤 성격인가요|어떤 느낌의 이름|사연이 있나요/.test(turns[3].reply), turns[3].reply);

  /* 전 단계 공통: 모드 고정·사람 코드 미실행·금지 낱말 없음·같은 질문 반복 없음 */
  check('통화 내내 mode=pet 고정', turns.every((t) => t.mode === 'pet') && api.state.namingCallMode === 'pet', turns.map((t) => t.mode).join(','));
  check("'아이'가 나와도 pet 모드 유지", api.wantsPetSubject('아이 방금 말했는데 또 반복하게 해요', '') === true);
  check('사람 작명·사주·한자·성씨 코드 실행 0회', personCalls.length === 0, personCalls.join(','));
  check('모든 답에 사주·한자·성씨·사람 이름 이야기 없음', messages.every((m) => !FORBIDDEN_RE.test(m.text)), messages.filter((m) => FORBIDDEN_RE.test(m.text)).map((m) => m.text).join(' | '));
  const allQuestions = messages.flatMap((m) => askSections(m.text));
  check('전체 대화에 같은 질문 반복 없음', new Set(allQuestions).size === allQuestions.length, allQuestions.join(' / '));
  check('사연 문장을 그대로 인용하지 않음', messages.every((m) => !m.text.includes('그냥 항상 건강하고 오래오래')), messages.map((m) => m.text).join(' | '));

  /* ── 2) '아이'가 첫 답에 나와도 사람 작명으로 넘어가지 않음 ── */
  const humanWordCall = await simulateCall(['아이 같은 성격이에요']);
  check("첫 답 '아이 같은 성격이에요' → mode=pet 유지·다음 질문", humanWordCall.turns[0].mode === 'pet' && humanWordCall.turns[0].stage === 2 && humanWordCall.turns[0].reply.includes('어떤 느낌의 이름이 좋으세요'), humanWordCall.turns[0].reply);
  check("'아이' 답에도 사람 작명 코드 실행 0회", personCalls.length === 0, personCalls.join(','));

  /* ── 3) 먼저 추천을 바라도 질문을 반복하지 않음 ── */
  const quickCall = await simulateCall(['아이 이름 지어줄래요']);
  check("'이름 지어줄래요' → 바로 반려동물 추천, 모드 유지", quickCall.turns[0].mode === 'pet' && quickCall.turns[0].candidates.length === 3 && quickCall.turns[0].candidates.every((n) => PET_NAME_SET.has(n)), quickCall.turns[0].reply);
  check("바로 추천에도 사람 이름 아님·질문 반복 없음", !FORBIDDEN_RE.test(quickCall.turns[0].reply) && !/어떤 성격인가요|어떤 느낌의 이름|사연이 있나요/.test(quickCall.turns[0].reply), quickCall.turns[0].reply);

  /* ── 4) 털색은 따로 묻지 않지만 답에 나오면 반영(사진과 같은 기능 유지) ── */
  const colorCall = await simulateCall(['하얀 털에 조용해요', '귀엽게', '없어요']);
  check('털색 질문은 따로 하지 않음', messages.every((m) => !m.text.includes('털색이나 무늬는 어떤가요')) && colorCall.turns[0].reply.includes('어떤 느낌의 이름이 좋으세요'), colorCall.turns[0].reply);
  check('답에 나온 하얀 털을 저장', JSON.stringify(colorCall.turns[0].state.petAppearanceTags) === JSON.stringify(['하얀']), JSON.stringify(colorCall.turns[0].state.petAppearanceTags));
  const colorTop = colorCall.turns[2].candidates;
  check('하얀 털: 추천 3개 중 하얀 이름 2개 이상', colorTop.filter((n) => (petData.find((x) => x.name === n)?.tags || []).includes('하얀')).length >= 2, colorTop.join(', '));

  /* ── 5) 사진만 있어도 추천에 반영되고 질문 단계를 막지 않음 ── */
  const photo = { label: '주황 털', tags: ['주황'], kind: 'cat' };
  const photoCall = await simulateCall(['장난기 많아요', '귀엽고 깜찍한 느낌', '오래 살았으면 좋겠어요'], { photo });
  check('사진이 있어도 3단계 질문(성격→느낌→사연→추천)', photoCall.turns[0].reply.includes('어떤 느낌의 이름이 좋으세요') && photoCall.turns[1].reply.includes('사연이 있나요') && photoCall.turns[2].candidates.length === 3, photoCall.turns.map((t) => t.stage).join(','));
  check('사진 주황 털: 추천에 주황 이름 2개 이상', photoCall.turns[2].candidates.filter((n) => (petData.find((x) => x.name === n)?.tags || []).includes('주황')).length >= 2, photoCall.turns[2].candidates.join(', '));

  /* ── 6) 구조 확인: 앱 흐름 곳곳에 모드 잠금과 사람 코드 차단이 들어 있는지 ── */
  const startUserTurn = extractFn('startUserTurn');
  const requestReply = extractFn('requestReply');
  const greetingContinuation = extractFn('requestGreetingContinuation');
  check('startCall: pet 모드로 시작하면 beginPetConversation', /startCall\(options = \{\}\)[\s\S]*beginPetConversation\(\)/.test(src));
  check('작명 시트: 고른 모드(pet/person)를 통화 시작에 넘김', src.includes("startCall({ namingMode: jkSheetMode === 'pet' ? 'pet' : 'person' })"));
  check('startUserTurn: pet 통화에서는 받아쓰기 보정·성씨·본관을 읽지 않음', /if \(activeCharacterId === 'jakmyeong' && !isPetCall\(\)\) \{\s*\n\s*text = normalizeJakmyeongSpeech/.test(startUserTurn));
  check('requestReply: pet 통화에서는 사람 프로필·사람 프롬프트를 붙이지 않음', requestReply.includes("petCall ? '' : guestProfileNote()") && requestReply.includes('petCall ? JAKMYEONG_PET_PROMPT : getActiveCharacter().prompt'));
  check('requestGreetingContinuation: pet 통화면 사람 작명 이어말을 만들지 않음', greetingContinuation.includes("activeCharacterId === 'jakmyeong' && namingCallMode === 'pet'") && greetingContinuation.includes('return;'));
  check('pet 프롬프트가 따로 있음', src.includes('const JAKMYEONG_PET_PROMPT = ['));

  /* ── 7) 거절은 직전 추천 3개 안에서만, 단어 속 글자는 이름으로 보지 않음 ── */
  check("'어울리나요' 속 '리나'는 이름으로 보지 않음", api.petTextMentionsName('이름하고 이게 좀 어울리나요', '리나') === false);
  check("'리나는 별로예요'는 이름으로 봄", api.petTextMentionsName('리나는 별로예요', '리나') === true);
  check("'오래는 안 맞아요'는 이름으로 봄", api.petTextMentionsName('오래는 안 맞아요', '오래') === true);

  const rejCall = await simulateCall(['장난기 많아요', '귀엽고 깜찍한 느낌', '오래오래 건강하게 살았으면 좋겠어요']);
  const firstBatch = rejCall.turns[2].candidates;
  api.state.history = api.state.history.concat([{ role: 'user', content: '다른 이름 추천해 주세요' }]);
  await api.namingReferenceNote('다른 이름 추천해 주세요');
  const secondReply = api.state.namingDirectReply;
  const secondBatch = namesInReply(secondReply);
  const oldName = firstBatch.find((n) => !secondBatch.includes(n));
  check('다른 이름 요청 → 직전 추천과 다른 3개', secondBatch.length === 3 && secondBatch.every((n) => PET_NAME_SET.has(n) && !firstBatch.includes(n)), `${firstBatch.join(',')} → ${secondBatch.join(',')}`);
  api.state.history = api.state.history.concat([{ role: 'user', content: `${oldName}은 별로예요` }]);
  await api.namingReferenceNote(`${oldName}은 별로예요`);
  const oldReject = api.state.namingDirectReply;
  check('예전에 보여준 이름을 거절해도 이름 지목 사과 없이 일반 사과', oldReject.includes('죄송해요, 제가 잘못 골랐네요') && !oldReject.includes(`${oldName}은 안 맞`), oldReject);
  const thirdBatch = namesInReply(oldReject);
  const rejectName = thirdBatch[0];
  api.state.history = api.state.history.concat([{ role: 'user', content: `${rejectName}는 별로예요` }]);
  await api.namingReferenceNote(`${rejectName}는 별로예요`);
  const inBatchReject = api.state.namingDirectReply;
  check('직전 추천 3개 중 하나를 거절하면 그 이름을 짚어 사과', inBatchReject.includes(rejectName) && inBatchReject.includes('안 맞겠네요') && inBatchReject.includes('죄송'), inBatchReject);

  /* ── 8) "어울리나요?" 질문은 항의가 아니라 먼저 답한다 ── */
  const suitCall = await simulateCall(['장난기 많아요', '귀엽고 깜찍한 느낌', '오래오래 건강하게 살았으면 좋겠어요', '이름하고 이게 좀 어울리나요']);
  const suitQ = suitCall.turns[3];
  check('"이름하고 이게 좀 어울리나요": "리나" 언급 없음', !suitQ.reply.includes('리나'), suitQ.reply);
  check('"이름하고 이게 좀 어울리나요": 사과 없이 질문에 답함', !suitQ.reply.includes('죄송') && /^(네|아니요|솔직히)/.test(suitQ.reply), suitQ.reply);
  check('질문 뒤에도 pet 모드·추천 단계 유지', suitQ.mode === 'pet' && suitQ.stage === 4, `${suitQ.mode}/${suitQ.stage}`);

  const oldCall = await simulateCall(['순동해요', '귀엽고 깜찍한 느낌', '그냥 항상 건강하고 오래오래 살았으면 좋겠어요', '오래오래 같이 살겠다는 뜻하고 어울리나요?']);
  const oldQ = oldCall.turns[3];
  check('"오래오래 ... 뜻하고 어울리나요?": 사과 없음', !oldQ.reply.includes('죄송'), oldQ.reply);
  check('"오래오래 ... 뜻하고 어울리나요?": 뜻을 풀이한 이름(오래·장수)으로 답함', oldQ.reply.includes('뜻') && /오래오래 함께|오래 건강하게/.test(oldQ.reply) && /오래|장수/.test(oldQ.reply), oldQ.reply);
  check('"오래오래 ... 어울리나요?": 추천한 이름은 모두 pet-names.json 출신', oldQ.candidates.every((n) => PET_NAME_SET.has(n)), oldQ.candidates.join(','));
  check('사연 문장을 그대로 인용하지 않음(질문 답에도)', !oldQ.reply.includes('그냥 항상 건강하고 오래오래'), oldQ.reply);

  /* ── 9) 털색 판별: 주황과 황금·크림 구분, 흰 배경 제외, 옅은 배는 얼룩 아님 ── */
  check('황금빛(201,153,82)은 주황이 아닌 황금', api.classifyPetRgb(201, 153, 82) === '황금', api.classifyPetRgb(201, 153, 82));
  check('진한 귤빛(244,128,44)은 주황', api.classifyPetRgb(244, 128, 44) === '주황', api.classifyPetRgb(244, 128, 44));
  check('크림빛(245,232,205)은 크림', api.classifyPetRgb(245, 232, 205) === '크림', api.classifyPetRgb(245, 232, 205));
  check('진한 갈색(110,75,45)은 갈색', api.classifyPetRgb(110, 75, 45) === '갈색', api.classifyPetRgb(110, 75, 45));

  function makePixels(w, h, paint) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const [r, g, b] = paint(x, y);
        const i = (y * w + x) * 4;
        data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
      }
    }
    return data;
  }
  /* 흰 배경 + 황금빛 털 + 가슴·배의 옅은 크림빛 털(중앙 64% 안에 꽤 넓게) */
  const goldenScene = makePixels(48, 48, (x, y) => {
    const dx = (x - 24) / 18;
    const dy = (y - 24) / 16;
    if (dx * dx + dy * dy > 1) return [255, 255, 255];
    if (x >= 14 && x <= 33 && y >= 22 && y <= 38) return [245, 232, 205];
    return [201, 153, 82];
  });
  const goldenTraits = api.analyzePetPixels(goldenScene, 48, 48);
  check('흰 배경 골든 사진 → 황금 판별', Boolean(goldenTraits) && goldenTraits.tags.includes('황금'), JSON.stringify(goldenTraits));
  check('흰 배경 골든 사진 → 주황·얼룩 없음', Boolean(goldenTraits) && !goldenTraits.tags.includes('주황') && !goldenTraits.tags.includes('얼룩'), JSON.stringify(goldenTraits));
  check('흰 배경 골든 사진 → 문구 "황금색 털"', Boolean(goldenTraits) && goldenTraits.label === '황금색 털', goldenTraits && goldenTraits.label);

  /* 검은 털 + 하얀 무늬(연한 파란 배경)는 얼룩으로 남는다 */
  const patchScene = makePixels(48, 48, (x, y) => {
    const dx = (x - 24) / 19;
    const dy = (y - 24) / 17;
    if (dx * dx + dy * dy > 1) return [200, 220, 235];
    return x < 24 ? [25, 25, 28] : [250, 250, 250];
  });
  const patchTraits = api.analyzePetPixels(patchScene, 48, 48);
  check('검은 털 + 하얀 무늬 → 얼룩 판별', Boolean(patchTraits) && patchTraits.tags.includes('얼룩'), JSON.stringify(patchTraits));

  check('판별 문구: 황금색 털', api.petPhotoLabelFromTags(['황금']) === '황금색 털', api.petPhotoLabelFromTags(['황금']));
  check('판별 문구: 크림색 털', api.petPhotoLabelFromTags(['크림']) === '크림색 털', api.petPhotoLabelFromTags(['크림']));
  check('판별 문구: 황금색 털 + 얼룩 무늬', api.petPhotoLabelFromTags(['황금', '얼룩']) === '황금색 털 + 얼룩 무늬', api.petPhotoLabelFromTags(['황금', '얼룩']));
  check('보정 버튼 선택지에 황금·크림 포함', api.PET_PHOTO_COLOR_CHOICES.includes('황금') && api.PET_PHOTO_COLOR_CHOICES.includes('크림') && api.PET_LOOK_TAGS.includes('황금') && api.PET_LOOK_TAGS.includes('크림'));
  check('사진 털색 보정 버튼 UI(app.js + index.html)', src.includes('function renderJakmyeongPetColors') && indexHtml.includes('id="jk-pet-colors"'));
  check('보정 안내 문구 있음', src.includes('맞나요? 다르면 눌러서 고쳐요'));

  /* ── 10) 이유는 실제로 맞는 것만(이름 뜻·맞는 털색·성격·분위기) ── */
  const goldenDog = { label: '황금색 털', tags: ['황금', '크림'], kind: 'dog' };
  await simulateCall(['활발해요', '귀엽고 깜찍한 느낌', '없어요'], { photo: goldenDog });
  const goldenItem = petData.find((x) => x.name === '골디');
  const darkItem = petData.find((x) => x.name === '밤이');
  const gOpts = api.petReasonOptions(goldenItem, goldenDog);
  const bOpts = api.petReasonOptions(darkItem, goldenDog);
  check('황금 사진: 골디(황금 태그) 이유에 "황금색 털에 어울려요"', gOpts.look.includes('황금색 털에 어울려요'), JSON.stringify(gOpts));
  check('검은 이름(밤이)에는 털색 이유를 붙이지 않음', bOpts.look === '', JSON.stringify(bOpts));
  check('이유 종류에 사연(story)을 넣지 않음', !('story' in gOpts) && !('story' in bOpts) && !api.PET_REASON_FOCUS.includes('story'), Object.keys(gOpts).join(','));
  check('맞지 않는 이유를 petReasonFor가 말하지 않음', api.petReasonFor(darkItem, goldenDog, 0) !== '' && !api.petReasonFor(darkItem, goldenDog, 0).includes('털에 어울려요'), api.petReasonFor(darkItem, goldenDog, 0));

  /* ── 11) 털색을 버튼으로 고치면 다음 추천에 바로 반영 ── */
  const fixPhoto = { label: '주황 털', tags: ['주황'], kind: 'dog' };
  const fixCall = await simulateCall(['활발해요', '귀엽고 깜찍한 느낌', '오래오래 건강하게 살았으면 좋겠어요'], { photo: fixPhoto });
  check('처음 사진 판별이 주황이면 주황 이름 위주', fixCall.turns[2].candidates.filter((n) => (petData.find((x) => x.name === n)?.tags || []).includes('주황')).length >= 2, fixCall.turns[2].candidates.join(','));
  api.prepPhoto.tags = ['황금'];
  api.prepPhoto.label = api.petPhotoLabelFromTags(['황금']);
  check('보정 직후 문구가 황금색 털', api.prepPhoto.label === '황금색 털', api.prepPhoto.label);
  api.state.history = api.state.history.concat([{ role: 'user', content: '다른 이름 추천해 주세요' }]);
  await api.namingReferenceNote('다른 이름 추천해 주세요');
  const fixedReply = api.state.namingDirectReply;
  const fixedBatch = namesInReply(fixedReply);
  const goldenCount = fixedBatch.filter((n) => (petData.find((x) => x.name === n)?.tags || []).includes('황금')).length;
  check('황금으로 고치면 다음 추천에 황금 이름 2개 이상', fixedBatch.length === 3 && goldenCount >= 2, `${fixedBatch.join(',')} | ${fixedReply}`);

  /* ── 11.5) 음성 인식 언어 고정·느낌 단계는 아는 말만 받고 모르면 다시 묻기 ── */
  check('음성 인식 언어 ko-KR 고정', /STT_LANG:\s*'ko-KR'/.test(src) && /recognition\.lang\s*=\s*CONFIG\.STT_LANG/.test(src) && !/recognition\.lang\s*=\s*['"](?!ko-KR)/.test(src));
  check('느낌 단계에서 사용자 말을 그대로 저장하지 않음', !src.includes('petVibe = trimmed.slice'));

  const unheardCall = await simulateCall(['순동해요', 'Time all this', '귀엽고 깜찍한 느낌', '없어요']);
  const uh = unheardCall.turns[1];
  check('"Time all this" → "잘 못 들었어요. 다시 말하거나 버튼을 눌러 주세요"로 다시 물음', uh.reply.includes('잘 못 들었어요. 다시 말하거나 버튼을 눌러 주세요'), uh.reply);
  check('"Time all this" → 엉뚱한 말을 느낌으로 저장하지 않음', uh.state.petVibe === '' && uh.state.petChatStage === 2, `${uh.state.petVibe}|${uh.state.petChatStage}`);
  check('"Time all this" → 사용자 말을 "OOO 느낌" 문장에 끼워 넣지 않음', !uh.reply.includes('Time all this') && !uh.reply.includes('Time all this 느낌') && !/Time/.test(uh.reply), uh.reply);
  check('"Time all this" → 느낌 버튼 칩을 다시 보여 줌', uh.chips.includes('귀엽고 깜찍한 느낌') && uh.chips.includes('잘 모르겠어요') && uh.chips.includes('고급스러운 느낌'), uh.chips.join(','));
  check('다시 말한 "귀엽고 깜찍한 느낌"은 받아들이고 사연 질문으로', unheardCall.turns[2].state.petVibe === '귀여운' && unheardCall.turns[2].state.petChatStage === 3 && unheardCall.turns[2].reply.includes('사연이 있나요'), `${unheardCall.turns[2].state.petVibe}/${unheardCall.turns[2].state.petChatStage} | ${unheardCall.turns[2].reply}`);
  check('모르는 느낌 말("그냥 그런 느낌")도 다시 묻기', api.parsePetVibe('그냥 그런 느낌') === '' && api.parsePetVibe('Time all this') === '' && api.parsePetVibe('귀엽게') === '귀여운' && api.parsePetVibe('고급스러워요') === '고급스러운', `${api.parsePetVibe('그냥 그런 느낌')}|${api.parsePetVibe('귀엽게')}`);
  const unheard2 = await simulateCall(['순동해요', '음.. 그냥 그런 느낌']);
  check('모르는 느낌 말 → 사연 질문으로 넘어가지 않고 다시 물음', unheard2.turns[1].state.petChatStage === 2 && unheard2.turns[1].reply.includes('다시 말하거나 버튼을 눌러 주세요') && !unheard2.turns[1].reply.includes('그냥 그런 느낌'), unheard2.turns[1].reply);
  check('"잘 모르겠어요"는 건너뛰기로 인정해 다음 질문으로', (await simulateCall(['순동해요', '잘 모르겠어요'])).turns[1].state.petChatStage === 3);

  /* ── 12) 이름 목록 정리: 부르기 어색한 이름 제외, 2~3음절 위주, 뜻 풀이 이름 포함 ── */
  const nameSet = new Set(petData.map((x) => x.name));
  check('부르기 어색한 이름 정리(표범·노을빛·해리 없음)', !nameSet.has('표범') && !nameSet.has('노을빛') && !nameSet.has('해리'));
  check('4음절 이름 없음·2~3음절 비율 85% 이상', petData.every((x) => Array.from(x.name).length <= 3) && petData.filter((x) => [2, 3].includes(Array.from(x.name).length)).length / petData.length >= 0.85, `${petData.filter((x) => [2, 3].includes(Array.from(x.name).length)).length}/${petData.length}`);
  check('뜻을 풀이할 수 있는 오래·장수 이름 있음', nameSet.has('오래') && nameSet.has('장수') && /오래/.test(petData.find((x) => x.name === '오래').mood), nameSet.has('오래') ? '' : 'missing 오래');
  check('황금·크림 태그 이름 각각 4개 이상', petData.filter((x) => x.tags.includes('황금')).length >= 4 && petData.filter((x) => x.tags.includes('크림')).length >= 4, `${petData.filter((x) => x.tags.includes('황금')).length}/${petData.filter((x) => x.tags.includes('크림')).length}`);

  console.log(failed ? `FAILED ${failed}` : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error('TEST ERROR:', error && error.stack ? error.stack : error);
  process.exit(1);
});
