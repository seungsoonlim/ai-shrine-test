/* 반려동물 작명 통화를 마이크 없이 문장 목록으로 끝까지 돌려 보는 테스트.
   실행: ai-shrine 폴더에서 `node naming/test-pet-conversation.js`
   통과 기준(작명 선생 검토 요청):
   - 통화 시작 때 pet 모드로 고정되고, '아이' 같은 사람 낱말이 나와도 모드가 바뀌지 않는다
   - pet 모드에서는 사람 작명·사주·한자·성씨 코드가 한 번도 실행되지 않는다
   - 단계는 성격 → 느낌 → 사연 → 추천 순서이고, 같은 질문을 두 번 묻지 않는다
   - 사연 단계에 어떤 말이 들어와도 저장하고 추천으로 넘어간다
   - 추천 뒤 항의에는 한 문장으로 사과하고 다른 이름으로 다시 추천한다 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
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
  'hasBatchim', 'petTagsFromText', 'petMatchTags', 'petStyleOfVibe', 'petStoryHint', 'petTagPhrase',
  'parsePetPersonality', 'parsePetVibe', 'parsePetAppearance', 'petConditionLookTags', 'petAppearanceLabel', 'petLookTags',
  'buildPetNameCandidates', 'petReasonOptions', 'petReasonFor', 'buildPetDirectReply',
  'buildPetQuestionReply', 'petQuestionChips', 'petPreviewChips', 'petNextQuestion', 'detectPetKind',
  'beginPetConversation', 'isPetCall', 'wantsPetSubject', 'petTurnResult', 'petReferenceNote', 'namingReferenceNote',
];
const constNames = [
  'PET_LOOK_TAGS', 'PET_REASON_FOCUS', 'PET_SKIP_RE', 'PET_OBJECTION_RE', 'PET_COMPLAINT_RE',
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
      petChatStage, petPersonality, petVibe, petAppearanceTags, petStory, petShownNames, petSkipped, lastPetCard, history,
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
  buildPetNameCandidates, buildPetDirectReply, petConditionLookTags,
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

  console.log(failed ? `FAILED ${failed}` : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error('TEST ERROR:', error && error.stack ? error.stack : error);
  process.exit(1);
});
