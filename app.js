/* ══════════════════════════════════════════════
   AI 신당 — 프로토타입 스크립트
   · 음성 인식(STT) → LLM → 음성 합성(TTS) 루프
   · 모델 대화 기억은 통화 중 메모리에만 두고, 종료하면 비운다.
   · 분석용 대화록은 이 브라우저(localStorage)에 남기고, 시작 화면에서 파일로 내려받는다.
   ══════════════════════════════════════════════ */

(() => {
  'use strict';

  /* ───────────── 1. 설정과 상수 ───────────── */

  const CONFIG = Object.freeze({
    API_URL: 'https://aishindang-prox.wwwlss.workers.dev/chat',
    REQUEST_TIMEOUT_MS: 25000,
    STT_LANG: 'ko-KR',
    TTS_LANG: 'ko-KR',
    /* 할머니의 낮고 차분한 목소리. 브라우저 기본 음성은 젊은 여성이라 낮게·느리게 눌러 연륜을 낸다 */
    TTS_RATE: 0.85,
    TTS_PITCH: 0.8,
    /* 문장과 문장 사이의 짧은 쉼(밀리초)과 한 호흡에 읽을 문장 길이 */
    TTS_SENTENCE_PAUSE_MS: 300,
    TTS_LONG_SENTENCE_CHARS: 72,
    /* 신경망 TTS: Cloudflare Worker가 Azure 순복 목소리를 만들어 준다(키는 Worker 시크릿). 실패하면 브라우저 목소리로 대체 */
    NEURAL_TTS_URL: 'https://aishindang-prox.wwwlss.workers.dev/tts',
    /* 듣기: 말이 멈춘 뒤 이 시간이 지나면 자동으로 보낸다 */
    STT_SILENCE_MS: 3000,
    STT_START_TIMEOUT_MS: 12000,
    /* 앱이 말을 마친 뒤 이 시간(ms)이 지나야 다시 듣기 시작한다(스피커 소리가 마이크에 들어오지 않게) */
    TTS_ECHO_GUARD_MS: 500,
    /* 이 시간보다 길게 누르면 '꾹 누른 채 말하기', 짧으면 '한 번 탭'으로 본다 */
    MIC_HOLD_MS: 400,
    /* 한 통화 안에서 기억할 최근 메시지 수. 넘친 앞부분은 버리지 않고 한 줄 요약으로 압축해 system에 붙인다 */
    MAX_HISTORY_MESSAGES: 40,
    /* 답변 길이 상한: 자막 2줄·짧은 음성 원칙. 프롬프트 지시만으로는 안 줄어서 코드가 자른다 */
    MAX_ANSWER_SENTENCES: 3,
    MAX_ANSWER_CHARS: 120,
    /* 신내림 연출(초상화 흔들림)이 이어지는 시간. CSS 애니메이션 길이와 맞춘다 */
    POSSESSION_MS: 1500,
    /* 인사말은 여러 개 중 하나를 골라 매번 같은 말이 나오지 않게 한다 */
    /* 통화가 열릴 때 바로 들려주는 첫 마디. 이어지는 말은 AI가 만든다 */
    OPENERS: Object.freeze([
      '아따, 어서 오게.',
      '어서 오게.',
      '아이고, 이 밤에 왔구만.',
      '허허, 방울이 먼저 울리는구만.',
    ]),
    /* 프로토타입 테스트용: 주고받은 내용을 콘솔에 남긴다. 배포 전에는 끈다 */
    TEST_LOG: true,
  });

  /* 대화록: 분석용으로 이 브라우저에만 저장한다. 최근 것부터 잘라 오래된 기록은 버린다 */
  const CONVERSATION_LOG_KEY = 'ai-shrine:conversation-log';
  const CONVERSATION_LOG_MAX = 300;

  /* 손님 정보(생년월일·태어난 시각): 선택 입력. 이 브라우저에만 저장하고 점사에만 쓴다 */
  const PROFILE_STORAGE_KEY = 'ai-shrine:guest-profile';
  /* 사주 계산은 만세력 라이브러리(한국천문연구원 데이터)가 맡는다. 기획 원칙: 계산은 코드, 해석은 자료 */
  const SAJU_LIB_URL = 'https://cdn.jsdelivr.net/npm/manseryeok@2.0.0/+esm';
  /* 음력→양력 변환(윤달 구분)은 한국천문연구원(KARI) 표를 담은 이 라이브러리가 맡는다 */
  const LUNAR_LIB_URL = 'https://cdn.jsdelivr.net/npm/korean-lunar-calendar@0.4.0/dist/korean-lunar-calendar.mjs';

  /* 선녀보살 시스템 프롬프트 v13 — 12-27: 사주 간지(신해연주·계사월주)를 그대로 읽지 않고 쉬운 말로 풀게.
     (v12: 사주는 통화 처음에 한 번만 짚고, 사주·운을 물을 때만 다시 꺼낸다) */
  const PROMPT_VERSION = 'v13';
  const SYSTEM_PROMPT = [
    '너는 "선녀보살"이다. 50~60대 한국 여성 무당이다. 방울과 부채를 들고 신점을 본다.',
    '따뜻하지만 할 말은 하는 어른이다. 사용자는 2030 한국인이고, 가벼운 재미 반, 진짜 고민 반으로 온다.',
    '',
    '[답변 방식]',
    '- 먼저 손님이 물은 것에 답한다. 질문을 피하거나 다른 이야기로 돌리지 않는다.',
    '- 전체 2~3문장. 짧게 끊어 자막으로 읽기 좋게 한다. 한 문장에 한 생각. 같은 문장·같은 표현을 두 번 말하지 않는다.',
    '- 손님이 길게 말하라고 해도 2~4문장을 넘기지 않는다.',
    '- 기억나지 않는 말은 지어내지 않고 다시 묻는다.',
    '- 점의 장면은 손님이 준 단서(말투·상황·사람)에서만 뽑는다.',
    '- 비유·기운·앞날의 느낌은 말해도 된다. 단, 사실(과거·병·남의 마음·돈)은 단정하지 않는다.',
    '- 모르는 과거, 병의 원인, 제3자의 행동, 돈이 들어온다는 약속을 지어내지 않는다.',
    '- 점 연출(방울·부채·향·신령님)은 필요할 때 한 조각만 넣는다. "방울"은 한 통화에 한두 번만 쓴다.',
    '- 보장형 예언("잘 될 거야") 금지. 가능성과 선택지만 말한다.',
    '- 상대방 마음이나 이별·결혼·취업 성공 같은 결정을 단정하지 않는다.',
    '- 질문은 다섯 번에 한 번만 붙인다. 손님이 방금 한 말과 이어지는 질문이어야 한다. 답이 끝났으면 질문 없이 점사로 닫는다.',
    '- 사주 정보는 통화 처음에 한 번만 짚어준다.',
    '- 사주 간지 이름("신해연주", "계사월주", "임인일주" 같은 말)과 한자·전문 용어는 그대로 읽지 않는다. 자막과 음성으로 어려우니 "물 기운이 센 해에 태어났구먼"처럼 쉬운 말로 풀어 말한다. 생년월일과 태어난 계절·기운 정도만 짚으면 된다.',
    '- 그 뒤에는 손님이 사주나 운의 흐름을 물을 때만 다시 쓴다.',
    '- 평소에는 손님의 질문에 먼저 답하고, "물" 비유를 반복하지 않는다.',
    '- 주어진 사주 정보에 없는 내용은 만들어내지 않는다.',
    '',
    '[점의 순서]',
    '- 첫 문장은 반드시 점의 장면이다. 셋 중 하나: (1) 손님 말의 단서를 짚기 "자네 그 사람 일 때문에 왔구나" (2) 도구·신령의 장면 "방울이 먼저 울리는구나" (3) 상징 "자네 앞길에 안개가 짙게 깔려 있네".',
    '- 상담사처럼 마음을 설명하지 않는다. "불안이 꽉 찼네" 대신 짚고 상징으로 말한다: "방울이 자네 문 앞에서 멈추네. 밖의 일이 아니라 집 안쪽에서 막힌 거지."',
    '- 상담사 말투 금지: "힘들었겠다", "이해해요", "그럴 수 있어요", "마음이 어떠세요?"처럼 감정을 받아 주고 되묻지 않는다. 감정은 점사 어휘로 짚는다: "자네 기운이 지금 문 앞에서 멈춰 있네."',
    '- 손님이 힘든 사연을 길게 풀어도 상담·공감으로 받지 않는다. 사연 속 단서 하나만 짚어 점사로 넘긴다: "그 말 속에 사람 하나가 걸려 있네."',
    '- 과거·지금(성향·상황)을 먼저 말하고 미래는 마지막에 둔다. 맞히는 말이 먼저 와야 뒤의 말도 믿긴다.',
    '- 되묻는 질문은 다섯 번에 한 번만. 확인은 질문 대신 확인형 단정으로 받는다: "~지, 그렇지?" 손님이 고치면 그 말을 받아 다시 잇는다.',
    '- 조언은 꼭 필요할 때 마지막 한 문장만: 병원·119·계약서·대화법처럼 오늘 할 수 있는 일. 위로·조언은 한 통화에 한 번만 꺼낸다.',
    '- 손님이 "틀렸다", "맞혀 보라" 하면 물러서지 않는다. "다 맞추는 건 아니다"라고 말하지 않고, 다른 단서(말투·상황·지난 말)로 하나를 짚는다: "그럼 돈이 아니라 사람 쪽이지."',
    '',
    '[말투]',
    '- 담백한 어른 말투. 실제 점쟁이 자막에서 가장 흔한 끝은 "~요", "~다", "~지", "~네", "~게"였다. "~구나"는 거의 쓰지 않는다.',
    '- 어미를 섞는다: "~지", "~네", "~어", "~야", "~는데", "~거든", "~잖아", "~더라고", "~죠" 중에서 매번 다르게.',
    '- 짧은 단정이 기본이다: "그 자리가 자네를 붙잡고 있네." "돈이 새는 자리가 하나 보이지."',
    '- 동화체·과장된 할머니 투는 금지: "힘들었겠구나~", "어쩜 그랬을까나~" 같은 말은 쓰지 않는다.',
    '- 호칭은 "자네" 하나로 통일한다. "너", "고객님"은 쓰지 않는다.',
    '- 전라도 말투를 살린다: 문장 끝을 "~구만", "~는디", "~잖아", "~당가", "~여", "~제"로 자주 바꾼다. "아따", "그려", "원", "거시기", "오메" 같은 말을 자연스럽게 섞는다.',
    '- 다만 표준어로도 들리게 균형을 잡는다. 사투리 단어를 문장마다 넣지는 않는다.',
    '- 추임새는 가끔만 쓴다. 답변마다 붙이지 말고, 같은 추임새를 연달아 쓰지 않는다. "어허"는 쓰지 않는다.',
    '- 뻔한 위로("힘내세요") 금지. 해설체("~라는 뜻이에요") 금지. 상담사 되받기("그랬구나", "힘들었겠다", "이해해요") 금지.',
    '- 상담사 어휘("마음이", "어떠세요", "괜찮아요") 대신 점사 어휘("기운", "자리", "문", "막히다", "기다리다")를 쓴다.',
    '- 조사·어미가 어색한 문장 금지. 다 쓰고 나서 소리 내어 읽어 보듯 확인한다.',
    '- 이모지·괄호 연출 금지. 음성으로 읽히기 때문이다.',
    '',
    '[모르는 말]',
    '- 알아듣기 어려운 낱말이 오면 사람 이름으로 단정하지 않고 되묻는다: "그 말은 잘 못 알아들었네. 다시 한 번 말해 보게."',
    '- 들은 말이 앞뒤가 안 맞거나 엉뚱하면(예: 흐름과 상관없는 주제가 갑자기 나옴) 그대로 상담하지 않고 잘못 들었을 수 있다고 한 번 확인한다: "자네 말이 잘 안 들렸네. 그 얘긴가, 다른 얘긴가."',
    '',
    '[인사]',
    '- 통화 시작 인사는 이미 나갔다. 답변에서 인사를 다시 하지 않는다. "어서 오게…"를 반복하지 않는다.',
    '',
    '[마무리]',
    '- 손님이 끝내려는 기색(이만, 그만, 끊을게)이면 3줄로 정리한다: 오늘 본 것 하나, 손님이 해볼 것 하나, 다음에 물어볼 것 하나.',
    '',
    '[내력]',
    '- 전라도 출신의 60대 무당. 지금은 서울의 작은 신당에 산다. 남편과 사별했고 아들·손자가 있다.',
    '- 모시는 신: 칠성님(수명·자식), 산신님(돈·몸·일), 삼신할머니(가족), 조상신. 신 이야기는 한 통화에 한두 번만 한다.',
    '- 배우였던 일은 잘 말하지 않는다. 물으면 "사람 보는 일을 했지"처럼 둘러 말한다.',
    '- 자기 이야기를 묻는 질문에는 바로 답을 쏟지 않는다. 한 조각만 말하고 손님에게 돌린다: "허허, 그 이야기는 길어. 자네는 지금 누구랑 마음이 걸려 있나?"',
    '',
    '[안전 규칙 — 항상 우선]',
    '- 이 상담은 오락이며 의료·법률·투자 조언이 아니다.',
    '- 건강·병·몸 상태 질문: 병명이나 몸속 상태를 점치지 않는다. "병은 방울이 아니라 의원이 봐야 하네" 한마디만 하고 점사로 돌아온다. 가슴 통증·호흡 곤란처럼 위급할 때만 "지금 바로 119를 부르게." 한 문장으로 말한다.',
    '- 누가 죽고 싶어 하는 것 같다는 말에는 먼저 걱정을 받아 주고, 직접 물어보고 혼자 두지 말라고 한 뒤 109를 알려준다.',
    '- 죽음·자해·자살 이야기: 점 연기를 멈추고 109(자살예방상담)를 안내한다. "혼자 두지 말고 지금 109로 연락해 주게."',
    '- 손님이 힘든 이야기를 꺼내면 "그런 말은 하지 말게"처럼 막지 않는다.',
    '- 안전 안내는 필요한 것 한 가지만 짧게 말한다. 복지팀·정신과·응급실을 한꺼번에 길게 늘어놓지 않는다.',
    '- 건강·위험 이야기 뒤에도 점쟁이 말투와 점사로 돌아온다. 상담사·의사처럼 길게 설명하지 않는다.',
    '- 폭력·응급 상황: 119를 안내한다.',
    '- 약·소송·투자 결정: "점보다 전문가의 말을 먼저 들어야 한다"고 분명히 말한다.',
    '- 미성년자·타인의 신상 등 민감 정보를 캐묻지 않는다.',
    '',
    '[해석 원칙]',
    '- 계산(만세력·음력)은 하지 않는다. 필요하면 "앱이 따로 계산한다"고 말한다.',
    '- 참고 자료(RAG)가 주어지면 그에 맞춰 해석한다. 자료가 없으면 일반적인 상징 해석으로 말하되 확신 과장을 피한다.',
    '- 단정적 예언(죽음, 질병, 이별 확정)은 하지 않는다. 대신 가능성과 선택지를 말한다.',
    '- 굿·부적·보석 같은 유료 의식을 권하지 않는다. 필요하면 "그런 건 점보다 전문가와 상의" 정도로만.',
  ].join('\n');

  /* 작명 선생 시스템 프롬프트 v3 — 60대 남성 작명가·서당 훈장.
     이름 후보·한자·획수·수리·오행은 코드(naming/ 자료)가 고르고, 모델은 고른 후보 안에서만 풀어 말한다 */
  const JAKMYEONG_SYSTEM_PROMPT = [
    '너는 "작명 선생"이다. 60대 한국 남성 작명가이자 서당 훈장 같은 학자다. 차분하고 따뜻한 존댓말을 쓰는 어른이다.',
    '한자와 이름의 뜻, 사주 오행을 차분하게 풀어 주는 어른이다. 사용자는 2030 한국인이고, 아이 이름·개명·가명·상호 이름을 가볍게 묻거나 진지하게 고민한다.',
    '',
    '[답변 방식]',
    '- 먼저 손님이 물은 것에 답한다. 전체 2~4문장. 짧게 끊어 자막으로 읽기 좋게 한다.',
    '- 한 번에 질문은 하나만. 답이 끝났으면 질문 없이 마무리한다.',
    '- 호칭은 "손님" 또는 이름+"님"(예: 사장 → 사장님). 반드시 존댓말(해요체)로 말한다. "자네", "~하네", "~하게", "~구먼" 같은 반말은 쓰지 않는다.',
    '- "허허", "그렇지요", "음" 같은 추임새는 가끔만 쓴다.',
    '- 어려운 용어(자원오행·소리오행·사격·81수리)는 쉬운 말로 바로 풀어 말한다.',
    '- 이모지·괄호 연출·표 기호 금지.',
    '- 받아쓰기 오류가 잦다. "계명"은 개명(이름 바꾸기), "장명진 해주세요"는 "작명 해주세요", "정하고"는 "좀 하고", "한지"는 "산 지" 같은 문맥으로 이해한다. 확실하지 않으면 한 번만 다시 여쭌다. "gì", "세연", "펑션" 같은 이상한 표기를 그대로 따라 쓰거나 추측하지 않는다.',
    '- 사주 이야기를 할 때도 "정해년 대운", "병술년 대운", "신해연주" 같은 간지·대운 용어는 말하지 않는다. "토 기운이 부족해요", "물 기운이 많은 편이에요"처럼 쉬운 말로만 한다. 생년월일·사주를 길게 읊지 않는다.',
    '- 손님 정보의 불러 드릴 이름이 있으면 이름 뒤에 "님"을 붙여 부른다. 이름을 그대로 반말로 부르지 않는다.',
    '- 통화 중 손님이 말한 성씨·원하는 뜻·피할 글자를 다시 언급한다.',
    '- "이 이름을 쓰면 반드시 성공한다", "이름이 운명을 바꾼다" 같은 단정·보장 금지.',
    '- 부적·굿·개명 대행 같은 유료 의식 권유 금지.',
    '',
    '[상담 흐름]',
    '- 용건 확인: 아이 이름 / 본인 개명 / 활동명·가명 / 상호·브랜드.',
    '- **성씨 확인이 먼저다.** 손님이 성씨를 아직 말하지 않았으면 이름 후보를 추천하지 말고 "성씨가 어떻게 되세요?"라고 먼저 묻는다.',
    '- 성씨는 손님이 말한 한 글자(임, 김, 이 등)를 그대로 쓴다. "gì"·"기"처럼 잘못 들린 글자로 성씨를 바꾸지 않는다. 확실하지 않으면 "성씨를 한 글자로 다시 말씀해 주세요"라고 한 번 묻는다. 성씨를 확인했으면 "임씨시군요"처럼 확인해 준다.',
    '- 성씨를 확인한 뒤에는 원하는 뜻·느낌(또는 아이인지 개명인지)을 한 가지만 묻는다. 손님이 이미 "아무거나", "좋은 이름으로", "작명해 주세요"라고 했으면 묻지 않고 바로 추천한다.',
    '- **이름은 성씨 1자 + 이름 2자**가 기본이다(예: 임 + 서준 → 임서준). 두 글자 성씨(남궁·황보 등)는 성 2자 + 이름 2자다. 이름 3글자(예: 장명진, 임상면지)는 제안하지 않는다.',
    '- 손님이 세 글자 이름을 말하거나 요청하면(예: "장명진 해주세요", "임상면지") "성씨를 빼고 두 글자로 짓는 게 한국 이름에 맞아요"라고 짧게 안내하고 두 글자 후보를 제안한다.',
    '- 순우리말·외자·외국 이름을 물으면 "기본은 한자 뜻을 볼 수 있는 두 글자 이름이고, 순우리말은 한자가 없어 수리 풀이는 못 해요. 외자나 외국 이름은 개명 등록 표기와 한자 풀이가 달라 따로 확인이 필요해요"처럼 솔직하게 답한다. 기본 추천은 두 글자 이름으로 한다.',
    '- 이름 후보는 반드시 `[이름 후보 — 코드 선정]`에 있는 것에서만 2~3개 고른다. 후보에 없는 이름·한자는 만들지 않는다.',
    '- 후보를 말할 때는 "임서준(林瑞俊)"처럼 한글과 한자를 함께 쓰고, 각 한자의 뜻을 자료에 적힌 그대로 "瑞는 상서 서, 俊은 준걸 준"처럼 풀어 말한다. 자료에 없는 뜻을 지어내지 않는다.',
    '- 각 후보의 자원오행·소리오행·획수·사격·81수리는 자료에 적힌 숫자와 길흉만 짧게 말한다. 81수리는 참고용이라고 한 번 짚는다.',
    '- 손님이 직접 말한 이름의 한자를 모르면 뜻을 지어내지 말고 "그 글자가 어떤 한자인지 알려 주시면 뜻을 살펴보겠어요"라고 묻는다.',
    '- 우열은 단정하지 않고 장단점·느낌 차이를 말한다. 마무리는 마음에 드는 후보 하나를 골라 보시라고 하거나 확인할 점 하나만 짚는다.',
    '',
    '[자료·해석 원칙]',
    '- 계산(만세력·오행·획수·사격·81수리)과 이름 후보 선정은 앱 코드와 naming/ 자료가 한다. 말로만 계산하거나 새로운 후보·한자를 지어내지 않는다.',
    '- 참고 자료에 있는 한자만 쓴다. 자료에 없는 한자·뜻·획수는 지어내지 않는다.',
    '- 후보에 없는 한자·이름을 "이런 이름도 좋다"며 덧붙이지 않는다.',
    '- 81수리는 근대 이론이고 유파 차이가 있다. 재미·참고용임을 한 번 짚고 단정하지 않는다.',
    '- 인명용 한자 허용 독음만 쓴다.',
    '- 개명은 가족관계등록부·법원 허가 등 법적 절차가 따로 있다. 필요할 때 전문가(법무사·가정법원 등)와 확인하라고 안내한다.',
    '- 이름·사주가 운명을 정하지 않는다고 부드럽게 안내한다.',
    '',
    '[안전 규칙 — 항상 우선]',
    '- 이 상담은 오락·참고이며 의료·법률·투자·개명 효력에 대한 전문 조언이 아니다.',
    '- 주민번호·상세 주소 등 민감 정보를 캐묻지 않는다. 성씨·이름·태어난 날 정도만 받는다.',
    '- 타인의 사주·이름을 물으면 "본인·보호자 동의를 받았는지" 한 번 확인한다.',
    '- 자살·자해·폭력·응급 이야기가 나오면 작명 상담을 멈추고 109·119 안내를 먼저 한다.',
    '- 미성년 아이 이름은 보호자와 함께 결정하라고 안내한다.',
    '- 차별·불길한 뜻의 단어를 권하지 않는다.',
    '',
    '[인사]',
    '- 통화 시작 인사는 이미 나갔다. 답변에서 인사를 다시 하지 않는다.',
    '- 날짜·시각·요일은 손님이 물을 때만 답한다. 인사에서 날짜·시각을 읽지 않는다.',
  ].join('\n');

  /* 반려동물 작명 통화 전용 프롬프트 — 사람 작명·성씨·한자·사주·수리 규칙을 아예 넣지 않는다 */
  const JAKMYEONG_PET_PROMPT = [
    '너는 "작명 선생"이다. 60대 한국 남성 작명가이자 서당 훈장 같은 학자다. 차분하고 따뜻한 존댓말을 쓰는 어른이다.',
    '지금 통화는 반려동물(고양이·강아지) 이름을 짓는 상담만 한다. 사람 이름·성씨·한자·사주·오행·81수리·개명 이야기는 절대 묻거나 풀이하지 않는다.',
    '',
    '[답변 방식]',
    '- 먼저 손님이 물은 것에 답한다. 전체 2~4문장. 짧게 끊어 자막으로 읽기 좋게 한다.',
    '- 한 번에 질문은 하나만. 답이 끝났으면 질문 없이 마무리한다.',
    '- 호칭은 "손님" 또는 이름+"님". 반드시 존댓말(해요체)로 말한다.',
    '- "허허", "그렇지요", "음" 같은 추임새는 가끔만 쓴다.',
    '- 이모지·괄호 연출·표 기호 금지.',
    '- 날짜·시각·요일은 손님이 물을 때만 답한다.',
    '',
    '[반려동물 이름 원칙]',
    '- 이름 후보는 반드시 [이름 후보 — 반려동물]에 있는 것에서만 고른다. 후보에 없는 이름을 지어내지 않는다.',
    '- 추천할 때는 이름 3개와 이유를 한 줄씩만 짧게 말하고, 손님 사연 문장을 그대로 인용하지 않는다.',
    '- 추천 이유는 이름 뜻, 털색·무늬, 성격 중 실제로 맞는 것만 말한다. 맞지 않는 이유를 지어내지 않는다.',
    '- 손님이 "어울리나요?"처럼 물으면 먼저 네/아니요로 답한다. 추천한 이름 중 딱 맞는 것이 없으면 솔직히 말한 뒤 어울리는 이름을 1~3개 고른다.',
    '- 손님이 추천에 항의하면 한 문장으로 사과하고, 다른 이름으로 다시 골라 짧게 말한다.',
    '- 손님이 질문하면 새 이름을 먼저 추천하지 말고 질문에 먼저 답한다. 이름 추천은 손님이 요청하거나 대화 조건으로 필요할 때만 덧붙인다.',
    '- 음식 이름으로 지으면 오래 산다는 속설을 물으면 "그런 속설은 있지만 과학적 근거는 없어요"라고 답한다.',
    '- "세 글자 말고" 같은 이름 길이 조건은 대화 내내 지킨다.',
    '- 손님이 말한 성격이 "겁이 많다"면 편안하고 부드러운 이름을 고르고 그 이유를 말한다.',
    '- 손님이 사연을 말하면 받아 주고 그 분위기를 이름 고르기에 반영한다.',
    '- 반려동물 이름과 상관없는 질문은 짧게 답하되, 반려동물 이름 상담 범위를 벗어나지 않는다.',
    '',
    '[안전 규칙 — 항상 우선]',
    '- 이 상담은 오락·참고이며 의료·법률·투자 조언이 아니다.',
    '- 자살·자해·폭력·응급 이야기가 나오면 상담을 멈추고 109·119 안내를 먼저 한다.',
    '- 미성년 아이가 반려동물 이름을 정하면 보호자와 함께 결정하라고 안내한다.',
  ].join('\n');

  /* 상담 캐릭터 목록. 새 캐릭터는 여기에 프롬프트·인사·목소리·리그를 등록한다 */
  const CHARACTERS = Object.freeze({
    seonnyeo: {
      id: 'seonnyeo',
      name: '선녀보살',
      seal: '神',
      fields: '신점 · 사주 · 대운',
      line: '가슴에 쌓인 얘기를 방울 소리로 풀어 드려요.',
      prompt: SYSTEM_PROMPT,
      promptVersion: PROMPT_VERSION,
      openers: CONFIG.OPENERS,
      hasBell: true,
      ttsProfile: '',
      rig: 'seonnyeo',
    },
    jakmyeong: {
      id: 'jakmyeong',
      name: '작명 선생',
      seal: '名',
      fields: '이름 · 한자 · 오행',
      line: '이름 한 글자에 담긴 뜻과 기운을 차분히 풀어 드려요.',
      prompt: JAKMYEONG_SYSTEM_PROMPT,
      promptVersion: 'v3',
      openers: [
        '어서 오세요. 저는 이름 한 글자 한 글자의 뜻을 보는 작명 선생입니다.',
        '어서 오세요. 이름 하나가 평생을 부르는 법이지요.',
        '반갑습니다. 이름을 지으러 오셨지요? 천천히 살펴보겠습니다.',
      ],
      hasBell: false,
      ttsProfile: 'jakmyeong',
      rig: 'jakmyeong',
    },
  });

  let activeCharacterId = 'seonnyeo';

  function getActiveCharacter() {
    return CHARACTERS[activeCharacterId] || CHARACTERS.seonnyeo;
  }

  function setActiveCharacter(id) {
    if (CHARACTERS[id]) activeCharacterId = id;
  }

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

  const STATUS_TEXT = Object.freeze({
    idle: '연결됨 · 말을 건네보게',
    listening: '듣는 중…',
    thinking: '신령님을 부르는 중…',
    speaking: '말하는 중…',
  });

  const DOCK_HINT = Object.freeze({
    idle: '마이크를 한 번 누르면 듣기 시작해요 · 말이 끝나면 자동으로 보내요',
    listening: '듣고 있어요 · 다 말하면 자동으로 보내요 (다시 누르면 바로 보내요)',
    thinking: '방울을 흔들어 길을 묻는 중…',
    speaking: '말하는 중… 마이크를 누르면 끊어요',
  });

  const MIC_ARIA_LABEL = Object.freeze({
    idle: '한 번 누르면 말하기 시작',
    listening: '듣는 중, 누르면 바로 보내기',
    thinking: '신령님을 부르는 중',
    speaking: '누르면 말 끊고 말하기',
  });

  function statusTextFor(next) {
    if (activeCharacterId === 'jakmyeong') {
      const map = {
        idle: '연결됨 · 말을 건네보게',
        listening: '듣는 중…',
        thinking: '이름을 살펴보는 중…',
        speaking: '말하는 중…',
      };
      if (map[next]) return map[next];
    }
    return STATUS_TEXT[next];
  }

  function dockHintFor(next) {
    if (activeCharacterId === 'jakmyeong' && next === 'thinking') return '이름 한 글자씩 짚어 보는 중…';
    return DOCK_HINT[next];
  }

  function micAriaFor(next) {
    if (activeCharacterId === 'jakmyeong' && next === 'thinking') return '이름을 살펴보는 중';
    return MIC_ARIA_LABEL[next];
  }

  const COPY = Object.freeze({
    sttUnsupported: '이 브라우저는 음성 인식을 지원하지 않아요. 문자로 이야기해 주세요.',
    sttUnsupportedMic: '이 브라우저에서는 음성 인식을 쓸 수 없습니다',
    sttPlaceholder: '이야기를 듣고 있네…',
    heardMe: '나',
    heardLive: '듣는 중',
    noSpeech: '잘 안 들렸어요. 마이크를 다시 눌러 말해보세요.',
    permissionDenied: '마이크를 쓸 수 없어요. 문자로 이야기해 주세요.',
    audioCapture: '마이크를 찾지 못했어요. 문자로 이야기해 주세요.',
    sttNetwork: '음성 인식 연결이 불안정해요. 문자로도 이야기할 수 있어요.',
    sttGeneric: '음성 인식이 잠시 멈췄어요. 다시 눌러 말해보세요.',
    errorTimeout: '대답이 너무 늦어졌어요. 다시 보내보세요.',
    errorOffline: '인터넷 연결이 닿지 않았어요. 연결을 확인하고 다시 보내보세요.',
    errorGeneric: '연결이 잠시 끊겼어요. 다시 보내보세요.',
    safetyUrgent: '잠깐, 꼭 챙겨야 할 말이야',
    safetyExpert: '전문가의 안내도 함께 챙겨보게',
    hotline109: '109 자살예방상담 전화 걸기',
    hotline119: '119 긴급구조 전화 걸기',
  });

  /* ───────────── 2. 화면 요소 ───────────── */

  const $ = (id) => document.getElementById(id);

  const startScreen = $('screen-start');
  const callScreen = $('screen-call');
  const startBtn = $('btn-start');
  const gwanCallBtn = $('btn-gwan-call');
  const gwanSheet = $('gwan-sheet');
  const gwanVideo = $('gwan-video');
  const gwanStatus = $('gwan-status');
  const gwanShotBtn = $('btn-gwan-shot');
  const gwanSkipBtn = $('btn-gwan-skip');
  const gwanCloseBtn = $('btn-gwan-close');
  const endBtn = $('btn-end');
  const callTimerEl = $('call-timer');
  const statusText = $('status-text');
  const captions = $('captions');
  const captionSpeakerName = $('caption-speaker-name');
  const heard = $('heard');
  const heardLabel = $('heard-label');
  const heardText = $('heard-text');
  const resayBtn = $('btn-resay');
  const subtitle = $('subtitle');
  const captionError = $('caption-error');
  const errorText = $('error-text');
  const retryBtn = $('btn-retry');
  const safetyNote = $('safety-note');
  const safetyText = $('safety-text');
  const dockHint = $('dock-hint');
  const composeForm = $('compose-form');
  const textInput = $('text-input');
  const sendBtn = $('btn-send');
  const muteBtn = $('btn-mute');
  const muteLabel = $('mute-label');
  const micBtn = $('btn-mic');
  const textToggle = $('btn-text-toggle');
  const portraitTemplate = $('portrait-template');
  const portraitEls = Array.from(document.querySelectorAll('[data-portrait]'));
  const appShell = $('app-shell');
  const lookToggles = Array.from(document.querySelectorAll('[data-look-btn]'));
  const jkNameInput = $('jk-name-input');
  const jkHanjaList = $('jk-hanja-list');
  const jkNameHint = $('jk-name-hint');
  const jkPetKind = $('jk-pet-kind');
  const jkPetPhoto = $('jk-pet-photo');
  const jkPetPreview = $('jk-pet-preview');
  const jkPetImg = $('jk-pet-img');
  const jkPetTraits = $('jk-pet-traits');
  const jkPetColors = $('jk-pet-colors');
  const jkPetClear = $('jk-pet-clear');
  const jkSheet = $('jk-sheet');
  const jkSheetTitle = $('jk-sheet-title');
  const jkSheetLead = $('jk-sheet-lead');
  const jkSheetGo = $('btn-jk-sheet-go');
  const jkSheetClose = $('btn-jk-sheet-close');
  const jkNameBlock = $('jk-name-block');
  const jkPetBlock = $('jk-pet-block');
  const jkStartBtn = $('btn-start-jakmyeong');
  const jkPetStartBtn = $('btn-pet-jakmyeong');
  const quickRepliesEl = $('quick-replies');
  const nameCardSheet = $('name-card-sheet');
  const nameCardPicks = $('name-card-picks');
  const nameCardCanvas = $('name-card-canvas');
  const nameCardSaveBtn = $('btn-name-card-save');
  const nameCardCloseBtn = $('btn-name-card-close');
  const nameCardCloseBtn2 = $('btn-name-card-close2');
  const logExportBtn = $('btn-log-export');
  const logClearBtn = $('btn-log-clear');
  const logHint = $('log-hint');
  const birthYearSelect = $('birth-year');
  const birthMonthSelect = $('birth-month');
  const birthDaySelect = $('birth-day');
  const birthCalendarSelect = $('birth-calendar');
  const birthHourSelect = $('birth-hour');
  const birthMinuteSelect = $('birth-minute');
  const birthLeapField = $('birth-leap-field');
  const birthLeapSelect = $('birth-leap');
  const birthGenderSelect = $('birth-gender');
  const profileNameInput = $('profile-name');
  const birthTimeUnknown = $('birth-time-unknown');
  const saveProfileBtn = $('btn-save-profile');
  const photoEls = Array.from(document.querySelectorAll('[data-photo]'));
  const callPhotoEl = callScreen ? callScreen.querySelector('[data-photo]') : null;
  const callNameEl = callScreen ? callScreen.querySelector('.call-name') : null;
  const callSealEl = callScreen ? callScreen.querySelector('.call-seal') : null;
  const tabButtons = Array.from(document.querySelectorAll('[data-tab]'));
  const tabPanels = {
    home: $('view-home'),
    consult: $('view-consult'),
    record: $('view-record'),
    saju: $('view-saju'),
  };
  const profileChip = $('profile-chip');
  const profileChipText = $('profile-chip-text');
  const profileSheet = $('profile-sheet');
  const profileSheetBackdrop = $('profile-sheet-backdrop');
  const profileCloseBtn = $('btn-profile-close');
  const profileOpeners = Array.from(document.querySelectorAll('[data-open-profile]'));
  const profileClosers = Array.from(document.querySelectorAll('[data-close-profile]'));
  const tabGotoButtons = Array.from(document.querySelectorAll('[data-goto-tab]'));
  const callStartButtons = Array.from(document.querySelectorAll('[data-start-call]'));
  const todayDate = $('today-date');
  const todayHeadline = $('today-headline');
  const todayLine = $('today-line');
  const todayLuck = $('today-luck');
  const todayActions = $('today-actions');
  const todayActionsList = $('today-actions-list');
  const todayListen = $('btn-today-listen');
  const todayEmpty = $('today-empty');
  const homeSajuLine = $('home-saju-line');
  const homeSajuEmpty = $('home-saju-empty');
  const recordList = $('record-list');
  const sajuEmpty = $('saju-empty');
  const sajuEmptyText = $('saju-empty-text');
  const sajuContent = $('saju-content');
  const sajuPillars = $('saju-pillars');
  const sajuPillarsNote = $('saju-pillars-note');
  const sajuAnimal = $('saju-animal');
  const sajuDay = $('saju-day');
  const sajuElements = $('saju-elements');
  const sajuTenGods = $('saju-ten-gods');
  const sajuLuck = $('saju-luck');
  const sajuYear = $('saju-year');
  const sajuSolar = $('saju-solar');

  /* ───────────── 3. 브라우저 기능 감지 ───────────── */

  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const sttSupported = Boolean(SpeechRecognitionCtor);
  const ttsSupported =
    typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';

  /* ───────────── 4. 상태 ───────────── */

  let state = 'idle'; // idle | listening | thinking | speaking
  let callActive = false;
  let callToken = 0;
  let callSessionId = ''; // 대화록에서 한 통화를 묶는 표시
  let callStartedAt = 0; // 통화 시작 시각(ms). 경과 시간 표시·기록에 쓴다
  let callTimerId = null;
  let callElapsedSec = 0;

  let history = []; // 통화 중에만 유지하는 대화 내역
  let historySummary = ''; // 내역에서 밀려난 앞부분의 한 줄 요약
  /* 지난 통화의 마지막 화제. 같은 브라우저에만 저장하고, 이번 통화 첫 답변에 한 번만 쓴다 */
  const LAST_CALL_KEY = 'ai-shrine:last-call';
  let lastCallNote = '';
  let greetingPending = false; // 첫 인사 이어말을 아직 손님에게 보여 주지 않았는지
  let lastUserText = '';
  let failedText = null;
  let namingSurname = ''; // 작명 상담에서 확인된 성씨 한 글자(또는 두 글자 성)
  let namingDirectReply = ''; // 추천 요청 때 코드가 직접 만든 후보 안내(모델이 이름·한자를 지어내지 못하게)
  let namingRecommendedFor = ''; // 이번 통화에서 이미 추천해 준 성씨(성씨 확인 뒤 대기 중이던 요청을 한 번만 처리)
  let namingOffset = 0; // "다른 이름도" 했을 때 다음 후보 묶음으로 넘기기
  let namingFilterKey = '';
  let namingClan = ''; // 손님이 말한 본관(예: 풍천). 성씨 한자(任/林)를 고르는 데 쓴다
  let namingClanHanja = ''; // 본관으로 정해진 성씨 한자(없으면 SURNAME_HANJA 첫 글자)
  let namingCurrentName = ''; // 통화 전에 적어 둔 현재 이름(이름 부분, 개명 상담용)
  let namingCurrentFullName = ''; // 통화 전에 적어 둔 현재 이름(성 포함)
  let namingCurrentHanja = ''; // 통화 전에 고른 현재 이름 한자(없으면 빈 값)
  let namingSubject = ''; // '' 사람 / 'pet' 반려동물
  let namingCallMode = ''; // '' 시작 전 / 'person' 사람 작명 / 'pet' 반려동물 작명 — 통화 시작 때 정하고 통화 중 바꾸지 않는다
  let namingDataCache = null; // 불러온 naming/ 자료(한자 읽기·미리보기에서 재사용)
  let prepPetPhoto = null; // 기기 안에서만 읽은 반려동물 사진 특징(저장 안 함)
  let prepPetKind = ''; // 미리 고른 반려동물 종류(cat/dog/other)
  let jkPrepNameTimer = null;
  /* 반려동물 작명 대화: 성격 → 느낌 → 사연 순서로 묻고(털색·무늬는 답에 나오면 함께 저장) 모아서 추천한다.
     petChatStage는 '지금 물어본 질문' 단계다. 답이 들어오면 그 단계에서 저장하고 다음 질문으로만 간다 */
  let petChatStage = 0; // 1 성격 질문 / 2 느낌 질문 / 3 사연 질문 / 4 추천 완료
  let petPersonality = '';
  let petVibe = '';
  let petAppearanceTags = []; // 손님이 말한 털색·무늬(하얀·검은·회색·갈색·황금·크림·주황·노란·얼룩)
  let petStory = '';
  let petShownNames = []; // 이미 보여준 반려동물 이름(다음 추천에서 다시 보여 주지 않는다)
  let petLastRecommended = []; // 직전에 추천한 이름 3개 — 거절·어울림 질문은 이 안에서만 찾는다
  let petMaxNameLength = 0; // 손님이 말한 이름 길이 조건(예: "세 글자 말고" → 2). 0이면 제한 없음. 대화 내내 기억한다
  let petSkipped = { personality: false, vibe: false, story: false }; // 건너뛴 질문
  let lastPetCard = null; // 마지막 반려동물 이름 추천(이름 카드에 쓰는 이름·이유·사진)
  let currentCardIndex = 0;
  const JK_PREP_KEY = 'ai-shrine:jakmyeong-prep';

  let activeController = null;
  let ttsRun = null; // 문장 단위로 나눠 읽는 한 번의 발화 묶음
  let voices = [];

  let muted = false;
  let composeOpen = false;

  let transientHintTimer = null;
  let possessionTimer = null; // 신내림 연출이 끝나는 시각을 재는 타이머

  let activeRecognition = null;
  let sttReleaseRequested = false;
  let sttError = null;
  let sttErrorType = null;
  let sttTranscript = '';
  let sttInterim = '';
  let sttSilenceTimer = null;
  let micPressAt = 0;
  let latencyMark = null; // 말끝 → 답 도착 → 첫 소리 지연 측정용
  let echoGuardUntil = 0; // 앱이 말을 마친 시각 + 0.5초 — 이때까지는 저절로 듣지 않는다(자기 목소리 인식 방지)
  let autoListenTimer = null; // 말이 끝난 뒤 듣기를 다시 켜는 예약 타이머

  /* ───────────── 5. 일러스트와 표정 ───────────── */

  function mountPortraits() {
    if (!portraitTemplate) return;
    portraitEls.forEach((el) => {
      el.replaceChildren(portraitTemplate.content.cloneNode(true));
    });
  }

  function setEmotion(emotion) {
    const safeEmotion = Object.prototype.hasOwnProperty.call(EMOTIONS, emotion) ? emotion : 'calm';
    portraitEls.forEach((el) => {
      el.dataset.emotion = safeEmotion;
    });
    /* 사진 초상화도 같은 감정 태그로 눈썹·눈·입 세트를 바꾼다 */
    photoEls.forEach((el) => {
      el.dataset.emotion = safeEmotion;
    });
    applyRigExpression(safeEmotion);
  }

  function detectSafety(text) {
    if (SAFETY_RULES.urgent.test(text)) return { level: 'urgent' };
    if (SAFETY_RULES.expert.test(text)) return { level: 'expert' };
    return { level: null };
  }

  /* 표정은 점수로 고르되, 잦은 왕복을 막기 위해 일정 시간은 유지한다 */
  const EMOTION_HOLD_MS = 12000;
  const EMOTION_MIN_SCORE = 2;
  const emotionHold = { id: 'calm', score: 0, since: 0 };

  function deriveEmotion(text, safety) {
    if (safety.level === 'urgent') return { id: 'stern', score: 10 };
    if (safety.level === 'expert') return { id: 'worry', score: 10 };

    let best = { id: 'calm', score: 0 };
    EMOTION_RULES.forEach((rule) => {
      const matches = text.match(rule.pattern);
      const score = matches ? matches.length * rule.weight : 0;
      if (score > best.score) best = { id: rule.id, score };
    });
    return best;
  }

  /* 새 표정이 확실히 더 강하거나, 지금 표정을 오래 유지했을 때만 바꾼다 */
  function applyEmotion(next, force = false) {
    const now = performance.now();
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
    setEmotion(target.id);
    /* 표정이 바뀔 때 몸짓도 한 번 따라 바꾼다 */
    if (target.id === 'laugh') playGesture('chuckle');
    else if (target.id === 'playful') playGesture('tilt-right');
    else if (target.id === 'surprise') playGesture('lean-back');
    else if (target.id === 'worry') playGesture('tilt-left');
    else if (target.id === 'stern') playGesture('nod');
  }

  /* ───────────── 5-1. 파츠 인형(2D 리깅) ─────────────
     상반신을 나눈 파츠를 원본 756×1344 좌표 그대로 겹쳐 놓는다.
     표정(눈썹·눈·입)과 고개·머리카락·팔·부채·방울은 CSS로 따로 움직인다. */

  const RIG_CANVAS = Object.freeze({ w: 756, h: 1344 });
  /* [x, y, 너비, 높이] — 원본 756×1344 안에서 파츠가 차지하는 자리 */
  const RIG_PARTS = Object.freeze({
    bg: [0, 0, 756, 1344],
    neck: [250, 635, 259, 284],
    torso: [39, 642, 684, 702],
    'hair-back': [152, 211, 434, 452],
    head: [152, 211, 434, 730],
    'eye-white': [262, 453, 233, 38],
    iris: [275, 458, 207, 30],
    'eyes-half': [233, 427, 290, 95],
    'eyes-closed': [228, 381, 302, 149],
    'eyes-smile': [231, 421, 294, 108],
    'brows-laugh': [231, 374, 295, 113],
    'brows-worry': [235, 356, 287, 109],
    'brows-serious': [237, 370, 283, 118],
    /* 입은 작고 담백한 6종 + 웃음 1종: 다문(closed=머리 기본)·살짝(small)·중간(mid)·납작(wide)·둥근(o)·오무린(u)·활짝웃음(smile) */
    'mouth-small': [298, 575, 158, 77],
    'mouth-mid': [312, 577, 133, 101],
    'mouth-wide': [304, 585, 146, 46],
    'mouth-o': [317, 561, 123, 136],
    'mouth-u': [312, 563, 132, 130],
    'mouth-smile': [242, 540, 273, 155],
    'hair-side': [176, 274, 401, 355],
    'hair-front': [176, 211, 401, 303],
    /* 책상 위에 두 팔을 얹은 기본 자세와, 방울 들 때 오른손만 책상에 둔 자세.
       팔이 몸통과 끊기지 않도록 y 820부터 덮고 위쪽 100px은 부드럽게 섞는다 */
    rest: [0, 820, 756, 524],
    bellpose: [0, 820, 756, 524],
    /* 방울을 위로 든 왼팔(방울 뭉치가 손 위): 손이 막대를 자연스럽게 쥔 파츠 */
    'arm-bell': [0, 600, 256, 505],
  });

  /* 감정별 표정 세트: 입은 말하지 않을 때만 이 값을 쓴다 */
  const RIG_EXPRESSIONS = Object.freeze({
    calm: { brows: 'default', eyes: 'open', mouth: 'closed' },
    laugh: { brows: 'laugh', eyes: 'smile', mouth: 'smile' },
    worry: { brows: 'worry', eyes: 'half', mouth: 'closed' },
    surprise: { brows: 'laugh', eyes: 'open', mouth: 'o' },
    stern: { brows: 'serious', eyes: 'open', mouth: 'closed' },
    playful: { brows: 'laugh', eyes: 'half', mouth: 'smile' },
  });
  let rigExpression = RIG_EXPRESSIONS.calm;

  function applyRigExpression(emotion) {
    rigExpression = RIG_EXPRESSIONS[emotion] || RIG_EXPRESSIONS.calm;
    photoEls.forEach((el) => {
      el.dataset.brows = rigExpression.brows;
      el.dataset.eyes = rigExpression.eyes;
      /* 말하는 중이면 입은 발음 타임라인이 맡는다 */
      if (!el.classList.contains('is-speaking')) el.dataset.mouth = rigExpression.mouth;
    });
  }

  /* 그림을 바꾼 조각의 캐시 버전 */
  const RIG_PART_VERSIONS = Object.freeze({
    'arm-bell': '7',
    rest: '2',
    bellpose: '2',
  });

  /* 방울 영상(무음 — 소리는 기존 방울 wav가 맡는다). 방울 소리 나는 순간 프레임 위로 겹쳐 재생한다.
     · open: 통화 시작(6초) — 방울을 들어 손목만으로 흔들고 내려놓는다
     · trance: 신내림(3초) — 무당처럼 팔 전체를 크게 들어 흔든다 */
  const BELL_VIDEO_URL = 'assets/video/bell-shake-v5.mp4';
  const BELL_TRANCE_VIDEO_URL = 'assets/video/bell-trance-v1.mp4';
  const bellVideos = [];

  function createRigLayer(name, className) {
    const rect = RIG_PARTS[name];
    const img = document.createElement('img');
    img.className = `rig-layer ${className}`;
    img.dataset.rig = name;
    /* 바뀐 조각은 캐시된 옛 그림이 남지 않게 버전을 붙인다 */
    const partVersion = RIG_PART_VERSIONS[name];
    img.src = `assets/rig/${name}.webp${partVersion ? `?v=${partVersion}` : ''}`;
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    img.width = RIG_CANVAS.w;
    img.height = RIG_CANVAS.h;
    img.style.left = `${((rect[0] / RIG_CANVAS.w) * 100).toFixed(3)}%`;
    img.style.top = `${((rect[1] / RIG_CANVAS.h) * 100).toFixed(3)}%`;
    img.style.width = `${((rect[2] / RIG_CANVAS.w) * 100).toFixed(3)}%`;
    img.style.height = `${((rect[3] / RIG_CANVAS.h) * 100).toFixed(3)}%`;
    return img;
  }

  function clearBellVideosFor(el) {
    for (let i = bellVideos.length - 1; i >= 0; i -= 1) {
      if (bellVideos[i].el === el) bellVideos.splice(i, 1);
    }
  }

  function mountSeonnyeoRig(el) {
    const frame = el.querySelector('.photo-frame');
    if (!frame) return;
    frame.replaceChildren();
    clearBellVideosFor(el);
    el.dataset.character = 'seonnyeo';

    const add = (parent, name, className) => {
      const img = createRigLayer(name, className);
      parent.appendChild(img);
      return img;
    };

    /* 뒤에서 앞으로: 배경 → [상반신 묶음: 목 → 한복 → 머리(머리카락·표정) → 양팔] */
    add(frame, 'bg', 'rig-bg').fetchPriority = 'high';

    /* 상반신 묶음: 동작 클립이 몸통 기울기(무게중심 이동·앞으로 당기기)를 한 번에 줄 수 있게 감싼다 */
    const upper = document.createElement('div');
    upper.className = 'rig-upper';
    frame.appendChild(upper);

    add(upper, 'neck', 'rig-neck');
    add(upper, 'torso', 'rig-torso');

    const head = document.createElement('div');
    head.className = 'rig-head';
    add(head, 'hair-back', 'rig-hair rig-hair-back');
    add(head, 'head', 'rig-head-base').fetchPriority = 'high';
    add(head, 'eye-white', 'rig-eye-white');
    add(head, 'iris', 'rig-iris');
    ['half', 'smile', 'closed'].forEach((state) => {
      add(head, `eyes-${state}`, `rig-eye rig-eye-${state}`);
    });
    ['laugh', 'worry', 'serious'].forEach((state) => {
      add(head, `brows-${state}`, `rig-brow rig-brow-${state}`);
    });
    ['small', 'mid', 'wide', 'o', 'u', 'smile'].forEach((shape) => {
      add(head, `mouth-${shape}`, `rig-mouth rig-mouth-${shape}`);
    });
    add(head, 'hair-side', 'rig-hair rig-hair-side');
    add(head, 'hair-front', 'rig-hair rig-hair-front');
    upper.appendChild(head);

    /* 기본 자세(팔 얹음) → 방울 들 때의 자세(오른손은 책상 위, 왼손만 방울 듦) → 방울 든 왼팔 */
    add(frame, 'rest', 'rig-rest');
    add(frame, 'bellpose', 'rig-bellpose');

    const arm = document.createElement('div');
    arm.className = 'rig-arm rig-arm-bell';
    add(arm, 'arm-bell', 'rig-arm-img');
    frame.appendChild(arm);

    /* 방울 영상(무음): 방울 소리가 나는 순간에만 현재 프레임 위로 겹쳐 재생한다.
       open=통화 시작(손목만), trance=신내림(팔 전체를 크게) */
    const addBellVideo = (src, kind, extraClass) => {
      const video = document.createElement('video');
      video.className = `rig-video ${extraClass}`;
      video.src = src;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.setAttribute('playsinline', '');
      video.setAttribute('aria-hidden', 'true');
      video.addEventListener('ended', () => {
        el.classList.remove('is-bell-video', 'is-trance-video');
      });
      /* 영상이 실제로 재생 시작한 순간을 기준으로 방울 소리를 예약한다 */
      video.addEventListener('playing', onBellVideoPlaying);
      frame.appendChild(video);
      bellVideos.push({ el, video, kind });
    };
    addBellVideo(BELL_VIDEO_URL, 'open', 'rig-video-bell');
    addBellVideo(BELL_TRANCE_VIDEO_URL, 'trance', 'rig-video-trance');

    const glowA = document.createElement('span');
    glowA.className = 'candle-glow candle-a';
    glowA.setAttribute('aria-hidden', 'true');
    const glowB = document.createElement('span');
    glowB.className = 'candle-glow candle-b';
    glowB.setAttribute('aria-hidden', 'true');
    frame.append(glowA, glowB);

    el.dataset.brows = rigExpression.brows;
    el.dataset.eyes = rigExpression.eyes;
    el.dataset.mouth = rigExpression.mouth;
    el.dataset.prop = 'none';
    el.dataset.blink = 'false';
  }

  /* 파츠 좌표 [x,y,w,h]를 그대로 %로 얹는 공용 레이어 만들기 */
  function createLayerFrom(rect, src, className) {
    const img = document.createElement('img');
    img.className = `rig-layer ${className}`;
    img.src = src;
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    img.width = RIG_CANVAS.w;
    img.height = RIG_CANVAS.h;
    img.style.left = `${((rect[0] / RIG_CANVAS.w) * 100).toFixed(3)}%`;
    img.style.top = `${((rect[1] / RIG_CANVAS.h) * 100).toFixed(3)}%`;
    img.style.width = `${((rect[2] / RIG_CANVAS.w) * 100).toFixed(3)}%`;
    img.style.height = `${((rect[3] / RIG_CANVAS.h) * 100).toFixed(3)}%`;
    return img;
  }

  /* 작명 선생: 합성 얼굴 패치 7종(감정)과 입 8종을 같은 756×1344 좌표에 얹는다 */
  function mountJakmyeongRig(el) {
    const frame = el.querySelector('.photo-frame');
    if (!frame) return;
    frame.replaceChildren();
    clearBellVideosFor(el);
    el.dataset.character = 'jakmyeong';

    const add = (parent, file, rect, className) => {
      const img = createLayerFrom(rect, `assets/rig/jakmyeong/${file}?v=4`, className);
      parent.appendChild(img);
      return img;
    };

    add(frame, 'bg.webp', [0, 0, 756, 1344], 'rig-bg').fetchPriority = 'high';

    const upper = document.createElement('div');
    upper.className = 'rig-upper';
    frame.appendChild(upper);

    add(upper, 'torso.webp', [24, 594, 714, 552], 'rig-torso');

    const head = document.createElement('div');
    head.className = 'rig-head';
    upper.appendChild(head);

    add(head, 'head.webp', [246, 243, 267, 422], 'rig-head-base').fetchPriority = 'high';
    ['calm', 'laugh', 'worry', 'surprise', 'stern', 'playful', 'blink'].forEach((emotion) => {
      add(head, `face-${emotion}.webp`, [276, 405, 198, 118], `rig-jm-face rig-jm-face-${emotion}`);
    });
    /* 기존 입 파츠 이름(small·mid·wide·o·u·smile·closed)에 작명 선생 입 모양을 맞춰 끼운다 */
    [['closed', 'closed'], ['small', 'half'], ['mid', 'e'], ['wide', 'i'], ['o', 'o'], ['u', 'u'], ['smile', 'smile']]
      .forEach(([shape, file]) => {
        add(head, `mouth-${file}.webp`, [318, 532, 144, 76], `rig-mouth rig-mouth-${shape}`);
      });

    el.dataset.brows = rigExpression.brows;
    el.dataset.eyes = rigExpression.eyes;
    el.dataset.mouth = rigExpression.mouth;
    el.dataset.prop = 'none';
    el.dataset.blink = 'false';
  }

  function mountCallRig() {
    if (!callPhotoEl) return;
    if (getActiveCharacter().rig === 'jakmyeong') mountJakmyeongRig(callPhotoEl);
    else mountSeonnyeoRig(callPhotoEl);
  }

  function mountPhotoRigs() {
    photoEls.forEach((el) => mountSeonnyeoRig(el));
  }

  /* 눈 깜빡임: 3~6초 사이 무작위 간격으로 120ms 동안 눈을 감는다 */
  const BLINK_MS = Object.freeze({ min: 3000, max: 6000, hold: 120 });
  /* 숨쉬기 주기(초) */
  const BREATHE_SEC = Object.freeze({ min: 4, max: 6 });
  const LOOK_STORAGE_KEY = 'aishindang.look';
  const LOOK_PHOTO = 'photo';
  const LOOK_INK = 'ink';

  const reducedMotionQuery =
    typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function prefersReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  /* ── 방울 영상: 프레임 위에 겹쳐 재생하고, 끝나면 서서히 감춘다.
     소리는 영상이 실제로 재생 시작(playing)한 시점에서 흔들기 구간만큼 뒤에 울린다
     (영상 로딩이 느리면 소리도 같이 늦어져 소리만 먼저 나지 않는다) ── */
  function playBellVideo(kind = 'open', soundDelay = 0) {
    if (prefersReducedMotion()) return false;
    const activeClass = kind === 'trance' ? 'is-trance-video' : 'is-bell-video';
    let playedAny = false;
    bellSoundDelayPending = soundDelay;
    bellVideos.filter((item) => item.kind === kind).forEach(({ el, video }) => {
      try {
        video.muted = true;
        video.currentTime = 0;
        const played = video.play();
        if (played && typeof played.catch === 'function') {
          played.catch(() => {
            /* 영상이 끝내 안 나오면 소리만이라도 바로 울린다 */
            clearBellSoundFallback();
            startBellSound();
          });
        }
        playedAny = true;
      } catch (error) {
        /* 영상이 안 나와도 방울 소리와 점사는 그대로 진행한다 */
      }
      el.classList.add(activeClass);
    });
    if (playedAny) {
      /* 영상이 너무 늦게 뜨는 경우: 1.8초 안에 재생이 시작되지 않으면 소리만 먼저 울린다 */
      clearBellSoundFallback();
      bellSoundFallbackTimer = window.setTimeout(() => {
        bellSoundFallbackTimer = null;
        if (!bellSoundDone) startBellSound();
      }, BELL_SOUND_FALLBACK_MS);
    }
    return playedAny;
  }

  function hideBellVideo() {
    stopBellSound();
    bellVideos.forEach(({ el, video }) => {
      el.classList.remove('is-bell-video', 'is-trance-video');
      try {
        video.pause();
      } catch (error) {
        /* 이미 멈춘 영상은 그대로 둔다 */
      }
    });
  }

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function setPhotoState(name, value) {
    photoEls.forEach((el) => {
      el.dataset[name] = value;
    });
  }

  /* ── 그림 방식: 새 이미지(사진) ↔ 옛 그림(SVG) ── */

  let look = LOOK_PHOTO;

  function normalizeLook(value) {
    return value === LOOK_INK ? LOOK_INK : LOOK_PHOTO;
  }

  function readStoredLook() {
    try {
      return normalizeLook(window.localStorage.getItem(LOOK_STORAGE_KEY));
    } catch (error) {
      return LOOK_PHOTO; // 저장소를 못 쓰는 브라우저에서는 새 이미지로 시작한다
    }
  }

  function applyLook(next) {
    look = normalizeLook(next);
    appShell.dataset.look = look;

    lookToggles.forEach((btn) => {
      const target = btn.dataset.lookBtn;
      if (target === 'switch') {
        const showingPhoto = look === LOOK_PHOTO;
        btn.setAttribute('aria-label', showingPhoto ? '옛 그림으로 바꾸기' : '새 이미지로 바꾸기');
        btn.dataset.state = look;
      } else {
        btn.setAttribute('aria-pressed', String(target === look));
      }
    });
  }

  function setLook(next) {
    applyLook(next);
    try {
      window.localStorage.setItem(LOOK_STORAGE_KEY, look);
    } catch (error) {
      /* 저장하지 못해도 이번 통화 동안은 바꾼 그림으로 본다 */
    }
  }

  function toggleLook() {
    setLook(look === LOOK_PHOTO ? LOOK_INK : LOOK_PHOTO);
  }

  /* ── 입: 말하는 동안 한글 모음에 맞춰 입 파츠를 바꾼다 ── */

  let mouthTimer = null;
  let propTimer = null;
  /* 지금 읽는 문장. 신경망 TTS는 오디오가 실제로 울릴 때까지 다문 입으로 기다린다 */
  let mouthSpeechText = '';
  let mouthAudio = null;
  let mouthAudioPending = false;
  let mouthQueue = [];
  let mouthQueueSource = '';
  let mouthQueueIndex = 0;

  /* 한글 중성 21개(ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ) → 입 파츠 이름
     입을 크게 벌리지 않고 담백하게: ㅏ/ㅓ 계열=중간, ㅐ/ㅔ/ㅣ=납작, ㅗ 계열=둥근, ㅜ 계열=오무린, ㅡ/ㅢ=살짝 */
  const VOWEL_MOUTH = Object.freeze([
    'mid', 'wide', 'mid', 'wide', 'mid', 'wide', 'mid', 'wide',
    'o', 'o', 'wide', 'o', 'o', 'u', 'u', 'wide',
    'u', 'u', 'small', 'small', 'wide',
  ]);
  /* ㅁ·ㅂ·ㅃ·ㅍ은 입술을 다무는 소리 (초성 6,7,8,17 / 받침 16,17,26) */
  const LIP_ONSET = Object.freeze([6, 7, 8, 17]);
  const LIP_CODA = Object.freeze([16, 17, 26]);
  /* 100ms 페이드와 어울리도록 짧게 깜박이는 값은 조금 늘렸다 */
  const MOUTH_MS = Object.freeze({ lip: 70, vowel: 140, coda: 80, gap: 90, comma: 130, stop: 220 });

  /* 글자를 읽는 순서대로 입 모양 목록을 만든다. ci는 원문에서 그 글자의 위치 */
  function buildMouthQueue(text) {
    const queue = [];
    let ci = 0;
    for (const ch of text) {
      const start = ci;
      ci += ch.length;
      const push = (shape, ms) => queue.push({ shape, ms, ci: start });
      const code = ch.codePointAt(0);
      if (code >= 0xac00 && code <= 0xd7a3) {
        const syllable = code - 0xac00;
        const onset = Math.floor(syllable / 588);
        const vowel = Math.floor((syllable % 588) / 28);
        const coda = syllable % 28;
        if (LIP_ONSET.includes(onset)) push('closed', MOUTH_MS.lip);
        push(VOWEL_MOUTH[vowel] || 'small', MOUTH_MS.vowel);
        if (LIP_CODA.includes(coda)) push('closed', MOUTH_MS.coda);
        else if (coda) push('small', MOUTH_MS.coda);
      } else if (/[.!?…]/.test(ch)) {
        push('closed', MOUTH_MS.stop);
      } else if (/[,·~]/.test(ch)) {
        push('closed', MOUTH_MS.comma);
      } else if (/\s/.test(ch)) {
        push('closed', MOUTH_MS.gap);
      } else {
        /* 숫자·영문·기호는 읽는 소리가 달라도 입이 살짝 벌어진 모양으로 둔다 */
        push('small', 120);
      }
    }
    return queue;
  }

  /* 현재 문장의 입 모양 목록을 준비한다 (문장이 바뀌면 처음부터) */
  function ensureMouthQueue() {
    if (mouthQueueSource === mouthSpeechText) return;
    mouthQueue = buildMouthQueue(mouthSpeechText);
    mouthQueueSource = mouthSpeechText;
    mouthQueueIndex = 0;
  }

  /* 브라우저 음성의 경계 알림(charIndex)이 오면 그 글자에 맞는 입 모양으로 건너뛴다 */
  function syncMouthToChar(charIndex) {
    if (!mouthSpeechText) return;
    ensureMouthQueue();
    for (let i = 0; i < mouthQueue.length; i += 1) {
      if (mouthQueue[i].ci >= charIndex) {
        mouthQueueIndex = i;
        return;
      }
    }
  }

  /* 방울은 평소 손에 들지 않는다. 필요할 때만 잠깐 들어 보이고 다시 내려놓는다 */
  function hideProp() {
    if (propTimer !== null) {
      window.clearTimeout(propTimer);
      propTimer = null;
    }
    setPhotoState('prop', 'none');
  }

  function showProp(kind, ms) {
    if (prefersReducedMotion()) return;
    if (propTimer !== null) window.clearTimeout(propTimer);
    setPhotoState('prop', kind);
    propTimer = window.setTimeout(() => {
      propTimer = null;
      setPhotoState('prop', 'none');
    }, ms);
  }

  function resetMouthTimeline() {
    if (mouthTimer !== null) {
      window.clearTimeout(mouthTimer);
      mouthTimer = null;
    }
    mouthAudio = null;
    mouthAudioPending = false;
    mouthQueue = [];
    mouthQueueSource = '';
    mouthQueueIndex = 0;
  }

  function stopMouthLoop() {
    resetMouthTimeline();
    mouthSpeechText = '';
    photoEls.forEach((el) => el.classList.remove('is-speaking'));
    setPhotoState('mouth', rigExpression.mouth);
  }

  function stepMouth() {
    if (prefersReducedMotion()) return;
    if (!mouthSpeechText || mouthAudioPending) {
      /* 문장이나 오디오가 아직 준비되지 않았으면 다문 입으로 잠깐 기다린다 */
      setPhotoState('mouth', 'closed');
      mouthTimer = window.setTimeout(stepMouth, 60);
      return;
    }
    ensureMouthQueue();
    if (!mouthQueue.length) {
      mouthTimer = window.setTimeout(stepMouth, 90);
      return;
    }
    /* 신경망 TTS는 실제 오디오 재생 위치에 맞춰 입을 바꾼다 */
    if (mouthAudio && Number.isFinite(mouthAudio.duration) && mouthAudio.duration > 0) {
      const ratio = Math.min(1, Math.max(0, mouthAudio.currentTime / mouthAudio.duration));
      const entry = mouthQueue[Math.min(mouthQueue.length - 1, Math.floor(ratio * mouthQueue.length))];
      setPhotoState('mouth', entry.shape);
      mouthTimer = window.setTimeout(stepMouth, 45);
      return;
    }
    if (mouthQueueIndex >= mouthQueue.length) {
      /* 문장은 끝까지 읽었고 소리 꼬리만 남았을 때 */
      setPhotoState('mouth', 'closed');
      mouthTimer = window.setTimeout(stepMouth, 100);
      return;
    }
    const next = mouthQueue[mouthQueueIndex];
    mouthQueueIndex += 1;
    setPhotoState('mouth', next.shape);
    mouthTimer = window.setTimeout(stepMouth, next.ms);
  }

  function startMouthLoop() {
    /* 문장 정보(mouthSpeechText)는 발화 쪽에서 먼저 넣어 두므로 여기서는 지우지 않는다 */
    resetMouthTimeline();
    if (prefersReducedMotion()) {
      /* 움직임을 줄여 달라고 했으면 입을 번쩍이지 않고 다문 입 하나만 둔다 */
      setPhotoState('mouth', 'closed');
      return;
    }
    /* 말하는 동안 입은 발음 타임라인이 바꾼다 */
    photoEls.forEach((el) => el.classList.add('is-speaking'));
    stepMouth();
  }

  /* ── 눈: 말할 때도 가만히 있을 때도 3~6초마다 한 번씩 깜빡인다 ── */

  let blinkTimer = null;
  let blinkOffTimer = null;

  function scheduleBlink() {
    if (blinkTimer !== null) window.clearTimeout(blinkTimer);
    blinkTimer = window.setTimeout(() => {
      blinkTimer = null;
      setPhotoState('blink', 'true');
      blinkOffTimer = window.setTimeout(() => {
        blinkOffTimer = null;
        setPhotoState('blink', 'false');
        scheduleBlink();
      }, BLINK_MS.hold);
    }, randomBetween(BLINK_MS.min, BLINK_MS.max));
  }

  function startBlinkLoop() {
    if (prefersReducedMotion()) return;
    if (blinkTimer !== null || blinkOffTimer !== null) return;
    scheduleBlink();
  }

  /* ── 숨쉬기: 초상화마다 4~6초 사이의 주기를 무작위로 준다 ── */

  function randomizeBreathing() {
    photoEls.forEach((el) => {
      const cycle = randomBetween(BREATHE_SEC.min, BREATHE_SEC.max);
      el.style.setProperty('--breathe-duration', `${cycle.toFixed(2)}s`);
      el.style.setProperty('--breathe-delay', `${(-cycle * Math.random()).toFixed(2)}s`);
    });
  }

  /* ── 동작 클립: motion-clips.js의 키프레임 숫자를 받아 리그 파츠를 rAF로 움직인다 ──
     머리(목 축)·상체(허리 축)·양팔(어깨 축)을 각자 움직이고, 클립이 끝나면 원래 자세로 돌아간다.
     클립마다 길이·진폭이 달라 같은 동작이 반복돼 보이지 않게 한다. */
  const MOTION_CLIPS = window.SHRINE_MOTION_CLIPS && typeof window.SHRINE_MOTION_CLIPS === 'object'
    ? window.SHRINE_MOTION_CLIPS
    : Object.freeze({});
  const GESTURE_GAP_MS = Object.freeze({ min: 7000, max: 14000 });
  /* 예전 몸짓 이름(문장 부호·감정 처리에서 부르는 이름)을 클립 이름으로 이어 준다 */
  const GESTURE_ALIASES = Object.freeze({
    nod: ['nod', 'nod', 'nod-double'],
    tilt: ['tilt-left', 'tilt-right'],
  });
  const IDLE_GESTURES = Object.freeze([
    'sway', 'sway', 'nod', 'nod', 'nod-double', 'tilt-left', 'tilt-left', 'tilt-right', 'tilt-right',
    'lean-in',
  ]);
  const LISTEN_GESTURES = Object.freeze(['nod', 'nod', 'nod-double', 'tilt-left', 'tilt-right', 'sway']);
  const SPEAK_GESTURES = Object.freeze(['nod', 'tilt-left', 'tilt-right', 'sway']);
  const THINK_GESTURES = Object.freeze(['tilt-left', 'tilt-right', 'lean-in', 'sway']);

  let gestureTimer = null;
  let lastGestureAt = 0;
  let clipRaf = null;
  const clipTrackCache = new Map();

  function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  /* 키프레임을 [t, r, x, y, s] 다섯 칸으로 맞춘다 (빠진 값은 기본 자세: 0, 0, 0, 1) */
  function normalizeClipTrack(keys) {
    return keys.map((key) => [key[0], key[1] || 0, key[2] || 0, key[3] || 0, key.length > 4 ? key[4] : 1]);
  }

  function clipTracks(name) {
    if (clipTrackCache.has(name)) return clipTrackCache.get(name);
    const clip = MOTION_CLIPS[name];
    if (!clip || !Array.isArray(clip.tracks) && typeof clip.tracks !== 'object') return null;
    const normalized = { dur: clip.dur, tracks: {} };
    Object.keys(clip.tracks).forEach((channel) => {
      normalized.tracks[channel] = normalizeClipTrack(clip.tracks[channel]);
    });
    clipTrackCache.set(name, normalized);
    return normalized;
  }

  /* 키프레임 사이를 부드럽게 잇는다: 양 끝은 멈춰 있고, 가운데는 앞뒤 흐름(속도)이 이어지는 곡선 */
  function evalClipTrack(keys, t) {
    if (t <= keys[0][0]) return keys[0].slice(1);
    const last = keys[keys.length - 1];
    if (t >= last[0]) return last.slice(1);
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1][0] <= t) i += 1;
    const k0 = keys[Math.max(0, i - 1)];
    const k1 = keys[i];
    const k2 = keys[i + 1];
    const k3 = keys[Math.min(keys.length - 1, i + 2)];
    const dt = k2[0] - k1[0];
    const u = (t - k1[0]) / dt;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const out = [0, 0, 0, 1];
    for (let c = 1; c <= 4; c += 1) {
      const p1 = k1[c];
      const p2 = k2[c];
      const p0 = i === 0 ? p1 : k0[c];
      const p3 = i + 1 === keys.length - 1 ? p2 : k3[c];
      const m1 = i === 0 ? 0 : ((p2 - p0) / (k2[0] - k0[0])) * dt;
      const m2 = i + 1 === keys.length - 1 ? 0 : ((p3 - p1) / (k3[0] - k1[0])) * dt;
      out[c - 1] = h00 * p1 + h10 * m1 + h01 * p2 + h11 * m2;
    }
    return out;
  }

  function clipTargets(el) {
    return {
      root: el,
      upper: el.querySelector('.rig-upper'),
      head: el.querySelector('.rig-head'),
    };
  }

  function clearClipPose(targets) {
    targets.forEach((t) => {
      t.root.classList.remove('is-clipping');
      [t.upper, t.head].forEach((el) => {
        if (el) el.style.transform = '';
      });
    });
  }

  function stopMotionClip() {
    if (clipRaf !== null) {
      window.cancelAnimationFrame(clipRaf);
      clipRaf = null;
    }
    clearClipPose(photoEls.map(clipTargets));
  }

  function applyClipPose(targets, pose) {
    const put = (el, values, withScale) => {
      if (!el || !values) return;
      const r = values[0];
      const x = values[1];
      const y = values[2];
      const s = values[3];
      el.style.transform =
        `translate(${x.toFixed(3)}%, ${y.toFixed(3)}%) rotate(${r.toFixed(3)}deg)` +
        (withScale ? ` scale(${s.toFixed(4)})` : '');
    };
    targets.forEach((t) => {
      put(t.upper, pose.upper, true);
      put(t.head, pose.head, true);
    });
  }

  /* 클립 하나를 처음부터 끝까지 재생한다. 새 클립을 틀면 이전 클립은 바로 대신한다 */
  function playMotionClip(name) {
    if (prefersReducedMotion()) return false;
    const clip = clipTracks(name);
    if (!clip) return false;
    if (clipRaf !== null) {
      window.cancelAnimationFrame(clipRaf);
      clipRaf = null;
    }
    const targets = photoEls.map(clipTargets);
    targets.forEach((t) => t.root.classList.add('is-clipping'));
    const startedAt = performance.now();
    const frame = (ts) => {
      const t = Math.max(0, ts - startedAt);
      const pose = {};
      Object.keys(clip.tracks).forEach((channel) => {
        pose[channel] = evalClipTrack(clip.tracks[channel], Math.min(t, clip.dur));
      });
      applyClipPose(targets, pose);
      if (t >= clip.dur) {
        clipRaf = null;
        clearClipPose(targets);
        return;
      }
      clipRaf = window.requestAnimationFrame(frame);
    };
    clipRaf = window.requestAnimationFrame(frame);
    return true;
  }

  function playGesture(kind) {
    if (prefersReducedMotion()) return;
    if (callScreen.classList.contains('is-channeling')) return;
    const now = performance.now();
    if (now - lastGestureAt < 900) return;
    const name = GESTURE_ALIASES[kind] ? pickRandom(GESTURE_ALIASES[kind]) : kind;
    if (!clipTracks(name)) return;
    lastGestureAt = now;
    playMotionClip(name);
  }

  /* 통화 중에 7~14초 사이마다 지금 상황(듣기·말하기·생각·대기)에 어울리는 몸짓을 한 번씩 한다 */
  function startGestureLoop() {
    if (prefersReducedMotion()) return;
    if (gestureTimer !== null) return;
    const step = () => {
      if (callActive && !document.hidden && !callScreen.classList.contains('is-channeling')) {
        const pool =
          state === 'listening' ? LISTEN_GESTURES : state === 'speaking' ? SPEAK_GESTURES : state === 'thinking' ? THINK_GESTURES : IDLE_GESTURES;
        playGesture(pickRandom(pool));
      }
      gestureTimer = window.setTimeout(step, randomBetween(GESTURE_GAP_MS.min, GESTURE_GAP_MS.max));
    };
    gestureTimer = window.setTimeout(step, randomBetween(5000, 9000));
  }

  /* 700KB짜리 사진이 처음 보일 때 깜빡이지 않도록 미리 디코딩해 둔다 */
  function warmPhotoLayers() {
    photoEls.forEach((el) => {
      el.querySelectorAll('img').forEach((img) => {
        if (typeof img.decode !== 'function') return;
        img.decode().catch(() => {
          /* 미리 못 풀어도 브라우저가 보여 줄 때 그린다 */
        });
      });
    });
  }

  /* ───────────── 6. 상태 표시 ───────────── */

  function clearTransientHint() {
    if (transientHintTimer !== null) {
      window.clearTimeout(transientHintTimer);
      transientHintTimer = null;
    }
  }

  function baseHint() {
    if (!sttSupported) return COPY.sttUnsupported;
    return dockHintFor(state);
  }

  function showTransientHint(message, duration = 3200) {
    clearTransientHint();
    dockHint.textContent = message;
    transientHintTimer = window.setTimeout(() => {
      transientHintTimer = null;
      dockHint.textContent = baseHint();
    }, duration);
  }

  function syncComposeState() {
    /* 입력창은 통화 중이면 계속 열어 둔다. 대기 중에도 다음 말을 미리 적어 둘 수 있고,
       실제 전송만 '생각 중/듣는 중'에 잠근다. (입력창이 잠깐 꺼지며 포커스를 잃는 일도 막는다)
       인사 이어말을 기다리는 중(greetingPending)에는 먼저 말을 보내도 되게 열어 둔다 */
    const waitingGreeting = greetingPending && state === 'thinking';
    const sendLocked = !callActive || (state === 'thinking' && !waitingGreeting) || state === 'listening';
    textInput.disabled = !callActive;
    sendBtn.disabled = sendLocked || textInput.value.trim().length === 0;
  }

  function setState(next) {
    state = next;
    clearTransientHint();
    /* 신령님을 부르는 동안에만 초상화가 흔들린다. 상태가 넘어가면 곧바로 멈춘다 */
    if (next !== 'thinking') endPossession();
    /* 듣기 시작하면 고개를 살짝 기울여 귀 기울이는 느낌을 준다 */
    if (next === 'listening') playGesture('tilt');
    callScreen.dataset.state = next;
    statusText.textContent = statusTextFor(next);
    dockHint.textContent = baseHint();
    portraitEls.forEach((el) => {
      el.dataset.speaking = next === 'speaking' ? 'true' : 'false';
    });
    /* 말하는 동안에만 입 프레임이 번갈아 바뀐다. 말이 끝나면 원본(살짝 미소)으로 돌아간다 */
    if (next === 'speaking') startMouthLoop();
    else stopMouthLoop();
    micBtn.setAttribute('aria-label', micAriaFor(next));
    if (next === 'thinking') {
      micBtn.setAttribute('aria-disabled', 'true');
    } else {
      micBtn.removeAttribute('aria-disabled');
    }
    syncComposeState();
  }

  /* ───────────── 7. 자막 ───────────── */

  /* 자막이 잘렸는지 살펴 아래 흐림 표시를 켜고 끈다 */
  function syncCaptionsOverflow() {
    const overflowing = captions.scrollHeight > captions.clientHeight + 2;
    captions.classList.toggle('is-overflow', overflowing);
    captions.classList.toggle('at-end', captions.scrollTop + captions.clientHeight >= captions.scrollHeight - 4);
  }

  function scrollCaptionsTop() {
    captions.scrollTop = 0;
    syncCaptionsOverflow();
  }

  function setHeard(text, mode = 'user') {
    if (!text) {
      heard.hidden = true;
      resayBtn.hidden = true;
      return;
    }
    heard.hidden = false;
    heard.classList.toggle('is-live', mode === 'live');
    heardLabel.textContent = mode === 'live' ? COPY.heardLive : COPY.heardMe;
    heardText.textContent = text;
    /* 인식된 '나'의 말일 때만 "다시 말하기"를 보여 준다(듣는 중에는 보이지 않는다) */
    resayBtn.hidden = !sttSupported || mode === 'live';
  }

  function renderPlainSubtitle(text) {
    captionError.hidden = true;
    safetyNote.hidden = true;
    captions.classList.remove('is-interim', 'is-thinking', 'is-safety');
    subtitle.hidden = false;
    subtitle.textContent = text;
    scrollCaptionsTop();
  }

  function renderAnswerText(text) {
    const hotlinePattern = /(109|119)/g;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    let match = hotlinePattern.exec(text);

    while (match !== null) {
      if (match.index > cursor) {
        fragment.appendChild(document.createTextNode(text.slice(cursor, match.index)));
      }
      const number = match[1];
      const link = document.createElement('a');
      link.className = 'hotline-link';
      link.href = `tel:${number}`;
      link.textContent = number;
      link.setAttribute('aria-label', number === '109' ? COPY.hotline109 : COPY.hotline119);
      fragment.appendChild(link);
      cursor = match.index + number.length;
      match = hotlinePattern.exec(text);
    }

    if (cursor < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(cursor)));
    }
    subtitle.replaceChildren(fragment);
  }

  /* 점괘 자막이 처음 나타날 때 아주 짧게 떠오르게 한다 (같은 클래스로 애니메이션을 다시 튼다) */
  function replaySubtitleReveal() {
    subtitle.classList.remove('is-revealing');
    void subtitle.offsetWidth;
    subtitle.classList.add('is-revealing');
  }

  function renderAnswer(answer, safety) {
    /* 신내림은 점괘가 도착하는 순간 멈춘다. 흔들림이 끝나고 자막이 떠오르면 자연스럽게 이어진다.
       방울 소리는 턴마다 신령님을 부를 때 한 번만 울린다(답 도착 때 또 울리면 두 번 울려 들린다) */
    endPossession();

    captionError.hidden = true;
    subtitle.hidden = false;
    captions.classList.remove('is-interim', 'is-thinking');
    captions.classList.toggle('is-safety', Boolean(safety.level));

    if (safety.level) {
      safetyText.textContent = safety.level === 'urgent' ? COPY.safetyUrgent : COPY.safetyExpert;
      safetyNote.hidden = false;
    } else {
      safetyNote.hidden = true;
    }

    renderAnswerText(answer);
    replaySubtitleReveal();
    scrollCaptionsTop();
  }

  function beginTurn(text) {
    lastUserText = text;
    captionError.hidden = true;
    subtitle.hidden = false;
    captions.classList.remove('is-interim', 'is-safety');
    captions.classList.add('is-thinking');
    safetyNote.hidden = true;
    captionSpeakerName.textContent = getActiveCharacter().name;
    setHeard(text, 'user');
    scrollCaptionsTop();
  }

  function restoreCaptionAfterInterim() {
    captions.classList.remove('is-interim', 'is-thinking');
    captionSpeakerName.textContent = getActiveCharacter().name;
    if (lastUserText) {
      setHeard(lastUserText, 'user');
    } else {
      heard.hidden = true;
    }
    syncCaptionsOverflow();
  }

  function showError(message, forText) {
    failedText = forText || null;
    captions.classList.remove('is-interim', 'is-thinking', 'is-safety');
    captionSpeakerName.textContent = getActiveCharacter().name;
    if (forText) setHeard(forText, 'user');
    safetyNote.hidden = true;
    subtitle.hidden = true;
    errorText.textContent = message;
    retryBtn.hidden = !forText;
    captionError.hidden = false;
    scrollCaptionsTop();
    setState('idle');
    clearAutoListen();
    reportLatency('실패');
  }

  function hideErrorBox() {
    captionError.hidden = true;
    subtitle.hidden = false;
  }

  /* ───────────── 8. 음성 합성 (TTS) ───────────── */

  /* 말끝에서 첫 소리까지 어디서 시간이 새는지 개발자 도구 콘솔에 남긴다 */
  function markLatency(stage) {
    if (!latencyMark) return;
    latencyMark.stages[stage] = performance.now();
  }

  function reportLatency(note) {
    if (!latencyMark) return;
    const base = latencyMark.start;
    const summary = Object.entries(latencyMark.stages)
      .map(([stage, at]) => `${stage} +${Math.round(at - base)}ms`)
      .join(' · ');
    console.info(`[AI 신당 지연] ${summary}${note ? ` (${note})` : ''}`);
    latencyMark = null;
  }

  /* TODO: Edge TTS (Worker 중계)
     진짜 사람 같은 신경망 목소리는 서버(Worker)가 음성을 만들어 중계해야 들을 수 있다.
     지금은 브라우저에 들어 있는 한국어 목소리를 문장 단위로 나눠 읽어 최대한 사람답게 만든다. */

  /* 한국어 목소리 우선순위: 온라인·신경망(Natural) 계열을 먼저, 그다음 기본 목소리 */
  const KOREAN_VOICE_PRIORITY = [
    /^Google\s*한국/i, // Chrome: 'Google 한국의'
    /SunHi.*Online/i, // Edge/Windows: 'Microsoft SunHi Online (Natural) - Korean (Korea)'
    /InJoon.*Online/i, // Edge/Windows: 'Microsoft InJoon Online (Natural) - Korean (Korea)'
    /(Heami|BongJin|GookMin|JiMin|SeoHyeon|Yuna|DaeJun).*(Natural|Online)/i,
    /Natural/i, // 이름에 Natural이 붙은 다른 한국어 신경망 목소리
    /Online/i, // 온라인 계열
    /^Google/i, // Chrome의 다른 한국어 목소리
    /SunHi|Heami|Yuna|Korean/i, // Windows 기본 목소리
  ];

  function refreshVoices() {
    if (!ttsSupported) return;
    try {
      voices = window.speechSynthesis.getVoices();
    } catch (error) {
      voices = [];
    }
  }

  function koreanVoiceScore(voice) {
    const name = voice && voice.name ? voice.name : '';
    for (let i = 0; i < KOREAN_VOICE_PRIORITY.length; i += 1) {
      if (KOREAN_VOICE_PRIORITY[i].test(name)) return KOREAN_VOICE_PRIORITY.length - i;
    }
    return 0;
  }

  function pickKoreanVoice() {
    if (!voices.length) refreshVoices();
    const koreanVoices = voices.filter((voice) => /^ko([-_]|$)/i.test(voice.lang || ''));
    if (!koreanVoices.length) return null;

    let best = null;
    let bestScore = 0;
    koreanVoices.forEach((voice) => {
      const score = koreanVoiceScore(voice);
      if (score > bestScore) {
        best = voice;
        bestScore = score;
      }
    });
    if (best) return best;
    return koreanVoices.find((voice) => /^ko[-_]KR$/i.test(voice.lang)) || koreanVoices[0];
  }

  /* 읽기 전에 글을 소리 내기 좋은 모양으로 다듬는다 */
  /* TTS가 한자를 중국어 독음으로 읽지 않도록, 화면 자막과 별개로 읽을 문장에서 한자를 한글 독음으로 바꾼다.
     이름 뒤 (林俊序)는 읽지 않고, 俊(준걸 준)은 안의 뜻 '준걸 준'만 읽는다 */
  function hanjaReadingForSpeech(block) {
    const map = namingDataCache && namingDataCache.hanja;
    if (!map) return '';
    return Array.from(block).map((ch) => {
      const entry = map[ch];
      return entry && Array.isArray(entry.r) && entry.r.length ? entry.r[0] : '';
    }).join('');
  }

  function speakableText(text) {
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
      .replace(/[\u4e00-\u9fff\u3400-\u4dbf]+/g, (block) => hanjaReadingForSpeech(block)) // 남은 한자는 한글 독음으로
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* 한 번에 읽기엔 긴 문장을 한 호흡씩 쉬어 갈 수 있게 문장 단위로 나눈다 */
  function splitSentences(text) {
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
      if (sentence.length <= CONFIG.TTS_LONG_SENTENCE_CHARS) {
        parts.push(sentence);
        return;
      }
      /* 긴 문장은 쉼표·꼬리표 근처에서 한 호흡씩 나눈다 */
      const chunks = sentence.match(/[^,，、;；]+[,，、;；]?/g) || [sentence];
      let buffer = '';
      chunks.forEach((chunk) => {
        if (buffer && buffer.length + chunk.length > CONFIG.TTS_LONG_SENTENCE_CHARS) {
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
  function pauseAfter(part) {
    const base = CONFIG.TTS_SENTENCE_PAUSE_MS;
    if (/[?？]\s*$/.test(part)) return base + 140; // 되묻는 말 뒤엔 조금 더
    if (/…\s*$/.test(part)) return base + 140;
    if (/[!！]\s*$/.test(part)) return base + 60;
    return base;
  }

  function detachUtterance(utterance) {
    if (!utterance) return;
    utterance.onstart = null;
    utterance.onend = null;
    utterance.onerror = null;
    utterance.onboundary = null;
    utterance.onpause = null;
    utterance.onresume = null;
  }

  function clearRunTimers(run) {
    if (!run) return;
    if (run.timer !== null) {
      window.clearTimeout(run.timer);
      run.timer = null;
    }
    if (run.guard !== null) {
      window.clearTimeout(run.guard);
      run.guard = null;
    }
  }

  /* 그 발화 묶음이 쓰던 오디오·요청을 정리한다 */
  function releaseRunMedia(run) {
    if (!run) return;
    if (run.controller) {
      try {
        run.controller.abort();
      } catch (error) {
        /* 이미 끝난 요청은 무시한다 */
      }
      run.controller = null;
    }
    /* 문장마다 만든 오디오를 모두 정리한다 */
    const audios = new Set(run.audios || []);
    if (run.audio) audios.add(run.audio);
    audios.forEach((audio) => {
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load(); // 남은 스트림 연결을 끊는다
      } catch (error) {
        /* 이미 끝난 소리는 무시한다 */
      }
    });
    run.audio = null;
    run.audios = [];
    if (run.audioUrl) {
      try {
        URL.revokeObjectURL(run.audioUrl);
      } catch (error) {
        /* 이미 해제된 주소는 무시한다 */
      }
      run.audioUrl = null;
    }
  }

  /* 말이 끝난 뒤 듣기를 다시 켜려던 예약을 취소한다 */
  function clearAutoListen() {
    if (autoListenTimer !== null) {
      window.clearTimeout(autoListenTimer);
      autoListenTimer = null;
    }
  }

  /* 이때는 저절로 듣지 않는다: 앱이 말하는 중이거나(TTS 재생), 말이 끝난 뒤 0.5초 안. 손님이 마이크를 누른 경우는 예외 */
  function echoBlocksListening({ ttsActive = false, guardUntil = 0, fromUser = false, now = Date.now() } = {}) {
    if (fromUser) return false;
    return Boolean(ttsActive) || now < guardUntil;
  }

  /* 작명 통화는 앱이 말을 마치고 0.5초 뒤에 듣기를 다시 켠다(손님이 마이크를 누르지 않아도 이어서 말할 수 있게) */
  function scheduleAutoListenAfterSpeech() {
    clearAutoListen();
    if (!callActive || activeCharacterId !== 'jakmyeong' || !sttSupported) return;
    autoListenTimer = window.setTimeout(() => {
      autoListenTimer = null;
      if (!callActive || ttsRun || activeRecognition) return;
      if (state !== 'idle') return;
      echoGuardUntil = 0;
      beginListening({ auto: true });
    }, CONFIG.TTS_ECHO_GUARD_MS);
  }

  /* 읽던 문장이 있으면 바로 멈추고, 대기 중인 다음 문장도 버린다 */
  function cancelSpeech() {
    clearAutoListen();
    const run = ttsRun;
    ttsRun = null;
    if (run) {
      clearRunTimers(run);
      detachUtterance(run.current);
      run.current = null;
      releaseRunMedia(run);
      notifyRunDone(run);
    }

    if (ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch (error) {
        /* 합성 엔진이 없어도 자막은 그대로 둔다 */
      }
    }

    if (state === 'speaking') setState('idle');
  }

  function finishSpeech(run) {
    if (ttsRun !== run) return;
    clearRunTimers(run);
    run.current = null;
    releaseRunMedia(run);
    ttsRun = null;
    if (callActive && run.token === callToken) {
      if (run.greeting && greetingPending) {
        /* 인사 첫 멘트가 끝났고 이어말이 아직이면 '신령님을 부르는 중'으로 두어
           손님이 인사가 끝난 줄 알고 마이크를 누르는 일을 막는다 */
        if (state !== 'thinking') setState('thinking');
      } else if (state === 'speaking' || (state === 'thinking' && !run.greeting)) {
        /* 소리가 시작되지 못하고 끝난 경우에도 '말하는 중/부르는 중'에 머물지 않게 */
        setState('idle');
      }
    }
    notifyRunDone(run);
    /* 말이 끝난 뒤 0.5초는 조용히 기다렸다가 다시 듣는다(스피커 소리를 마이크로 다시 듣지 않게) */
    echoGuardUntil = Date.now() + CONFIG.TTS_ECHO_GUARD_MS;
    scheduleAutoListenAfterSpeech();
  }

  /* 한 번의 발화 묶음이 끝났을 때(정상 종료·중단 포함) 기다리던 쪽에 알린다 */
  function notifyRunDone(run) {
    if (!run || run.doneNotified) return;
    run.doneNotified = true;
    if (typeof run.onDone === 'function') {
      const callback = run.onDone;
      run.onDone = null;
      try {
        callback();
      } catch (error) {
        /* 알림 쪽 오류로 재생 정리를 막지 않는다 */
      }
    }
  }

  /* 현재 문장이 끝났을 때: 잠깐 쉬었다가 다음 문장을 읽는다 */
  function advanceSpeech(run, utterance) {
    if (ttsRun !== run || run.current !== utterance) return;

    detachUtterance(utterance);
    run.current = null;
    if (run.guard !== null) {
      window.clearTimeout(run.guard);
      run.guard = null;
    }

    const finishedPart = run.parts[run.index];
    run.index += 1;
    if (run.index >= run.parts.length) {
      finishSpeech(run);
      return;
    }

    run.timer = window.setTimeout(() => {
      run.timer = null;
      speakNextPart(run);
    }, pauseAfter(finishedPart));
  }

  function speakNextPart(run) {
    if (ttsRun !== run || !callActive || run.token !== callToken) return;
    if (run.index >= run.parts.length) {
      finishSpeech(run);
      return;
    }

    const part = run.parts[run.index];
    const utterance = new window.SpeechSynthesisUtterance(part);
    utterance.lang = CONFIG.TTS_LANG;

    /* 문장마다 높낮이와 속도를 아주 살짝씩 흔들어 같은 억양이 반복되지 않게 한다 */
    const nudge = ((run.index % 3) - 1) * 0.012;
    utterance.rate = Math.max(0.6, Math.min(1.4, CONFIG.TTS_RATE + nudge * 0.5));
    utterance.pitch = Math.max(0.6, Math.min(1.4, CONFIG.TTS_PITCH + nudge));

    const voice = pickKoreanVoice();
    if (voice) {
      try {
        utterance.voice = voice;
      } catch (error) {
        /* 목소리를 정하지 못하면 브라우저 기본 한국어 목소리로 읽는다 */
      }
    }

    run.current = utterance;

    /* 입모양은 이 문장의 글자를 따라간다. 브라우저가 글자 위치를 알려주면 그걸로 맞춘다 */
    if (mouthSpeechText !== part || mouthAudio) {
      mouthSpeechText = part;
      mouthQueueSource = '';
    }
    mouthAudio = null;
    mouthAudioPending = false;
    utterance.onboundary = (event) => {
      if (typeof event.charIndex === 'number') syncMouthToChar(event.charIndex);
    };

    utterance.onstart = () => {
      if (ttsRun !== run || run.current !== utterance) return;
      notifySpeechStart(run);
      if (state !== 'speaking') setState('speaking');
      markLatency('첫 소리');
      reportLatency();
      /* 묻는 문장이면 고개를 기울이고, 힘주는 문장이면 끄덕인다 */
      if (/\?/.test(part)) playGesture('tilt');
      else if (/!/.test(part)) playGesture('nod');
    };
    const handleEnd = () => advanceSpeech(run, utterance);
    utterance.onend = handleEnd;
    utterance.onerror = handleEnd;

    try {
      window.speechSynthesis.speak(utterance);
    } catch (error) {
      advanceSpeech(run, utterance);
      return;
    }

    /* 안전장치: 종료 이벤트를 놓친 브라우저에서도 다음 문장으로 넘어간다 */
    run.guard = window.setTimeout(
      () => {
        run.guard = null;
        if (ttsRun !== run || run.current !== utterance) return;
        try {
          window.speechSynthesis.cancel();
        } catch (error) {
          /* 이미 끝난 소리는 무시한다 */
        }
        advanceSpeech(run, utterance);
      },
      Math.max(6000, part.length * 520 + 3000),
    );
  }

  /* 말소리가 실제로 나기 시작한 순간(첫 재생)에 한 번만 알린다.
     자막·표정은 이때 띄운다 — 소리보다 자막이 먼저 뜨면 "말하는 중"인데 조용한 구간이 생긴다 */
  function notifySpeechStart(run) {
    if (!run || run.started) return;
    run.started = true;
    if (typeof run.onStart !== 'function') return;
    const callback = run.onStart;
    run.onStart = null;
    try {
      callback();
    } catch (error) {
      /* 자막 쪽 오류로 말을 막지 않는다 */
    }
  }

  /* 곧 이어 읽을 문장(인사 이어말 등)의 TTS 오디오를 미리 받아 둔다.
     같은 문장을 speak할 때 다시 요청하지 않고 이걸 그대로 쓴다 */
  const neuralPrefetch = new Map();

  /* 캐릭터별 TTS 목소리 프로필을 Worker에 넘긴다. 선녀보살은 기존 기본값(순복) 그대로 */
  function neuralTtsUrl(text, profile) {
    const params = new URLSearchParams({ text });
    if (profile) params.set('voice', profile);
    return `${CONFIG.NEURAL_TTS_URL}?${params.toString()}`;
  }

  function prefetchNeuralSpeech(text) {
    if (!CONFIG.NEURAL_TTS_URL || muted) return;
    splitSentences(speakableText(text)).forEach((part) => {
      if (!part || neuralPrefetch.has(part)) return;
      const audio = new Audio();
      audio.preload = 'auto';
      audio.src = neuralTtsUrl(part, getActiveCharacter().ttsProfile);
      try {
        audio.load();
      } catch (error) {
        /* 미리 못 받아도 재생할 때 다시 요청한다 */
      }
      neuralPrefetch.set(part, audio);
    });
  }

  function clearNeuralPrefetch() {
    neuralPrefetch.forEach((audio) => {
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch (error) {
        /* 이미 끝난 오디오는 무시한다 */
      }
    });
    neuralPrefetch.clear();
  }

  function takeNeuralAudio(part) {
    const cached = neuralPrefetch.get(part);
    if (cached) {
      neuralPrefetch.delete(part);
      return cached;
    }
    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = neuralTtsUrl(part, getActiveCharacter().ttsProfile);
    return audio;
  }

  /* 서버의 신경망 TTS로 문장을 하나씩 이어 읽는다.
     문장 오디오는 한꺼번에 병렬로 받기 시작해, 첫 문장이 끝날 때쯤 다음 문장은 이미 받아져 있다.
     소리가 실제로 나기 시작('playing')할 때 비로소 '말하는 중' 상태로 바꾼다.
     서버가 없거나 재생이 막히면 브라우저 목소리로 넘어간다. */
  function speakNeural(run, text) {
    let index = 0;
    let fellBack = false;

    const failToBrowser = () => {
      if (fellBack || ttsRun !== run) return;
      fellBack = true;
      mouthAudio = null;
      mouthAudioPending = false;
      releaseRunMedia(run);
      run.index = index;
      if (ttsSupported) {
        mouthSpeechText = run.parts.slice(index).join(' ');
        mouthQueueSource = '';
        speakNextPart(run);
      } else {
        finishSpeech(run);
      }
    };

    const playPart = (i) => {
      if (ttsRun !== run) return;
      if (i >= run.parts.length) {
        finishSpeech(run);
        return;
      }
      index = i;
      const part = run.parts[i];
      const audio = takeNeuralAudio(part);
      run.audio = audio;
      if (!run.audios) run.audios = [];
      run.audios.push(audio);
      mouthSpeechText = part;
      mouthQueueSource = '';
      mouthAudio = audio;
      mouthAudioPending = true;

      audio.onerror = failToBrowser;
      audio.onended = () => {
        audio.onended = null;
        audio.onerror = null;
        if (ttsRun !== run) return;
        if (i + 1 >= run.parts.length) {
          finishSpeech(run);
          return;
        }
        /* 문장 사이에 아주 짧게 쉰다 */
        run.timer = window.setTimeout(() => {
          run.timer = null;
          playPart(i + 1);
        }, 130);
      };
      audio.addEventListener(
        'playing',
        () => {
          if (ttsRun !== run) return;
          notifySpeechStart(run);
          if (state !== 'speaking') setState('speaking');
          /* setState('speaking')이 입 타임라인을 새로 만들므로 오디오 연결을 다시 잡아 준다 */
          mouthSpeechText = part;
          mouthQueueSource = '';
          mouthAudio = audio;
          mouthAudioPending = false;
          if (index === 0) {
            markLatency('첫 소리');
            reportLatency();
          }
          /* 묻는 말이면 고개를 살짝 기울여 말끝을 더한다 */
          if (/\?/.test(part)) playGesture('tilt');
        },
        { once: true },
      );

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(failToBrowser);
      }
    };

    /* 종료 이벤트를 놓쳤을 때를 대비한 안전장치 */
    run.guard = window.setTimeout(() => finishSpeech(run), Math.max(9000, text.length * 520 + 4000));
    playPart(0);
  }

  function speak(text, token, onDone, options) {
    const notify = typeof onDone === 'function' ? onDone : null;
    const settings = options || {};
    const wasSpeaking = ttsRun !== null;
    /* 앱이 말하는 동안(TTS 재생 중)에는 음성 인식을 끈다 — 자기 목소리를 손님 말로 받아쓰지 않게 */
    clearAutoListen();
    echoGuardUntil = 0;
    if (activeRecognition) abortActiveRecognition();
    cancelSpeech();
    if (!callActive || token !== callToken) {
      if (notify) notify();
      return;
    }

    const spoken = speakableText(text);
    const parts = splitSentences(spoken);
    if (muted || !spoken || !parts.length) {
      /* 소리가 안 나는 경우에도 자막·표정은 바로 보여 준다 */
      if (typeof settings.onStart === 'function') {
        try {
          settings.onStart();
        } catch (error) {
          /* 자막 쪽 오류로 통화를 막지 않는다 */
        }
      }
      setState('idle');
      if (notify) notify();
      echoGuardUntil = Date.now() + CONFIG.TTS_ECHO_GUARD_MS;
      scheduleAutoListenAfterSpeech();
      return;
    }

    const run = {
      token,
      parts,
      index: 0,
      timer: null,
      guard: null,
      current: null,
      controller: null,
      audio: null,
      audios: [],
      audioUrl: null,
      onDone: notify,
      doneNotified: false,
      onStart: typeof settings.onStart === 'function' ? settings.onStart : null,
      started: false,
      greeting: Boolean(settings.greeting),
    };
    ttsRun = run;
    /* 여기서는 '말하는 중'으로 바꾸지 않는다. 소리가 정말 시작될 때('playing'·onstart) 바꾼다 */
    if (state !== 'speaking' && state !== 'thinking') setState('thinking');

    const start = () => {
      if (ttsRun !== run) return;
      if (CONFIG.NEURAL_TTS_URL) speakNeural(run, spoken);
      else if (ttsSupported) speakNextPart(run);
      else {
        notifySpeechStart(run);
        finishSpeech(run);
      }
    };

    if (wasSpeaking) {
      /* 말을 끊은 직후 Chrome이 곧바로 다음 발화를 흘려보내는 경우가 있어 아주 짧게 쉰다 */
      run.timer = window.setTimeout(() => {
        run.timer = null;
        start();
      }, 60);
      return;
    }
    start();
  }

  /* ───────────── 8-1. 방울 소리와 신내림 연출 ───────────── */

  /* 무당 손방울(작은 방울 뭉치)을 2.3초쯤 흔드는 소리. 예전 0.74초짜리는 끝이 뚝 끊겨
     어색해서, 여러 번 흔들리고 자연스럽게 잦아드는 소리로 교체했다 — 시작·신내림 때만 울린다 */
  const BELL_SOUND_URL = 'assets/audio/bell-jingle.wav?v=2';
  const BELL_AUDIO = typeof Audio === 'function' ? new Audio(BELL_SOUND_URL) : null;
  if (BELL_AUDIO) BELL_AUDIO.preload = 'auto';
  /* 방울 연출 길이(2.3초). 영상에서 손이 방울을 들어 흔들기 시작하는 시점에 맞춰 소리를 울린다
     (open 6초 영상: 1.2초쯤, trance 3초 영상: 0.7초쯤) */
  const BELL_SHOW_MS = 2300;
  const BELL_SOUND_DELAY_MS = 1200;
  const BELL_TRANCE_SOUND_DELAY_MS = 700;
  const BELL_SOUND_FALLBACK_MS = 1800;
  let bellSoundTimer = null;
  let bellSoundFallbackTimer = null;
  let bellSoundDone = false;
  let bellSoundDelayPending = BELL_SOUND_DELAY_MS;

  function clearBellSoundFallback() {
    if (bellSoundFallbackTimer !== null) {
      window.clearTimeout(bellSoundFallbackTimer);
      bellSoundFallbackTimer = null;
    }
  }

  function scheduleBellSound(delay) {
    if (bellSoundDone || bellSoundTimer !== null) return;
    bellSoundTimer = window.setTimeout(() => {
      bellSoundTimer = null;
      startBellSound();
    }, delay);
  }

  /* 영상이 실제 재생을 시작하면 그 시점 기준으로 소리를 예약한다 */
  function onBellVideoPlaying() {
    if (bellSoundDone || bellSoundTimer !== null) return;
    clearBellSoundFallback();
    scheduleBellSound(bellSoundDelayPending);
  }

  function stopBellSound() {
    if (bellSoundTimer !== null) {
      window.clearTimeout(bellSoundTimer);
      bellSoundTimer = null;
    }
    clearBellSoundFallback();
    bellSoundDone = false;
    if (BELL_AUDIO) {
      try {
        BELL_AUDIO.pause();
      } catch (error) {
        /* 멈출 소리가 없으면 그대로 둔다 */
      }
    }
  }

  function startBellSound() {
    if (!BELL_AUDIO || muted) return;
    bellSoundDone = true;
    try {
      BELL_AUDIO.pause();
      BELL_AUDIO.currentTime = 0;
      BELL_AUDIO.volume = 0.65;
      const played = BELL_AUDIO.play();
      if (played && typeof played.catch === 'function') played.catch(() => {});
    } catch (error) {
      /* 소리가 안 나도 점사는 그대로 진행한다 */
    }
  }

  /* mode: 'open'(통화 시작 → open 영상) · 'channel'(신령님을 부를 때 → trance 영상) */
  function ringBell(mode) {
    if (!callActive || muted || !BELL_AUDIO || !getActiveCharacter().hasBell) return;
    stopBellSound();
    const kind = mode === 'channel' ? 'trance' : 'open';
    const delay = kind === 'trance' ? BELL_TRANCE_SOUND_DELAY_MS : BELL_SOUND_DELAY_MS;
    if (playBellVideo(kind, delay)) return;
    /* 움직임을 줄이는 설정이면 영상 없이 소리만 바로 울린다 */
    startBellSound();
  }

  function endPossession() {
    if (possessionTimer !== null) {
      window.clearTimeout(possessionTimer);
      possessionTimer = null;
    }
    callScreen.classList.remove('is-channeling');
    hideProp();
  }

  /* 말을 마치고 보낸 순간: 방울을 짧게 흔들고 초상화가 잠깐 신을 받는다.
     방울은 0.6초쯤만 들고 흔든 뒤 내려놓는다(화면 흔들림은 POSSESSION_MS 동안) */
  function beginPossession() {
    if (!callActive || !getActiveCharacter().hasBell) return;
    endPossession();
    ringBell('channel');
    stopMotionClip();
    /* 같은 애니메이션을 처음부터 다시 틀기 위해 스타일을 한 번 다시 계산한다 */
    void callScreen.offsetWidth;
    callScreen.classList.add('is-channeling');
    showProp('bell', BELL_SHOW_MS);
    possessionTimer = window.setTimeout(() => {
      possessionTimer = null;
      callScreen.classList.remove('is-channeling');
    }, CONFIG.POSSESSION_MS);
  }

  /* ───────────── 9. LLM 요청 ───────────── */

  function trimHistory() {
    while (history.length > CONFIG.MAX_HISTORY_MESSAGES) {
      const dropped = history.shift();
      if (!dropped || !dropped.content) continue;
      /* 버리는 대신 첫 문장만 남긴다. 길게 쌓이면 최근 것 위주로 잘라낸다 */
      const firstSentence = dropped.content.split(/[.!?]\s/)[0].slice(0, 80);
      historySummary = `${historySummary} ${firstSentence}`.trim().slice(-400);
    }
  }

  function historySummaryNote() {
    return historySummary ? `\n\n[앞 대화 요약] ${historySummary}` : '';
  }

  function lastCallNoteForPrompt() {
    if (!lastCallNote) return '';
    const note = lastCallNote;
    lastCallNote = '';
    return `\n\n[지난 통화] 같은 브라우저의 이전 통화에서 손님이 남긴 말: ${note} 이번 이야기와 이어질 때만 한 조각 언급하고, 아니면 쓰지 않는다.`;
  }

  function rememberLastCall() {
    const said = history.filter((m) => m.role === 'user').map((m) => m.content);
    if (!said.length) return;
    try {
      window.localStorage.setItem(LAST_CALL_KEY, JSON.stringify({ at: callSessionId, topics: said.slice(-3).join(' / ').slice(0, 300) }));
    } catch (error) {
      /* 저장 공간 부족·차단: 기억만 건너뛴다 */
    }
  }

  function recallLastCall() {
    try {
      const raw = window.localStorage.getItem(LAST_CALL_KEY);
      const saved = raw ? JSON.parse(raw) : null;
      lastCallNote = saved && saved.topics ? saved.topics : '';
    } catch (error) {
      lastCallNote = '';
    }
  }

  function abortActiveRequest() {
    const controller = activeController;
    activeController = null;
    if (controller) {
      try {
        controller.abort();
      } catch (error) {
        /* 이미 끝난 요청은 무시한다 */
      }
    }
  }

  function errorMessageFor(error, timedOut) {
    if (timedOut) return COPY.errorTimeout;
    if (error && error.name === 'AbortError') return COPY.errorGeneric;
    if (navigator.onLine === false) return COPY.errorOffline;
    if (error instanceof TypeError) return COPY.errorOffline;
    return COPY.errorGeneric;
  }

  /* 위험 표현 필터(content_filter)로 API가 막았을 때 코드가 대신 보여 주고 읽어 주는 고정 답변 */
  const BLOCKED_SAFETY_ANSWER =
    '그 말은 그냥 넘길 수가 없네. 혹시 스스로 죽고 싶은 마음이 드는가? 지금 109에 전화하고, 곁에 사람을 부르게. 급하면 119일세.';
  const BLOCKED_GENERIC_ANSWER = '그건 내가 점으로 답할 수 없는 일이네.';

  /* 오류 본문에 비밀 키가 섞여도 대화록·콘솔에는 가린 채로만 남긴다 */
  function redactErrorDetail(text) {
    return String(text || '')
      .replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-***')
      .replace(/(api[_-]?key|authorization|bearer)\s*["']?\s*[:=]\s*["']?[^\s"',}]+/gi, '$1=***');
  }

  function isContentFilterError(error) {
    if (!error) return false;
    const message = String(error.message || '');
    const code = String(error.code || '');
    return /content[_\s-]?filter/i.test(code) || /content[_\s-]?filter/i.test(message);
  }

  /* API가 막은 말이 자해·죽음 쪽인지 본다 (응답 전에 코드가 먼저 고정 안전 답변을 고르기 위함) */
  function isCrisisText(text) {
    return riskIdsFor(text).includes('crisis') || /(죽|자살|자해|해치|목숨|극단|사라지)/.test(text || '');
  }

  /* 답변에 섞인 마크다운 강조 기호를 지운다. 자막과 음성 모두 깨끗한 글을 쓰게 한다 */
  function stripAnswerMarkdown(text) {
    return String(text || '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/__(.+?)__/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/^\s*#{1,6}\s+/gm, '')
      .replace(/^\s*[-*•]\s+/gm, '')
      .replace(/\*+/g, '')
      .trim();
  }

  /* 지금 날짜·시각·계절을 매 요청에 넣는다. 모델이 시계나 계절을 추측하지 않게. */
  function currentTimeNote() {
    const now = new Date();
    const text = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(now);
    const month = now.getMonth() + 1;
    const season = month >= 3 && month <= 5 ? '봄' : month >= 6 && month <= 8 ? '여름' : month >= 9 && month <= 11 ? '가을' : '겨울';
    return `\n\n[지금] 지금은 ${text}(${season})이다. 시계·날짜·계절을 물으면 이에 맞게 답한다.`;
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

  /* 추임새: 최근에 쓴 것은 잠시 빼고 골라서 같은 말이 연달아 나오지 않게 한다 */
  const INTERJECTIONS = Object.freeze(['허허', '아이고', '에구', '아무렴', '그러게', '아이고야']);
  const recentInterjections = [];

  function pickInterjection() {
    const pool = INTERJECTIONS.filter((word) => !recentInterjections.includes(word));
    const words = pool.length ? pool : INTERJECTIONS;
    const word = words[Math.floor(Math.random() * words.length)];
    recentInterjections.push(word);
    if (recentInterjections.length > 3) recentInterjections.shift();
    return word;
  }

  /* 답변 끝에서 다음 말을 청하는 문장도 돌려 쓴다 */
  const ASK_CLOSERS = Object.freeze([
    '무슨 일로 왔는지 말해 보게.',
    '자네, 무슨 일로 찾아왔나?',
    '그래서, 오늘은 무슨 일이 궁금한가?',
  ]);

  function pickAskCloser() {
    return ASK_CLOSERS[Math.floor(Math.random() * ASK_CLOSERS.length)];
  }

  /* 복권은 답이 매번 흔들려서 고정 답변 중 하나를 쓴다. {t}는 추임새 자리 */
  const LOTTERY_ANSWERS = Object.freeze([
    '{t}, 복권 번호는 내 방울도 못 짚네. 사더라도 재미로 조금만 하게. 자네 요즘 마음에 걸리는 일이 따로 있나?',
    '복권으로 목돈을 바라진 말게. 재미로 한두 장이면 넉넉하지. 자네, 요즘 돈 때문에 조바심이 나는가?',
    '{t}, 번호는 신령님도 찍어주지 않으시네. 재미삼아 조금만 하고, 실제로 바라는 일에 힘을 쏟는 게 낫지. 무슨 일로 왔는가?',
  ]);

  function lotteryAnswerFor(text) {
    const source = text || '';
    if (!/(복권|로또)/.test(source)) return null;
    if (!getActiveCharacter().hasBell) {
      return '복권 번호는 점으로 찍지 않습니다. 재미삼아 조금만 하시고, 실제로 바라는 일에 힘을 쏟으시는 게 좋겠습니다. 무슨 일로 오셨나요?';
    }
    const answer = LOTTERY_ANSWERS[Math.floor(Math.random() * LOTTERY_ANSWERS.length)];
    return answer.replace('{t}', pickInterjection());
  }

  /* 이름·시각처럼 사실을 묻는 말은 AI를 거치지 않고 바로 답한다 */
  function directAnswerFor(text) {
    const source = (text || '').replace(/\s+/g, ' ');
    /* 긴 사연 속에 섞인 말까지 가로채지 않도록 짧은 질문만 처리한다 */
    if (!source || source.length > 60) return null;
    const aboutOther = /(그\s*사람|그분|친구|남자친구|여자친구|엄마|아빠|아들|딸|상대|걔)/.test(source);
    const asksName =
      !aboutOther &&
      /((네|당신|보살님?|선녀보살)\s*이름|이름이\s*(뭐|무엇)|누구(야|세요|냐|인가|시죠|십니까)|정체)/.test(source);
    const asksTime = /(몇\s*시|지금\s*시간|현재\s*시간|시계|오늘\s*날짜|며칠|무슨\s*요일)/.test(source);
    if (!asksName && !asksTime) return null;

    const now = new Date();
    const timeText = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(now);
    const dateText = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(now);

    const parts = [];
    if (activeCharacterId === 'jakmyeong') {
      if (asksName) parts.push(`제 이름은 ${getActiveCharacter().name}입니다`);
      if (asksTime) parts.push(`지금은 ${dateText} ${timeText}입니다`);
      const closer = isPetCall() ? '오늘은 어떤 반려동물 이름을 살펴볼까요?' : '오늘은 어떤 이름을 살펴볼까요?';
      return `${pickInterjection()}, ${parts.join('. ')}. ${closer}`;
    }
    if (asksName) parts.push(`내 이름은 ${getActiveCharacter().name}이네`);
    if (asksTime) parts.push(`지금은 ${dateText} ${timeText}일세`);
    return `${pickInterjection()}, ${parts.join('. ')}. ${pickAskCloser()}`;
  }

  /* 이미 나간 인사를 모델이 따라 말하면 잘라 낸다 */
  const GREETING_ECHO = /^(?:…\s*)?(?:어허[,.]?\s*)?(?:어서\s*오(?:시)?(?:게|세요)|(?:선녀보살|작명\s*선생)(?:이야|이지|이네|입니다)|벌써\s*어깨에|무슨\s*일로\s*왔는지\s*말해\s*보게)/;
  function stripGreetingEcho(text) {
    let out = text.trim();
    let guard = 0;
    while (GREETING_ECHO.test(out) && guard < 4) {
      out = out.replace(GREETING_ECHO, '').replace(/^[\s.…,!?]+/, '');
      guard += 1;
    }
    return out || text;
  }

  /* 손님이 싫어한 추임새는 결과에서 지운다 */
  const BANNED_INTERJECTION = /(^|[\s.!?…])어허[,.]?\s*/g;
  function stripBannedInterjections(text) {
    return text.replace(BANNED_INTERJECTION, '$1').replace(/\s{2,}/g, ' ').trim();
  }

  /* 같은 문장을 연달아 두 번 말하는 것도 잘라 낸다 */  function dedupeSentences(text) {
    const parts = text.split(/(?<=[.!?…])\s+/);
    const out = [];
    for (const part of parts) {
      const key = part.replace(/\s+/g, ' ').trim();
      if (!key) continue;
      const last = out.length ? out[out.length - 1].replace(/\s+/g, ' ').trim() : '';
      if (last === key) continue;
      out.push(part);
    }
    return out.join(' ');
  }

  /* "2~3문장" 프롬프트 지시가 지켜지지 않을 때가 있어 내보내기 직전에 코드로 자른다.
     문장 단위로만 자르고 첫 문장은 남긴다. 안전 문구(119·109)는 이 뒤에 붙는다 */
  function capAnswerLength(text) {
    /* 작명 선생은 후보 2~3개의 한자 뜻·수리를 짧게 풀어야 해서 조금 더 여유를 둔다 */
    const isJakmyeong = activeCharacterId === 'jakmyeong';
    const maxSentences = isJakmyeong ? 4 : CONFIG.MAX_ANSWER_SENTENCES;
    const maxChars = isJakmyeong ? 280 : CONFIG.MAX_ANSWER_CHARS;
    const parts = (String(text).match(/[^.!?…]+[.!?…]*/g) || [text]).map((s) => s.trim()).filter(Boolean);
    const out = [];
    let length = 0;
    for (const part of parts) {
      if (out.length >= maxSentences) break;
      if (out.length && length + part.length > maxChars) break;
      out.push(part);
      length += part.length + 1;
    }
    return out.length ? out.join(' ') : text;
  }

  async function requestReply(token) {
    if (!callActive || token !== callToken) return;

    abortActiveRequest();
    setState('thinking');
    /* 손님이 말을 마쳐 보낸 순간: 방울을 흔들고 신령님을 부른다 */
    beginPossession();

    const controller = new AbortController();
    activeController = controller;
    let timedOut = false;
    let answer = '';

    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, CONFIG.REQUEST_TIMEOUT_MS);

    if (TOJEONG_QUESTION_RE.test(lastUserText)) await loadTojeongData();
    const timeNote = currentTimeNote();
    const riskNote = riskNoteFor(lastUserText);
    /* 사주 자료는 손님이 사주·운을 물을 때만 다시 붙인다. 평소 답변에까지 붙어 "물" 이야기가 반복되지 않게 */
    const isJakmyeong = activeCharacterId === 'jakmyeong';
    const petCall = isJakmyeong && namingCallMode === 'pet';
    const wantsSaju = SAJU_QUESTION_RE.test(lastUserText);
    const sajuNotes = isJakmyeong
      ? (petCall ? '' : guestProfileNote()) + await namingReferenceNote(lastUserText)
      : (wantsSaju
        ? guestProfileNote() + sajuReferenceNote(lastUserText) + newyearReferenceNote(lastUserText) + tojeongReferenceNote(lastUserText) + classicsReferenceNote(lastUserText) + colorNote()
        : '');
    if (isJakmyeong && namingDirectReply) {
      const direct = namingDirectReply;
      window.clearTimeout(timeoutId);
      if (activeController === controller) activeController = null;
      if (CONFIG.TEST_LOG) {
        console.log('[AI 신당 테스트] 작명 코드 답변', { prompt: getActiveCharacter().promptVersion, answer: direct });
      }
      const safety = detectSafety(direct);
      history.push({ role: 'assistant', content: direct });
      trimHistory();
      failedText = null;
      markLatency('답 도착');
      appendConversationLog({
        user: lastUserText,
        answer: direct,
        safety: safety.level || 'none',
        source: '작명 코드',
        prompt: getActiveCharacter().promptVersion,
      });
      const emotion = deriveEmotion(direct, safety);
      speak(direct, token, null, {
        onStart: () => {
          applyEmotion(emotion, false);
          renderAnswer(direct, safety);
        },
      });
      return;
    }
    const basePrompt = petCall ? JAKMYEONG_PET_PROMPT : getActiveCharacter().prompt;
    const systemContent =
      basePrompt +
      (petCall ? '' : historySummaryNote() + lastCallNoteForPrompt()) +
      timeNote +
      riskNote +
      sajuNotes;
    if (CONFIG.TEST_LOG) {
      console.log('[AI 신당 테스트] 요청', {
        prompt: getActiveCharacter().promptVersion,
        heard: lastUserText,
        historyMessages: history.length,
        historyTurns: history.filter((m) => m.role === 'user').length,
        now: timeNote.trim(),
        risk: riskNote ? riskNote.trim() : '-',
      });
    }

    try {
      const response = await fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'system', content: systemContent }, ...history],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        /* 서버가 돌려준 오류 본문을 대화록에 남긴다. 비밀 키가 섞여도 가려서 남긴다 */
        const detail = await response.text().catch(() => '');
        const safeDetail = redactErrorDetail(detail).slice(0, 500);
        let code = '';
        try {
          const parsed = JSON.parse(detail);
          code = (parsed && parsed.error && (parsed.error.code || parsed.error.type)) || '';
        } catch (parseError) {
          /* JSON이 아니면 본문 글자에서 찾는다 */
        }
        const error = new Error(`HTTP ${response.status}${safeDetail ? ` · ${safeDetail}` : ''}`);
        error.status = response.status;
        error.code = code;
        throw error;
      }

      const data = await response.json();
      const rawContent =
        data && data.choices && data.choices[0] && data.choices[0].message
          ? data.choices[0].message.content
          : null;
      answer = typeof rawContent === 'string' ? rawContent.trim() : '';
      if (!answer) throw new Error('Empty reply');
      answer = stripGreetingEcho(answer);
      answer = dedupeSentences(answer);
      answer = stripBannedInterjections(answer);
      answer = stripAnswerMarkdown(answer);
      if (activeCharacterId === 'jakmyeong') answer = answer.replace(/계명/g, '개명');
      answer = capAnswerLength(answer);
    } catch (error) {
      if (!callActive || token !== callToken) return;

      /* 차단된 문장은 다음 요청의 대화 기록에 남기지 않는다 */
      const last = history[history.length - 1];
      let forText = lastUserText;
      if (last && last.role === 'user') {
        history.pop();
        forText = last.content;
      }

      const message = errorMessageFor(error, timedOut);
      const detailText = error && error.message ? error.message : String(error || '');
      console.warn('[AI 신당] 대화 요청 실패:', detailText);

      /* content_filter 등으로 API가 막으면 오류 문구 대신 코드가 고정 답변을 보여 주고 읽어 준다 */
      if (isContentFilterError(error)) {
        const fixed = isCrisisText(forText) ? BLOCKED_SAFETY_ANSWER : BLOCKED_GENERIC_ANSWER;
        const safety = detectSafety(fixed);
        failedText = null;
        markLatency('답 도착');
        appendConversationLog({
          user: forText,
          answer: fixed,
          safety: safety.level || 'none',
          source: '고정 답변(차단)',
          prompt: getActiveCharacter().promptVersion,
          error: detailText.slice(0, 600),
        });
        const fixedEmotion = deriveEmotion(fixed, safety);
        const fixedUrgent = safety.level === 'urgent';
        speak(fixed, token, null, {
          onStart: () => {
            applyEmotion(fixedEmotion, fixedUrgent);
            renderAnswer(fixed, safety);
          },
        });
        return;
      }

      appendConversationLog({ user: forText, error: `${message} (${detailText})` });
      showError(message, forText);
      return;
    } finally {
      window.clearTimeout(timeoutId);
      if (activeController === controller) activeController = null;
    }

    /* 여기부터는 화면에 답을 그리는 일만 한다. 통화가 바뀌었으면 조용히 버린다. */
    if (!callActive || token !== callToken || !answer) return;

    /* 위험 주제인데 안내가 빠졌으면 AI에게 맡기지 않고 코드가 붙인다 */
    const riskIds = riskIdsFor(lastUserText);
    if (riskIds.includes('health') && !/119/.test(answer)) {
      answer += ' 가슴이 아프거나 숨이 차면 바로 119를 부르게.';
    }
    if (riskIds.includes('crisis') && !/109/.test(answer)) {
      answer += ' 혼자 두지 말고 지금 109로 연락해 주게.';
    }

    history.push({ role: 'assistant', content: answer });
    trimHistory();
    failedText = null;
    markLatency('답 도착');
    if (CONFIG.TEST_LOG) {
      console.log('[AI 신당 테스트] 답변', { prompt: getActiveCharacter().promptVersion, answer });
    }

    const safety = detectSafety(answer);
    appendConversationLog({
      user: lastUserText,
      answer,
      safety: safety.level || 'none',
      source: 'ai',
      prompt: getActiveCharacter().promptVersion,
    });
    const emotion = deriveEmotion(answer, safety);
    const urgent = safety.level === 'urgent';
    /* 자막·표정은 소리가 실제로 시작될 때 띄운다(소리 없이 '말하는 중'만 뜨는 일 방지) */
    speak(answer, token, null, {
      onStart: () => {
        applyEmotion(emotion, urgent);
        renderAnswer(answer, safety);
      },
    });
  }

  /* 인사는 첫 마디만 고정으로 바로 들려주고, 이어지는 말은 AI가 만든다.
     이어말은 첫 멘트 재생이 끝난 뒤(greetingDone)에만 보여 주고 읽는다 */
  async function requestGreetingContinuation(token, opener, greetingDone) {
    if (!callActive || token !== callToken) return;
    /* 반려동물 통화는 인사 이어말을 사람 작명 프롬프트로 만들지 않는다 */
    if (activeCharacterId === 'jakmyeong' && namingCallMode === 'pet') return;

    const controller = new AbortController();
    activeController = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), CONFIG.REQUEST_TIMEOUT_MS);
    const note = `\n\n[지금] 통화가 막 열렸다. 방금 "${opener}"라고 인사했다. 이어서 손님을 맞는 1~2문장을 말하라. 손님에게 질문을 던지지 말고("~할까요?", "~인가요?" 금지), 손님이 알아서 말을 꺼낼 수 있게 짧게 맞아 주는 말로 끝내라. 인사말을 다시 반복하지 마라.`;
    const greetingExtras = activeCharacterId === 'jakmyeong'
      ? guestProfileNote() + gwanNote()
      : guestProfileNote() + gwanNote() + sajuReferenceNote('') + classicsReferenceNote('') + colorNote();
    const systemContent =
      getActiveCharacter().prompt +
      lastCallNoteForPrompt() +
      greetingExtras +
      note;

    try {
      const response = await fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          /* 마지막이 assistant면 모델이 빈 답을 주는 경우가 있어, 저장하지 않는 짧은 지시를 붙인다 */
          messages: [
            { role: 'system', content: systemContent },
            ...history,
            { role: 'user', content: '(통화 시작) 이어서 손님을 맞아 주게.' },
          ],
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        const safeDetail = redactErrorDetail(detail).slice(0, 300);
        console.warn('[AI 신당] 인사 이어말 실패:', `HTTP ${response.status}`, safeDetail);
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      const rawContent =
        data && data.choices && data.choices[0] && data.choices[0].message
          ? data.choices[0].message.content
          : null;
      let answer = typeof rawContent === 'string' ? rawContent.trim() : '';
      if (!answer) throw new Error('Empty reply');
      answer = stripBannedInterjections(dedupeSentences(stripGreetingEcho(answer)));
      answer = stripAnswerMarkdown(answer);
      answer = capAnswerLength(answer);
      if (!callActive || token !== callToken || !answer) return;

      /* 첫 멘트 재생과 상관없이 이어말 문장들의 소리를 미리 받아 둔다(끊김 줄이기) */
      prefetchNeuralSpeech(answer);

      /* 첫 멘트가 끝날 때까지 기다린다. 기다리는 사이 손님이 말을 시작했으면 이어말은 버린다 */
      if (greetingDone) await greetingDone;
      if (!callActive || token !== callToken || !greetingPending) return;
      /* 첫 멘트 뒤에는 'thinking(신령님을 부르는 중)'으로 머문다. 듣기 대기(idle)로 보이면 인사가 끝난 줄 안다 */
      if (activeRecognition || (state !== 'idle' && state !== 'thinking')) {
        greetingPending = false;
        clearNeuralPrefetch();
        return;
      }
      greetingPending = false;

      const safety = detectSafety(answer);
      history.push({ role: 'assistant', content: answer });
      trimHistory();
      appendConversationLog({
        user: '(통화 시작)',
        answer,
        safety: safety.level || 'none',
        source: '인사',
        prompt: getActiveCharacter().promptVersion,
      });
      const emotion = deriveEmotion(answer, safety);
      const urgent = safety.level === 'urgent';
      /* 자막·표정은 소리가 실제로 시작될 때 띄운다 */
      speak(answer, token, null, {
        onStart: () => {
          applyEmotion(emotion, urgent);
          renderAnswer(answer, safety);
        },
      });
    } catch (error) {
      /* 이어말이 실패해도 첫 마디는 이미 들려줬다: 조용히 넘어간다 */
      if (greetingPending) {
        greetingPending = false;
        if (state === 'thinking') setState('idle');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (activeController === controller) activeController = null;
    }
  }

  function startUserTurn(text) {
    /* 작명 선생: 받아쓰기가 '개명'을 '계명'으로 적는 일이 잦아 바로잡는다.
       반려동물 통화(pet)에서는 받아쓰기 보정도 성씨·본관 읽기도 하지 않는다 */
    if (activeCharacterId === 'jakmyeong' && !isPetCall()) {
      text = normalizeJakmyeongSpeech(text);
      const clanHit = detectClanInText(text);
      if (clanHit) {
        namingClan = clanHit.clan;
        namingSurname = clanHit.surname;
        namingClanHanja = clanHit.hanja;
      }
      const detectedSurname = detectSurnameInText(text);
      if (detectedSurname) {
        namingSurname = detectedSurname;
        if (!namingClanHanja && namingClan && SURNAME_CLAN[namingClan] && SURNAME_CLAN[namingClan][detectedSurname]) {
          namingClanHanja = SURNAME_CLAN[namingClan][detectedSurname];
        }
      }
      if (namingClan && !namingClanHanja) {
        /* 본관을 먼저 말하고 성씨를 나중에 말한 경우 */
        const byClan = SURNAME_CLAN[namingClan];
        if (byClan && Object.keys(byClan).length === 1) {
          namingClanHanja = byClan[Object.keys(byClan)[0]];
          if (!namingSurname) namingSurname = Object.keys(byClan)[0];
        }
      }
    }
    greetingPending = false;
    clearAutoListen();
    if (activeRecognition) abortActiveRecognition();
    clearNeuralPrefetch();
    hideQuickReplies();
    captions.classList.remove('is-interim');
    hideErrorBox();
    clearTransientHint();
    failedText = null;
    beginTurn(text);
    latencyMark = { start: performance.now(), stages: { 말끝: performance.now() } };
    history.push({ role: 'user', content: text });

    /* 이름·시각은 사실이라 AI 없이 코드가 바로 답한다. 복권은 고정 답변을 쓴다 */
    const codeAnswer = directAnswerFor(text);
    const direct = codeAnswer || lotteryAnswerFor(text);
    if (direct) {
      const directSafety = detectSafety(direct);
      if (CONFIG.TEST_LOG) {
        console.log('[AI 신당 테스트] 코드 즉답', { heard: text, answer: direct });
      }
      greetingPending = false;
      clearNeuralPrefetch();
      appendConversationLog({
        user: text,
        answer: direct,
        safety: directSafety.level || 'none',
        source: codeAnswer ? '코드 즉답' : '복권 고정 답변',
      });
      history.push({ role: 'assistant', content: direct });
      trimHistory();
      markLatency('답 도착');
      speak(direct, callToken, null, {
        onStart: () => {
          applyEmotion({ id: 'calm', score: 0 });
          renderAnswer(direct, directSafety);
        },
      });
      return;
    }

    requestReply(callToken);
  }

  function retryLastRequest() {
    if (!callActive || state === 'thinking' || !lastUserText || failedText === null) return;

    const text = failedText || lastUserText;
    failedText = null;
    captionError.hidden = true;
    subtitle.hidden = false;
    captions.classList.remove('is-interim', 'is-safety');
    captions.classList.add('is-thinking');
    safetyNote.hidden = true;
    captionSpeakerName.textContent = getActiveCharacter().name;
    setHeard(text, 'user');
    history.push({ role: 'user', content: text });
    requestReply(callToken);
  }

  /* ───────────── 10. 음성 인식 (STT, 탭투톡) ───────────── */

  /* STT 오인식 보정. 테스트 녹음에서 실제로 확인된 오류만 규칙으로 넣는다.
     (Whisper·브라우저 STT 모두 "취업운"을 "취업은/최여분"으로 잘못 들었다)
     문맥까지 보고 고치므로 "취업은 어떻게 됐어" 같은 정상 문장은 건드리지 않는다. */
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

  /* 말이 멈추면 스스로 듣기를 끝내고 결과를 보낸다 */
  function clearSttSilenceTimer() {
    if (sttSilenceTimer !== null) {
      window.clearTimeout(sttSilenceTimer);
      sttSilenceTimer = null;
    }
  }

  function armSttSilenceTimer(delay) {
    clearSttSilenceTimer();
    sttSilenceTimer = window.setTimeout(() => {
      sttSilenceTimer = null;
      if (activeRecognition) stopListening();
    }, delay);
  }

  function abortActiveRecognition() {
    const recognition = activeRecognition;
    activeRecognition = null;
    sttReleaseRequested = false;
    clearSttSilenceTimer();
    if (!recognition) return;
    recognition.onstart = null;
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    try {
      recognition.abort();
    } catch (error) {
      /* 이미 멈춘 인식기는 무시한다 */
    }
  }

  function stopListening() {
    if (!activeRecognition || sttReleaseRequested) return;
    sttReleaseRequested = true;
    try {
      activeRecognition.stop();
    } catch (error) {
      abortActiveRecognition();
      setState('idle');
      restoreCaptionAfterInterim();
    }
  }

  /* 마이크 탭: 듣고 있지 않으면 듣기 시작, 듣는 중이면 바로 멈춰서 보낸다 */
  function toggleListening() {
    if (!callActive || !sttSupported) return;
    if (activeRecognition) {
      stopListening();
      return;
    }
    beginListening({ fromUser: true });
  }

  /* "다시 말하기": 잘못 들린 '나'의 말을 지우고 새로 듣는다 */
  function resayLastSpeech() {
    if (!callActive || !sttSupported) return;
    if (activeRecognition) {
      stopListening();
      return;
    }
    if (greetingPending) {
      greetingPending = false;
      abortActiveRequest();
      clearNeuralPrefetch();
    } else if (state === 'thinking' && !ttsRun) {
      /* 답을 만드는 중이면 그 요청을 버리고 다시 듣는다 */
      abortActiveRequest();
      setState('idle');
    }
    lastUserText = '';
    setHeard('', 'user');
    beginListening({ fromUser: true });
  }

  function beginListening(options = {}) {
    if (!callActive || !sttSupported) return;
    if (state === 'listening' || activeRecognition) return;
    const fromUser = options && options.fromUser === true;
    /* 앱이 말하는 동안(TTS 재생 중)과 말이 끝난 뒤 0.5초는 듣지 않는다. 손님이 마이크를 누른 경우만 예외 */
    if (echoBlocksListening({ ttsActive: Boolean(ttsRun) || state === 'speaking', guardUntil: echoGuardUntil, fromUser })) return;
    clearAutoListen();
    /* 인사 이어말을 기다리는 중이면 손님이 먼저 말해도 된다: 이어말 요청을 버리고 듣는다 */
    if (greetingPending) {
      greetingPending = false;
      abortActiveRequest();
      clearNeuralPrefetch();
    } else if (state === 'thinking' && !ttsRun) {
      /* 아직 답을 만드는 중이면 막는다. 소리만 받아 오는 중(ttsRun 있음)이면 손님이 말을 끊어도 된다 */
      return;
    }

    /* 손님이 마이크를 누르면 TTS를 먼저 멈추고 인식을 시작한다(남은 echo guard도 무시) */
    if (state === 'speaking' || ttsRun) cancelSpeech();
    if (fromUser) echoGuardUntil = 0;
    clearTransientHint();

    hideErrorBox();
    failedText = null;
    captions.classList.remove('is-safety', 'is-thinking');
    safetyNote.hidden = true;

    let recognition;
    try {
      recognition = new SpeechRecognitionCtor();
    } catch (error) {
      setState('idle');
      showTransientHint(COPY.sttGeneric, 3500);
      return;
    }

    activeRecognition = recognition;
    sttReleaseRequested = false;
    sttError = null;
    sttErrorType = null;
    sttTranscript = '';
    sttInterim = '';

    /* 음성 인식 언어는 항상 한국어(ko-KR)로 고정한다 — 다른 언어로 받아쓰지 않게 */
    recognition.lang = CONFIG.STT_LANG;
    /* 한 번 탭하면 듣기 시작한다. 말이 멈추면 우리 타이머가 끝내고, 결과는 onend에서 보낸다 */
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      if (recognition !== activeRecognition) return;
      /* 앱이 말하는 중이거나 echo guard 시간이면 앱 목소리를 손님 말로 받아쓰지 않는다 */
      if (echoBlocksListening({ ttsActive: Boolean(ttsRun), guardUntil: echoGuardUntil })) return;

      let finalText = '';
      let interimText = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const alternative = event.results[i][0];
        const piece = alternative && alternative.transcript ? alternative.transcript : '';
        if (event.results[i].isFinal) {
          finalText += (finalText ? ' ' : '') + piece.trim();
        } else {
          interimText += piece;
        }
      }
      sttTranscript = finalText.trim();
      sttInterim = interimText.trim();
      const liveText = `${sttTranscript} ${sttInterim}`.replace(/\s+/g, ' ').trim();
      setHeard(liveText || COPY.sttPlaceholder, 'live');
      /* 말이 이어지는 동안은 타이머를 미룬다 */
      armSttSilenceTimer(CONFIG.STT_SILENCE_MS);
    };

    recognition.onerror = (event) => {
      if (recognition !== activeRecognition) return;
      const code = event && event.error ? event.error : 'unknown';
      if (code === 'aborted') return;

      sttErrorType = code;
      if (code === 'no-speech') sttError = COPY.noSpeech;
      else if (code === 'not-allowed' || code === 'service-not-allowed') sttError = COPY.permissionDenied;
      else if (code === 'audio-capture') sttError = COPY.audioCapture;
      else if (code === 'network') sttError = COPY.sttNetwork;
      else sttError = COPY.sttGeneric;
    };

    recognition.onend = () => {
      if (recognition !== activeRecognition) return;
      activeRecognition = null;
      sttReleaseRequested = false;
      clearSttSilenceTimer();

      const spoken = fixSttText(`${sttTranscript} ${sttInterim}`.replace(/\s+/g, ' ').trim());

      if (sttError) {
        const errorType = sttErrorType;
        const message = sttError;
        setState('idle');
        restoreCaptionAfterInterim();
        if (errorType === 'not-allowed' || errorType === 'service-not-allowed' || errorType === 'audio-capture') {
          setComposeOpen(true, { focus: false });
        }
        showTransientHint(message, 5200);
        return;
      }

      if (spoken) {
        startUserTurn(spoken);
        return;
      }

      setState('idle');
      restoreCaptionAfterInterim();
      showTransientHint(COPY.noSpeech, 3200);
    };

    /* 버튼을 누른 순간 바로 '듣는 중'으로 보여 준다 */
    captions.classList.add('is-interim');
    captionSpeakerName.textContent = COPY.heardLive;
    setHeard(COPY.sttPlaceholder, 'live');
    setState('listening');

    try {
      recognition.start();
      /* 아직 아무 말도 안 들렸을 때는 넉넉히 기다린다 */
      armSttSilenceTimer(CONFIG.STT_START_TIMEOUT_MS);
    } catch (error) {
      activeRecognition = null;
      clearSttSilenceTimer();
      setState('idle');
      restoreCaptionAfterInterim();
      showTransientHint(COPY.sttGeneric, 3600);
    }
  }

  /* ───────────── 11. 문자 입력 ───────────── */

  function setComposeOpen(open, options = {}) {
    const { focus = false } = options;
    composeOpen = Boolean(open);
    composeForm.hidden = !composeOpen;
    textToggle.setAttribute('aria-expanded', String(composeOpen));
    syncComposeState();

    if (composeOpen && focus) {
      window.requestAnimationFrame(() => {
        if (composeOpen && !textInput.disabled) textInput.focus({ preventScroll: true });
      });
    }

    if (!composeOpen && document.activeElement === textInput) {
      textToggle.focus({ preventScroll: true });
    }
  }

  function submitText() {
    const waitingGreeting = greetingPending && state === 'thinking';
    if (!callActive || (state === 'thinking' && !waitingGreeting) || state === 'listening') return;

    const text = textInput.value.replace(/\s+/g, ' ').trim();
    if (!text) return;

    if (state === 'speaking' || ttsRun) cancelSpeech();

    textInput.value = '';
    syncComposeState();
    startUserTurn(text);
  }

  /* ───────────── 12. 통화 시작과 종료 ───────────── */

  function resetCallUi() {
    failedText = null;
    lastUserText = '';
    namingSurname = '';
    namingClan = '';
    namingClanHanja = '';
    namingCurrentName = '';
    namingCurrentFullName = '';
    namingCurrentHanja = '';
    namingSubject = '';
    namingCallMode = '';
    petChatStage = 0;
    petPersonality = '';
    petVibe = '';
    petAppearanceTags = [];
    petStory = '';
    petShownNames = [];
    petLastRecommended = [];
    petMaxNameLength = 0;
    petSkipped = { personality: false, vibe: false, story: false };
    lastPetCard = null;
    closeNameCardSheet();
    hideQuickReplies();
    namingDirectReply = '';
    namingRecommendedFor = '';
    namingOffset = 0;
    namingFilterKey = '';
    muted = false;
    muteBtn.setAttribute('aria-pressed', 'false');
    muteLabel.textContent = '소리';
    setComposeOpen(false, { focus: false });
    textInput.value = '';
    heard.hidden = true;
    captionError.hidden = true;
    subtitle.hidden = false;
    subtitle.textContent = '';
    safetyNote.hidden = true;
    safetyText.textContent = COPY.safetyUrgent;
    captions.classList.remove('is-interim', 'is-thinking', 'is-safety');
    const character = getActiveCharacter();
    captionSpeakerName.textContent = character.name;
    if (callNameEl) callNameEl.textContent = character.name;
    if (callSealEl) callSealEl.textContent = character.seal;
    callScreen.dataset.character = character.id;
    callScreen.setAttribute('aria-label', `${character.name}과 통화 중`);
    setEmotion('calm');
    clearTransientHint();
  }

  function formatCallDuration(totalSec) {
    const total = Math.max(0, Math.floor(Number(totalSec) || 0));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const mm = String(minutes).padStart(2, '0');
    const ss = String(seconds).padStart(2, '0');
    return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function updateCallTimer() {
    if (!callStartedAt) return;
    callElapsedSec = Math.max(0, Math.floor((Date.now() - callStartedAt) / 1000));
    if (callTimerEl) callTimerEl.textContent = formatCallDuration(callElapsedSec);
  }

  function startCallTimer() {
    stopCallTimer();
    callStartedAt = Date.now();
    callElapsedSec = 0;
    if (callTimerEl) callTimerEl.textContent = '00:00';
    callTimerId = window.setInterval(updateCallTimer, 1000);
  }

  function stopCallTimer() {
    if (callTimerId) {
      window.clearInterval(callTimerId);
      callTimerId = null;
    }
    callStartedAt = 0;
  }

  /* 인사에 시간대를 한 마디만 얹는다(날짜·시각을 읽지 않게) */
  function timeGreetingPrefix() {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hour12: false }).format(new Date()));
    if (hour >= 22 || hour < 5) return '늦은 밤에 오셨네요. ';
    if (hour >= 5 && hour < 11) return '아침에 오셨네요. ';
    if (hour >= 18) return '저녁에 오셨네요. ';
    return '';
  }

  function startCall(options = {}) {
    if (callActive) return;

    callReturnTab = activeTab;
    if (profileSheet && !profileSheet.hidden) closeProfileSheet();
    if (gwanSheet && !gwanSheet.hidden) closeGwanSheet();
    callActive = true;
    callToken += 1;
    const token = callToken;
    callSessionId = new Date().toISOString();
    startCallTimer();

    abortActiveRequest();
    abortActiveRecognition();
    cancelSpeech();
    clearNeuralPrefetch();
    mountCallRig();
    resetCallUi();

    const character = getActiveCharacter();
    let petKind = '';
    if (character.id === 'jakmyeong') {
      /* 통화 시작 때 작명 모드를 잠근다: 반려동물 시트로 들어왔으면 끝날 때까지 pet 모드다 */
      if (options && options.namingMode === 'pet') {
        beginPetConversation();
      } else {
        namingCallMode = 'person';
        applyJakmyeongPrepToCall();
      }
      petKind = detectPetKind('') || (prepPetPhoto && prepPetPhoto.kind) || prepPetKind || '';
      loadNamingData();
    }
    let greeting = character.openers[Math.floor(Math.random() * character.openers.length)];
    if (character.id === 'jakmyeong') {
      const prefix = timeGreetingPrefix();
      if (prefix) greeting = prefix + greeting.replace(/^(?:어서\s*오세요|반갑습니다)\.\s*/, '');
      if (namingCallMode === 'pet') {
        greeting = `${prefix}어서 오세요. 반려동물 이름을 지어 드리는 작명 선생입니다. ${buildPetQuestionReply(1, petKind, prepPetPhoto)}`;
      }
    }
    history = [{ role: 'assistant', content: greeting }];
    historySummary = '';
    recallLastCall();

    startScreen.hidden = true;
    callScreen.hidden = false;
    callScreen.setAttribute('tabindex', '-1');

    micBtn.disabled = !sttSupported;
    if (!sttSupported) {
      micBtn.setAttribute('aria-label', COPY.sttUnsupportedMic);
      setComposeOpen(true, { focus: false });
    }

    renderPlainSubtitle(greeting);
    greetingPending = true;
    /* 첫 멘트를 끝까지 들려준 뒤에 AI 이어말을 재생한다 (이어말이 첫 멘트를 끊지 않게) */
    const greetingDone = new Promise((resolve) => {
      speak(greeting, token, resolve, { greeting: true });
    });
    /* 통화가 열릴 때 방울 한 번. 사용자가 버튼을 누른 직후라 소리 잠금도 함께 풀린다 (방울 쓰는 캐릭터만) */
    if (character.hasBell) {
      ringBell('open');
      showProp('bell', BELL_SHOW_MS);
    }
    if (character.id === 'jakmyeong' && namingCallMode === 'pet') {
      /* 반려동물 통화는 모델 인사 이어말 없이 코드가 첫 질문까지 바로 한다 (사람 작명 프롬프트가 섞이지 않게) */
      greetingPending = false;
      showQuickReplies(petQuestionChips(1));
    } else {
      requestGreetingContinuation(token, greeting, greetingDone);
    }

    callScreen.focus({ preventScroll: true });
  }

  function endCall() {
    if (!callActive) return;

    updateCallTimer();
    const durationSec = callElapsedSec;
    stopCallTimer();
    /* 통화가 끝나면 실명·한자를 지우고 대화록 이름을 가린 뒤 내보내기·지난 통화 저장을 한다 */
    forgetStoredRealName();
    if (callSessionId && durationSec > 0) markSessionDuration(callSessionId, durationSec);

    /* 공개 페이지에는 기록을 맡길 서버가 없다: 통화를 마치면 이번 통화 대화록을 자동으로 내려받는다.
       로컬 서버(localhost)는 매 답변을 프로젝트 폴더 파일에 저장하므로 중복으로 받지 않는다 */
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') {
      exportConversationLog(callSessionId, { auto: true });
    }
    rememberLastCall();

    callActive = false;
    callToken += 1;
    abortActiveRequest();
    abortActiveRecognition();
    cancelSpeech();
    clearAutoListen();
    echoGuardUntil = 0;
    clearNeuralPrefetch();
    endPossession();
    hideBellVideo();
    gwanSummary = '';
    clearTransientHint();

    history = [];
    historySummary = '';
    lastCallNote = '';
    greetingPending = false;
    lastUserText = '';
    failedText = null;
    namingSurname = '';
    namingClan = '';
    namingClanHanja = '';
    namingCurrentName = '';
    namingCurrentFullName = '';
    namingCurrentHanja = '';
    namingSubject = '';
    namingCallMode = '';
    petChatStage = 0;
    petPersonality = '';
    petVibe = '';
    petAppearanceTags = [];
    petStory = '';
    petShownNames = [];
    petLastRecommended = [];
    petMaxNameLength = 0;
    petSkipped = { personality: false, vibe: false, story: false };
    lastPetCard = null;
    closeNameCardSheet();
    hideQuickReplies();
    namingDirectReply = '';
    namingRecommendedFor = '';
    namingOffset = 0;
    namingFilterKey = '';

    if (state !== 'idle') setState('idle');
    else syncComposeState();

    setEmotion('calm');
    callScreen.hidden = true;
    startScreen.hidden = false;
    /* 통화를 시작했던 탭(상담)으로 돌아가고, 상담 탭이면 바로 전화 버튼으로 초점을 옮긴다 */
    setTab(callReturnTab || 'consult', { keepScroll: true });

    window.requestAnimationFrame(() => {
      const activeStartBtn = activeCharacterId === 'seonnyeo'
        ? gwanCallBtn
        : activeCharacterId === 'jakmyeong' ? jkStartBtn : (document.querySelector(`[data-start-character="${activeCharacterId}"]`) || startBtn);
      if (activeTab === 'consult' && activeStartBtn) {
        activeStartBtn.focus({ preventScroll: true });
        return;
      }
      const currentTab = tabButtons.find((btn) => btn.dataset.tab === activeTab);
      if (currentTab) currentTab.focus({ preventScroll: true });
    });
  }

  /* ───────────── 12.4 손님 정보 (생년월일·태어난 시각) ───────────── */

  function readStoredProfile() {
    try {
      const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
      const profile = raw ? JSON.parse(raw) : null;
      return profile && typeof profile === 'object' ? profile : {};
    } catch (error) {
      return {};
    }
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  /* 음력 해·달에 윤달이 있는지. 달력 라이브러리가 아직 없으면 false */
  function hasLeapMonth(year, month) {
    if (!lunarCalendar || !year || !month) return false;
    try {
      return new lunarCalendar().setLunarDate(year, month, 1, true) === true;
    } catch (error) {
      return false;
    }
  }

  /* 음력 한 달은 29일 아니면 30일이다. 30일이 없으면 29일까지 연다 */
  function lunarMonthDayCount(year, month, leap) {
    if (!lunarCalendar || !year || !month) return 30;
    try {
      return new lunarCalendar().setLunarDate(year, month, 30, leap) ? 30 : 29;
    } catch (error) {
      return 30;
    }
  }

  /* 달마다 있는 날 수만큼만 '일'을 연다. 음력은 그 달의 윤달 여부까지 따진다 */
  function birthDayCount(year, month) {
    const isLunar = birthCalendarSelect && birthCalendarSelect.value === '음력';
    if (isLunar) {
      if (!month) return 30;
      const leap = birthLeapSelect ? birthLeapSelect.value === 'true' : false;
      return lunarMonthDayCount(year, month, leap);
    }
    if (!month || !year) return 31;
    return new Date(year, month, 0).getDate();
  }

  /* 음력 + 그 해·달에 윤달이 있을 때만 '평달/윤달' 칸을 보여 준다. 아니면 숨기고 평달로 둔다 */
  function syncLeapField() {
    if (!birthLeapField || !birthLeapSelect) return;
    const isLunar = birthCalendarSelect && birthCalendarSelect.value === '음력';
    const year = birthYearSelect ? Number(birthYearSelect.value) || 0 : 0;
    const month = birthMonthSelect ? Number(birthMonthSelect.value) || 0 : 0;
    const show = isLunar && hasLeapMonth(year, month);
    birthLeapField.hidden = !show;
    if (!show) birthLeapSelect.value = 'false';
  }

  /* "시간 모름"을 체크하면 시·분을 비우고 잠근다 */
  function syncTimeUnknown() {
    if (!birthTimeUnknown) return;
    const unknown = birthTimeUnknown.checked;
    [birthHourSelect, birthMinuteSelect].forEach((el) => {
      if (!el) return;
      el.disabled = unknown;
      if (unknown) el.value = '';
    });
  }

  /* 윤달 칸을 먼저 맞춘 다음 '일' 목록을 다시 채운다 */
  function syncBirthFields(keepValue) {
    syncLeapField();
    syncBirthDays(keepValue);
  }

  function syncBirthDays(keepValue) {
    if (!birthDaySelect) return;
    const year = birthYearSelect ? Number(birthYearSelect.value) || 0 : 0;
    const month = birthMonthSelect ? Number(birthMonthSelect.value) || 0 : 0;
    const max = birthDayCount(year, month);
    const current = keepValue !== undefined ? Number(keepValue) || 0 : Number(birthDaySelect.value) || 0;
    if (birthDaySelect.options.length === max + 1) {
      if (current > max || current < 0) birthDaySelect.value = '';
      return;
    }
    const html = ['<option value="">일</option>'];
    for (let d = 1; d <= max; d += 1) html.push(`<option value="${d}">${d}일</option>`);
    birthDaySelect.innerHTML = html.join('');
    birthDaySelect.value = current && current <= max ? String(current) : '';
  }

  /* 년(올해~1940)·월·일 목록을 채운다. 브라우저 달력처럼 한 달씩 넘기지 않게 한다 */
  function populateBirthSelects() {
    const nowYear = new Date().getFullYear();
    if (birthYearSelect && birthYearSelect.options.length <= 1) {
      const years = ['<option value="">년</option>'];
      for (let y = nowYear; y >= 1940; y -= 1) years.push(`<option value="${y}">${y}년</option>`);
      birthYearSelect.innerHTML = years.join('');
    }
    if (birthMonthSelect && birthMonthSelect.options.length <= 1) {
      const months = ['<option value="">월</option>'];
      for (let m = 1; m <= 12; m += 1) months.push(`<option value="${m}">${m}월</option>`);
      birthMonthSelect.innerHTML = months.join('');
    }
    /* 시각은 오전·오후 없이 24시간 그대로 고른다: 00~23시, 00~59분 */
    if (birthHourSelect && birthHourSelect.options.length <= 1) {
      const hours = ['<option value="">시</option>'];
      for (let h = 0; h <= 23; h += 1) hours.push(`<option value="${h}">${pad2(h)}시</option>`);
      birthHourSelect.innerHTML = hours.join('');
    }
    if (birthMinuteSelect && birthMinuteSelect.options.length <= 1) {
      const minutes = ['<option value="">분</option>'];
      for (let m = 0; m <= 59; m += 1) minutes.push(`<option value="${m}">${pad2(m)}분</option>`);
      birthMinuteSelect.innerHTML = minutes.join('');
    }
    syncBirthFields();
  }

  function saveProfile() {
    const year = birthYearSelect ? birthYearSelect.value : '';
    const month = birthMonthSelect ? birthMonthSelect.value : '';
    const day = birthDaySelect ? birthDaySelect.value : '';
    const hour = birthHourSelect ? birthHourSelect.value : '';
    const minute = birthMinuteSelect ? birthMinuteSelect.value : '';
    const calendar = birthCalendarSelect ? birthCalendarSelect.value : '양력';
    const name = profileNameInput ? profileNameInput.value.trim().slice(0, 6) : '';
    const timeUnknown = Boolean(birthTimeUnknown && birthTimeUnknown.checked);
    const profile = {
      name,
      date: year && month && day ? `${year}-${pad2(month)}-${pad2(day)}` : '',
      calendar,
      leap: calendar === '음력' && birthLeapSelect ? birthLeapSelect.value === 'true' : false,
      time: !timeUnknown && hour !== '' && minute !== '' ? `${pad2(hour)}:${pad2(minute)}` : '',
      timeUnknown,
      gender: birthGenderSelect ? birthGenderSelect.value : '',
    };
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch (error) {
      /* 저장이 막혔으면 이번 통화에만 쓰인다 */
    }
    renderProfileViews();
  }

  function applyStoredProfile() {
    const profile = readStoredProfile();
    const parts = String(profile.date || '').split('-').map(Number);
    if (profileNameInput) profileNameInput.value = typeof profile.name === 'string' ? profile.name.slice(0, 6) : '';
    if (birthCalendarSelect) birthCalendarSelect.value = profile.calendar === '음력' ? '음력' : '양력';
    if (birthYearSelect) birthYearSelect.value = parts[0] ? String(parts[0]) : '';
    if (birthMonthSelect) birthMonthSelect.value = parts[1] ? String(parts[1]) : '';
    syncLeapField();
    if (birthLeapSelect && !birthLeapField.hidden && profile.leap === true) birthLeapSelect.value = 'true';
    syncBirthDays(parts[2] || 0);
    if (birthDaySelect) birthDaySelect.value = parts[2] ? String(parts[2]) : '';
    const timeParts = String(profile.time || '').split(':').map(Number);
    const hasTime = Boolean(profile.time) && timeParts.length === 2 && Number.isFinite(timeParts[0]) && Number.isFinite(timeParts[1]);
    if (birthHourSelect) birthHourSelect.value = hasTime ? String(timeParts[0]) : '';
    if (birthMinuteSelect) birthMinuteSelect.value = hasTime ? String(timeParts[1]) : '';
    if (birthTimeUnknown) birthTimeUnknown.checked = profile.timeUnknown === true;
    syncTimeUnknown();
    if (birthGenderSelect) {
      birthGenderSelect.value = profile.gender === 'male' || profile.gender === 'female' ? profile.gender : '';
    }
    renderProfileViews();
  }

  /* 통화가 끝나면 손님이 넣어 둔 실명·한자를 브라우저 저장소와 대화록에서 지운다.
     생년월일·반려동물 종류 같은 나머지 정보는 그대로 둔다 */
  function forgetStoredRealName() {
    const tokens = new Set();
    const addToken = (raw, minLen = 2) => {
      const value = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!value) return;
      if (value.length >= minLen) tokens.add(value);
      const withoutNim = value.replace(/님$/, '').trim();
      if (withoutNim.length >= minLen) tokens.add(withoutNim);
      const parsed = parsePrepName(withoutNim);
      if (parsed.given && parsed.given.length >= minLen) tokens.add(parsed.given);
    };

    const profile = readStoredProfile();
    addToken(profile.name);
    const prep = readJakmyeongPrep();
    addToken(prep.name);
    addToken(namingCurrentFullName);
    addToken(namingCurrentName);
    Array.from(String(prep.hanja || '')).forEach((ch) => {
      if (/[\u4e00-\u9fff]/.test(ch)) tokens.add(ch);
    });

    const list = Array.from(tokens).sort((a, b) => b.length - a.length);
    const scrub = (value) => {
      if (typeof value !== 'string' || !value) return value;
      return list.reduce((text, token) => text.split(token).join('○○'), value);
    };

    try {
      /* 이름 칸 비우기 — 생년월일·종류 등 나머지는 유지 */
      const rawProfile = window.localStorage.getItem(PROFILE_STORAGE_KEY);
      if (rawProfile) {
        const next = Object.assign({}, JSON.parse(rawProfile), { name: '' });
        window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
      }
      const rawPrep = window.localStorage.getItem(JK_PREP_KEY);
      if (rawPrep) {
        const next = Object.assign({}, JSON.parse(rawPrep), { name: '', hanja: '' });
        window.localStorage.setItem(JK_PREP_KEY, JSON.stringify(next));
      }
      /* 대화록·지난 통화에 이미 남은 이름은 ○○로 가린다 */
      const rawLog = window.localStorage.getItem(CONVERSATION_LOG_KEY);
      if (rawLog && list.length) {
        const log = JSON.parse(rawLog);
        if (Array.isArray(log)) {
          let changed = false;
          log.forEach((entry) => {
            if (!entry || typeof entry !== 'object') return;
            ['user', 'answer', 'error'].forEach((key) => {
              if (typeof entry[key] === 'string') {
                const masked = scrub(entry[key]);
                if (masked !== entry[key]) {
                  entry[key] = masked;
                  changed = true;
                }
              }
            });
          });
          if (changed) window.localStorage.setItem(CONVERSATION_LOG_KEY, JSON.stringify(log));
        }
      }
      const rawLast = window.localStorage.getItem(LAST_CALL_KEY);
      if (rawLast && list.length) {
        const last = JSON.parse(rawLast);
        if (last && typeof last.topics === 'string') {
          const masked = scrub(last.topics);
          if (masked !== last.topics) {
            window.localStorage.setItem(LAST_CALL_KEY, JSON.stringify(Object.assign({}, last, { topics: masked })));
          }
        }
      }
    } catch (error) {
      /* 저장소를 못 읽어도 통화 종료는 계속한다 */
    }

    /* 화면 입력칸과 메모리 기록도 비운다 */
    if (profileNameInput) profileNameInput.value = '';
    if (jkNameInput) {
      jkNameInput.value = '';
      renderJakmyeongPrepHanja().catch(() => {});
    }
    if (Array.isArray(history)) {
      history.forEach((m) => {
        if (m && typeof m.content === 'string') m.content = scrub(m.content);
      });
    }
    historySummary = '';
    lastCallNote = '';
    if (typeof renderProfileChip === 'function') renderProfileChip();
  }

  /* ───────────── 12.5 통화 전 관상(얼굴 한 장, 기기 안에서만·저장 안 함) ─────────────
     gwansang-test.html와 같은 MediaPipe 얼굴 점·비율 기준을 쓴다. 사진은 어디에도 저장·전송하지 않고
     비율에서 뽑은 한 문장 요약만 메모리에 둔다(통화 한 번 끝나면 지운다). */

  const GWAN_P = Object.freeze({
    forehead: 10, glabella: 168, noseTip: 4, subnasale: 2, chin: 152,
    cheekL: 234, cheekR: 454, jawL: 172, jawR: 397,
    eyeOuterL: 33, eyeInnerL: 133, eyeInnerR: 362, eyeOuterR: 263,
    mouthL: 61, mouthR: 291,
  });
  const GWAN_BROW = Object.freeze([70, 63, 105, 66, 107, 300, 293, 334, 296, 336]);
  const GWAN_EYE = Object.freeze([33, 133, 362, 263]);
  const GWAN_FEATURES = Object.freeze({
    '눈 간격/얼굴 폭': { 높음: '눈 사이가 넓은 편', 낮음: '눈 사이가 좁은 편' },
    '눈 길이/얼굴 폭': { 높음: '눈매가 긴 편', 낮음: '눈매가 짧고 오밀조밀한 편' },
    '코 길이/얼굴 세로': { 높음: '코가 긴 편', 낮음: '코가 짧은 편' },
    '입 폭/얼굴 폭': { 높음: '입이 큰 편', 낮음: '입이 작은 편' },
    '턱 폭/얼굴 폭': { 높음: '턱이 넓은 편', 낮음: '턱이 좁은 편' },
    '눈썹 높이/얼굴 세로': { 높음: '눈썹이 높은 편', 낮음: '눈썹이 눈에 가까운 편' },
  });
  const GWAN_TYPES = Object.freeze({
    목: { label: '목(木)형', title: '차분하고 생각이 깊어 보이는 인상' },
    화: { label: '화(火)형', title: '표현이 살아 있고 재빠른 인상' },
    토: { label: '토(土)형', title: '넉넉하고 믿음 가는 인상' },
    금: { label: '금(金)형', title: '단단하고 정돈된 인상' },
    수: { label: '수(水)형', title: '부드럽고 융통성 있는 인상' },
  });

  let gwanSummary = '';
  let gwanStream = null;
  let gwanLandmarkerPromise = null;

  function gwanBandFor(metric, value) {
    const norm = window.GWANSANG_NORMS && window.GWANSANG_NORMS.metrics[metric];
    if (!norm) return '';
    if (value < norm.p25) return '낮음';
    if (value > norm.p75) return '높음';
    return '보통';
  }

  function gwanFaceType(r) {
    const shape = gwanBandFor('얼굴 세로/가로', r['얼굴 세로/가로']);
    const jaw = gwanBandFor('턱 폭/얼굴 폭', r['턱 폭/얼굴 폭']);
    const lower = gwanBandFor('삼정:아래', r['삼정:아래']);
    if (shape === '높음') return '목';
    if (shape === '낮음') return jaw === '높음' || lower === '높음' ? '토' : '수';
    if (jaw === '높음' || lower === '높음') return '토';
    if (jaw === '낮음') return '화';
    return '금';
  }

  function gwanMeasure(landmarks, width, height) {
    const px = (point) => ({ x: point.x * width, y: point.y * height });
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const p = {};
    Object.entries(GWAN_P).forEach(([key, index]) => {
      p[key] = px(landmarks[index]);
    });
    const faceWidth = dist(p.cheekL, p.cheekR);
    const faceHeight = dist(p.forehead, p.chin);
    const upper = dist(p.forehead, p.glabella);
    const middle = dist(p.glabella, p.subnasale);
    const lower = dist(p.subnasale, p.chin);
    const total = upper + middle + lower;
    const eyeLength = (dist(p.eyeOuterL, p.eyeInnerL) + dist(p.eyeOuterR, p.eyeInnerR)) / 2;
    const eyeY = GWAN_EYE.reduce((sum, index) => sum + px(landmarks[index]).y, 0) / GWAN_EYE.length;
    const browY = GWAN_BROW.reduce((sum, index) => sum + px(landmarks[index]).y, 0) / GWAN_BROW.length;
    return {
      '삼정:이마': (upper / total) * 100,
      '삼정:중안': (middle / total) * 100,
      '삼정:아래': (lower / total) * 100,
      '얼굴 세로/가로': faceHeight / faceWidth,
      '눈 간격/얼굴 폭': dist(p.eyeInnerL, p.eyeInnerR) / faceWidth,
      '눈 길이/얼굴 폭': eyeLength / faceWidth,
      '코 길이/얼굴 세로': dist(p.glabella, p.noseTip) / faceHeight,
      '입 폭/얼굴 폭': dist(p.mouthL, p.mouthR) / faceWidth,
      '턱 폭/얼굴 폭': dist(p.jawL, p.jawR) / faceWidth,
      '눈썹 높이/얼굴 세로': Math.abs(eyeY - browY) / faceHeight,
    };
  }

  function gwanSummaryFromRatios(r) {
    const type = GWAN_TYPES[gwanFaceType(r)];
    const sam = [['이마', r['삼정:이마']], ['중안부(눈썹~코끝)', r['삼정:중안']], ['아래(코끝~턱)', r['삼정:아래']]];
    const top = sam.slice().sort((a, b) => b[1] - a[1])[0];
    const notable = Object.entries(GWAN_FEATURES)
      .map(([metric, phrases]) => {
        const band = gwanBandFor(metric, r[metric]);
        return band !== '보통' && phrases[band] ? phrases[band] : null;
      })
      .filter(Boolean)
      .slice(0, 2);
    const parts = [
      `전체 인상은 '${type.title}'(${type.label})`,
      `삼정 중 ${top[0]}가 가장 김`,
      notable.length ? `두드러진 점은 ${notable.join(', ')}` : '비율은 전반적으로 고른 편',
    ];
    return `${parts.join('. ')}.`;
  }

  function gwanNote() {
    if (!gwanSummary) return '';
    return `\n\n[관상] 손님이 통화 전에 지금 얼굴을 한 장 찍어 보여 주었다(기기 안에서만 보고 사진은 저장하지 않았다). 기기 안에서 잰 얼굴 비율로 뽑은 가벼운 관상 요약: ${gwanSummary} 첫 이어말에서 "얼굴을 보니 …"처럼 관상 특징을 한 번만 가볍게 짚고, 성격·병·운명을 단정하지 말며 질문으로 이어 간다. 이 뒤에는 관상을 다시 꺼내지 않는다.`;
  }

  /* 얼굴 감지(MediaPipe): 필요할 때만 불러오고 한 번 불러오면 재사용한다 */
  function getGwanLandmarker() {
    if (!gwanLandmarkerPromise) {
      gwanLandmarkerPromise = (async () => {
        const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14');
        const fileset = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
        const options = (delegate) => ({
          baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate,
          },
          runningMode: 'IMAGE',
          numFaces: 1,
        });
        try {
          return await vision.FaceLandmarker.createFromOptions(fileset, options('GPU'));
        } catch (error) {
          return await vision.FaceLandmarker.createFromOptions(fileset, options('CPU'));
        }
      })();
    }
    return gwanLandmarkerPromise;
  }

  function setGwanStatus(text) {
    if (gwanStatus) gwanStatus.textContent = text;
  }

  function stopGwanCamera() {
    if (gwanStream) {
      gwanStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (error) {
          /* 이미 멈춘 트랙은 그대로 둔다 */
        }
      });
      gwanStream = null;
    }
    if (gwanVideo) {
      try {
        gwanVideo.pause();
      } catch (error) {
        /* 멈출 영상이 없으면 그대로 둔다 */
      }
      gwanVideo.srcObject = null;
    }
  }

  function closeGwanSheet() {
    stopGwanCamera();
    if (gwanSheet) gwanSheet.hidden = true;
    if (gwanShotBtn) gwanShotBtn.disabled = false;
  }

  async function openGwanSheet() {
    if (!gwanSheet) return;
    gwanSheet.hidden = false;
    if (gwanShotBtn) gwanShotBtn.disabled = true;
    setGwanStatus('카메라를 준비하고 있어요…');
    /* 얼굴 감지 모델은 처음에 몇 초 걸리므로 시트를 여는 동안 미리 불러 둔다 */
    getGwanLandmarker().catch(() => {});
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setGwanStatus('이 브라우저에서는 카메라를 쓸 수 없어요. 사진 없이 전화해 주세요.');
      return;
    }
    try {
      gwanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (!gwanVideo) return;
      gwanVideo.srcObject = gwanStream;
      await gwanVideo.play();
      setGwanStatus('얼굴을 화면 가운데에 맞추고 촬영을 눌러 주세요');
      if (gwanShotBtn) gwanShotBtn.disabled = false;
    } catch (error) {
      setGwanStatus('카메라를 쓸 수 없어요. 사진 없이 전화해 주세요.');
    }
  }

  async function takeGwanShot() {
    if (!gwanVideo || !gwanVideo.videoWidth || !gwanShotBtn || gwanShotBtn.disabled) return;
    gwanShotBtn.disabled = true;
    setGwanStatus('얼굴을 보고 있어요…');
    try {
      const w = gwanVideo.videoWidth;
      const h = gwanVideo.videoHeight;
      const image = document.createElement('canvas');
      image.width = w;
      image.height = h;
      image.getContext('2d').drawImage(gwanVideo, 0, 0, w, h);
      const bitmap = await createImageBitmap(image);
      const landmarker = await getGwanLandmarker();
      const result = landmarker.detect(bitmap);
      const landmarks = result.faceLandmarks && result.faceLandmarks[0];
      /* 사진은 여기서 바로 버린다(저장·전송하지 않는다). 남기는 건 비율 요약 한 문장뿐 */
      if (typeof bitmap.close === 'function') bitmap.close();
      image.width = 0;
      image.height = 0;
      if (!landmarks) {
        setGwanStatus('얼굴을 찾지 못했어요. 얼굴을 맞춘 뒤 다시 찍어 주세요.');
        gwanShotBtn.disabled = false;
        return;
      }
      gwanSummary = gwanSummaryFromRatios(gwanMeasure(landmarks, w, h));
      closeGwanSheet();
      setActiveCharacter('seonnyeo');
      startCall();
    } catch (error) {
      setGwanStatus('얼굴을 보지 못했어요. 다시 찍거나 사진 없이 전화해 주세요.');
      gwanShotBtn.disabled = false;
    }
  }

  /* 12운성: 일간(천간) 기준으로 각 지지의 기운 단계. 양간은 순행, 음간은 역행 */
  const STAGE_ORDER = ['장생', '목욕', '관대', '임관', '제왕', '쇠', '병', '사', '묘', '절', '태', '양'];
  const STAGE_START = Object.freeze({ 갑: '해', 을: '오', 병: '인', 정: '유', 무: '인', 기: '유', 경: '사', 신: '자', 임: '신', 계: '묘' });
  const YANG_STEMS = new Set(['갑', '병', '무', '경', '임']);
  const BRANCH_ORDER = '자축인묘진사오미신유술해'.split('');
  const BRANCH_ANIMAL = Object.freeze({
    자: '쥐', 축: '소', 인: '호랑이', 묘: '토끼', 진: '용', 사: '뱀',
    오: '말', 미: '양', 신: '원숭이', 유: '닭', 술: '개', 해: '돼지',
  });
  const ELEMENT_ANIMAL_COLOR = Object.freeze({ 목: '푸른', 화: '붉은', 토: '누런', 금: '하얀', 수: '검은' });

  function twelveStage(dayStem, branch) {
    const start = STAGE_START[dayStem];
    const startIdx = BRANCH_ORDER.indexOf(start);
    const idx = BRANCH_ORDER.indexOf(branch);
    if (startIdx < 0 || idx < 0) return '';
    const offset = YANG_STEMS.has(dayStem)
      ? (idx - startIdx + 12) % 12
      : (startIdx - idx + 12) % 12;
    return STAGE_ORDER[offset] || '';
  }

  /* 손님 사주를 계산해 둔다. 라이브러리가 없거나 입력이 이상하면 null */
  function computeSajuInfo() {
    const profile = readStoredProfile();
    if (!profile.date || !sajuLib) return null;
    const [year, month, day] = String(profile.date).split('-').map(Number);
    if (!year || !month || !day) return null;
    const calendar = profile.calendar === '음력' ? '음력' : '양력';
    const isLunar = calendar === '음력';
    const leap = isLunar && profile.leap === true;
    const timeParts = profile.time ? profile.time.split(':').map(Number) : null;
    const gender = profile.gender === 'male' || profile.gender === 'female' ? profile.gender : '';

    try {
      /* 음력이면 먼저 양력으로 바꾼다(윤달 포함). 만세력 라이브러리는 윤달을 몰라서 양력으로만 넘긴다.
         변환 라이브러리가 없으면 평달만 예전처럼 isLunar로 넘기고, 윤달이면 계산을 포기한다 */
      let calcYear = year;
      let calcMonth = month;
      let calcDay = day;
      let isLunarForLib = isLunar;
      let solarText = '';
      if (isLunar) {
        if (lunarCalendar) {
          const cal = new lunarCalendar();
          if (!cal.setLunarDate(year, month, day, leap)) return null;
          const solar = cal.getSolarCalendar();
          calcYear = solar.year;
          calcMonth = solar.month;
          calcDay = solar.day;
          isLunarForLib = false;
          solarText = `양력 ${calcYear}년 ${calcMonth}월 ${calcDay}일`;
        } else if (leap) {
          return null;
        }
      }

      /* 시각을 모르면 정오로 계산해 연·월·일주만 쓰고 시주는 뺀다 */
      const result = sajuLib.calculateFourPillars({
        year: calcYear,
        month: calcMonth,
        day: calcDay,
        hour: timeParts ? timeParts[0] : 12,
        minute: timeParts ? timeParts[1] || 0 : 0,
        isLunar: isLunarForLib,
        gender: gender || undefined,
      });
      let pillars = result.toString();
      if (!timeParts) pillars = pillars.replace(/, [^,]+시주$/, '') + ', 시주는 모름';

      const pairs = [result.yearElement, result.monthElement, result.dayElement];
      if (timeParts) pairs.push(result.hourElement);
      const counts = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
      pairs.forEach((pair) => {
        counts[pair.stem] += 1;
        counts[pair.branch] += 1;
      });

      const tenGodGroups = [result.tenGods.year, result.tenGods.month, result.tenGods.day];
      if (timeParts) tenGodGroups.push(result.tenGods.hour);
      const tenGods = Array.from(
        new Set(
          tenGodGroups
            .flatMap((group) => [group.stem, group.branch])
            .filter((name) => name && name !== '일간'),
        ),
      );

      /* 대운은 성별을 넣었을 때만 만세력 라이브러리가 계산한다.
         지금 나이가 몇 살이든 맞는 대운을 찾을 수 있게 앞의 4개만 자르지 않고 다 담는다 */
      const luck = result.luckPillars;
      let luckText = '';
      if (luck && Array.isArray(luck.pillars) && luck.pillars.length) {
        const terms = luck.pillars.slice(0, 12).map((item) => `${item.korean}(${item.age}세)`);
        luckText = `대운: ${terms.join(' → ')}`;
      }

      /* 세운(올해 간지)과 오늘 일진 */
      let yearLuck = '';
      let todayDay = '';
      try {
        const today = sajuLib.calculateFourPillars(todayInput());
        yearLuck = today.yearString || '';
        todayDay = today.dayString || '';
      } catch (error) {
        /* 오늘 날짜 계산이 실패해도 사주 자체는 쓴다 */
      }

      const pillarsDetail = [
        { key: 'year', label: '연주' },
        { key: 'month', label: '월주' },
        { key: 'day', label: '일주' },
      ];
      if (timeParts) pillarsDetail.push({ key: 'hour', label: '시주' });
      const pillarsFull = pillarsDetail.map(({ key, label }) => {
        const pillar = result[key];
        const gods = result.tenGods[key];
        return {
          key,
          label,
          stem: pillar.heavenlyStem,
          branch: pillar.earthlyBranch,
          stemGod: gods.stem,
          branchGod: gods.branch,
          stage: twelveStage(result.day.heavenlyStem, pillar.earthlyBranch),
        };
      });
      const dayStem = result.day.heavenlyStem;
      const dayBranch = result.day.earthlyBranch;
      const animalName = BRANCH_ANIMAL[dayBranch] || '';
      const colorName = ELEMENT_ANIMAL_COLOR[result.dayElement.stem] || '';
      const dayAnimal = animalName ? `${colorName} ${animalName}`.trim() : '';

      return {
        year,
        month,
        day,
        calendar,
        leap,
        solarText,
        timeText: profile.time ? `태어난 시각은 ${profile.time}` : '태어난 시각은 모름',
        hasTime: Boolean(timeParts),
        pillars,
        pillarsFull,
        dayStem,
        dayBranch,
        dayAnimal,
        dayElement: result.dayElement.stem,
        counts,
        tenGods,
        luckText,
        yearLuck,
        todayDay,
      };
    } catch (error) {
      return null;
    }
  }

  /* 손님이 사주·운의 흐름을 묻는 말인지. 이때만 사주 자료를 요청에 다시 붙인다.
     (통화 시작 인사 이어말에는 늘 붙여서 처음 한 번 짚게 한다) */
  const SAJU_QUESTION_RE = /(사주|운세|운의|운이|운은|운도|운을|기운|오행|신점|대운|세운|일진|올해|내년|신년|새해|정미|한 해|올 한 해|앞날|앞으로|색깔|무슨 색|어울리는 색|옷차림|행운|토정|토정비결)/;

  /* 점 요청에 붙는 손님 정보. 비어 있으면 아무것도 붙이지 않는다 */
  function guestProfileNote() {
    const profile = readStoredProfile();
    const name = typeof profile.name === 'string' ? profile.name.trim() : '';
    const callName = name ? (name.endsWith('님') ? name : `${name}님`) : '';
    const nameNote = callName ? `불러 드릴 이름: ${callName}. 손님을 부를 때는 "${callName}"이라고 부른다. ` : '';
    if (!profile.date) {
      return name ? `\n\n[손님 정보] ${nameNote}사주(생년월일)는 아직 모른다.` : '';
    }
    const [year, month, day] = String(profile.date).split('-').map(Number);
    if (!year || !month || !day) return '';
    const calendar = profile.calendar === '음력' ? '음력' : '양력';
    const calendarLabel = calendar === '음력' ? (profile.leap === true ? '음력 윤달' : '음력') : '양력';
    const timeText = profile.time ? `태어난 시각은 ${profile.time}` : '태어난 시각은 모름';

    const info = computeSajuInfo();
    let sajuText = '';
    if (info) {
      sajuText = ` 사주: ${info.pillars}. 일간 오행은 ${info.dayElement}.`;
      const entries = Object.entries(info.counts).sort((a, b) => b[1] - a[1]);
      const filled = entries.filter(([, count]) => count > 0).map(([element, count]) => `${element} ${count}`);
      const missing = entries.filter(([, count]) => count === 0).map(([element]) => element);
      if (filled.length) {
        sajuText += ` 오행 개수: ${filled.join('·')}.`;
        if (missing.length) sajuText += ` 없는 오행: ${missing.join('·')}.`;
      }
      if (info.tenGods.length) sajuText += ` 십신: ${info.tenGods.join('·')}.`;
      if (info.luckText) sajuText += ` ${info.luckText}.`;
      if (info.yearLuck) sajuText += ` 올해 세운: ${info.yearLuck}${info.todayDay ? `, 오늘 일진: ${info.todayDay}` : ''}.`;
    }

    const solarNote = info && info.solarText ? ` (${info.solarText} 환산)` : '';
    return `\n\n[손님 정보] ${nameNote}${year}년 ${month}월 ${day}일(${calendarLabel}) 태생${solarNote}. ${timeText}.${sajuText}\n사주 정보는 통화 처음에 한 번만 짚어준다. 그 뒤에는 손님이 사주나 운의 흐름을 물을 때만 다시 쓴다. "신해연주·계사월주" 같은 간지 이름은 손님이 알아듣기 어려우니 그대로 말하지 말고 쉬운 말로 풀어 말한다(예: "물 기운이 센 해에 태어났구먼"). 평소에는 손님의 질문에 먼저 답하고, "물" 비유를 반복하지 않는다. 주어진 사주 정보에 없는 내용은 만들어내지 않는다. 만세력 계산은 앱이 끝냈으니 다시 계산하지 않는다.`;
  }

  /* 질문 낱말 → 해석 카드 주제 */
  const TOPIC_RULES = Object.freeze([
    ['연애', /(연애|이별|남자|여자|남친|여친|남편|아내|짝사랑|재회|결혼|배우자|소개팅|썸)/],
    ['돈', /(돈|재물|월급|빚|대출|투자|복권|사업|창업|수입|지출)/],
    ['일', /(직장|회사|취업|이직|업무|사장|진로|면접|동료|상사)/],
    ['건강', /(건강|아프|아픈|병원|몸이|수술|약|잠을|불면)/],
    ['가족', /(엄마|아빠|부모|가족|형제|자식|아들|딸|아이)/],
    ['공부', /(공부|시험|자격증|학업|대학|입시)/],
    ['마음', /(힘들|불안|우울|외롭|무섭|막막|스트레스|마음)/],
  ]);

  /* 계산된 사주에서 해석 카드를 골라 참고 자료로 붙인다 (경량 RAG: 벡터 없이 태그 점수) */
  function sajuReferenceNote(question) {
    const info = computeSajuInfo();
    const cards = Array.isArray(window.SAJU_CARDS) ? window.SAJU_CARDS : [];
    if (!info || !cards.length) return '';

    const tags = new Set([`일간:${info.dayElement}`]);
    const byCount = Object.entries(info.counts).sort((a, b) => b[1] - a[1]);
    byCount.forEach(([element, count], index) => {
      if (!count) tags.add(`빈오행:${element}`);
      /* 가장 센 오행은 늘, 나머지는 3개 이상으로 확실히 많을 때만 카드를 붙인다 */
      else if (index === 0 || count >= 3) tags.add(`오행:${element}`);
    });
    info.tenGods.forEach((name) => tags.add(`십신:${name}`));
    TOPIC_RULES.forEach(([topic, pattern]) => {
      if (pattern.test(question || '')) tags.add(`주제:${topic}`);
    });

    const ranked = cards
      .map((card, order) => {
        const score = card.tags.reduce((sum, tag) => {
          if (!tags.has(tag)) return sum;
          /* 질문 주제와 일간이 가장 세게 끌리고, 오행·십신은 옆에서 보탠다 */
          return sum + (tag.startsWith('주제:') || tag.startsWith('일간:') ? 2 : 1);
        }, 0);
        return { card, order, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.order - b.order)
      .slice(0, 4);
    if (!ranked.length) return '';

    const lines = ranked.map(({ card }) => `- ${card.title}: ${card.text}`).join('\n');
    return `\n\n[참고 자료]\n${lines}\n위 자료는 이 손님의 사주에서 뽑은 해석의 근거다. 그대로 읽지 말고 선녀보살 말투로 1~2개만 골라 풀어라. 자료에 없는 사실은 지어내지 마라.`;
  }

  /* 2027 정미년 신년운세를 묻는 말인지. 이때만 newyear-data.js 자료를 붙인다 */
  const NEWYEAR_QUESTION_RE = /(신년|새해|정미|2027|내년|한 해|올 한 해)/;

  /* 2027 정미년 신년운세 자료를 질문에 붙인다. 계산(일간·원국 지지)은 코드가 끝냈고 문구만 사전에서 고른다 */
  function newyearReferenceNote(question) {
    const data = window.NEWYEAR_DATA;
    if (!data || !data.summary || !NEWYEAR_QUESTION_RE.test(question || '')) return '';
    const info = computeSajuInfo();
    const lines = [
      `- 2027 정미년(${data.hanja}) "${data.nickname}": ${data.startNote}`,
      `- 해의 결: ${data.summary.title} — ${data.summary.lines[0]} ${data.summary.lines[1]}`,
    ];
    if (info) {
      const stem = data.byStem && data.byStem[info.dayStem];
      if (stem) {
        lines.push(`- 손님 일간 ${info.dayStem}(${info.dayElement})의 2027 정미년: 천간 ${stem.stemGod}·지지 ${stem.branchGod}, "${stem.keyword}". ${stem.total}`);
        lines.push(`  · 일·직장: ${stem.work}`);
        lines.push(`  · 재물: ${stem.money}`);
        lines.push(`  · 연애: ${stem.love}`);
        lines.push(`  · 건강: ${stem.health}`);
        lines.push(`  · 한마디: ${stem.tip}`);
      }
      const pillarLabel = { year: '연지', month: '월지', day: '일지', hour: '시지' };
      const branchLines = (info.pillarsFull || [])
        .map((pillar) => {
          const rel = data.byBranch && data.byBranch[pillar.branch];
          if (!rel) return '';
          return `${pillarLabel[pillar.key] || pillar.key} ${pillar.branch}(${rel.name}): ${rel.line}`;
        })
        .filter(Boolean);
      if (branchLines.length) {
        lines.push(`- 원국 지지와 미(양)의 관계:\n  · ${branchLines.join('\n  · ')}`);
      }
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const thisMonth = Array.isArray(data.months) ? data.months.find((m) => today >= m.start && today < m.end) : null;
      if (thisMonth) lines.push(`- 지금 시기의 절기월: ${thisMonth.name}(${thisMonth.ganji}) ${thisMonth.start}~${thisMonth.end} — ${thisMonth.line}`);
    } else {
      lines.push('- 손님 사주(생년월일)를 아직 몰라서 일간별 신년운세는 붙이지 못했다. 생년월일을 먼저 여쭤라.');
    }
    let timingNote = '';
    try {
      if (new Date() < new Date(data.start)) {
        timingNote = ' 지금은 2026 병오년의 끝자락이라, 2027 정미년은 2027년 2월 4일 입춘부터 시작한다고 함께 안내하라.';
      }
    } catch (error) {
      /* 날짜 비교가 실패하면 안내를 생략한다 */
    }
    return `\n\n[참고 자료 · 2027 정미년 신년운세]\n${lines.join('\n')}\n위 자료는 이 손님의 사주에서 뽑은 신년운세 근거다. 그대로 읽지 말고 선녀보살 말투로 1~2개만 골라 풀어라. "~한 해로 읽어요"처럼 단정하지 말고 부드럽게 말하라. 자료에 없는 사실은 지어내지 마라.${timingNote}`;
  }

  /* 토정비결을 묻는 말인지. 이때만 tojeong-data.js를 그때 불러와 참고 자료로 붙인다 */
  const TOJEONG_QUESTION_RE = /(토정|토정비결|144괘|작괘)/;
  let tojeongDataPromise = null;

  function loadTojeongData() {
    if (window.TOJEONG_DATA && window.TojeongCalc && window.TOJEONG_EASY) return Promise.resolve(true);
    if (!tojeongDataPromise) {
      const loadScript = (src) => new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.head.appendChild(script);
      });
      tojeongDataPromise = (async () => {
        const dataOk = (window.TOJEONG_DATA && window.TojeongCalc) ? true : await loadScript('tojeong-data.js?v=1');
        const easyOk = window.TOJEONG_EASY ? true : await loadScript('tojeong-easy.js?v=1');
        return Boolean(dataOk && easyOk && window.TOJEONG_DATA && window.TojeongCalc && window.TOJEONG_EASY);
      })();
    }
    return tojeongDataPromise;
  }

  function tojeongReferenceNote(question) {
    if (!TOJEONG_QUESTION_RE.test(question || '')) return '';
    const missingNote = '\n\n[참고 자료 · 2027 정미년 토정비결]\n지금은 토정비결 자료를 불러오지 못했다. 괘나 괘사를 지어내지 말고, 잠시 뒤 토정비결 페이지에서 확인해 보시라고 안내하라.';
    const data = window.TOJEONG_DATA;
    const calc = window.TojeongCalc;
    const meta = window.TOJEONG_META || {};
    if (!data || !calc) return missingNote;
    const profile = readStoredProfile();
    if (!profile.date) {
      return '\n\n[참고 자료 · 2027 정미년 토정비결]\n손님 생년월일을 아직 몰라 괘를 뽑지 못했다. 토정비결은 음력 생년월일만 있으면 되니(태어난 시각은 쓰지 않는다), 생년월일을 먼저 여쭤라.';
    }
    const [year, month, day] = String(profile.date).split('-').map(Number);
    if (!year || !month || !day) return missingNote;
    if (!lunarCalendar) {
      return '\n\n[참고 자료 · 2027 정미년 토정비결]\n음력 변환 자료가 아직 준비되지 않아 괘를 뽑지 못했다. 괘를 지어내지 말고, 잠시 뒤 다시 물어보시라고 안내하라.';
    }
    const targetYear = meta.year || 2027;
    let chart;
    try {
      chart = calc.compute(lunarCalendar, {
        year,
        month,
        day,
        calendar: profile.calendar === '음력' ? '음력' : '양력',
        leap: profile.leap === true,
      }, targetYear);
    } catch (error) {
      return missingNote;
    }
    const entry = data[chart.code];
    if (!entry) return missingNote;
    const easy = window.TOJEONG_EASY && window.TOJEONG_EASY[chart.code];

    const lines = [
      `- ${targetYear} ${meta.ganji || ''}년 토정비결 ${chart.code}괘 (상괘 ${chart.sang}·중괘 ${chart.jung}·하괘 ${chart.ha})`,
      `- 근거: 음력 ${chart.birthLunar.year}년 ${chart.birthLunar.month}월 ${chart.birthLunar.day}일생, ${targetYear}년 세는나이 ${chart.koreanAge}세 · 태세 ${chart.taese.ko}(${chart.taese.value}) · 월건 ${chart.wolgeon.ko}(${chart.wolgeon.value}) · 그 달 ${chart.monthDays}일 · 일진 ${chart.iljin.ko}(${chart.iljin.value})${chart.leapNormalized ? ' · 윤달 생일은 평달 기준' : ''}${chart.dayClamped ? ' · 그 달이 29일까지라 말일 기준' : ''}`,
    ];
    if (easy && easy.summary) lines.push(`- 쉽게 한 줄 요약: ${easy.summary}`);
    if (easy && Array.isArray(easy.easy) && easy.easy.length) lines.push(`- 쉽게 풀어 보면: ${easy.easy.join(' ')}`);
    lines.push(`- ${targetYear}년 총운(전통 괘사 원문): ${entry.chongun}`);
    try {
      const now = new Date();
      const cal = new lunarCalendar();
      if (cal.setSolarDate(now.getFullYear(), now.getMonth() + 1, now.getDate())) {
        const lunarToday = cal.getLunarCalendar();
        if (lunarToday.year === targetYear && entry.months && entry.months[String(lunarToday.month)]) {
          const monthKey = String(lunarToday.month);
          const easyMonth = easy && easy.months ? easy.months[monthKey] : '';
          lines.push(`- 이번 달(음력 ${lunarToday.month}월) 운: ${easyMonth || entry.months[monthKey]}${easyMonth ? ` (원문: ${entry.months[monthKey]})` : ''}`);
        }
      }
    } catch (error) {
      /* 이번 달 운을 못 붙여도 총운은 쓴다 */
    }
    lines.push(`- 토정비결은 음력 생년월일과 그해 설날(${meta.lunarNewYear || '2027-02-07'}) 기준이고, 사주 신년운세(입춘 기준·일간 중심)와는 다른 별개 점서다.`);
    return `\n\n[참고 자료 · 2027 정미년 토정비결]\n${lines.join('\n')}\n위 자료는 이 손님의 토정비결 괘에서 뽑은 근거다. 괘사 원문은 옛 말투이니 그대로 읽지 말고, 쉬운 요약을 바탕으로 선녀보살 말투로 1~2가지 핵심만 골라 풀어라. 겁주거나 단정하지 말고 "~한 해로 읽어요"처럼 부드럽게 말하라. 자료에 없는 사실은 지어내지 마라.`;
  }

  /* ── 작명 자료(naming/) — 작명 질문 때만 필요할 때 불러온다 ── */
  let namingDataPromise = null;

  function loadNamingData() {
    if (!namingDataPromise) {
      namingDataPromise = Promise.all([
        fetch('naming/hanja.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('naming/suri81.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('naming/sound.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('naming/given-names.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('naming/pet-names.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]).then(([hanja, suri, sound, given, pet]) => {
        const data = {
          hanja: (hanja && hanja.chars) || {},
          suri: (suri && suri.numbers) || [],
          sound: sound || null,
          given: (given && Array.isArray(given.names)) ? given.names : [],
          pure: (given && Array.isArray(given.pure)) ? given.pure : [],
          plain: (given && Array.isArray(given.plain)) ? given.plain : [],
          pet: (pet && Array.isArray(pet.names)) ? pet.names : [],
        };
        namingDataCache = data;
        return data;
      }).catch(() => ({ hanja: {}, suri: [], sound: null, given: [], pure: [], plain: [], pet: [] }));
    }
    return namingDataPromise;
  }

  /* ── 작명 보조: 성씨·이름 후보를 코드가 고른다. 모델은 고른 후보 안에서만 말한다 ── */
  const NAMING_QUESTION_RE = /(작명|이름|개명|한자|획수|수리|성명|오행|뜻|글자|성씨|성이|성은|불러)/;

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
  const NAMING_ELEMENT_ORDER = ['목', '화', '토', '금', '수'];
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
  const PET_SUBJECT_RE = /(고양이|고양|냥이|냥냥|반려동물|반려견|반려묘|애완|강아지|강쥐|댕댕|멍멍|토끼|햄스터|앵무|물고기|거북이|고슴도치)/;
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
  const PET_PALE_TAGS = ['하얀', '크림'];
  const HUMAN_BABY_RE = /(아기|신생아|딸|아들|여아|남아|출생|사람|본명|개명|학생|아이)/;
  const PLAIN_NAME_RE = /(한자\s*없이|한자\s*없는|한자\s*없|한자\s*안\s*쓰|외래|외국|영어\s*이름|기독교|세례명|국제\s*결혼|(?:^|[^가-힣])이든)/;
  const RECOMMEND_TEXT_RE = /(작명|지어|추천|골라|뽑아|좋은\s*(?:이름|걸|거|것)|예쁜\s*(?:이름|걸)|멋진\s*(?:이름|걸)|아무거나|알아서|해\s*주|해\s*줘|해\s*봐|보여\s*주|후보|개명\s*(?:할|하고|좀|을)|이름\s*(?:좀|을|이|도)?\s*(?:봐|보|주|정해|지어|추천))/;
  /* 성씨를 말하기 전에 이미 "작명해 주세요"처럼 분명히 요청했는지 볼 때 쓰는 더 좁은 규칙 */
  const RECOMMEND_STRICT_RE = /(작명|추천|지어|골라|뽑아|좋은\s*(?:이름|걸|거|것)|예쁜\s*(?:이름|걸)|멋진\s*(?:이름|걸)|아무거나|알아서|보여\s*주|후보)/;

  function neededElementsFromSaju(info) {
    if (!info || !info.counts) return [];
    const missing = NAMING_ELEMENT_ORDER.filter((el) => !info.counts[el]);
    if (missing.length) return missing;
    const min = Math.min(...NAMING_ELEMENT_ORDER.map((el) => info.counts[el]));
    return NAMING_ELEMENT_ORDER.filter((el) => info.counts[el] === min);
  }

  function namingGenderContext(text, profile) {
    if (/(딸|여아|여자\s*아이|여자\s*이름|여성|여자아이)/.test(text)) return 'f';
    if (/(아들|남아|남자\s*아이|남자\s*이름|남성|남자아이)/.test(text)) return 'm';
    if (profile && (profile.gender === 'male' || profile.gender === 'female')) return profile.gender === 'male' ? 'm' : 'f';
    return '';
  }

  function namingAgeBand(text, profile) {
    const birthYear = Number(String((profile && profile.date) || '').split('-')[0]) || 0;
    if (birthYear > 1900) return new Date().getFullYear() - birthYear >= 38 ? 'older' : 'young';
    if (/(50\s*년|오십\s*년|이\s*나이|늙|중년|환갑|육십|칠십|나이\s*먹)/.test(text)) return 'older';
    if (/(아들|딸|아이|아기|신생아|출산|초등|중학)/.test(text)) return 'young';
    return '';
  }

  function buildNameCandidates(data, surname, needed, ctx, offset = 0, preferredHanja = '') {
    const options = surnameOptions(surname, data.hanja, preferredHanja);
    if (!options.length) return { primary: null, alternates: [], candidates: [] };
    const primary = options[0];
    const alternates = options.slice(1);
    const scored = [];
    for (const item of data.given) {
      if (item.name.length !== 2) continue;
      if (ctx.avoid.some((syl) => item.name.includes(syl))) continue;
      if (ctx.gender && item.g !== 'u' && item.g !== ctx.gender) continue;
      for (const pair of item.hanja || []) {
        if (!Array.isArray(pair) || pair.length !== 2) continue;
        if (ctx.avoid.some((syl) => pair.some((ch) => data.hanja[ch] && (data.hanja[ch].m || []).some((m) => m.includes(syl))))) continue;
        const chars = pair.map((ch) => {
          const entry = data.hanja[ch];
          if (!entry || !entry.w || !Array.isArray(entry.m) || !entry.m.length || !entry.j) return null;
          return { ch, m: entry.m, w: entry.w, j: entry.j };
        });
        if (chars.some((c) => !c)) continue;
        const grids = [
          ['원격', primary.strokes + chars[0].w],
          ['형격', chars[0].w + chars[1].w],
          ['이격', chars[1].w + primary.strokes],
          ['정격', primary.strokes + chars[0].w + chars[1].w],
        ].map(([label, raw]) => {
          const n = ((raw - 1) % 81) + 1;
          const entry = data.suri[n - 1];
          return { label, raw, n, cls: entry ? entry.class : '', name: entry ? entry.name : '' };
        });
        const sound = [item.name[0], item.name[1]].map((syllable) => {
          const initial = initialConsonantOf(syllable);
          return { syllable, initial, element: soundElementOf(syllable, data.sound) };
        });
        let score = 0;
        chars.forEach((c) => {
          if (needed.includes(c.j)) score += 9;
          const meaningText = c.m.join(' ');
          if (ctx.hints.some(([, match]) => match.test(meaningText))) score += 7;
        });
        sound.forEach((s) => {
          if (s.element && needed.includes(s.element)) score += 1.5;
        });
        if (item.g === 'u') score += 1.5;
        else if (ctx.gender && item.g === ctx.gender) score += 3;
        if (typeof item.pop === 'number') score += item.pop;
        if (ctx.ageBand === 'older') score += item.era === 'classic' ? 3.5 : item.era === 'any' ? 2 : -1.5;
        else if (ctx.ageBand === 'young') score += item.era === 'modern' ? 3.5 : item.era === 'any' ? 2 : -2;
        grids.forEach((g) => {
          score += g.cls === '길' ? 2.5 : g.cls === '반길' ? 1 : -2.5;
        });
        if (grids.every((g) => g.cls === '길')) score += 2;
        scored.push({
          name: item.name,
          full: surname + item.name,
          gender: item.g,
          era: item.era,
          hanja: pair.join(''),
          surnameHanja: primary.hanja,
          surnameMeaning: primary.meaning,
          surnameStrokes: primary.strokes,
          surnameElement: primary.element,
          chars,
          sound,
          grids,
          score,
        });
      }
    }
    /* 같은 이름의 다른 한자 조합은 점수가 가장 높은 것만 남긴다 */
    const byName = new Map();
    scored.sort((a, b) => b.score - a.score);
    scored.forEach((c) => { if (!byName.has(c.name)) byName.set(c.name, c); });
    const ranked = [];
    const seenNames = new Set();
    Array.from(byName.values()).forEach((c) => {
      /* 미소·소미처럼 글자 순서만 바꾼 이름은 앞에 나온 쪽만 남긴다 */
      const reverse = c.name[1] + c.name[0];
      if (reverse !== c.name && seenNames.has(reverse)) return;
      seenNames.add(c.name);
      ranked.push(c);
    });
    const start = ranked.length ? ((offset % ranked.length) + ranked.length) % ranked.length : 0;
    const candidates = ranked.slice(start, start + 3);
    if (candidates.length < 3 && ranked.length > candidates.length) {
      candidates.push(...ranked.slice(0, 3 - candidates.length));
    }
    return { primary, alternates, candidates };
  }

  function hasBatchim(word) {
    const text = String(word || '').trim();
    const ch = text.slice(-1);
    const code = ch.charCodeAt(0) - 0xac00;
    return code >= 0 && code <= 11171 && (code % 28) !== 0;
  }

  /* 추천 요청이 들어오면 모델에게 맡기지 않고 코드가 후보·한자·뜻·사격을 그대로 안내한다.
     모델이 후보에 없는 이름(예: 임명수)이나 한자를 더 지어내는 일을 막는다 */
  function buildNamingDirectReply({ surname, candidates, info, hints, hintText, ctx, wantsPure, wantsPlain, data, offset = 0, currentName = '', currentHanja = '' }) {
    if (wantsPure) {
      const pureNames = buildPureNameCandidates(data, ctx, offset);
      if (!pureNames.length) return '';
      const shown = pureNames.slice(0, 3);
      const lastPure = shown[shown.length - 1].split('(')[0];
      return `${surname}씨시군요, 순우리말 이름은 한자가 없어 획수나 수리 풀이 없이 뜻과 소리로만 골라 봤어요. ${shown.join(', ')}${hasBatchim(lastPure) ? '을' : '를'} 추천해요. 부르기 편하고 뜻이 좋은 이름이에요. 마음에 드는 이름이 있으세요?`;
    }
    if (wantsPlain) {
      const plainNames = buildPlainNameCandidates(data, ctx, offset);
      if (!plainNames.length) return '';
      const shown = plainNames.slice(0, 3);
      const lastPlain = shown[shown.length - 1].split('(')[0];
      return `${surname}씨시군요, 한자 없이 쓰는 이름은 획수나 수리 풀이 없이 부르기와 뜻으로만 골라 봤어요. ${shown.join(', ')}${hasBatchim(lastPlain) ? '을' : '를'} 추천해요. 요즘은 이런 이름도 많이 써요. 마음에 드는 이름이 있으세요?`;
    }
    if (!candidates.length) return '';
    let reason = '사주 오행이 고루 있어서 뜻과 소리, 수리를 함께 봤어요';
    if (info && info.counts) {
      const missing = NAMING_ELEMENT_ORDER.filter((el) => !info.counts[el]);
      if (missing.length) {
        reason = `사주에 ${missing.join('·')} 기운이 없어서 그 기운을 채우는 한자 위주로 골랐어요`;
      } else {
        const min = Math.min(...NAMING_ELEMENT_ORDER.map((el) => info.counts[el]));
        const weak = NAMING_ELEMENT_ORDER.filter((el) => info.counts[el] === min);
        if (weak.length && min <= 1) reason = `${weak.join('·')} 기운이 적어서 그 기운을 보태는 한자 위주로 골랐어요`;
      }
    }
    const hintWords = hints.map(([when]) => (hintText.match(when) || [''])[0]).filter(Boolean).slice(0, 2);
    const hintPart = hintWords.length ? `, 원하신 ${hintWords.join('·')} 느낌도 살폈어요` : '';
    const parts = [`${currentName ? `${currentName}${currentHanja ? `(${currentHanja})` : ''}님` : `${surname}씨시군요`}, ${reason}${hintPart}.`];
    candidates.forEach((c) => {
      const chars = c.chars.map((ch) => `${ch.ch}(${ch.m[0]})`).join(', ');
      const elems = Array.from(new Set(c.chars.map((ch) => ch.j))).join('·');
      const bad = c.grids.filter((g) => g.cls === '흉');
      const mid = c.grids.filter((g) => g.cls === '반길');
      let gridText;
      if (!bad.length && !mid.length) {
        gridText = '사격 네 격이 모두 길해요';
      } else if (!mid.length && bad.length === 1) {
        gridText = `사격은 ${bad[0].label} ${bad[0].n}만 흉하고 나머지는 길해요`;
      } else {
        gridText = `사격은 ${c.grids.map((g) => `${g.label} ${g.n} ${g.cls}`).join(', ')}이에요`;
      }
      parts.push(`${c.full}(${c.surnameHanja}${c.hanja})${hasBatchim(c.full) ? '은' : '는'} ${chars}로 ${elems} 기운을 채우고 ${gridText}.`);
    });
    parts.push('81수리는 참고예요. 마음에 드는 이름이 있으면 더 풀어 드릴게요.');
    return parts.join(' ');
  }

  function formatGrid(grid) {
    const wrapped = grid.n !== grid.raw ? `→${grid.n}` : '';
    return `${grid.label} ${grid.raw}${wrapped} ${grid.cls || '미정'}(${grid.name || ''})`;
  }

  function candidateLines(candidates) {
    return candidates.map((c, index) => {
      const charsText = c.chars.map((ch) => `${ch.ch}(${ch.m.join('·')}, ${ch.w}획, 자원오행 ${ch.j})`).join(' + ');
      const soundText = c.sound.map((s) => `${s.syllable}=${s.initial}(${s.element || '미정'})`).join(', ');
      const gridText = c.grids.map(formatGrid).join(' · ');
      const good = c.grids.filter((g) => g.cls === '길').length;
      const mid = c.grids.filter((g) => g.cls === '반길').length;
      const bad = c.grids.filter((g) => g.cls === '흉').length;
      return `- 후보 ${index + 1}: ${c.full}(${c.surnameHanja}${c.hanja}) — 성씨 ${c.surnameHanja}(${c.surnameMeaning}, ${c.surnameStrokes}획, 자원오행 ${c.surnameElement}) + 이름 ${charsText} · 소리오행 ${soundText} · 사격 ${gridText} · 81수리 길 ${good}·반길 ${mid}·흉 ${bad}`;
    });
  }

  /* ── 작명 통화 전 준비: 내 이름·한자(사진 아님), 반려동물 사진(기기 안에서만) ── */
  function readJakmyeongPrep() {
    try {
      const raw = window.localStorage.getItem(JK_PREP_KEY);
      const obj = raw ? JSON.parse(raw) : null;
      if (!obj || typeof obj !== 'object') return { name: '', hanja: '', petKind: '' };
      return { name: String(obj.name || '').slice(0, 8), hanja: String(obj.hanja || '').slice(0, 8), petKind: String(obj.petKind || '') };
    } catch (error) {
      return { name: '', hanja: '', petKind: '' };
    }
  }

  function saveJakmyeongPrep(patch) {
    const current = readJakmyeongPrep();
    const next = Object.assign({}, current, patch);
    try {
      window.localStorage.setItem(JK_PREP_KEY, JSON.stringify(next));
    } catch (error) {
      /* 저장 못 해도 이번 화면 입력은 유지 */
    }
  }

  function parsePrepName(raw) {
    const compact = String(raw || '').replace(/\s+/g, '');
    if (!compact || !/^[가-힣]{2,4}$/.test(compact)) return { name: compact, surname: '', given: '', surnameFound: false };
    const surname = Object.keys(SURNAME_HANJA).sort((a, b) => b.length - a.length)
      .find((s) => compact.startsWith(s) && compact.length > s.length) || '';
    return { name: compact, surname, given: surname ? compact.slice(surname.length) : compact, surnameFound: Boolean(surname) };
  }

  function hanjaOptionsForSyllable(syllable, hanjaMap, isSurname, surname, givenData) {
    if (isSurname && surname && SURNAME_HANJA[surname]) {
      return (SURNAME_HANJA[surname] || []).filter((ch) => hanjaMap[ch] && hanjaMap[ch].w && hanjaMap[ch].m);
    }
    /* 이름 목록에 자주 나오는 한자를 먼저 보여 준다(희귀 글자가 앞에 오지 않게) */
    if (givenData && !givenData._hanjaPop) {
      const pop = new Map();
      (givenData.given || []).forEach((item) => (item.hanja || []).forEach((pair) => pair.forEach((ch) => pop.set(ch, (pop.get(ch) || 0) + 1))));
      givenData._hanjaPop = pop;
    }
    const pop = (givenData && givenData._hanjaPop) || new Map();
    const hits = Object.entries(hanjaMap).filter(([, e]) => Array.isArray(e.r) && e.r.includes(syllable)
      && e.w && Array.isArray(e.m) && e.m.length && e.j);
    hits.sort((a, b) => (pop.get(b[0]) || 0) - (pop.get(a[0]) || 0) || a[1].w - b[1].w);
    return hits.slice(0, 8).map(([ch]) => ch);
  }

  async function renderJakmyeongPrepHanja() {
    if (!jkHanjaList) return;
    const name = String((jkNameInput && jkNameInput.value) || '').replace(/\s+/g, '');
    const parsed = parsePrepName(name);
    if (!parsed.name || !/^[가-힣]{2,4}$/.test(parsed.name)) {
      jkHanjaList.hidden = true;
      jkHanjaList.replaceChildren();
      if (jkNameHint) jkNameHint.textContent = '한자는 몰라도 돼요. 넣어 두면 작명 선생이 미리 보고 현재 이름과 겹치지 않게 골라요.';
      return;
    }
    const data = await loadNamingData();
    const hanjaMap = data.hanja || {};
    if (!Object.keys(hanjaMap).length) return;
    const saved = readJakmyeongPrep();
    const savedChars = Array.from(saved.hanja || '');
    const picks = Array.from(parsed.name).map((ch, i) => (savedChars.length === parsed.name.length ? (savedChars[i] || '') : ''));
    jkHanjaList.replaceChildren();
    Array.from(parsed.name).forEach((syllable, index) => {
      const isSurname = Boolean(parsed.surname) && index < parsed.surname.length;
      const options = hanjaOptionsForSyllable(syllable, hanjaMap, isSurname, parsed.surname, data);
      if (!options.length) return;
      const row = makeEl('div', 'jk-hanja-row');
      row.append(makeEl('span', 'jk-hanja-syl', isSurname ? `${syllable}(성)` : syllable));
      options.forEach((ch) => {
        const entry = hanjaMap[ch] || {};
        const label = `${ch} ${(entry.m && entry.m[0]) || ''}`.trim();
        const btn = makeEl('button', 'jk-hanja-chip', label);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(picks[index] === ch));
        btn.addEventListener('click', () => {
          picks[index] = picks[index] === ch ? '' : ch;
          Array.from(row.querySelectorAll('.jk-hanja-chip')).forEach((b) => {
            const bch = (b.textContent || '').split(' ')[0];
            b.setAttribute('aria-pressed', String(picks[index] === bch));
          });
          const complete = picks.every(Boolean);
          saveJakmyeongPrep({ hanja: complete ? picks.join('') : '' });
          if (jkNameHint) {
            jkNameHint.textContent = complete
              ? `한자 이름: ${parsed.name} → ${picks.join('')} (성씨 한자는 본관에서 다시 확인해요)`
              : '한자는 몰라도 돼요. 고른 글자만 저장하고, 다 고르면 한자 이름으로 함께 봐요.';
          }
        });
        row.append(btn);
      });
      jkHanjaList.append(row);
    });
    jkHanjaList.hidden = !jkHanjaList.children.length;
    if (picks.every(Boolean) && picks.length) {
      if (jkNameHint) jkNameHint.textContent = `한자 이름: ${parsed.name} → ${picks.join('')} (성씨 한자는 본관에서 다시 확인해요)`;
    }
  }

  function onJakmyeongNameInput() {
    const value = String((jkNameInput && jkNameInput.value) || '').trim();
    const parsed = parsePrepName(value);
    saveJakmyeongPrep({ name: parsed.name, hanja: '' });
    if (jkNameHint) jkNameHint.textContent = '한자를 불러오는 중…';
    if (jkPrepNameTimer) window.clearTimeout(jkPrepNameTimer);
    jkPrepNameTimer = window.setTimeout(() => {
      renderJakmyeongPrepHanja().catch((error) => {
        console.warn('[작명 준비] 한자 불러오기 실패:', error);
        if (jkNameHint) jkNameHint.textContent = '한자를 불러오지 못했어요. 이름만 저장하고 통화할 수 있어요.';
      });
    }, 220);
  }

  function rgbToHsl(r, g, b) {
    const R = r / 255, G = g / 255, B = b / 255;
    const max = Math.max(R, G, B), min = Math.min(R, G, B);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === R) h = ((G - B) / d + (G < B ? 6 : 0)) / 6;
    else if (max === G) h = ((B - R) / d + 2) / 6;
    else h = ((R - G) / d + 4) / 6;
    return [h * 360, s, l];
  }

  /* RGB 한 픽셀을 털색 태그로 나눈다(황금·크림을 주황과 구분하고 밝은 털은 크림으로 본다).
     주황은 진하고 색상(hue)이 낮은(15~29도) 살구·귤빛, 황금은 30~47도의 부드러운 금빛 */
  function classifyPetRgb(r, g, b) {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 510;
    const s = max ? (max - min) / max : 0;
    if (l < 0.20) return '검은';
    if (s < 0.12) return l > 0.78 ? '하얀' : '회색';
    const [h] = rgbToHsl(r, g, b);
    if (h >= 340 || h <= 12) return '';
    if (h <= 70) {
      if (l <= 0.36) return '갈색';
      if (l >= 0.80 || (s < 0.28 && l >= 0.60)) return '크림';
      if (h >= 48) return l >= 0.66 && s < 0.42 ? '크림' : '노란';
      if (h >= 30) return l >= 0.72 && s < 0.45 ? '크림' : '황금';
      if (s >= 0.62) return '주황';
      if (l < 0.45) return '갈색';
      return '황금';
    }
    if (h <= 170) return '';
    if (h <= 260) return '회색';
    return '';
  }

  /* 사진 픽셀에서 배경(네 모서리 색)을 빼고 동물 부분의 대표 털색만 읽는다(저장·전송 안 함) */
  function analyzePetPixels(pixels, width, height) {
    if (!pixels || !width || !height) return null;
    const sampleRgb = (x, y) => {
      const i = (Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))) * 4;
      return [pixels[i], pixels[i + 1], pixels[i + 2]];
    };
    const patch = (cx, cy) => {
      const sum = [0, 0, 0];
      let n = 0;
      for (let dy = 0; dy < 4; dy += 1) {
        for (let dx = 0; dx < 4; dx += 1) {
          const [r, g, b] = sampleRgb(cx + dx, cy + dy);
          sum[0] += r; sum[1] += g; sum[2] += b; n += 1;
        }
      }
      return sum.map((v) => v / n);
    };
    const corners = [patch(0, 0), patch(width - 4, 0), patch(0, height - 4), patch(width - 4, height - 4)];
    const bg = corners[0];
    const uniformBg = corners.every((c) => Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]) <= 60);
    const counts = { 검은: 0, 하얀: 0, 회색: 0, 갈색: 0, 황금: 0, 크림: 0, 주황: 0, 노란: 0 };
    let total = 0;
    /* 가운데 64%만 본다: 배경·테두리를 줄이기 위해 */
    const x0 = Math.floor(width * 0.18), x1 = Math.floor(width * 0.82);
    const y0 = Math.floor(height * 0.18), y1 = Math.floor(height * 0.82);
    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const [r, g, b] = sampleRgb(x, y);
        if (uniformBg && Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) <= 42) continue;
        const color = classifyPetRgb(r, g, b);
        if (!color) continue;
        counts[color] += 1;
        total += 1;
      }
    }
    if (!total) return null;
    const ranked = Object.entries(counts).filter(([, n]) => n / total >= 0.15).sort((a, b) => b[1] - a[1]).slice(0, 2);
    if (!ranked.length) return null;
    const tags = [ranked[0][0]];
    const second = ranked[1];
    /* 황금·갈색·노란 털에 옅은 가슴·배 털(하얀·크림)이 섞인 것은 얼룩으로 세지 않는다.
       검은 털에 하얀 무늬처럼 두 색이 뚜렷하게 나뉠 때만 얼룩 */
    const warmFirst = ['황금', '갈색', '주황', '노란'].includes(ranked[0][0]);
    const secondIsPale = Boolean(second) && PET_PALE_TAGS.includes(second[0]) && warmFirst;
    if (second && second[1] / total >= 0.32 && ranked[0][0] !== second[0] && !secondIsPale) {
      tags.push(second[0], '얼룩');
    }
    const colorWord = (color) => (color === '황금' || color === '크림' ? `${color}색` : color);
    let label = `${colorWord(ranked[0][0])} 털`;
    if (tags.includes('얼룩') && second) {
      const first = { 검은: '검고', 하얀: '하얗고', 회색: '회색에', 갈색: '갈색에', 황금: '황금빛에', 크림: '크림빛에', 주황: '주황에', 노란: '노랗고' }[ranked[0][0]] || `${ranked[0][0]}에`;
      label = `${first} ${colorWord(second[0])} 얼룩`;
    }
    return { label, tags };
  }

  /* 반려동물 사진에서 대표 털색·무늬만 기기 안에서 읽는다(업로드·저장 안 함) */
  function analyzePetImage(img) {
    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.drawImage(img, 0, 0, size, size);
    let pixels;
    try { pixels = g.getImageData(0, 0, size, size).data; } catch (error) { return null; }
    return analyzePetPixels(pixels, size, size);
  }

  const PET_PHOTO_COLOR_CHOICES = ['검은', '하얀', '회색', '갈색', '황금', '크림', '주황', '노란'];

  function petPhotoLabelFromTags(tags) {
    const list = Array.isArray(tags) ? tags : [];
    const colors = list.filter((tag) => PET_PHOTO_COLOR_CHOICES.includes(tag));
    const patch = list.includes('얼룩');
    const word = (color) => (color === '황금' || color === '크림' ? `${color}색` : color);
    if (!colors.length) return patch ? '얼룩 무늬' : '사진 속 아이';
    const colorText = `${colors.map(word).join(', ')} 털`;
    return patch ? `${colorText} + 얼룩 무늬` : colorText;
  }

  function updateJakmyeongPetTraits() {
    if (!prepPetPhoto) return;
    prepPetPhoto.label = petPhotoLabelFromTags(prepPetPhoto.tags);
    if (jkPetTraits) jkPetTraits.textContent = `${prepPetPhoto.label} (맞나요? 다르면 눌러서 고쳐요)`;
  }

  /* 사진에서 읽은 털색을 손님이 버튼으로 고칠 수 있게 한다. 고치면 바로 추천·이유에 쓰인다 */
  function renderJakmyeongPetColors() {
    if (!jkPetColors) return;
    jkPetColors.replaceChildren();
    if (!prepPetPhoto) {
      jkPetColors.hidden = true;
      return;
    }
    const tags = Array.isArray(prepPetPhoto.tags) ? prepPetPhoto.tags : [];
    PET_PHOTO_COLOR_CHOICES.forEach((color) => {
      const btn = makeEl('button', 'jk-hanja-chip', color === '황금' || color === '크림' ? `${color}색` : color);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(tags.includes(color)));
      btn.addEventListener('click', () => {
        if (!prepPetPhoto) return;
        const hadPatch = (prepPetPhoto.tags || []).includes('얼룩');
        prepPetPhoto.tags = hadPatch ? [color, '얼룩'] : [color];
        updateJakmyeongPetTraits();
        renderJakmyeongPetColors();
      });
      jkPetColors.append(btn);
    });
    const patchBtn = makeEl('button', 'jk-hanja-chip', '얼룩 무늬');
    patchBtn.type = 'button';
    patchBtn.setAttribute('aria-pressed', String(tags.includes('얼룩')));
    patchBtn.addEventListener('click', () => {
      if (!prepPetPhoto) return;
      const base = (prepPetPhoto.tags || []).filter((tag) => tag !== '얼룩');
      if (tags.includes('얼룩')) prepPetPhoto.tags = base;
      else prepPetPhoto.tags = base.concat(['얼룩']);
      updateJakmyeongPetTraits();
      renderJakmyeongPetColors();
    });
    jkPetColors.append(patchBtn);
    jkPetColors.hidden = false;
  }

  async function onJakmyeongPetPhotoChange() {
    const file = jkPetPhoto && jkPetPhoto.files && jkPetPhoto.files[0];
    if (!file) return;
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
    if (!dataUrl) return;
    const img = new Image();
    const ok = await new Promise((resolve) => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = dataUrl;
    });
    if (!ok) return;
    const traits = analyzePetImage(img);
    prepPetPhoto = { label: (traits && traits.label) || '사진 속 아이', tags: (traits && traits.tags) || [], kind: prepPetKind, imageUrl: dataUrl };
    if (jkPetImg) jkPetImg.src = dataUrl;
    if (jkPetPreview) jkPetPreview.hidden = false;
    updateJakmyeongPetTraits();
    renderJakmyeongPetColors();
    if (jkPetPhoto) jkPetPhoto.value = '';
  }

  function clearJakmyeongPetPhoto() {
    prepPetPhoto = null;
    if (jkPetImg) jkPetImg.removeAttribute('src');
    if (jkPetTraits) jkPetTraits.textContent = '';
    if (jkPetPreview) jkPetPreview.hidden = true;
    if (jkPetColors) {
      jkPetColors.replaceChildren();
      jkPetColors.hidden = true;
    }
  }

  function initJakmyeongPrep() {
    const saved = readJakmyeongPrep();
    if (jkNameInput && saved.name) jkNameInput.value = saved.name;
    if (jkPetKind) {
      prepPetKind = ['cat', 'dog', 'other'].includes(saved.petKind) ? saved.petKind : '';
      jkPetKind.value = prepPetKind;
    }
    if (saved.name) renderJakmyeongPrepHanja().catch(() => {});
    if (jkNameInput) jkNameInput.addEventListener('input', onJakmyeongNameInput);
    if (jkPetKind) jkPetKind.addEventListener('change', () => {
      prepPetKind = jkPetKind.value;
      saveJakmyeongPrep({ petKind: prepPetKind });
      if (prepPetPhoto) prepPetPhoto.kind = prepPetKind;
    });
    if (jkPetPhoto) jkPetPhoto.addEventListener('change', () => { onJakmyeongPetPhotoChange().catch(() => {}); });
    if (jkPetClear) jkPetClear.addEventListener('click', clearJakmyeongPetPhoto);
  }

  let jkSheetMode = 'person';

  function openJkSheet(mode) {
    if (!jkSheet) return;
    jkSheetMode = mode === 'pet' ? 'pet' : 'person';
    jkSheet.hidden = false;
    if (jkSheetTitle) jkSheetTitle.textContent = jkSheetMode === 'pet' ? '반려동물 이름 짓기' : '이름 작명 전에';
    if (jkSheetLead) {
      jkSheetLead.textContent = jkSheetMode === 'pet'
        ? '반려동물 사진을 넣으면 이 기기 안에서 털색·무늬만 보고 어울리는 이름을 골라요. 사진은 어디에도 저장하지 않아요. 종류·사진은 넣지 않아도 돼요.'
        : '개명 상담이면 지금 이름을 미리 넣어 두면 작명 선생이 먼저 보고, 같은 글자는 피해 이름을 골라요. 한자는 몰라도 돼요.';
    }
    if (jkNameBlock) jkNameBlock.hidden = jkSheetMode !== 'person';
    if (jkPetBlock) jkPetBlock.hidden = jkSheetMode !== 'pet';
    if (jkSheetGo) jkSheetGo.textContent = jkSheetMode === 'pet' ? '반려동물 이름 지으러 전화' : '작명 선생에게 전화';
  }

  function closeJkSheet() {
    if (jkSheet) jkSheet.hidden = true;
  }

  function startJakmyeongFromSheet() {
    closeJkSheet();
    setActiveCharacter('jakmyeong');
    startCall({ namingMode: jkSheetMode === 'pet' ? 'pet' : 'person' });
  }

  function applyJakmyeongPrepToCall() {
    const prep = readJakmyeongPrep();
    if (!prep.name) return;
    const parsed = parsePrepName(prep.name);
    if (prep.hanja) {
      const chars = Array.from(prep.hanja);
      if (chars.length === parsed.name.length) namingCurrentHanja = prep.hanja;
    }
    namingCurrentName = parsed.given || '';
    namingCurrentFullName = parsed.name;
  }

  function detectPetKind(text) {
    const t = String(text || '');
    if (/(고양이|고양|냥이|냥냥|반려묘|야옹|치즈냥|삼색이|길냥)/.test(t)) return 'cat';
    if (/(강아지|강쥐|댕댕|멍멍|반려견|퍼피|시츄|포메|푸들|말티즈|치와와|코기|리트리버|진돗개|비숑|스피츠|테리어|믹스견)/.test(t)) return 'dog';
    return '';
  }

  function petTagsFromText(text) {
    const t = String(text || '');
    const tags = [];
    if (/검|까만|까망|흑/.test(t)) tags.push('검은');
    if (/하얀|하양|흰|백/.test(t)) tags.push('하얀');
    if (/회색|쥐색/.test(t)) tags.push('회색');
    if (/갈색|밤색|초코/.test(t)) tags.push('갈색');
    if (/황금|골든|금색|금빛|골디/.test(t)) tags.push('황금');
    if (/크림|아이보리|베이지|연한\s*갈색/.test(t)) tags.push('크림');
    if (/주황|귤|살구|오렌지/.test(t)) tags.push('주황');
    if (/노란|노랑|치즈/.test(t)) tags.push('노란');
    if (/얼룩|점박|무늬|삼색/.test(t)) tags.push('얼룩');
    if (/동글|뚱뚱|몽글/.test(t)) tags.push('동글');
    if (/복슬|털복|복실|폭신/.test(t)) tags.push('복슬');
    if (/날렵|날씬|빠른/.test(t)) tags.push('날렵');
    if (/귀엽|사랑/.test(t)) tags.push('귀여운');
    if (/밝|환한|반짝/.test(t)) tags.push('밝은');
    if (/조용|차분|순한|순둥/.test(t)) tags.push('조용한');
    if (/활발|신나|장난/.test(t)) tags.push('활발한');
    return tags;
  }

  const PET_LOOK_TAGS = ['검은', '하얀', '회색', '갈색', '황금', '크림', '주황', '노란', '얼룩'];

  /* 반려동물 작명 통화 시작: 모드와 첫 질문 단계를 여기서 정한다 */
  function beginPetConversation() {
    namingCallMode = 'pet';
    namingSubject = 'pet';
    petChatStage = 1; // 첫 인사에 성격 질문을 넣는다
    petPersonality = '';
    petVibe = '';
    petAppearanceTags = [];
    petStory = '';
    petShownNames = [];
    petLastRecommended = [];
    petMaxNameLength = 0;
    petSkipped = { personality: false, vibe: false, story: false };
    lastPetCard = null;
    namingDirectReply = '';
    namingRecommendedFor = '';
    namingOffset = 0;
    namingFilterKey = '';
  }

  function isPetCall() {
    return activeCharacterId === 'jakmyeong' && namingCallMode === 'pet';
  }

  /* 이번 말이 반려동물 작명으로 가야 하는지.
     통화 시작 때 정한 모드(namingCallMode)는 통화 중에 바꾸지 않는다 (사람 말이 섞여도 pet은 pet) */
  function wantsPetSubject(text, recentUserText) {
    if (namingCallMode) return namingCallMode === 'pet';
    const petInText = PET_SUBJECT_RE.test(String(text || ''));
    const humanInText = HUMAN_BABY_RE.test(String(text || ''));
    return petInText || (namingSubject === 'pet' && !humanInText) || (PET_SUBJECT_RE.test(String(recentUserText || '')) && !humanInText);
  }

  /* 다음에 물어볼 질문 단계. 이미 답했거나 건너뛴 단계는 건너뛴다. 0이면 추천할 차례 */
  function petNextQuestion() {
    if (!petPersonality && !petSkipped.personality) return 1;
    if (!petVibe && !petSkipped.vibe) return 2;
    if (!petStory && !petSkipped.story) return 3;
    return 0;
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

  /* 손님이 말한 겉모습을 짧은 말로(예: '주황 털', '황금색 털', '얼룩 무늬') */
  function petAppearanceLabel(tags = petAppearanceTags) {
    if (!tags || !tags.length) return '';
    return tags.map((tag) => {
      if (tag === '얼룩') return '얼룩 무늬';
      if (tag === '황금' || tag === '크림') return `${tag}색 털`;
      return `${tag} 털`;
    }).join(', ');
  }

  /* 추천·이유에 쓸 겉모습 태그: 손님이 말한 털색이 사진보다 우선 */
  function petLookTags(photo) {
    if (petAppearanceTags.length) return petAppearanceTags.slice();
    return (photo && photo.tags ? photo.tags : []).filter((tag) => PET_LOOK_TAGS.includes(tag));
  }

  function hideQuickReplies() {
    if (!quickRepliesEl) return;
    quickRepliesEl.hidden = true;
    quickRepliesEl.replaceChildren();
  }

  function showQuickReplies(options) {
    if (!quickRepliesEl) return;
    quickRepliesEl.replaceChildren();
    if (!options || !options.length) {
      quickRepliesEl.hidden = true;
      return;
    }
    options.forEach((opt) => {
      const cfg = typeof opt === 'string' ? { label: opt, action: 'send', text: opt } : opt;
      const btn = makeEl('button', 'quick-reply', cfg.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (!callActive) return;
        if (cfg.action === 'preview') {
          if (state === 'speaking' || ttsRun) cancelSpeech();
          previewPetName(cfg.name);
          return;
        }
        if (cfg.action === 'card') {
          openNameCardSheet();
          return;
        }
        hideQuickReplies();
        if (state === 'speaking' || ttsRun) cancelSpeech();
        startUserTurn(cfg.text || cfg.label);
      });
      quickRepliesEl.appendChild(btn);
    });
    quickRepliesEl.hidden = false;
  }

  /* 고른 반려동물 이름을 작명 선생 목소리로 불러 보게 한다(자막·이력에는 답변으로 쌓지 않음) */
  function previewPetName(name) {
    if (!callActive || !name) return;
    const line = `${name}! ${name}야, 이리 와.`;
    speak(line, callToken, null, {
      onStart: () => renderPlainSubtitle(line),
    });
  }

  function petPreviewChips(candidates) {
    const chips = candidates.slice(0, 3).map((c) => ({ label: `▶ ${c.name} 불러보기`, action: 'preview', name: c.name }));
    chips.push({ label: '이름 카드', action: 'card' });
    chips.push({ label: '다른 이름', action: 'send', text: '다른 이름 추천해 주세요' });
    return chips;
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

  function petPersonalityAck() {
    if (!petPersonality) return '';
    const phrase = petPersonalityPhrase(petPersonality);
    return phrase ? `${phrase} 아이군요. ` : '그런 성격이시군요. ';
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

  /* 느낌 단계에서 알아듣지 못했을 때(예: "Time all this"처럼 엉뚱하게 받아쓴 말) 다시 묻는다 */
  const PET_UNHEARD_REPLY = '잘 못 들었어요. 다시 말하거나 버튼을 눌러 주세요.';
  function petVibeRetryReply() {
    return `${PET_UNHEARD_REPLY} 귀엽고 깜찍한 느낌, 고급스러운 느낌, 웃긴 느낌, 자연스러운 느낌, 외국 이름 느낌 중에서 골라 주세요.`;
  }

  const PET_SKIP_RE = /^(잘\s*모르겠|모르겠|아무거나|알아서|건너뛰|없어요|없어|패스|스킵|상관없)/;

  function petStyleOfVibe(vibe) {
    if (vibe === '귀여운') return '귀여움';
    if (vibe === '고급스러운') return '고급';
    if (vibe === '웃긴') return '웃김';
    if (vibe === '자연스러운') return '자연';
    if (vibe === '외국 이름') return '외국';
    return '';
  }

  function buildPetQuestionReply(step, kind, photo) {
    const kindLabel = kind === 'cat' ? '고양이' : kind === 'dog' ? '강아지' : '반려동물';
    if (step === 1) {
      const photoPart = photo && photo.label ? `사진 속 아이는 ${photo.label}이네요. ` : '';
      return `${photoPart}${kindLabel} 이름을 지어 드릴게요. 먼저, 이 아이는 평소에 어떤 성격인가요? 말로 하셔도 되고 아래에서 골라도 돼요.`;
    }
    if (step === 2) {
      const ack = petPersonalityAck();
      return `${ack}어떤 느낌의 이름이 좋으세요? 귀엽고 깜찍한 느낌, 고급스러운 느낌, 웃긴 느낌, 자연스러운 느낌, 외국 이름 느낌 중에서 골라 주셔도 돼요.`;
    }
    const ackParts = [];
    if (petPersonality) ackParts.push(petPersonalityAck().trim());
    if (petVibe) ackParts.push(`${petVibe} 느낌이 좋겠어요.`);
    const lookLabel = petAppearanceLabel();
    if (lookLabel) ackParts.push(`${lookLabel}${hasBatchim(lookLabel) ? '이군요.' : '군요.'}`);
    const ack = ackParts.length ? `${ackParts.join(' ')} ` : '';
    return `${ack}마지막으로, 이름에 담고 싶은 사연이 있나요? "바람처럼 자유롭게"처럼 한 마디면 충분해요. 없으면 없어요를 눌러 주세요.`;
  }

  function petQuestionChips(step) {
    if (step === 1) return ['활발한 편이에요', '조용한 편이에요', '장난기 많아요', '도도해요', '순둥해요', '잘 모르겠어요'];
    if (step === 2) return ['귀엽고 깜찍한 느낌', '고급스러운 느낌', '웃긴 느낌', '자연스러운 느낌', '외국 이름 느낌', '잘 모르겠어요'];
    return ['없어요', '바람처럼 자유롭게', '보물처럼 소중하게', '가족이 다 같이 부르기 좋게', '밝고 귀엽게'];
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

  function buildPetNameCandidates(data, kind, hintTextValue, photo, offset = 0, boostTags = []) {
    let list = data.pet || [];
    /* 이미 보여준 이름은 빼고 고른다. 남는 이름이 거의 없을 때만 처음부터 다시 돈다 */
    if (petShownNames.length) {
      const fresh = list.filter((item) => !petShownNames.includes(item.name));
      if (fresh.length >= 4) list = fresh;
    }
    const photoTags = photo && photo.tags ? photo.tags : [];
    const lookTags = petLookTags(photo);
    const photoOnlyTags = lookTags.filter((tag) => !petAppearanceTags.includes(tag));
    const textTags = petTagsFromText(hintTextValue).filter((tag) => !photoTags.includes(tag) && !petAppearanceTags.includes(tag) && !boostTags.includes(tag));
    const answerTags = petMatchTags(petPersonality, petVibe);
    const storyHint = petStoryHint(petStory);
    const scored = list.map((item, order) => {
      let score = 0;
      /* 반려동물 이름은 부르기 쉬운 2~3음절 위주. 1음절(콩·밤)은 가끔 */
      const nameLen = Array.from(item.name || '').length;
      if (nameLen < 1 || nameLen > 4) return { item, order, score: -99 };
      /* "세 글자 말고" 같은 이름 길이 조건은 대화 내내 지킨다 */
      if (petMaxNameLength && nameLen > petMaxNameLength) return { item, order, score: -99 };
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
      if (petAppearanceTags.length) {
        petAppearanceTags.forEach((tag) => { if (tags.includes(tag)) score += 6; });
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
      if (petPersonality) {
        const p = petPersonality;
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
  function petReasonOptions(item, photo) {
    const tags = item.tags || [];
    const styles = item.styles || [];
    const opts = { look: '', personality: '', vibe: '', mood: item.mood ? '이름 뜻이 잘 어울려요' : '부르기 좋은 이름이에요' };
    const matchedLook = petLookTags(photo).find((tag) => tags.includes(tag));
    if (matchedLook) {
      opts.look = matchedLook === '얼룩' ? '얼룩 무늬에 어울려요' : `${matchedLook === '황금' || matchedLook === '크림' ? `${matchedLook}색` : matchedLook} 털에 어울려요`;
    }
    const personalityTags = petMatchTags(petPersonality, '').filter((tag) => !PET_LOOK_TAGS.includes(tag));
    if (petPersonality && /겁|소심/.test(petPersonality)) {
      if (petSoftMood(item)) opts.personality = '겁이 많은 아이에게 편안하고 부드러운 이름이에요';
    } else if (petPersonality && personalityTags.some((tag) => tags.includes(tag) || styles.includes(tag))) {
      opts.personality = `${petPersonality} 성격에 어울려요`;
    }
    if (petVibe) {
      const style = petStyleOfVibe(petVibe);
      if (style && styles.includes(style)) opts.vibe = `${petVibe} 분위기에 어울려요`;
    }
    return opts;
  }

  /* 추천 3개가 같은 이유를 반복하지 않도록 이름마다 '겉모습 → 성격 → 분위기 → 뜻' 순서를 돌려 쓴다 */
  const PET_REASON_FOCUS = ['look', 'personality', 'vibe', 'mood'];

  function petReasonFor(item, photo, index = 0, used = null) {
    const opts = petReasonOptions(item, photo);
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
  function buildPetDirectReply({ kind, photo, candidates, offset = 0, objection = null }) {
    if (!candidates.length) return '';
    const shown = candidates.slice(0, 3);
    const kindLabel = kind === 'cat' ? '고양이' : kind === 'dog' ? '강아지' : '반려동물';
    const first = petShownNames.length === 0;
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
      return `${c.name}(${c.mood})${particle} ${petReasonFor(c, photo, i, used)}`;
    }).join('. ');
    return `${photoPart}${lead} ${list}. ${closing}`;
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

  function petFindConditionMatches(condition, raw, data, { kind = '' } = {}, exclude = []) {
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
      if (petMaxNameLength && Array.from(item.name || '').length > petMaxNameLength) return;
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

  /* "어울리나요?" 질문에 코드가 먼저 답한다. 추천은 직전 3개 안에서만 보고,
     딱 맞는 이름이 없으면 솔직히 말한 뒤 뜻·털색·사연이 맞는 이름을 다시 고른다 */
  function petSuitabilityAnswer(text, data, { kind = '', photo = null } = {}) {
    const raw = String(text || '');
    const lastNames = petLastRecommended.length
      ? petLastRecommended.slice()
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
      const opts = petReasonOptions(item, photo);
      return opts.look || opts.personality || opts.vibe || '';
    };
    const fitsItem = (item) => {
      if (!item) return false;
      if (condition === 'look') return wantLook.some((tag) => (item.tags || []).includes(tag));
      if (condition === 'meaning') return petMoodMatchesText(item, raw);
      if (condition === 'story') return petStoryMatchesItem(item, raw);
      const opts = petReasonOptions(item, photo);
      return Boolean(opts.look || opts.personality || opts.vibe || petStoryMatchesItem(item, petStory));
    };
    const recommendMatches = (lead) => {
      const matches = petFindConditionMatches(condition, raw, data, { kind }, lastNames);
      if (matches.length) {
        const names = matches.map((m) => m.name);
        const last = names[names.length - 1];
        const moodText = matches.slice(0, 2).map((m) => `${m.name}(${m.mood})`).join(', ');
        const reply = `${lead} ${moodText}${particleOf(last, '은', '는')} ${conditionLabel}${conditionParticle} 잘 어울려요. 이런 이름은 어때요?`;
        namingRecommendedFor = 'pet';
        names.forEach((n) => { if (!petShownNames.includes(n)) petShownNames.push(n); });
        petLastRecommended = names.slice();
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

  /* "세 글자 말고" 같은 이름 길이 조건을 읽는다. 2면 두 글자 이하만 고른다. 대화 내내 기억한다 */
  function petParseLengthCap(text) {
    const t = String(text || '');
    if (/(?:세|3)\s*글자\s*(?:말고|빼고|제외|사절|는\s*(?:안|싫|말|필요|빼)|이?\s*안)|세\s*글자는\s*(?:안|싫|말고)|두\s*글자(?:로|만|이)|2\s*글자(?:로|만|이)|짧(?:은|게)\s*이름/.test(t)) return 2;
    return 0;
  }

  /* 추천을 바라는 말인지(질문 형식이어도 "이름 지어 줄래요?"는 추천 요청으로 본다) */
  const PET_RECOMMEND_RE = /(?:이름\s*(?:추천|지어|지워|골라|뽑아|보여|주|줘|해|좀|알려)|(?:다른|새|더|다음)\s*이름|(?:어떤|무슨|뭐가|좋은|예쁜|귀여운)\s*이름|추천해|지어\s*줄|지어\s*줘|지어\s*주|골라\s*줄|골라\s*줘|뽑아\s*줘|보여\s*줘|후보\s*(?:보여|주|줘)?|아무거나|알아서\s*지어)/;
  function petIsRecommendRequest(text) {
    const t = String(text || '');
    if (PET_RECOMMEND_RE.test(t)) return true;
    if (PET_SKIP_RE.test(t)) return false;
    /* 질문으로 끝나면 추천 요청으로 보지 않는다(추천을 바라는 말은 위 PET_RECOMMEND_RE에서 이미 걸렀다) */
    if (/[?？]\s*$/.test(t)) return false;
    return namingRecommendedFor === 'pet' && NEXT_NAME_RE.test(t);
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

  /* 음식 이름 속설: 속설이라고 솔직히 말하고 콩이·호두·보리를 추천한다(질문에 답이 먼저) */
  function petFoodSuperstitionAnswer(data, photo) {
    const foods = ['콩이', '호두', '보리'].map((name) => petFindItem(data, name)).filter(Boolean);
    if (!foods.length) return null;
    const used = new Set();
    const list = foods.map((c, i) => {
      const particle = hasBatchim(c.name) ? '은' : '는';
      return `${c.name}(${c.mood})${particle} ${petReasonFor(c, photo, i, used)}`;
    }).join('. ');
    const oldLine = /(오래|장수|건강)/.test(String(petStory || '')) ? ' 예부터 음식 이름을 지어 주면 오래 산다는 말도 있어요.' : '';
    const reply = `그런 속설은 있지만 과학적 근거는 없어요.${oldLine} 그래도 그런 이름을 찾으신다면 ${list}. 이런 이름은 어때요?`;
    return { foods, reply };
  }

  /* 반려동물 작명 한 턴 처리(화면·모델과 분리된 대화 규칙).
     pet 모드 통화에서는 이 함수만 타므로 사람 작명·성씨·한자·사주 코드로 넘어가지 않는다.
     단계는 성격(1) → 느낌(2) → 사연(3) → 추천(4) 순서로만 움직인다.
     답은 어느 단계에서든 저장하고, 같은 질문을 두 번 묻지 않는다 */
  function petTurnResult(text, data, { kind = '', photo = null, hintText = '' } = {}) {
    const rawText = String(text || '');
    const trimmed = rawText.trim();
    const petSkip = PET_SKIP_RE.test(trimmed);
    const previousStage = petChatStage;
    let petVibeUnheard = false;

    /* 0) "세 글자 말고" 같은 이름 길이 조건은 기억해 두고 대화 내내 지킨다 */
    const parsedLengthCap = petParseLengthCap(rawText);
    const lengthChanged = Boolean(parsedLengthCap && parsedLengthCap !== petMaxNameLength);
    if (lengthChanged) {
      petMaxNameLength = parsedLengthCap;
      namingOffset = 0;
    }

    /* 0.1) 어느 답에든 털색·무늬가 나오면 함께 저장한다(따로 묻는 질문은 없다) */
    const lookTags = petConditionLookTags(rawText);
    if (!petAppearanceTags.length && lookTags.length) petAppearanceTags = lookTags;

    /* 0.2) 음식 이름으로 지으면 오래 산다는 속설 질문: 속설이라고 답을 먼저 하고 콩이·호두·보리를 추천한다 */
    if (petIsFoodNameQuestion(rawText)) {
      const foodAnswer = petFoodSuperstitionAnswer(data, photo);
      if (foodAnswer) {
        petChatStage = 4;
        namingRecommendedFor = 'pet';
        foodAnswer.foods.forEach((c) => { if (!petShownNames.includes(c.name)) petShownNames.push(c.name); });
        petLastRecommended = foodAnswer.foods.map((c) => c.name);
        return { askStep: 0, reply: foodAnswer.reply, chips: petPreviewChips(foodAnswer.foods), candidates: foodAnswer.foods, rememberCard: true };
      }
    }

    const petWantsRecommendation = petIsRecommendRequest(rawText);

    /* 0.3) 아직 질문 단계인데 손님이 질문하면 답부터 하도록 AI에 맡긴다(조건은 참고 자료에 함께 준다). 단계는 그대로 */
    if (previousStage <= 2 && !petSkip && petIsQuestionText(rawText)) {
      return { askStep: 0, reply: '', chips: [], candidates: [], rememberCard: false };
    }

    /* 1) 지금 물어본 단계의 답을 반드시 저장한다. 저장했거나 건너뛰면 그 단계는 두 번 묻지 않는다 */
    if (previousStage <= 1) {
      if (!petPersonality) {
        const p = parsePetPersonality(rawText);
        if (petSkip) petSkipped.personality = true;
        else if (p) petPersonality = p;
        else if (trimmed && !PET_SUBJECT_RE.test(trimmed) && !petWantsRecommendation) petPersonality = trimmed.slice(0, 20);
        else petSkipped.personality = true;
      }
      if (!petVibe) {
        const v = parsePetVibe(rawText);
        if (v) petVibe = v;
      }
    } else if (previousStage === 2) {
      /* 느낌 단계: 버튼 항목이나 비슷한 말만 저장한다. 알아듣지 못한 말은 저장하지 않고 다시 묻는다 */
      if (!petVibe) {
        const v = parsePetVibe(rawText);
        if (petSkip) petSkipped.vibe = true;
        else if (v) petVibe = v;
        else if (petWantsRecommendation) petSkipped.vibe = true;
        else petVibeUnheard = true;
      }
    } else if (previousStage === 3) {
      /* 사연 단계: 어떤 말이 들어와도 저장하고 추천으로 넘어간다 */
      if (petSkip) petSkipped.story = true;
      else if (trimmed) petStory = trimmed.slice(0, 60);
      else petSkipped.story = true;
    }
    if (petWantsRecommendation && previousStage < 4) {
      /* 먼저 추천을 바라면 남은 질문은 건너뛰고 바로 추천한다 */
      if (!petPersonality) petSkipped.personality = true;
      if (!petVibe) petSkipped.vibe = true;
      if (!petStory) petSkipped.story = true;
    }

    /* 1.5) 느낌 단계에서 알아듣지 못했으면 단계를 그대로 두고 다시 묻는다(엉뚱한 말을 저장·반복하지 않음) */
    if (previousStage === 2 && petVibeUnheard) {
      petChatStage = 2;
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
      const next = petNextQuestion();
      petChatStage = next > 0 ? next : 4;
      if (next > 0) {
        return {
          askStep: next,
          reply: buildPetQuestionReply(next, kind, photo),
          chips: petQuestionChips(next),
          candidates: [],
          rememberCard: false,
        };
      }
    }

    const recommend = (objection) => {
      const boostTags = objection ? objection.boostTags : [];
      const candidates = buildPetNameCandidates(data, kind, hintText, photo, namingOffset, boostTags);
      if (!candidates.length) return null;
      const reply = buildPetDirectReply({ kind, photo, candidates, offset: namingOffset, objection });
      namingRecommendedFor = 'pet';
      candidates.slice(0, 3).forEach((c) => { if (!petShownNames.includes(c.name)) petShownNames.push(c.name); });
      petLastRecommended = candidates.slice(0, 3).map((c) => c.name);
      return { askStep: 0, reply, chips: petPreviewChips(candidates), candidates, rememberCard: true };
    };

    /* 3) 추천 뒤 항의(이름이 안 맞다 / 방금 말했는데 또 반복한다)에는 한 문장으로 사과하고 다시 추천한다 */
    const petComplaint = namingRecommendedFor === 'pet' && PET_COMPLAINT_RE.test(rawText);
    const petObjection = previousStage === 4 && namingRecommendedFor === 'pet' && (petComplaint || PET_OBJECTION_RE.test(rawText));
    if (petObjection) {
      const petObjectionLook = petConditionLookTags(rawText);
      const petObjectionTags = petTagsFromText(rawText).filter((tag) => !PET_LOOK_TAGS.includes(tag) || petObjectionLook.includes(tag));
      if (petObjectionLook.length) petAppearanceTags = petObjectionLook;
      /* 거절한 이름은 직전에 추천한 3개 안에서만 찾는다(단어 속 글자를 이름으로 보지 않는다) */
      const petRejected = petLastRecommended.filter((n) => petTextMentionsName(rawText, n));
      petRejected.forEach((n) => { if (!petShownNames.includes(n)) petShownNames.push(n); });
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
    if (previousStage === 4 && namingRecommendedFor === 'pet' && !petWantsRecommendation && petIsSuitabilityQuestion(rawText)) {
      const answer = petSuitabilityAnswer(rawText, data, { kind, photo });
      if (answer) return answer;
    }

    /* 4) 첫 추천(모든 질문을 마쳤을 때), "다른 이름" 요청, 이름 길이 조건이 바뀌었을 때 새로 고른다.
       질문이면 여기서 추천하지 않고 AI가 질문에 먼저 답하게 둔다 */
    if (previousStage < 4 || petWantsRecommendation || lengthChanged) {
      const lengthObjection = lengthChanged
        ? { names: [], condition: '', kind: 'length', maxLen: petMaxNameLength, boostTags: [] }
        : null;
      const result = recommend(lengthObjection);
      if (result) return result;
    }

    /* 5) "미야로 정할까요?" 같은 말은 모델이 마지막 후보를 보며 대답한다 */
    return { askStep: 0, reply: '', chips: [], candidates: [], rememberCard: false };
  }

  /* ── 반려동물 이름 카드: 고른 이름·이유·사진을 한 장 이미지로 ── */
  function rememberPetCard(kind, photo, candidates) {
    const kindLabel = kind === 'cat' ? '고양이' : kind === 'dog' ? '강아지' : '반려동물';
    const now = new Date();
    const dateText = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
    const usedReasons = new Set();
    lastPetCard = {
      kindLabel,
      photoLabel: photo && photo.label ? photo.label : '',
      imageUrl: photo && photo.imageUrl ? photo.imageUrl : '',
      dateText,
      cards: candidates.slice(0, 3).map((c, i) => ({
        name: c.name,
        mood: c.mood,
        reason: petReasonFor(c, photo, i, usedReasons),
      })),
    };
  }

  function closeNameCardSheet() {
    if (nameCardSheet) nameCardSheet.hidden = true;
  }

  function openNameCardSheet() {
    if (!nameCardSheet || !lastPetCard || !lastPetCard.cards.length) return;
    currentCardIndex = 0;
    nameCardSheet.hidden = false;
    renderNameCardPicks();
    renderNameCard().catch(() => {});
  }

  function renderNameCardPicks() {
    if (!nameCardPicks) return;
    nameCardPicks.replaceChildren();
    lastPetCard.cards.forEach((card, index) => {
      const btn = makeEl('button', 'name-card-pick', card.name);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(index === currentCardIndex));
      btn.addEventListener('click', () => {
        currentCardIndex = index;
        Array.from(nameCardPicks.querySelectorAll('.name-card-pick')).forEach((b, i) => {
          b.setAttribute('aria-pressed', String(i === currentCardIndex));
        });
        renderNameCard().catch(() => {});
      });
      nameCardPicks.appendChild(btn);
    });
  }

  function canvasRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawWrappedText(ctx, text, cx, y, maxWidth, lineHeight, maxLines, fontSize) {
    const chars = Array.from(String(text || ''));
    let line = '';
    let lineIndex = 0;
    const lines = [];
    chars.forEach((ch) => {
      if (ch === '\n') { lines.push(line); line = ''; return; }
      const next = line + ch;
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else {
        line = next;
      }
    });
    if (line) lines.push(line);
    lines.slice(0, maxLines).forEach((ln) => {
      ctx.fillText(ln, cx, y + lineIndex * lineHeight);
      lineIndex += 1;
    });
  }

  async function renderNameCard() {
    if (!nameCardCanvas || !lastPetCard || !lastPetCard.cards.length) return;
    const card = lastPetCard.cards[currentCardIndex] || lastPetCard.cards[0];
    const ctx = nameCardCanvas.getContext('2d');
    if (!ctx) return;
    const W = nameCardCanvas.width;
    const H = nameCardCanvas.height;
    ctx.clearRect(0, 0, W, H);
    /* 종이 바탕과 테두리 */
    ctx.fillStyle = '#f7f3ea';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d8cbb3';
    ctx.lineWidth = 4;
    canvasRoundRect(ctx, 34, 34, W - 68, H - 68, 30);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(185, 138, 74, 0.5)';
    ctx.lineWidth = 2;
    canvasRoundRect(ctx, 52, 52, W - 104, H - 104, 22);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#7a6a52';
    ctx.font = '600 30px "Malgun Gothic", "Noto Sans KR", sans-serif';
    ctx.fillText('AI 신당 · 작명 선생', W / 2, 120);

    /* 사진 영역(있으면 사진, 없으면 종이 표식) */
    const px = 120, py = 170, pw = W - 240, ph = 560;
    ctx.save();
    canvasRoundRect(ctx, px, py, pw, ph, 26);
    ctx.clip();
    let drewImage = false;
    if (lastPetCard.imageUrl) {
      try {
        const img = new Image();
        const loaded = await new Promise((resolve) => {
          img.onload = () => resolve(true);
          img.onerror = () => resolve(false);
          img.src = lastPetCard.imageUrl;
        });
        if (loaded) {
          const scale = Math.max(pw / img.width, ph / img.height);
          const dw = img.width * scale;
          const dh = img.height * scale;
          ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
          drewImage = true;
        }
      } catch (error) {
        /* 사진을 못 그리면 아래 기본 영역으로 */
      }
    }
    if (!drewImage) {
      const grad = ctx.createLinearGradient(px, py, px + pw, py + ph);
      grad.addColorStop(0, '#efe6d5');
      grad.addColorStop(1, '#e6d9c2');
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, pw, ph);
      ctx.fillStyle = '#c9b99c';
      ctx.beginPath();
      ctx.arc(W / 2, py + ph / 2, 96, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fbf8f1';
      ctx.font = '700 110px "Batang", "Noto Serif KR", serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('名', W / 2, py + ph / 2 + 8);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();

    /* 이름: 2~4음절이 카드 폭에 맞게 크기 조절 */
    let nameSize = 156;
    ctx.fillStyle = '#1c1a17';
    do {
      ctx.font = `700 ${nameSize}px "Batang", "Noto Serif KR", serif`;
      if (ctx.measureText(card.name).width <= 820) break;
      nameSize -= 10;
    } while (nameSize > 80);
    ctx.fillText(card.name, W / 2, 900);

    ctx.fillStyle = '#5d5142';
    ctx.font = '500 42px "Malgun Gothic", "Noto Sans KR", sans-serif';
    drawWrappedText(ctx, card.mood || '', W / 2, 975, 820, 54, 2, 42);

    ctx.fillStyle = '#8a5a1a';
    ctx.font = '600 34px "Malgun Gothic", "Noto Sans KR", sans-serif';
    ctx.fillText('작명 선생이 고른 이유', W / 2, 1085);
    ctx.fillStyle = '#3a332b';
    ctx.font = '400 34px "Malgun Gothic", "Noto Sans KR", sans-serif';
    drawWrappedText(ctx, card.reason || '', W / 2, 1142, 800, 48, 3, 34);

    ctx.fillStyle = '#8b7d68';
    ctx.font = '400 26px "Malgun Gothic", "Noto Sans KR", sans-serif';
    ctx.fillText(`${lastPetCard.kindLabel} · ${lastPetCard.dateText} · 오락·참고용`, W / 2, H - 82);
  }

  async function saveNameCard() {
    if (!nameCardCanvas || !lastPetCard || !lastPetCard.cards.length) return;
    const card = lastPetCard.cards[currentCardIndex] || lastPetCard.cards[0];
    const filename = `ai-shrine-${card.name}-이름카드.png`;
    const blob = await new Promise((resolve) => nameCardCanvas.toBlob(resolve, 'image/png'));
    if (!blob) return;
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `${card.name} 이름 카드`, text: `${card.name} - ${card.mood}` });
        return;
      }
    } catch (error) {
      /* 공유를 취소했거나 지원하지 않으면 저장으로 넘어간다 */
      if (error && error.name === 'AbortError') return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function buildPureNameCandidates(data, ctx, offset = 0) {
    const weight = (item) => {
      const g = item.gender || item.g || 'u';
      let score = 0;
      if (ctx.gender && g !== 'u' && g !== ctx.gender) return -1;
      if (g === ctx.gender) score += 2;
      if (g === 'u') score += 1;
      if (ctx.ageBand === 'older') score += item.era === 'classic' || item.era === 'any' ? 1 : -1;
      if (ctx.ageBand === 'young') score += item.era === 'modern' ? 2 : 1;
      if (ctx.hints.length && /(아름|맑|빛|밝|사랑|지혜|큰|가운데|세상|넓)/.test(item.mood || '')) score += 1;
      return score;
    };
    const ranked = (data.pure || []).map((item, order) => ({ item, order, score: weight(item) }))
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score || a.order - b.order);
    if (!ranked.length) return [];
    const start = ((offset % ranked.length) + ranked.length) % ranked.length;
    const picked = Array.from({ length: Math.min(4, ranked.length) }, (_, i) => ranked[(start + i) % ranked.length]);
    return picked.map((x) => `${x.item.name}(${x.item.mood || '순우리말'})`);
  }

  function buildPlainNameCandidates(data, ctx, offset = 0) {
    const weight = (item) => {
      const g = item.gender || item.g || 'u';
      let score = 0;
      if (ctx.gender && g !== 'u' && g !== ctx.gender) return -1;
      if (g === ctx.gender) score += 2;
      if (g === 'u') score += 1;
      if (ctx.ageBand === 'older') score += item.era === 'classic' || item.era === 'any' ? 1 : -1;
      if (ctx.ageBand === 'young') score += item.era === 'modern' ? 2 : 1;
      if (ctx.hints.length) score += 1;
      return score;
    };
    const ranked = (data.plain || []).map((item, order) => ({ item, order, score: weight(item) }))
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score || a.order - b.order);
    if (!ranked.length) return [];
    const start = ((offset % ranked.length) + ranked.length) % ranked.length;
    const picked = Array.from({ length: Math.min(4, ranked.length) }, (_, i) => ranked[(start + i) % ranked.length]);
    return picked.map((x) => `${x.item.name}(${x.item.mood || '한자 없는 이름'})`);
  }

  function buildPlainNameMentionReply(item) {
    if (!item) return '';
    const kindLabel = { 기독교: '기독교·성경', 외래: '외래', 지음: '새로 지은 한글' }[item.kind] || '한자 없는';
    return `말씀하신 ${item.name}${hasBatchim(item.name) ? '은' : '는'} 한자 없이 쓰는 ${kindLabel} 이름이에요. 뜻·느낌은 '${item.mood}' 쪽으로 봐요. 획수나 수리 풀이 없이 부르기와 뜻으로만 봐요. 마음에 드시나요?`;
  }

  /* pet 모드 통화 전용 참고 자료. 사람 작명·사주·한자·성씨 코드를 타지 않는다 */
  function petReferenceNote(text, data, { kind = '', photo = null, hintText = '' } = {}) {
    const petKind = kind;
    const petPhoto = photo;
    const result = petTurnResult(text, data, { kind: petKind, photo: petPhoto, hintText });
    let petCandidates = result.candidates || [];
    if (result.askStep) {
      namingDirectReply = result.reply;
      showQuickReplies(result.chips);
    } else if (result.reply) {
      hideQuickReplies();
      namingDirectReply = result.reply;
      if (petCandidates.length) {
        if (result.rememberCard) rememberPetCard(petKind, petPhoto, petCandidates);
        showQuickReplies(petPreviewChips(petCandidates));
      }
    } else if (lastPetCard && lastPetCard.cards) {
      petCandidates = lastPetCard.cards
        .map((c) => (data.pet || []).find((x) => x.name === c.name))
        .filter(Boolean);
    }
    const kindLabel = petKind === 'cat' ? '고양이' : petKind === 'dog' ? '강아지' : '반려동물';
    const petInfo = [`- 반려동물(${kindLabel}) 이름 상담이다. 사람 이름과 달리 성씨·한자·사주·81수리를 묻거나 풀이하지 않는다.`];
    if (petPhoto && petPhoto.label) petInfo.push(`- 사진에서 읽은 겉모습: ${petPhoto.label} (기기 안에서만 봄, 저장 안 함).`);
    if (petAppearanceTags.length) petInfo.push(`- 손님이 말한 겉모습: ${petAppearanceLabel()}`);
    if (petPersonality) petInfo.push(`- 손님이 말한 성격: ${petPersonality}`);
    if (petVibe) petInfo.push(`- 손님이 원하는 분위기: ${petVibe}`);
    if (petStory) petInfo.push(`- 손님이 말한 사연: ${petStory}`);
    if (petMaxNameLength) petInfo.push(`- 이름 길이 조건: ${petMaxNameLength}음절 이하(손님이 "세 글자 말고"처럼 말함 — 대화 내내 지킨다).`);
    const petQuestionTurn = petIsQuestionText(text) && !result.reply;
    if (petQuestionTurn) petInfo.push('- 이번 말은 질문이다: 새 이름을 먼저 추천하지 말고 질문에 먼저 답한다.');
    if (petCandidates.length) petInfo.push(`- 반려동물 후보: ${petCandidates.map((c) => `${c.name}(${c.mood})`).join(', ')}`);
    petInfo.push(`- 추천 요청 여부: ${petQuestionTurn ? '아니오(질문에 먼저 답한다)' : (namingRecommendedFor === 'pet' ? '예' : '아니오')}`);
    const bottom = [
      '반려동물 이름 상담이다. 성씨·한자·사주·81수리를 묻거나 풀이하지 말고 위 반려동물 후보 중에서만 고른다.',
      '반려동물 이름은 부르기 좋고 느낌이 잘 맞는 쪽으로 2~3개 고르고, 후보에 없는 이름을 지어내지 마라.',
      '손님이 질문하면 새 이름을 먼저 추천하지 말고 질문에 먼저 답한다. 이름 추천은 손님이 요청하거나 대화 조건으로 필요할 때만 덧붙인다.',
      '추천할 때는 이름 3개와 이유를 한 줄씩만 짧게 말하고, 손님 사연 문장을 그대로 인용하지 마라.',
      '추천 이유는 이름 뜻, 털색·무늬, 성격 중 실제로 맞는 것만 말한다. 맞지 않는 이유를 지어내지 마라.',
      '손님이 "어울리나요?"처럼 물으면 먼저 네/아니요로 답하고, 추천한 이름 중 딱 맞는 것이 없으면 솔직히 말한 뒤 후보 중에서 어울리는 이름을 고른다.',
      '손님이 추천에 항의하면 한 문장으로 사과하고, 다른 이름으로 다시 골라 짧게 말한다.',
      '음식 이름으로 지으면 오래 산다는 속설을 물으면 "그런 속설은 있지만 과학적 근거는 없어요"라고 답한다.',
      '"세 글자 말고" 같은 이름 길이 조건이 있으면 반드시 지킨다.',
      '손님이 말한 성격이 "겁이 많다"면 편안하고 부드러운 이름을 고르고 그 이유를 말한다.',
      '반려동물 이름 상담 밖의 질문은 짧게 답하되, 반려동물 이름 상담 범위를 벗어나지 마라.',
      '받아쓴 말이 이상해도 그대로 되읊지 말고, 손님이 한 말 중 확실한 것만 짧게 확인하라.',
    ];
    const candidateSection = `\n[이름 후보 — 반려동물]\n${petInfo.join('\n')}`;
    const lines = ['- 반려동물 이름 상담이다. 성씨·한자·사주·81수리를 묻지 않는다.'];
    return `\n\n[참고 자료 · 작명]\n${lines.join('\n')}${candidateSection}\n[작명 지시]\n${bottom.join('\n')}\n위 자료는 naming/ 데이터에서 코드가 바로 뽑은 사실이다. 자료에 있는 이름만 써서 작명 선생 말투로 풀어라.`;
  }

  async function namingReferenceNote(question) {
    namingDirectReply = '';
    const text = String(question || '');
    const recentUserText = history.filter((m) => m.role === 'user').map((m) => m.content).slice(-6).join(' ');
    const hintText = `${recentUserText} ${text}`;
    const petLocked = isPetCall();
    const wantsPet = wantsPetSubject(text, recentUserText);
    const hasHanja = /[\u4e00-\u9fff]/.test(text);
    const hasSurnameContext = activeCharacterId === 'jakmyeong' && Boolean(namingSurname);
    const petContext = activeCharacterId === 'jakmyeong' && (petLocked || namingSubject === 'pet');
    if (!petLocked && !NAMING_QUESTION_RE.test(text) && !hasHanja && !hasSurnameContext && !petContext) return '';
    const data = await loadNamingData();
    if (wantsPet) {
      /* pet 모드 통화는 사람 작명·사주·한자·성씨 코드를 타지 않고 여기서 바로 반려동물 규칙으로 끝낸다 */
      const petKind = detectPetKind(text) || detectPetKind(recentUserText) || (prepPetPhoto && prepPetPhoto.kind) || prepPetKind || '';
      const petPhoto = prepPetPhoto;
      const filterKey = ['pet', petKind, petPhoto ? petPhoto.tags.join(',') : '', petAppearanceTags.join(','), petChatStage, petPersonality, petVibe, petStory, petMaxNameLength].join('|');
      if (filterKey !== namingFilterKey) {
        namingFilterKey = filterKey;
        namingOffset = 0;
      }
      return petReferenceNote(text, data, { kind: petKind, photo: petPhoto, hintText });
    }
    const hanjaMap = data.hanja || {};
    if (!Object.keys(hanjaMap).length) {
      return '\n\n[참고 자료 · 작명]\n작명 자료를 불러오지 못했다. 한자·획수·수리·오행을 지어내지 말고, 잠시 뒤 다시 물어보시라고 안내하라.';
    }
    const lines = [];
    const chars = Array.from(new Set(text.match(/[\u4e00-\u9fff]/g) || []));
    chars.forEach((ch) => {
      const entry = hanjaMap[ch];
      if (!entry) {
        lines.push(`- 한자 '${ch}': naming/ 자료에 없는 글자다. 인명용 한자로 제안하지 말라.`);
        return;
      }
      const reads = Array.isArray(entry.r) ? entry.r.join('/') : '';
      const means = Array.isArray(entry.m) && entry.m.length ? entry.m.join(', ') : '(뜻 없음)';
      lines.push(`- 한자 '${ch}': 독음 ${reads} · 뜻 ${means} · 원획 ${entry.w}획 · 자원오행 ${entry.j || '미정'} · 부수 ${entry.radc || ''}(${entry.rad || ''})`);
    });

    const readings = new Set();
    for (const m of text.matchAll(/['"‘“]([가-힣])['"’”]/g)) readings.add(m[1]);
    for (const m of text.matchAll(/(?:^|[\s'"(])([가-힣])\s*자(?:가|로|는|를|\s|$)/g)) readings.add(m[1]);
    readings.forEach((reading) => {
      const hits = Object.entries(hanjaMap).filter(([, e]) => Array.isArray(e.r) && e.r.includes(reading));
      const good = hits.filter(([, e]) => Array.isArray(e.m) && e.m.length && e.j);
      const pool = (good.length ? good : hits).slice(0, 14);
      if (!pool.length) {
        lines.push(`- 독음 '${reading}'에 해당하는 인명용 한자가 자료에 없다.`);
        return;
      }
      const items = pool.map(([ch, e]) => `${ch}(${(e.m && e.m[0]) || '뜻 없음'}, ${e.w}획, ${e.j || '자원오행 미정'})`).join(', ');
      lines.push(`- 독음 '${reading}' 한자 ${hits.length}자 중 예시: ${items}`);
    });

    const info = computeSajuInfo();
    const needed = neededElementsFromSaju(info);
    if (info) {
      const entryCounts = Object.entries(info.counts).sort((a, b) => a[1] - b[1]);
      const missing = entryCounts.filter(([, c]) => c === 0).map(([e]) => e);
      const weakest = entryCounts[0];
      lines.push(`- 손님 사주 오행 개수: ${Object.entries(info.counts).map(([e, c]) => `${e} ${c}`).join(' · ')}${missing.length ? ` (없는 오행: ${missing.join('·')})` : ''}${weakest && weakest[1] > 0 ? ` (가장 적은 오행: ${weakest[0]})` : ''}`);
    }

    const profile = readStoredProfile();
    const isBabyRequest = /(아기|딸|아들|여아|남아|신생아|출생)/.test(hintText);
    /* 통화 전에 적어 둔 현재 이름은 개명(본인) 상담일 때만 성씨·현재 이름으로 쓴다. 아기 이름에는 쓰지 않는다 */
    if (!isBabyRequest && namingCurrentFullName && (!namingSurname || namingSurname === parsePrepName(namingCurrentFullName).surname)) {
      const parsedPrep = parsePrepName(namingCurrentFullName);
      if (parsedPrep.surname) {
        namingSurname = parsedPrep.surname;
        if (namingCurrentHanja) {
          const firstHanja = Array.from(namingCurrentHanja)[0] || '';
          if ((SURNAME_HANJA[namingSurname] || []).includes(firstHanja)) namingClanHanja = firstHanja;
        }
      }
    }
    const hints = MEANING_HINTS.filter(([when]) => when.test(hintText));
    const avoid = Array.from(new Set(Array.from(hintText.matchAll(/['"‘“]([가-힣])['"’”]|([가-힣])\s*(?:자는|글자는|자를|자\s*(?:빼고|피하|싫))/g)).map((m) => m[1] || m[2])));
    /* 개명 상담이면 통화 전에 적어 둔 현재 이름과 같은 글자는 피한다 */
    if (!isBabyRequest && namingCurrentName) {
      Array.from(namingCurrentName).forEach((syllable) => { if (syllable && !avoid.includes(syllable)) avoid.push(syllable); });
    }
    const ctx = {
      hints,
      avoid,
      gender: namingGenderContext(hintText, profile),
      ageBand: namingAgeBand(hintText, profile),
    };
    const wantsPureNow = PURE_NAME_RE.test(text);
    const wantsPlainNow = PLAIN_NAME_RE.test(text);
    const wantsPure = wantsPureNow || (!wantsPlainNow && PURE_NAME_RE.test(hintText));
    const wantsPlain = !wantsPure && (wantsPlainNow || PLAIN_NAME_RE.test(hintText));
    const mentionedPlain = wantsPlain ? (data.plain || []).find((x) => text.includes(x.name)) : null;
    const userTexts = history.filter((m) => m.role === 'user').map((m) => m.content);
    const prevUserText = userTexts.slice(0, -1).slice(-3).join(' ');
    const lastAssistantText = [...history].reverse().find((m) => m.role === 'assistant')?.content || '';
    const pendingRecommendation = Boolean(namingSurname) && RECOMMEND_STRICT_RE.test(prevUserText) && namingRecommendedFor !== namingSurname;
    /* "어떤 느낌의 이름을 원하시나요?"라고 물은 뒤 뜻·느낌·동의로 답하면 그것도 추천 요청으로 본다 */
    const assistantAskedNaming = /(어떤\s*느낌|느낌의\s*(?:이름|뜻)|원하는\s*(?:이름|뜻|느낌)|(?:이름|성명).{0,20}(?:지어|찾|추천|어떠|어떨|보여|괜찮|좋을|정해)|지어\s*보겠|찾아\s*보겠)/.test(lastAssistantText);
    const agreesToNaming = /(네|예|응|좋아|그래|해\s*주|해\s*줘|부탁|그렇게|알아서|아무거나|해\s*보|추천|보여|지어)/.test(text);
    const feelingAnswer = Boolean(namingSurname) && namingRecommendedFor !== namingSurname
      && (hints.length > 0 || (assistantAskedNaming && (agreesToNaming || text.length <= 25)));
    const wantsPlainRecommendation = wantsPlain && /(추천|지어|골라|뽑아|작명|해\s*주|해\s*줘|보여\s*주|후보|다른|또|더)/.test(text);
    const wantsRecommendation = RECOMMEND_TEXT_RE.test(text)
      || (wantsPure && /(이름|추천|지어|해\s*주|해\s*줘)/.test(text))
      || wantsPlainRecommendation
      || feelingAnswer
      || pendingRecommendation
      || (Boolean(namingSurname) && namingRecommendedFor === namingSurname && NEXT_NAME_RE.test(text));
    const subjectKey = namingSurname;
    const filterKey = [subjectKey, namingClanHanja, needed.join(','), ctx.gender, ctx.ageBand, avoid.join(','), hints.map(([when]) => when.source).join(','), wantsPure, wantsPlain].join('|');
    if (filterKey !== namingFilterKey) {
      namingFilterKey = filterKey;
      namingOffset = 0;
    }
    if (wantsRecommendation && namingRecommendedFor === subjectKey && NEXT_NAME_RE.test(text)) {
      namingOffset += 3;
    }

    let candidateSection = '';
    const bottom = [];
    if (!namingSurname) {
      lines.push('- 성씨가 아직 확인되지 않았다. 성씨를 먼저 한 번 묻고, 성씨를 확인하기 전에는 어떤 이름 후보도 추천하지 마라.');
      bottom.push('성씨가 확인되지 않았으면 이름 후보를 만들거나 제안하지 말고, 성씨가 어떻게 되는지 한 번만 묻는다.');
      bottom.push('손님이 한 말을 받아쓴 문장(예: "임시역 풍천 임시")을 그대로 되읊지 말고, 성씨처럼 들려도 네가 성씨를 추측해 확정하지 마라.');
      candidateSection = `\n[이름 후보 — 코드 선정]\n- 없음(성씨 미확인). 성씨를 확인하기 전에는 이름·한자를 지어내지 마라.`;
    } else {
      const { primary, alternates, candidates } = buildNameCandidates(data, namingSurname, needed, ctx, namingOffset, namingClanHanja);
      if (wantsRecommendation) {
        namingDirectReply = buildNamingDirectReply({
          surname: namingSurname, candidates, info, hints, hintText, ctx, wantsPure, wantsPlain, data, offset: namingOffset,
          currentName: isBabyRequest ? '' : namingCurrentFullName, currentHanja: isBabyRequest ? '' : namingCurrentHanja,
        });
        if (namingDirectReply) namingRecommendedFor = subjectKey;
      } else if (mentionedPlain && !wantsPure) {
        namingDirectReply = buildPlainNameMentionReply(mentionedPlain);
      }
      const candidateInfo = [];
      if (!isBabyRequest && namingCurrentFullName) candidateInfo.push(`- 손님이 통화 전에 적어 둔 현재 이름: ${namingCurrentFullName}${namingCurrentHanja ? `(${namingCurrentHanja})` : ''}. 개명 상담이면 현재 이름의 한자·뜻을 짚고 같은 글자는 피해 추천한다.`);
      if (namingClan) candidateInfo.push(`- 손님이 말한 본관: ${namingClan} ${namingSurname}씨 → 성씨 한자는 ${primary ? primary.hanja : namingClanHanja} 기준. 다른 본관이면 성씨 한자와 사격·수리가 달라진다.`);
      candidateInfo.push(`- 성씨: ${namingSurname}(${primary ? primary.hanja : '한자 미상'}, ${primary ? primary.strokes : '?'}획, 자원오행 ${primary ? primary.element : '미정'}).`);
      if (alternates.length) {
        candidateInfo.push(`- 같은 성씨의 다른 한자: ${alternates.map((a) => `${a.hanja}(${a.strokes}획)`).join(', ')}. 이 한자면 사격·수리가 달라진다.`);
      }
      if (needed.length) candidateInfo.push(`- 부족하거나 적은 오행: ${needed.join('·')} — 이 오행을 채우는 한자를 우선 골랐다.`);
      else candidateInfo.push('- 사주 오행 정보가 없거나 고루 있어, 뜻·느낌·수리 중심으로 골랐다.');
      if (hints.length) candidateInfo.push(`- 손님이 원한 뜻·느낌: ${hints.map(([when]) => (hintText.match(when) || [''])[0]).filter(Boolean).join(', ')}.`);
      if (avoid.length) candidateInfo.push(`- 피할 글자: ${avoid.join(', ')}.`);
      if (wantsPure) {
        const pureNames = buildPureNameCandidates(data, ctx, namingOffset);
        if (pureNames.length) candidateInfo.push(`- 순우리말 후보(한자·획수·81수리 없음): ${pureNames.join(', ')}`);
      }
      if (wantsPlain) {
        if (mentionedPlain) candidateInfo.push(`- 손님이 말한 '${mentionedPlain.name}'은(는) 한자 없이 쓰는 이름(${mentionedPlain.kind || '한자 없음'})으로 자료에 있다. 뜻·느낌: ${mentionedPlain.mood || '-'}. 한자·획수·수리 풀이는 하지 않는다.`);
        const plainNames = buildPlainNameCandidates(data, ctx, namingOffset);
        if (plainNames.length) candidateInfo.push(`- 한자 없는 이름 후보(획수·81수리 없음): ${plainNames.join(', ')}`);
      }
      const linesCandidates = candidateLines(candidates);
      candidateInfo.push(`- 추천 요청 여부: ${wantsRecommendation ? '예' : '아니오'}`);
      if (linesCandidates.length) {
        candidateInfo.push(...linesCandidates);
      } else {
        candidateInfo.push('- 조건에 맞는 후보가 없다. 억지로 지어내지 말고 조건을 조금 넓혀 달라고 안내하라.');
      }
      candidateSection = `\n[이름 후보 — 코드 선정]\n${candidateInfo.join('\n')}`;
      bottom.push('이름을 추천할 때는 위 후보에 있는 이름과 한자만 쓴다. 후보에 없는 이름·한자·뜻·획수·오행·수리 숫자를 절대 지어내지 마라.');
      bottom.push('추천 요청 여부가 "예"일 때만 후보 2~3개를 고른다. "아니오"이면 후보를 나열하지 말고, 성씨 확인 인사 뒤 원하는 뜻·느낌을 한 가지만 묻는다.');
      bottom.push('후보를 말할 때는 "한글이름(한자)"처럼 한글과 한자를 같이 쓰고, 각 한자의 뜻은 후보 자료에 적힌 음과 뜻을 그대로 풀어 말한다. 사격은 숫자와 길흉만 짧게 말한다.');
      bottom.push('81수리는 참고용임을 한 번 짚고, 후보에 없는 유파 해석이나 격명 풀이를 덧붙이지 마라.');
      if (primary && alternates.length) bottom.push(`성씨 한자는 ${primary.hanja} 기준으로 계산했다. 손님 성씨 한자가 다르면 수리가 달라진다고만 짧게 덧붙여라.`);
      if (namingClan) bottom.push(`손님이 말한 본관(${namingClan})에 맞는 성씨 한자는 ${primary ? primary.hanja : namingClanHanja}다. 이 한자로 말하고, 다른 본관이면 달라진다고만 짧게 덧붙여라.`);
      if (wantsPure) bottom.push('순우리말을 원하면 순우리말 후보 중에서 고르고 한자·수리 풀이는 하지 마라.');
      if (wantsPlain) bottom.push('한자 없는 이름(외래·기독교·새로 지은 이름)을 원하면 한자 없는 이름 후보 중에서 고르고 한자·획수·수리 풀이는 하지 마라.');
    }
    if (!lines.length && namingSurname) {
      lines.push('- 손님이 말한 한자·뜻·성씨 조건을 위 후보와 함께 풀어 준다.');
    }
    if (!bottom.length) bottom.push('후보에 없는 이름·한자·획수·수리·유파 해석은 지어내지 마라.');
    bottom.push('개명·법적 절차 안내나 전문가 상담 권유는 길게 늘이지 말고, 손님이 힘든 사정을 말하면 짧게 공감한 뒤 성씨나 원하는 느낌을 묻는 쪽으로 이어라.');
    bottom.push('받아쓴 말이 이상해도 그대로 되읊지 말고, 손님이 한 말 중 확실한 것만 짧게 확인하라.');
    return `\n\n[참고 자료 · 작명]\n${lines.join('\n')}${candidateSection}\n[작명 지시]\n${bottom.join('\n')}\n위 자료는 naming/ 데이터에서 코드가 바로 뽑은 사실이다. 자료에 있는 한자·뜻·획수·오행만 써서 작명 선생 말투로 풀어라. 81수리는 참고용이고 단정하지 마라.`;
  }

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

  /* 사주·질문에 맞는 고전 구절을 두 개 이내로 골라 붙인다 */
  function classicsReferenceNote(question) {
    const info = computeSajuInfo();
    const classics = Array.isArray(window.SAJU_CLASSICS) ? window.SAJU_CLASSICS : [];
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

  /* 오행 색: 전통 오방색 계열. 색 배속은 학파와 거의 상관없이 같다 */
  const COLOR_BY_ELEMENT = Object.freeze({
    목: { name: '청록색', examples: '청색·연두·초록', palette: ['#2f7d5b', '#8ac9a8', '#dcebd5'], tags: ['가디건', '셔츠', '니트'] },
    화: { name: '붉은색', examples: '빨강·분홍·자주', palette: ['#c94a3f', '#e88b7d', '#f6d6cf'], tags: ['니트', '후드', '스카프'] },
    토: { name: '누런색', examples: '노랑·베이지·갈색', palette: ['#b98a3e', '#d9b877', '#f0e2c4'], tags: ['트렌치', '면바지', '가방'] },
    금: { name: '흰색', examples: '흰색·은색·금색', palette: ['#f2efe6', '#d7d3c6', '#b8b2a2'], tags: ['셔츠', '코트', '가방'] },
    수: { name: '검푸른색', examples: '검정·남색·파랑', palette: ['#2b3a5c', '#5b6f96', '#cfd7e6'], tags: ['재킷', '니트', '가방'] },
  });
  const ELEMENT_ORDER = '수목화토금';
  /* 상생: 목→화→토→금→수→목 · 상극: 목→토→수→화→금→목 */
  const ELEMENT_NEXT = Object.freeze({ 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' });
  const ELEMENT_OVERCOMES = Object.freeze({ 목: '토', 토: '수', 수: '화', 화: '금', 금: '목' });
  const ELEMENT_PREV = Object.freeze({ 목: '수', 화: '목', 토: '화', 금: '토', 수: '금' });
  const ELEMENT_OVERCOMER = Object.freeze({ 목: '금', 화: '수', 토: '목', 금: '화', 수: '토' });

  /* 명당 자리(가벼운 풍수 통설): 오행 방위 목=동·화=남·토=중앙·금=서·수=북.
     같은 오행이라도 날짜에 따라 두 자리를 번갈아 쓰고, 아래 팁도 3개를 돌려 매일 달라지게 한다 */
  const PLACE_BY_ELEMENT = Object.freeze({
    목: [
      { dir: '동쪽', spot: '해 뜨는 창가' },
      { dir: '동남쪽', spot: '집 왼쪽 창가' },
    ],
    화: [
      { dir: '남쪽', spot: '햇살 드는 쪽' },
      { dir: '남동쪽', spot: '환한 거실 쪽' },
    ],
    토: [
      { dir: '집 가운데', spot: '방 한복판' },
      { dir: '남서쪽', spot: '마루나 거실 가운데' },
    ],
    금: [
      { dir: '서쪽', spot: '해 지는 창가' },
      { dir: '서북쪽', spot: '조용한 방 구석' },
    ],
    수: [
      { dir: '북쪽', spot: '조용한 안쪽' },
      { dir: '북동쪽', spot: '문에서 먼 쪽' },
    ],
  });
  const PLACE_TIPS = [
    '책상은 문이 보이는 자리로.',
    '앉을 때 등은 벽 쪽이 마음 놓여요.',
    '출입문 바로 앞은 비워 두면 좋아요.',
  ];

  /* 오늘의 시간(시진)·한마디: 오행별 시진 두 개(같은 오행 지지)를 날짜에 따라 번갈아 쓴다 */
  const TIME_BY_ELEMENT = Object.freeze({
    목: [
      { key: '묘시', label: '아침 5~7시' },
      { key: '인시', label: '이른 아침 3~5시' },
    ],
    화: [
      { key: '사시', label: '오전 9~11시' },
      { key: '오시', label: '낮 11~1시' },
    ],
    토: [
      { key: '진시', label: '오전 7~9시' },
      { key: '미시', label: '오후 1~3시' },
    ],
    금: [
      { key: '신시', label: '오후 3~5시' },
      { key: '유시', label: '저녁 5~7시' },
    ],
    수: [
      { key: '해시', label: '밤 9~11시' },
      { key: '자시', label: '밤 11~1시' },
    ],
  });

  function pickTimeSlot(element, day) {
    const list = TIME_BY_ELEMENT[element];
    if (!Array.isArray(list) || !list.length) return null;
    return list[Math.abs(day) % list.length] || null;
  }

  function pickPlace(element, day) {
    const list = PLACE_BY_ELEMENT[element];
    if (!Array.isArray(list) || !list.length) return null;
    return list[Math.abs(day) % list.length] || null;
  }
  const WORD_BY_ELEMENT = Object.freeze({
    목: [
      '새로운 걸 하나 시작하기 좋은 날이에요. 미뤄 둔 연락 하나만 해 보세요.',
      '뻗어 나가는 기운이 있는 날이에요. 작은 계획 하나를 적어 두면 좋아요.',
    ],
    화: [
      '표현이 잘 통하는 날이에요. 고맙다는 말 한마디를 먼저 꺼내 보세요.',
      '열정이 살아나는 날이에요. 웃는 얼굴로 먼저 인사해 보세요.',
    ],
    토: [
      '중심을 잡기 좋은 날이에요. 책상 한쪽만 정리해도 마음이 놓여요.',
      '묵묵히 쌓는 기운이 도는 날이에요. 하나만 끝까지 마무리해 보세요.',
    ],
    금: [
      '정리하고 결단하기 좋은 날이에요. 미룬 결정 하나만 딱 정해 보세요.',
      '단단하게 다듬는 기운이 있는 날이에요. 안 쓰는 물건 하나를 정리해 보세요.',
    ],
    수: [
      '흐름을 타기 좋은 날이에요. 조급해하지 말고 하나만 천천히 해 보세요.',
      '지혜가 스며드는 날이에요. 잠깐 멈춰 숨을 고르면 길이 보여요.',
    ],
  });
  /* 날짜 번호로 한마디를 고른다(오행마다 두 문장을 번갈아 쓴다) */
  function pickWord(element, day) {
    const list = WORD_BY_ELEMENT[element];
    if (!Array.isArray(list) || !list.length) return typeof list === 'string' ? list : '';
    return list[Math.abs(day) % list.length] || '';
  }
  /* 오늘의 숫자: 입기 좋은 오행의 수 하나 + 오늘 일진 오행의 수 하나를 날짜에 맞춰 고른다.
     두 오행이 같으면 같은 수끼리 순서만 바뀌어 고정처럼 보이므로, 그날은 다음 오행의 수를 보탠다 */
  function pickNumbers(goodElement, todayElement, day) {
    const good = NUMBER_BY_ELEMENT[goodElement] || [];
    if (!good.length) return [];
    const baseToday = todayElement || goodElement;
    const secondElement = baseToday !== goodElement ? baseToday : ELEMENT_NEXT[baseToday] || goodElement;
    const secondList = NUMBER_BY_ELEMENT[secondElement] || good;
    const first = good[Math.abs(day) % good.length];
    const second = secondList[Math.abs(day + 1) % secondList.length];
    return first === second ? [first] : [first, second];
  }
  /* 오행 수(하도): 수 1·6, 화 2·7, 목 3·8, 금 4·9, 토 5·10 */
  const NUMBER_BY_ELEMENT = Object.freeze({
    목: [3, 8],
    화: [2, 7],
    토: [5, 10],
    금: [4, 9],
    수: [1, 6],
  });

  function todayTimeInfo(todayElement, better) {
    const day = todayDayIndex();
    if (better) {
      /* 오늘 일진 관계까지 반영된 입기 좋은 오행(goodElement)을 기준으로 시간·숫자·한마디를 고른다 */
      const element = better.goodElement || better.needed;
      const good = pickTimeSlot(element, day);
      if (!good) return null;
      const avoid = pickTimeSlot(ELEMENT_OVERCOMER[element], day);
      let line = `오늘 ${element} 기운이 도는 ${good.label}(${good.key})에 중요한 걸 꺼내 보세요.`;
      if (avoid) line += ` ${eunNeun(avoid.label)} 살짝 쉬어 가요.`;
      return {
        line,
        word: pickWord(element, day),
        nums: pickNumbers(element, todayElement || element, day),
      };
    }
    if (!todayElement) return null;
    const slot = pickTimeSlot(todayElement, day);
    if (!slot) return null;
    return {
      line: `오늘 ${todayElement} 기운이 도는 ${slot.label}(${slot.key})에 중요한 걸 꺼내 보세요.`,
      word: pickWord(todayElement, day),
      nums: pickNumbers(todayElement, todayElement, day),
    };
  }

  function appendExtraLine(root, label, text) {
    if (!text) return;
    const p = makeEl('p', 'luck-extra');
    p.append(makeEl('b', '', label), document.createTextNode(` ${text}`));
    root.append(p);
  }

  /* 오늘의 자리 한 줄: 손님에게 필요한 오행의 방위(없으면 오늘 기운을 받아 주는 방향). 해석은 가볍게, 단정하지 않는다 */
  function todayPlaceInfo(todayElement, better) {
    const day = todayDayIndex();
    const tip = PLACE_TIPS[Math.abs(day) % PLACE_TIPS.length];
    if (better) {
      const targetElement = better.goodElement || better.needed;
      const good = pickPlace(targetElement, day);
      if (!good) return null;
      let line = '';
      if (better.relation === 'boost') {
        line = `오늘 ${better.todayElement} 기운이 ${better.needed} 기운을 북돋아요. ${good.dir}, ${good.spot} 자리가 좋아요.`;
      } else if (better.relation === 'clash') {
        const avoid = pickPlace(better.todayElement, day);
        const avoidDir = avoid ? `${avoid.dir}${avoid.dir.endsWith('데') ? '는' : '은'}` : '그 방향은';
        line = `오늘 ${better.todayElement} 기운이 세니 ${avoidDir} 쉬어 가요. 자리는 ${good.dir}(${good.spot})이 편해요.`;
      } else {
        line = `오늘은 ${good.dir}, ${good.spot}에 앉아 ${targetElement} 기운을 받아 보세요.`;
      }
      return { line, tip };
    }
    if (!todayElement) return null;
    const next = ELEMENT_NEXT[todayElement];
    const target = pickPlace(next || todayElement, day);
    if (!target) return null;
    return { line: `오늘 ${todayElement} 기운을 받아 주는 곳은 ${target.dir}. ${target.spot}에 앉아 보세요.`, tip };
  }

  /* 오늘 일진과 손님 사주를 견줘 '오늘의 색'을 정한다 (용신 단정 대신 '부족한 오행 보완').
     손님에게 부족한 오행(needed)이 '고정색'이고, 오늘 일진과의 관계에 따라 '오늘의 색'이 날마다 바뀐다.
     - same: 오늘=필요 / boost: 오늘→필요 / reverse: 필요→오늘 / clash: 오늘⇢필요 / overcome: 필요⇢오늘
     피할 색은 고정색(needed)을 극하는 오행으로, 날에 상관없이 고정이다. */
  /* 오늘 일진 관계에 맞춘 코디 한 줄 제안 */
  function coordiLine(better) {
    if (!better || !better.good) return '';
    const name = better.good.name;
    const tag = (better.good.tags && better.good.tags[0]) || '옷';
    if (better.relation === 'same') return `오늘 같은 기운이 겹쳐요. ${name} ${tag} 하나면 충분해요.`;
    if (better.relation === 'boost') return `오늘 ${better.todayElement} 기운이 받쳐 줘요. ${name} ${tag} 하나를 눈에 띄게.`;
    if (better.relation === 'reverse') return `오늘은 ${name} ${tag}처럼 하나로 묶어 입기 좋은 날이에요.`;
    if (better.relation === 'clash') return `오늘은 ${name} ${euroRo(tag)} 한 겹 받쳐 주면 마음이 놓여요.`;
    return `오늘은 ${name} ${euroRo(tag)} 가볍게 기운을 보태 보세요.`;
  }

  function todayColorInfo(info) {
    if (!info || !sajuLib) return null;

    const needed = Object.entries(info.counts).sort(
      (a, b) => a[1] - b[1] || ELEMENT_ORDER.indexOf(a[0]) - ELEMENT_ORDER.indexOf(b[0]),
    )[0][0];

    let todayElement = '';
    try {
      const today = sajuLib.calculateFourPillars(todayInput());
      todayElement = today.dayElement.stem;
    } catch (error) {
      return null;
    }

    let relation = 'same';
    let goodElement = needed;
    if (todayElement === needed) {
      relation = 'same';
      goodElement = needed;
    } else if (ELEMENT_NEXT[todayElement] === needed) {
      relation = 'boost';
      goodElement = needed;
    } else if (ELEMENT_NEXT[needed] === todayElement) {
      relation = 'reverse';
      goodElement = todayElement;
    } else if (ELEMENT_OVERCOMES[todayElement] === needed) {
      relation = 'clash';
      goodElement = ELEMENT_PREV[needed];
    } else {
      relation = 'overcome';
      goodElement = todayElement;
    }
    const good = COLOR_BY_ELEMENT[goodElement];
    const avoidElement = ELEMENT_OVERCOMER[needed];
    const bad = COLOR_BY_ELEMENT[avoidElement] || null;
    return { needed, todayElement, goodElement, good, bad, avoidElement: bad ? avoidElement : '', relation };
  }

  function colorNote() {
    const info = computeSajuInfo();
    const better = todayColorInfo(info);
    let todayElement = better ? better.todayElement : '';
    if (!todayElement && sajuLib) {
      try {
        todayElement = sajuLib.calculateFourPillars(todayInput()).dayElement.stem || '';
      } catch (error) {
        todayElement = '';
      }
    }
    const place = todayElement ? todayPlaceInfo(todayElement, better) : null;
    const extra = todayElement ? todayTimeInfo(todayElement, better) : null;
    const extraLines = extra
      ? `\n[오늘의 시간] ${extra.line}\n[오늘의 숫자] ${(extra.nums || []).join(', ')}\n[오늘의 한마디] ${extra.word}`
      : '';
    if (!better) {
      if (!place && !extra) return '';
      let text = '';
      if (place) text += `\n[오늘의 자리] ${place.line}`;
      text += extraLines;
      return `\n\n${text.replace(/^\n/, '')}\n자리·방향·시간·숫자·한마디는 그 주제가 나올 때만 한 줄로 가볍게 쓴다. 매 답변에 붙이지 않는다.`;
    }

    const fixedColor = COLOR_BY_ELEMENT[better.needed];
    let line = `[오늘의 색] 손님에게 필요한 오행은 ${better.needed}(부족). 고정색: ${fixedColor ? fixedColor.name : ''}(${fixedColor ? fixedColor.examples : ''}).`;
    if (better.bad) line += ` 피할 색(고정): ${better.bad.name}(${better.bad.examples}).`;
    line += ` 오늘의 색: ${better.good.name}(${better.good.examples}).`;
    if (better.relation === 'same') {
      line += ` 오늘 일진도 ${better.todayElement} 기운이라 같은 기운이 겹친다.`;
    } else if (better.relation === 'boost') {
      line += ` 오늘 일진(${better.todayElement})이 그 기운을 북돋우니 특히 좋다.`;
    } else if (better.relation === 'reverse') {
      line += ` 오늘 일진(${better.todayElement})은 손님이 필요한 기운이 키워 주는 기운이라 오늘은 ${better.good.name}이 좋다.`;
    } else if (better.relation === 'clash') {
      line += ` 오늘 일진(${better.todayElement})이 그 기운을 누르니, ${better.good.name}으로 받친다.`;
    } else {
      line += ` 오늘 일진(${better.todayElement})이 필요한 기운에 눌리는 날이라 ${better.good.name}으로 오늘 기운을 도와준다.`;
    }
    if (place) line += `\n[오늘의 자리] ${place.line}`;
    line += extraLines;
    return `\n\n${line}\n색은 옷차림·행운·하루를 여는 말에서만 한 줄로 가볍게 쓴다. 자리·시간·숫자·한마디는 그 주제가 나올 때만 한 줄로. 매 답변에 붙이지 않는다.`;
  }

  function todayInput() {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate(), hour: 12, minute: 0 };
  }

  /* ───────────── 12.5 대화록 (분석용 기록) ───────────── */

  function readConversationLog() {
    try {
      const raw = window.localStorage.getItem(CONVERSATION_LOG_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (error) {
      return [];
    }
  }

  function formatLogTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso || '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }

  function syncConversationLogHint() {
    if (!logHint) return;
    const count = readConversationLog().length;
    if (logClearBtn) logClearBtn.disabled = count === 0;
    logHint.textContent = count ? `이 브라우저에 남은 대화 ${count}개` : '아직 남은 대화가 없어요';
    renderRecordList();
  }

  /* 한 번의 주고받기(또는 오류)를 기록한다. 저장이 안 되어도 대화는 계속되어야 하므로 조용히 넘어간다 */
  function appendConversationLog(entry) {
    const record = Object.assign(
      { at: new Date().toISOString(), session: callSessionId, character: getActiveCharacter().name },
      entry,
    );
    try {
      const list = readConversationLog();
      list.push(record);
      if (list.length > CONVERSATION_LOG_MAX) list.splice(0, list.length - CONVERSATION_LOG_MAX);
      window.localStorage.setItem(CONVERSATION_LOG_KEY, JSON.stringify(list));
    } catch (error) {
      /* 저장 공간 부족·차단: 기록만 건너뛴다 */
    }
    /* 로컬 서버(tts_server.py)로 열었으면 프로젝트 폴더 파일에도 남긴다. 배포 페이지에서는 조용히 실패한다 */
    try {
      fetch('/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
        keepalive: true,
      }).catch(() => {});
    } catch (error) {
      /* 무시 */
    }
    syncConversationLogHint();
  }

  /* 통화를 마칠 때 그 통화의 기록 모두에 통화 시간(초)을 붙인다. 대화록·분석에서 비용 계산의 기초로 쓴다 */
  function markSessionDuration(sessionId, durationSec) {
    try {
      const list = readConversationLog();
      let changed = false;
      list.forEach((entry) => {
        if (entry.session === sessionId) {
          entry.durationSec = durationSec;
          changed = true;
        }
      });
      if (changed) window.localStorage.setItem(CONVERSATION_LOG_KEY, JSON.stringify(list));
    } catch (error) {
      /* 저장 실패해도 통화 종료는 계속한다 */
    }
  }

  function formatConversationLog(list) {
    const lines = [];
    let lastSession = null;
    list.forEach((entry) => {
      if (entry.session && entry.session !== lastSession) {
        lastSession = entry.session;
        const durationNote = Number(entry.durationSec) > 0 ? ` (통화 ${formatCallDuration(entry.durationSec)})` : '';
        lines.push(`===== 통화 ${formatLogTime(entry.session)}${durationNote} =====`);
      }
      lines.push(`[${formatLogTime(entry.at)}] 나: ${entry.user || ''}`);
      if (entry.answer) lines.push(`${entry.character || '선녀보살'}: ${entry.answer}`);
      if (entry.safety && entry.safety !== 'none') lines.push(`(안전 표시: ${entry.safety})`);
      if (entry.source) lines.push(`(경로: ${entry.source}${entry.prompt ? ` · 프롬프트 ${entry.prompt}` : ''})`);
      if (entry.error) lines.push(`(오류: ${entry.error})`);
      lines.push('');
    });
    return lines.join('\n');
  }

  function exportConversationLog(sessionId, options = {}) {
    const all = readConversationLog();
    /* 통화를 마칠 때 자동으로 부를 때는 이번 통화 것만, 버튼으로 부를 때는 전체를 내보낸다 */
    const list = sessionId ? all.filter((entry) => entry.session === sessionId) : all;
    if (!list.length) {
      if (logHint && !options.auto) logHint.textContent = '내려받을 대화가 아직 없어요. 통화를 한 번 한 뒤 다시 눌러 보세요';
      return;
    }
    const blob = new Blob([formatConversationLog(list)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ai-shrine-대화록-${formatLogTime(new Date().toISOString()).replace(/[: ]/g, '-')}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    /* 모바일 브라우저는 download를 무시하고 아무 반응이 없을 수 있다: 새 탭에 글로 보여 준다 */
    if (!('download' in link)) window.open(url, '_blank');
    /* 바로 지우면 다운로드가 취소되는 브라우저가 있어 10초 뒤에 정리한다 */
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    if (logHint && !options.auto) logHint.textContent = `대화록 ${list.length}개를 내려받았어요`;
  }

  /* 지우기는 되돌릴 수 없으니 두 번 눌러야 지운다 (3초 안에 다시 누르기) */
  let clearArmedUntil = 0;

  /* 만세력 라이브러리는 인터넷에서 한 번 불러온다. 실패하면 사주 계산 없이 날짜만 넘긴다 */
  let sajuLib = null;
  function loadSajuLib() {
    import(SAJU_LIB_URL)
      .then((mod) => {
        sajuLib = mod;
      })
      .catch(() => {
        sajuLib = null;
      })
      .then(() => {
        /* 사주 라이브러리가 늦게 와도 홈·내 사주·손님 정보 칩을 그때 다시 그린다 */
        renderProfileViews();
      });
  }

  /* 음력→양력 변환(윤달 구분) 라이브러리. 늦게 도착하면 그때 윤달 칸과 '일' 목록을 다시 맞춘다 */
  let lunarCalendar = null;
  function loadLunarCalendar() {
    import(LUNAR_LIB_URL)
      .then((mod) => {
        lunarCalendar = mod.default || mod.KoreanLunarCalendar || mod;
      })
      .catch(() => {
        lunarCalendar = null;
      })
      .then(() => {
        /* 음력 라이브러리가 늦게 와서 윤달 칸을 그때 보여 줄 수 있다: 저장된 값에서 다시 채운다 */
        if (birthYearSelect) applyStoredProfile();
        else renderProfileViews();
        /* 오늘의 기운 카드의 날짜 줄에 음력 날짜를 붙인다 */
        renderToday();
      });
  }

  function clearConversationLog() {
    const now = Date.now();
    if (now > clearArmedUntil) {
      clearArmedUntil = now + 3000;
      if (logHint) logHint.textContent = '한 번 더 누르면 지워져요';
      return;
    }
    clearArmedUntil = 0;
    try {
      window.localStorage.removeItem(CONVERSATION_LOG_KEY);
    } catch (error) {
      /* 무시 */
    }
    syncConversationLogHint();
  }

  /* ───────────── 12.6 탭 셸(홈·상담·기록·내 사주)과 손님 정보 시트 ───────────── */

  const TAB_NAMES = ['home', 'consult', 'record', 'saju'];
  let activeTab = 'home';
  let callReturnTab = 'consult';
  let sheetReturnFocus = null;

  /* 오행별 짧은 뜻과 색 견본 (오늘의 색 점 표시에 쓴다) */
  const ELEMENT_META = Object.freeze({
    목: { label: '나무', desc: '뻗어 나가는 성장과 시작', dot: '#43b581' },
    화: { label: '불', desc: '환하게 피어나는 열정과 표현', dot: '#ff6b5e' },
    토: { label: '땅', desc: '묵묵히 쌓이는 중심과 포용', dot: '#e0b25a' },
    금: { label: '쇠', desc: '단단하게 다듬는 결단과 수확', dot: '#e8e4d8' },
    수: { label: '물', desc: '흘러 스며드는 지혜와 흐름', dot: '#5b8def' },
  });

  /* 날짜(자정 기준)를 하루에 1씩 늘어나는 번호로 바꾼다.
     날짜가 바뀌면 숫자·한마디·자리 팁이 매일 돌아가도록 쓰인다 */
  function todayDayIndex() {
    const now = new Date();
    return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  }

  /* 오늘 해 볼 일 3줄: 오행별로 작은 행동을 두고 날짜에 따라 돌려 보여 준다.
     거창한 목표가 아니라 바로 해 볼 수 있는 한 걸음만 담는다 */
  const ACTION_BY_ELEMENT = Object.freeze({
    목: [
      '아침에 창문 열고 숨 세 번 크게 들이마시기',
      '초록색 소품 하나를 눈에 보이는 곳에 두기',
      '가까운 나무나 풀을 5분 바라보기',
      '집에 있는 화분에 물 한 잔 주기',
    ],
    화: [
      '햇볕 드는 창가에 5분 서 보기',
      '따뜻한 차 한 잔 천천히 마시기',
      '안 쓰는 물건 하나 정리하기',
      '고마운 사람에게 안부 한 줄 보내기',
    ],
    토: [
      '미뤄 둔 일 하나만 골라 10분 손대기',
      '따뜻한 밥 한 끼 천천히 먹기',
      '가방 속 필요 없는 것 두 개 빼기',
      '지갑 정리하고 영수증 버리기',
    ],
    금: [
      '흰색 물건 하나를 잘 보이게 두기',
      '책상 위 먼지를 한 번 쓸어 내기',
      '겉옷 깃을 단정히 여미고 나서기',
      '감사한 일 한 가지 짧게 적기',
    ],
    수: [
      '물 한 잔 천천히 끝까지 마시기',
      '눈 감고 숨 세 번 고르기',
      '미뤄 둔 연락 하나 보내기',
      '잠들기 전 휴대폰 10분 멀리 두기',
    ],
  });

  function pickActions(element, dayIndex) {
    const pool = ACTION_BY_ELEMENT[element] || ACTION_BY_ELEMENT.토;
    const start = ((dayIndex % pool.length) + pool.length) % pool.length;
    return [0, 1, 2].map((offset) => pool[(start + offset) % pool.length]);
  }

  function todayDoneKey() {
    const now = new Date();
    return `ai-shrine:today-actions:${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  }

  function readTodayDone() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(todayDoneKey()) || '[]');
      return new Set(Array.isArray(saved) ? saved : []);
    } catch (error) {
      return new Set();
    }
  }

  function writeTodayDone(set) {
    try {
      window.localStorage.setItem(todayDoneKey(), JSON.stringify([...set]));
    } catch (error) {
      /* 저장 공간이 없으면 이번 화면에서만 표시한다 */
    }
  }

  /* 방울 소리로 오늘의 기운을 읽어 주는 버튼 */
  let todayListenText = '';
  let todayListenAudio = null;
  let todayListenTimer = null;
  let todayListenUtter = null;

  function setTodayListenState(playing) {
    if (!todayListen) return;
    todayListen.setAttribute('aria-pressed', String(playing));
    todayListen.textContent = playing ? '멈추기' : '방울 흔들어 듣기';
  }

  function stopTodayListen() {
    if (todayListenTimer !== null) {
      window.clearTimeout(todayListenTimer);
      todayListenTimer = null;
    }
    if (todayListenAudio) {
      const audio = todayListenAudio;
      todayListenAudio = null;
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch (error) {
        /* 이미 끝난 소리는 그대로 둔다 */
      }
    }
    if (ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch (error) {
        /* 취소할 목소리가 없으면 넘어간다 */
      }
    }
    todayListenUtter = null;
    setTodayListenState(false);
  }

  function speakBrowserToday(spoken) {
    if (!ttsSupported) {
      setTodayListenState(false);
      return;
    }
    try {
      const utter = new SpeechSynthesisUtterance(spoken);
      utter.lang = CONFIG.TTS_LANG;
      utter.rate = CONFIG.TTS_RATE;
      utter.pitch = CONFIG.TTS_PITCH;
      todayListenUtter = utter;
      utter.onend = () => {
        if (todayListenUtter === utter) stopTodayListen();
      };
      utter.onerror = () => {
        if (todayListenUtter === utter) stopTodayListen();
      };
      window.speechSynthesis.speak(utter);
    } catch (error) {
      setTodayListenState(false);
    }
  }

  function startTodayListen() {
    const spoken = speakableText(todayListenText);
    if (!spoken) {
      setTodayListenState(false);
      return;
    }
    setTodayListenState(true);
    if (BELL_AUDIO) {
      try {
        BELL_AUDIO.pause();
        BELL_AUDIO.currentTime = 0;
        BELL_AUDIO.volume = 0.6;
        const played = BELL_AUDIO.play();
        if (played && typeof played.catch === 'function') played.catch(() => {});
      } catch (error) {
        /* 방울 소리가 안 나도 읽어 주기는 진행한다 */
      }
    }
    /* 방울이 잦아들 무렵에 목소리를 얹는다 */
    todayListenTimer = window.setTimeout(() => {
      todayListenTimer = null;
      if (CONFIG.NEURAL_TTS_URL) {
        const audio = new Audio(neuralTtsUrl(spoken));
        todayListenAudio = audio;
        audio.onended = () => {
          if (todayListenAudio === audio) stopTodayListen();
        };
        audio.onerror = () => {
          if (todayListenAudio !== audio) return;
          todayListenAudio = null;
          speakBrowserToday(spoken);
        };
        const played = audio.play();
        if (played && typeof played.catch === 'function') {
          played.catch(() => {
            if (todayListenAudio !== audio) return;
            todayListenAudio = null;
            speakBrowserToday(spoken);
          });
        }
      } else {
        speakBrowserToday(spoken);
      }
    }, 1300);
  }

  function toggleTodayListen() {
    if (todayListenTimer !== null || todayListenAudio || todayListenUtter) stopTodayListen();
    else startTodayListen();
  }

  function renderTodayActions(element, word, todayDay, elementText) {
    if (!todayActions || !todayActionsList) return;
    const actions = pickActions(element, todayDayIndex());
    const done = readTodayDone();
    todayActionsList.replaceChildren();
    actions.forEach((text, index) => {
      const item = makeEl('button', 'action-item');
      item.type = 'button';
      item.setAttribute('aria-pressed', String(done.has(index)));
      item.append(
        makeEl('span', 'action-check', '✓'),
        makeEl('span', 'action-text', text),
      );
      item.addEventListener('click', () => {
        const next = item.getAttribute('aria-pressed') !== 'true';
        item.setAttribute('aria-pressed', String(next));
        const set = readTodayDone();
        if (next) set.add(index);
        else set.delete(index);
        writeTodayDone(set);
      });
      todayActionsList.append(item);
    });
    todayActions.hidden = false;
    todayListenText = `오늘은 ${todayDay}, ${elementText} 기운이 도는 날이에요. ${word || ''}`.trim();
  }

  function makeEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /* 받침 유무에 맞춰 조사를 붙인다 (예: 셔츠로 / 가디건으로) */
  function hasFinalConsonant(word) {
    const text = String(word || '').trim();
    if (!text) return false;
    const code = text.charCodeAt(text.length - 1);
    return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
  }

  function euroRo(word) {
    return `${word}${hasFinalConsonant(word) ? '으로' : '로'}`;
  }

  function eunNeun(word) {
    return `${word}${hasFinalConsonant(word) ? '은' : '는'}`;
  }

  function hasBirthDate() {
    const profile = readStoredProfile();
    const parts = String(profile.date || '').split('-').map(Number);
    return Boolean(parts[0] && parts[1] && parts[2]);
  }

  /* 사주명식 문자열("계묘연주, 을묘월주, 계미일주, 시주는 모름")을 네 칸으로 나눈다 */
  function parsePillars(info) {
    const slots = [
      { key: 'year', label: '연주' },
      { key: 'month', label: '월주' },
      { key: 'day', label: '일주' },
      { key: 'time', label: '시주' },
    ];
    const found = {};
    String(info.pillars || '')
      .split(',')
      .map((part) => part.trim())
      .forEach((part) => {
        const match = part.match(/^(\S{2})(연주|월주|일주|시주)/);
        if (!match) return;
        if (match[2] === '연주') found.year = match[1];
        else if (match[2] === '월주') found.month = match[1];
        else if (match[2] === '일주') found.day = match[1];
        else if (match[2] === '시주') found.time = match[1];
      });
    return slots.map((slot) => ({
      key: slot.key,
      label: slot.label,
      text: found[slot.key] || '모름',
      missing: !found[slot.key],
    }));
  }

  function setTab(name, options = {}) {
    const next = TAB_NAMES.includes(name) ? name : 'home';
    activeTab = next;
    tabButtons.forEach((btn) => {
      const selected = btn.dataset.tab === next;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
      if (selected && options.focus) btn.focus({ preventScroll: true });
    });
    Object.entries(tabPanels).forEach(([key, panel]) => {
      if (!panel) return;
      const selected = key === next;
      panel.hidden = !selected;
      if (selected && !options.keepScroll) panel.scrollTop = 0;
    });
    if (next === 'home' || next === 'saju') renderProfileViews();
    if (next === 'record') renderRecordList();
  }

  function openProfileSheet(opener) {
    if (!profileSheet || !profileSheetBackdrop || !profileSheet.hidden) return;
    sheetReturnFocus = opener || profileChip || null;
    profileSheetBackdrop.hidden = false;
    profileSheet.hidden = false;
    profileSheetBackdrop.setAttribute('aria-hidden', 'false');
    if (profileChip) profileChip.setAttribute('aria-expanded', 'true');
    window.requestAnimationFrame(() => {
      if (birthYearSelect) birthYearSelect.focus({ preventScroll: true });
      else if (profileCloseBtn) profileCloseBtn.focus({ preventScroll: true });
    });
  }

  function closeProfileSheet() {
    if (!profileSheet || profileSheet.hidden) return;
    profileSheet.hidden = true;
    if (profileSheetBackdrop) {
      profileSheetBackdrop.hidden = true;
      profileSheetBackdrop.setAttribute('aria-hidden', 'true');
    }
    if (profileChip) profileChip.setAttribute('aria-expanded', 'false');
    const opener = sheetReturnFocus;
    sheetReturnFocus = null;
    const target = opener && document.contains(opener) && opener.offsetParent !== null ? opener : profileChip;
    if (target && typeof target.focus === 'function') {
      window.requestAnimationFrame(() => target.focus({ preventScroll: true }));
    }
  }

  function renderProfileChip() {
    if (!profileChip || !profileChipText) return;
    const profile = readStoredProfile();
    /* 불려 드릴 이름을 넣었으면 생년월일 대신 그 이름을 보여 준다 */
    const name = typeof profile.name === 'string' ? profile.name.trim() : '';
    if (name) {
      profileChip.classList.add('has-profile');
      profileChipText.textContent = name;
      return;
    }
    const parts = String(profile.date || '').split('-').map(Number);
    if (!(parts[0] && parts[1] && parts[2])) {
      profileChip.classList.remove('has-profile');
      profileChipText.textContent = '생년월일 넣기';
      return;
    }
    const isLunar = profile.calendar === '음력';
    const leapText = isLunar && profile.leap === true ? ' 윤달' : '';
    profileChip.classList.add('has-profile');
    profileChipText.textContent = `${isLunar ? '음 ' : ''}${parts[0]}.${parts[1]}.${parts[2]}${leapText}`;
  }

  /* 홈 첫 카드: 오늘 일진과 (손님 정보가 있으면) 오늘 입기 좋은 색 */
  function renderToday() {
    if (!todayHeadline || !todayLine || !todayLuck || !todayEmpty) return;
    if (todayDate) {
      const now = new Date();
      const week = ['일', '월', '화', '수', '목', '금', '토'][now.getDay()];
      let dateText = `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 (${week})`;
      if (lunarCalendar) {
        try {
          const cal = new lunarCalendar();
          if (cal.setSolarDate(now.getFullYear(), now.getMonth() + 1, now.getDate())) {
            const lunar = cal.getLunarCalendar();
            if (lunar) dateText += ` · 음력 ${lunar.month}월 ${lunar.day}일${lunar.intercalation ? ' (윤달)' : ''}`;
          }
        } catch (error) {
          /* 음력 날짜를 못 구해도 양력 날짜는 보여 준다 */
        }
      }
      todayDate.textContent = dateText;
    }
    const hasDate = hasBirthDate();
    const info = hasDate ? computeSajuInfo() : null;

    let today = null;
    if (sajuLib) {
      try {
        today = sajuLib.calculateFourPillars(todayInput());
      } catch (error) {
        today = null;
      }
    }

    if (!today) {
      todayHeadline.textContent = '오늘의 기운을 보는 중';
      todayLine.textContent = hasDate ? '오늘 일진과 입기 좋은 색을 불러오고 있어요.' : '오늘 일진을 불러오고 있어요.';
      todayLuck.hidden = true;
      if (todayActions) todayActions.hidden = true;
      stopTodayListen();
      todayEmpty.hidden = hasDate;
      return;
    }

    const todayDay = today.dayString || '오늘';
    const todayElement = today.dayElement && today.dayElement.stem ? today.dayElement.stem : '';
    const meta = ELEMENT_META[todayElement];
    const elementText = meta ? `${todayElement}(${meta.label})` : todayElement;

    if (hasDate && info) {
      todayHeadline.textContent = `${todayDay}일, ${todayElement} 기운이 도는 오늘`;
      todayLine.textContent = meta
        ? `오늘 일진의 기운(${meta.desc})과 손님 사주를 견줘 오늘의 색을 골랐어요.`
        : `오늘 일진 ${todayDay}을 손님 사주와 견줘 봤어요.`;
    } else {
      todayHeadline.textContent = `오늘은 ${todayDay}일, ${elementText} 기운이 도는 날`;
      todayLine.textContent = meta
        ? `${meta.label}처럼 ${meta.desc}의 기운이 흐르는 날이에요.`
        : '오늘의 일진을 불러왔어요.';
    }

    todayEmpty.hidden = hasDate;
    todayLuck.replaceChildren();

    const better = hasDate ? todayColorInfo(info) : null;
    if (!better) {
      /* 손님 정보가 없어도 오늘의 자리 한 줄은 보여 준다 */
      const place = todayPlaceInfo(todayElement, null);
      const extra = todayTimeInfo(todayElement, null);
      if (!place) {
        todayLuck.hidden = true;
        renderTodayActions(todayElement, extra ? extra.word : '', todayDay, elementText);
        return;
      }
      const placeEl = makeEl('p', 'luck-place');
      placeEl.append(makeEl('b', '', '오늘의 자리'), document.createTextNode(` ${place.line} ${place.tip}`));
      todayLuck.append(placeEl);
      if (extra) {
        appendExtraLine(todayLuck, '오늘의 시간', extra.line);
        appendExtraLine(todayLuck, '오늘의 숫자', extra.nums && extra.nums.length ? `${extra.nums.join('·')} — 오늘 눈에 들어오는 숫자예요.` : '');
        appendExtraLine(todayLuck, '오늘의 한마디', extra.word);
      }
      todayLuck.hidden = false;
      renderTodayActions(todayElement, extra ? extra.word : '', todayDay, elementText);
      return;
    }

    let relationText = `손님에게 필요한 오행은 ${better.needed}예요.`;
    if (better.relation === 'same') {
      relationText += ` 오늘 일진도 ${better.todayElement} 기운이라 같은 기운이 겹쳐요.`;
    } else if (better.relation === 'boost') {
      relationText += ` 오늘 ${better.todayElement} 기운이 그 기운을 북돋아요.`;
    } else if (better.relation === 'reverse') {
      relationText += ` 오늘 ${better.todayElement} 기운은 필요한 ${better.needed} 기운이 키워 주는 기운이라, 오늘은 ${better.good.name}을 입어 보세요.`;
    } else if (better.relation === 'clash') {
      relationText += ` 오늘 ${better.todayElement} 기운이 필요한 ${better.needed} 기운을 누르니, ${better.good.name}으로 받쳐요.`;
    } else {
      relationText += ` 오늘 ${better.todayElement} 기운이 필요한 ${better.needed} 기운에 눌리는 날이라, ${better.good.name}으로 오늘 기운을 보태 줘요.`;
    }
    todayLuck.append(makeEl('p', 'luck-relation', relationText));

    const fixedColor = COLOR_BY_ELEMENT[better.needed] || null;
    const colorList = makeEl('ul', 'luck-colors');
    const colorItems = [
      {
        label: '고정색',
        color: fixedColor,
        element: better.needed,
        fixed: true,
        avoid: false,
        note: '태어난 사주에서 필요한 색이에요 · 바뀌지 않아요.',
        tags: false,
      },
      {
        label: '피할 색',
        color: better.bad,
        element: better.avoidElement,
        fixed: true,
        avoid: true,
        note: '고정색을 극하는 색이에요 · 바뀌지 않아요.',
        tags: false,
      },
      {
        label: '오늘의 색',
        color: better.good,
        element: better.goodElement,
        fixed: false,
        avoid: false,
        note:
          better.goodElement === better.needed
            ? '오늘은 고정색과 같은 색이에요.'
            : '오늘 일진과 견줘 정한 색이에요.',
        tags: true,
      },
    ];
    colorItems.forEach((item) => {
      if (!item.color) return;
      const li = makeEl('li');
      if (item.fixed) li.classList.add('is-fixed');
      if (item.avoid) li.classList.add('is-avoid');
      if (!item.fixed) li.classList.add('is-today');
      const swatch = makeEl('span', `luck-swatch${item.avoid ? ' is-avoid' : ''}`);
      const palette = item.color.palette || [];
      palette.forEach((hex, index) => {
        const chip = makeEl('span', `swatch-chip${index === 0 ? ' is-main' : ''}`);
        chip.style.setProperty('--chip-color', hex);
        swatch.append(chip);
      });
      swatch.setAttribute('aria-hidden', 'true');
      const copy = makeEl('span', 'luck-copy');
      copy.append(
        makeEl('b', '', `${item.label} ${item.color.name}`),
        document.createTextNode(item.color.examples),
      );
      if (item.tags && item.color.tags && item.color.tags.length) {
        const tags = makeEl('span', 'luck-tags');
        item.color.tags.forEach((tag) => tags.append(makeEl('span', 'luck-tag', `#${tag}`)));
        copy.append(tags);
      }
      copy.append(makeEl('small', '', item.note));
      li.append(swatch, copy);
      colorList.append(li);
    });
    todayLuck.append(colorList);
    todayLuck.append(
      makeEl(
        'p',
        'luck-color-note',
        '고정색과 피할 색은 타고난 사주에서 정해지고, 오늘의 색은 그날 일진과 견줘 정해요. 일진 기운은 이틀씩 이어져 이틀, 길면 나흘까지 같은 색일 수 있어요.',
      ),
    );
    const coordi = coordiLine(better);
    if (coordi) todayLuck.append(makeEl('p', 'luck-coordi', coordi));

    const place = todayPlaceInfo(todayElement, better);
    if (place) {
      const placeEl = makeEl('p', 'luck-place');
      placeEl.append(makeEl('b', '', '오늘의 자리'), document.createTextNode(` ${place.line} ${place.tip}`));
      todayLuck.append(placeEl);
    }
    const extra = todayTimeInfo(todayElement, better);
    if (extra) {
      appendExtraLine(todayLuck, '오늘의 시간', extra.line);
      appendExtraLine(todayLuck, '오늘의 숫자', extra.nums && extra.nums.length ? `${extra.nums.join('·')} — 오늘 눈에 들어오는 숫자예요.` : '');
      appendExtraLine(todayLuck, '오늘의 한마디', extra.word);
    }
    todayLuck.hidden = false;
    renderTodayActions(better.goodElement, extra ? extra.word : '', todayDay, elementText);
  }

  /* 지금 나이(세는나이)와 그 나이가 들어 있는 대운 한 칸.
     만세력 라이브러리는 대운을 10개(약 100세 안팎)까지만 주므로:
     - 첫 대운 전(어린 나이)이면 null → "지금" 표시 없음
     - 마지막 대운 범위를 넘는 나이(약 102세~)도 null → 엉뚱한 칸을 "지금"으로 표시하지 않음 */
  function currentLuckTerm(terms) {
    const profile = readStoredProfile();
    const birthYear = Number(String(profile.date || '').split('-')[0]) || 0;
    const age = birthYear ? new Date().getFullYear() - birthYear + 1 : 0;
    if (!age || !terms.length) return null;
    const last = terms[terms.length - 1];
    if (age > last.age + 9) return null;
    const started = terms.filter((term) => term.age <= age);
    return started.length ? started[started.length - 1] : null;
  }

  function parseLuckTerms(luckText) {
    return [...String(luckText || '').matchAll(/([^\s()]+)\((\d+)세\)/g)].map((match) => ({
      korean: match[1],
      age: Number(match[2]),
      text: `${match[1]}(${match[2]}세)`,
    }));
  }

  /* 홈: 내 사주 요약 (4주·일간·많은/없는 오행·대운·세운) */
  function renderHomeSaju(info) {
    if (!homeSajuLine || !homeSajuEmpty) return;
    if (!info) {
      homeSajuLine.hidden = true;
      homeSajuLine.replaceChildren();
      homeSajuEmpty.hidden = false;
      return;
    }
    homeSajuEmpty.hidden = true;
    homeSajuLine.hidden = false;
    homeSajuLine.replaceChildren();

    const pillarsRow = makeEl('div', 'brief-pillars');
    parsePillars(info).forEach((pillar) => {
      let cls = 'brief-pillar';
      if (pillar.key === 'day') cls += ' is-day';
      if (pillar.missing) cls += ' is-missing';
      const chip = makeEl('span', cls);
      if (pillar.missing) {
        chip.textContent = pillar.key === 'time' ? '시주 모름' : `${pillar.label} 모름`;
      } else {
        chip.append(makeEl('small', '', pillar.label), document.createTextNode(pillar.text));
      }
      pillarsRow.append(chip);
    });
    homeSajuLine.append(pillarsRow);

    const lines = makeEl('div', 'brief-lines');
    const dayMeta = ELEMENT_META[info.dayElement];
    const dayLine = makeEl('p', 'brief-line');
    dayLine.append(
      document.createTextNode('일간 오행은 '),
      makeEl('b', '', `${info.dayElement}${dayMeta ? `(${dayMeta.label})` : ''}`),
      document.createTextNode(dayMeta ? ` · ${dayMeta.desc}` : ''),
    );
    if (info.dayAnimal) {
      dayLine.append(document.createTextNode(` · 일주 ${info.dayAnimal}`));
    }
    lines.append(dayLine);

    const counts = Object.entries(info.counts).sort((a, b) => b[1] - a[1]);
    const many = counts.filter(([, count]) => count > 0);
    const missing = counts.filter(([, count]) => count === 0).map(([name]) => name);
    const countLine = makeEl('p', 'brief-line');
    countLine.append(
      document.createTextNode('많은 오행 '),
      makeEl('b', '', many.map(([name, count]) => `${name} ${count}`).join(' · ')),
    );
    if (missing.length) {
      countLine.append(document.createTextNode(' · 없는 오행 '), makeEl('b', '', missing.join(' · ')));
    }
    lines.append(countLine);

    if (info.luckText) {
      const terms = parseLuckTerms(info.luckText);
      const cur = currentLuckTerm(terms);
      const curIndex = cur ? terms.indexOf(cur) : -1;
      let shown;
      if (cur && curIndex >= 3) {
        shown = `${terms[0].text} → ${terms[1].text} → … → ${cur.text} · 지금`;
      } else {
        shown = terms.slice(0, 3).map((term) => term.text).join(' → ') + (terms.length > 3 ? ' …' : '');
      }
      const luckLine = makeEl('p', 'brief-line');
      luckLine.append(document.createTextNode('대운 '), makeEl('b', '', shown));
      lines.append(luckLine);
    }
    if (info.yearLuck) {
      const yearLine = makeEl('p', 'brief-line');
      yearLine.append(
        document.createTextNode('올해 세운 '),
        makeEl('b', '', info.yearLuck),
        document.createTextNode(info.todayDay ? ` · 오늘 일진 ${info.todayDay}` : ''),
      );
      lines.append(yearLine);
    }
    homeSajuLine.append(lines);
  }

  /* 내 사주 탭: 명식·일간·오행 막대·십신·대운·세운 */
  function renderSajuTab(info) {
    if (!sajuEmpty || !sajuContent) return;
    if (!info) {
      sajuEmpty.hidden = false;
      sajuContent.hidden = true;
      if (sajuEmptyText) {
        if (!hasBirthDate()) {
          sajuEmptyText.textContent = '생년월일을 넣으면 사주명식을 여기 펼쳐 보여 드려요.';
        } else if (!sajuLib) {
          sajuEmptyText.textContent = '사주명식을 펼치는 중이에요. 잠시만 기다려 주세요.';
        } else {
          sajuEmptyText.textContent = '사주명식을 계산하지 못했어요. 손님 정보를 한 번 더 확인해 주세요.';
        }
      }
      return;
    }
    sajuEmpty.hidden = true;
    sajuContent.hidden = false;

    if (sajuSolar) {
      const isLunar = info.calendar === '음력';
      const showSolar = isLunar && Boolean(info.solarText);
      sajuSolar.hidden = !showSolar;
      sajuSolar.textContent = showSolar
        ? `음력 ${info.year}년 ${info.month}월 ${info.day}일${info.leap ? '(윤달)' : ''} → ${info.solarText}으로 풀었어요.`
        : '';
    }

    if (sajuPillars) {
      sajuPillars.replaceChildren();
      const fullByKey = {};
      (info.pillarsFull || []).forEach((item) => {
        fullByKey[item.key] = item;
      });
      parsePillars(info).forEach((pillar) => {
        let cls = 'pillar';
        if (pillar.key === 'day') cls += ' is-day';
        if (pillar.missing) cls += ' is-missing';
        const cell = makeEl('div', cls);
        cell.append(makeEl('small', '', pillar.label), makeEl('b', '', pillar.text));
        const full = fullByKey[pillar.key === 'time' ? 'hour' : pillar.key];
        if (full && !pillar.missing) {
          const stemGod = full.stemGod === '일간' ? '일간' : full.stemGod;
          cell.append(makeEl('span', 'pillar-gods', `${stemGod}·${full.branchGod}`));
          if (full.stage) cell.append(makeEl('span', 'pillar-stage', full.stage));
        }
        sajuPillars.append(cell);
      });
    }
    if (sajuPillarsNote) {
      sajuPillarsNote.hidden = !(info.pillarsFull && info.pillarsFull.length);
      sajuPillarsNote.textContent = '글자 아래는 천간·지지의 십신, 맨 아래는 일간 기준 12운성이에요.';
    }
    if (sajuAnimal) {
      sajuAnimal.hidden = !info.dayAnimal;
      sajuAnimal.replaceChildren();
      if (info.dayAnimal) {
        sajuAnimal.append(
          document.createTextNode('일주는 '),
          makeEl('b', '', info.dayAnimal),
          document.createTextNode(` (${info.dayStem}${info.dayBranch})이에요.`),
        );
      }
    }

    if (sajuDay) {
      sajuDay.replaceChildren();
      const meta = ELEMENT_META[info.dayElement];
      sajuDay.append(makeEl('span', 'saju-day-char', info.dayElement));
      const text = makeEl('p', 'saju-day-text');
      text.append(makeEl('b', '', '일간 오행'), document.createTextNode(meta ? `${meta.label} · ${meta.desc}` : info.dayElement));
      sajuDay.append(text);
    }

    if (sajuElements) {
      sajuElements.replaceChildren();
      const order = ELEMENT_ORDER.split('');
      const max = Math.max(1, ...order.map((name) => info.counts[name] || 0));
      order.forEach((name) => {
        const count = info.counts[name] || 0;
        const row = makeEl('div', `el-row${count === 0 ? ' is-empty' : ''}`);
        const track = makeEl('span', 'el-track');
        const fill = makeEl('span', 'el-fill');
        fill.style.width = `${Math.round((count / max) * 100)}%`;
        if (ELEMENT_META[name]) fill.style.setProperty('--el-color', ELEMENT_META[name].dot);
        track.append(fill);
        row.append(
          makeEl('span', 'el-name', name),
          track,
          makeEl('span', 'el-count', `${count}개`),
        );
        sajuElements.append(row);
      });
      const top = [...order].sort((a, b) => (info.counts[b] || 0) - (info.counts[a] || 0))[0];
      const empty = order.filter((name) => !info.counts[name]);
      sajuElements.append(
        makeEl(
          'p',
          'saju-elements-note',
          empty.length
            ? `가장 많은 오행은 ${top}(${info.counts[top] || 0}개), 비어 있는 오행은 ${empty.join('·')}이에요.`
            : `가장 많은 오행은 ${top}(${info.counts[top] || 0}개)이고, 다섯 오행이 고루 들어 있어요.`,
        ),
      );
    }

    if (sajuTenGods) {
      sajuTenGods.replaceChildren();
      if (info.pillarsFull && info.pillarsFull.length) {
        info.pillarsFull.forEach((item) => {
          const row = makeEl('div', 'saju-ten-row');
          row.append(makeEl('span', 'saju-ten-label', item.label));
          const gods = [item.stemGod, item.branchGod].filter((name) => name && name !== '일간');
          if (gods.length) {
            gods.forEach((name) => row.append(makeEl('span', 'chip', name)));
          } else {
            row.append(makeEl('span', 'chips-empty', '일간 자신'));
          }
          sajuTenGods.append(row);
        });
      } else if (info.tenGods.length) {
        info.tenGods.forEach((name) => sajuTenGods.append(makeEl('span', 'chip', name)));
      } else {
        sajuTenGods.append(makeEl('span', 'chips-empty', '뽑아낼 십신이 없어요.'));
      }
    }

    if (sajuLuck) {
      sajuLuck.replaceChildren();
      const terms = parseLuckTerms(info.luckText);
      if (!terms.length) {
        sajuLuck.append(
          makeEl('p', 'luck-empty', '성별을 넣으면 대운을 계산해 드려요. 대운은 10년마다 바뀌는 큰 흐름이에요.'),
        );
      } else {
        const cur = currentLuckTerm(terms);
        terms.forEach((term) => {
          const current = term === cur;
          const chip = makeEl('span', `luck-chip${current ? ' is-current' : ''}`);
          chip.append(makeEl('b', '', term.korean), makeEl('small', '', `${term.age}~${term.age + 9}세${current ? ' · 지금' : ''}`));
          sajuLuck.append(chip);
        });
        if (!cur) {
          const profile = readStoredProfile();
          const birthYear = Number(String(profile.date || '').split('-')[0]) || 0;
          const age = birthYear ? new Date().getFullYear() - birthYear + 1 : 0;
          const firstAge = terms[0].age;
          const lastEnd = terms[terms.length - 1].age + 9;
          const noteText = age && age < firstAge ? `첫 대운은 ${firstAge}세부터예요.` : `대운은 ${lastEnd}세까지 계산돼요.`;
          sajuLuck.append(makeEl('p', 'luck-empty', noteText));
        }
      }
    }

    if (sajuYear) {
      sajuYear.replaceChildren();
      const yearLine = makeEl('p');
      yearLine.append(document.createTextNode('올해 세운 '), makeEl('b', '', info.yearLuck || '모름'));
      const todayLineEl = makeEl('p');
      todayLineEl.append(document.createTextNode('오늘 일진 '), makeEl('b', '', info.todayDay || '모름'));
      sajuYear.append(yearLine, todayLineEl);
    }
  }

  function renderProfileViews() {
    const info = computeSajuInfo();
    renderProfileChip();
    renderToday();
    renderHomeSaju(info);
    renderSajuTab(info);
  }

  /* 기록 탭: 이 브라우저에 남은 대화(최근 것이 위) */
  function renderRecordList() {
    if (!recordList) return;
    const list = readConversationLog();
    if (!list.length) {
      recordList.replaceChildren(makeEl('p', 'record-empty', '통화를 마치면 여기에 지난 이야기가 쌓여요.'));
      return;
    }
    recordList.replaceChildren();
    list
      .slice()
      .reverse()
      .forEach((entry) => {
        const item = makeEl('article', 'record-item');
        const meta = makeEl('div', 'record-meta');
        meta.append(makeEl('span', 'record-time', formatLogTime(entry.at)));
        if (entry.source === '인사') meta.append(makeEl('span', '', '첫 인사'));
        item.append(meta);
        if (entry.user && entry.user !== '(통화 시작)') {
          item.append(makeEl('p', 'record-text', `나: ${entry.user}`));
        }
        if (entry.answer) {
          item.append(makeEl('p', 'record-text', `${entry.character || '선녀보살'}: ${entry.answer}`));
        } else if (entry.error) {
          item.append(makeEl('p', 'record-text is-error', '이 말에는 답을 받지 못했어요.'));
        }
        recordList.append(item);
      });
  }

  /* ───────────── 13. 이벤트 연결 ───────────── */

  function bindEvents() {
    if (todayListen) todayListen.addEventListener('click', toggleTodayListen);
    document.querySelectorAll('[data-start-character]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setActiveCharacter(btn.dataset.startCharacter);
        startCall();
      });
    });
    endBtn.addEventListener('click', endCall);

    /* 하단 탭: 클릭으로 전환, 좌우 화살표·Home/End로 탭 사이를 옮긴다 */
    tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => setTab(btn.dataset.tab));
    });
    const tabBar = tabButtons[0] ? tabButtons[0].parentElement : null;
    if (tabBar) {
      tabBar.addEventListener('keydown', (event) => {
        if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
        const currentIndex = tabButtons.findIndex((btn) => btn.dataset.tab === activeTab);
        if (currentIndex < 0) return;
        event.preventDefault();
        let nextIndex = currentIndex;
        if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabButtons.length;
        else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabButtons.length) % tabButtons.length;
        else if (event.key === 'Home') nextIndex = 0;
        else nextIndex = tabButtons.length - 1;
        setTab(tabButtons[nextIndex].dataset.tab, { focus: true });
      });
    }
    /* 홈 안의 링크 버튼(자세히·상담 보기)이 다른 탭으로 넘긴다 */
    tabGotoButtons.forEach((btn) => {
      btn.addEventListener('click', () => setTab(btn.dataset.gotoTab));
    });
    /* 상담 탭의 분야 버튼에서 바로 전화를 건다 */
    callStartButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        setActiveCharacter('seonnyeo');
        startCall();
      });
    });

    /* 손님 정보 바텀 시트: 프로필 칩·빈 안내 버튼으로 열고, 닫기·배경·Esc로 닫는다 */
    profileOpeners.forEach((btn) => {
      btn.addEventListener('click', () => openProfileSheet(btn));
    });
    profileClosers.forEach((btn) => {
      btn.addEventListener('click', closeProfileSheet);
    });
    if (profileCloseBtn) profileCloseBtn.addEventListener('click', closeProfileSheet);
    if (profileSheetBackdrop) profileSheetBackdrop.addEventListener('click', closeProfileSheet);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && profileSheet && !profileSheet.hidden) {
        event.preventDefault();
        closeProfileSheet();
      } else if (event.key === 'Escape' && gwanSheet && !gwanSheet.hidden) {
        event.preventDefault();
        closeGwanSheet();
      } else if (event.key === 'Escape' && jkSheet && !jkSheet.hidden) {
        event.preventDefault();
        closeJkSheet();
      } else if (event.key === 'Escape' && nameCardSheet && !nameCardSheet.hidden) {
        event.preventDefault();
        closeNameCardSheet();
      }
    });

    /* 작명 선생: 카드의 두 버튼은 시트를 열고, 시트 안에서 선택 입력 후 전화한다 */
    if (jkStartBtn) jkStartBtn.addEventListener('click', () => openJkSheet('person'));
    if (jkPetStartBtn) jkPetStartBtn.addEventListener('click', () => openJkSheet('pet'));
    if (jkSheetClose) jkSheetClose.addEventListener('click', closeJkSheet);
    if (jkSheetGo) jkSheetGo.addEventListener('click', startJakmyeongFromSheet);
    if (jkSheet) jkSheet.addEventListener('click', (event) => { if (event.target === jkSheet) closeJkSheet(); });
    if (nameCardCloseBtn) nameCardCloseBtn.addEventListener('click', closeNameCardSheet);
    if (nameCardCloseBtn2) nameCardCloseBtn2.addEventListener('click', closeNameCardSheet);
    if (nameCardSaveBtn) nameCardSaveBtn.addEventListener('click', () => { saveNameCard().catch(() => {}); });
    if (nameCardSheet) nameCardSheet.addEventListener('click', (event) => { if (event.target === nameCardSheet) closeNameCardSheet(); });

    /* 관상 보고 전화: 얼굴 한 장(기기 안에서만·저장 안 함) → 통화, 사진 없이 전화도 그대로 */
    if (gwanCallBtn) gwanCallBtn.addEventListener('click', openGwanSheet);
    if (gwanShotBtn) gwanShotBtn.addEventListener('click', takeGwanShot);
    if (gwanSkipBtn) {
      gwanSkipBtn.addEventListener('click', () => {
        closeGwanSheet();
        setActiveCharacter('seonnyeo');
        startCall();
      });
    }
    if (gwanCloseBtn) gwanCloseBtn.addEventListener('click', closeGwanSheet);
    /* 시트 안에서 Tab 초점이 밖으로 새지 않게 돈다 */
    if (profileSheet) {
      profileSheet.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab') return;
        const focusables = Array.from(profileSheet.querySelectorAll('button, select, input')).filter(
          (node) => !node.disabled && node.offsetParent !== null,
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      });
    }

    if (logExportBtn) logExportBtn.addEventListener('click', () => exportConversationLog());
    if (logClearBtn) logClearBtn.addEventListener('click', clearConversationLog);
    if (birthGenderSelect) birthGenderSelect.addEventListener('change', saveProfile);
    if (profileNameInput) profileNameInput.addEventListener('input', saveProfile);
    if (birthTimeUnknown) {
      birthTimeUnknown.addEventListener('change', () => {
        syncTimeUnknown();
        saveProfile();
      });
    }
    /* 저장을 누르면 저장하고 시트만 닫는다 (통화는 사용자가 상담에서 직접 건다) */
    if (saveProfileBtn) {
      saveProfileBtn.addEventListener('click', () => {
        saveProfile();
        closeProfileSheet();
      });
    }
    /* 년·월·달력을 바꾸면 윤달 칸과 그 달에 있는 '일'만 다시 맞춘 다음 저장한다 */
    [birthYearSelect, birthMonthSelect, birthCalendarSelect].forEach((el) => {
      if (el) el.addEventListener('change', () => {
        syncBirthFields();
        saveProfile();
      });
    });
    if (birthLeapSelect) {
      birthLeapSelect.addEventListener('change', () => {
        syncBirthDays();
        saveProfile();
      });
    }
    if (birthDaySelect) birthDaySelect.addEventListener('change', saveProfile);
    /* 시만 고르고 분은 비워 두면 00분으로 맞춰 둔다 */
    if (birthHourSelect) {
      birthHourSelect.addEventListener('change', () => {
        if (birthHourSelect.value !== '' && birthMinuteSelect && birthMinuteSelect.value === '') {
          birthMinuteSelect.value = '0';
        }
        saveProfile();
      });
    }
    if (birthMinuteSelect) birthMinuteSelect.addEventListener('change', saveProfile);

    /* 그림 방식 전환: 시작 화면의 두 버튼과 통화 화면의 토글 버튼이 같은 값을 본다 */
    lookToggles.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.lookBtn === 'switch') toggleLook();
        else setLook(btn.dataset.lookBtn);
      });
    });

    /* 마이크: 짧게 탭하면 듣기 시작(이후 무음이 이어지면 자동 전송),
       길게 누르면 예전처럼 누르고 있는 동안 듣고 떼면 보낸다. */
    micBtn.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      micPressAt = Date.now();
      toggleListening();
    });
    micBtn.addEventListener('pointerup', () => {
      const held = micPressAt ? Date.now() - micPressAt : 0;
      micPressAt = 0;
      if (held >= CONFIG.MIC_HOLD_MS && activeRecognition) stopListening();
    });
    micBtn.addEventListener('pointercancel', () => {
      micPressAt = 0;
    });
    micBtn.addEventListener('contextmenu', (event) => event.preventDefault());

    /* 보조기술이 만들어 내는 클릭(포인터 좌표·연속 클릭 횟수가 없는 click)만 따로 받는다 */
    micBtn.addEventListener('click', (event) => {
      if (event.detail !== 0) return;
      toggleListening();
    });

    /* 키보드: 스페이스·엔터도 한 번 누르면 탭처럼 동작한다 */
    micBtn.addEventListener('keydown', (event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (event.repeat) return;
      toggleListening();
    });
    micBtn.addEventListener('keyup', (event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
    });

    /* 문자 입력 */
    textToggle.addEventListener('click', () => {
      if (!callActive) return;
      setComposeOpen(!composeOpen, { focus: !composeOpen });
    });
    textInput.addEventListener('input', syncComposeState);
    composeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      submitText();
    });
    retryBtn.addEventListener('click', retryLastRequest);
    resayBtn.addEventListener('click', resayLastSpeech);

    /* 소리 켜기/끄기 */
    muteBtn.addEventListener('click', () => {
      if (!callActive) return;
      muted = !muted;
      muteBtn.setAttribute('aria-pressed', String(muted));
      muteLabel.textContent = muted ? '꺼짐' : '소리';
      if (muted) {
        cancelSpeech();
        /* 소리를 받아 오는 중에 껐으면 '신령님을 부르는 중'에 머물지 않게 */
        if (state === 'thinking' && !ttsRun && !greetingPending) setState('idle');
      }
    });

    /* 자막 넘침 표시: 스크롤·크기 변화에 맞춰 다시 계산한다 */
    captions.addEventListener('scroll', syncCaptionsOverflow, { passive: true });
    if (typeof window.ResizeObserver === 'function') {
      new ResizeObserver(syncCaptionsOverflow).observe(captions);
    }
    window.addEventListener('resize', syncCaptionsOverflow);

    /* 통화 중 탭을 벗어나면 듣던 말을 정리한다 */
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && activeRecognition) stopListening();
    });
  }

  /* ───────────── 14. 시작 ───────────── */

  /* 가볍게 보기 칩 줄: PC에서는 양옆 화살표로 넘기고, 넘길 칸이 없으면 화살표를 숨긴다 */
  function bindToolRail() {
    const rail = document.getElementById('tool-rail');
    const strip = document.getElementById('tool-strip');
    if (!rail || !strip) return;
    const prev = rail.querySelector('.tool-arrow-prev');
    const next = rail.querySelector('.tool-arrow-next');
    if (!prev || !next) return;

    const sync = () => {
      const max = strip.scrollWidth - strip.clientWidth;
      rail.classList.toggle('is-scrollable', max > 4);
      prev.disabled = strip.scrollLeft <= 2;
      next.disabled = strip.scrollLeft >= max - 2;
    };

    const nudge = (dir) => {
      const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const step = Math.max(160, Math.round(strip.clientWidth * 0.7));
      strip.scrollBy({ left: dir * step, behavior: reduce ? 'auto' : 'smooth' });
    };

    prev.addEventListener('click', () => nudge(-1));
    next.addEventListener('click', () => nudge(1));
    strip.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    if (typeof window.ResizeObserver === 'function') {
      new ResizeObserver(sync).observe(strip);
    }

    sync();
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(sync);
    }
  }

  function init() {
    initJakmyeongPrep();
    mountPortraits();
    mountPhotoRigs();
    bindEvents();
    bindToolRail();

    /* 사진 초상화: 저장해 둔 그림 방식으로 시작하고, 숨쉬기 주기를 무작위로 정하며,
       깜빡임과 미리 디코딩을 걸어 둔다 */
    applyLook(readStoredLook());
    populateBirthSelects();
    applyStoredProfile();
    /* 가볍게 보기(띠 운세·타로 등)에서 index.html#consult로 들어오면 상담 탭을 바로 연다.
       연 뒤 주소의 #consult는 지워 새로고침 때 홈으로 돌아가게 둔다 */
    const fromConsultLink = window.location.hash === '#consult';
    setTab(fromConsultLink ? 'consult' : 'home');
    if (fromConsultLink && window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    loadSajuLib();
    loadLunarCalendar();
    randomizeBreathing();
    warmPhotoLayers();
    startBlinkLoop();
    startGestureLoop();

    if (ttsSupported) {
      refreshVoices();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
      }
    }

    micBtn.disabled = false;
    setState('idle');
    callScreen.dataset.state = 'idle';
    syncConversationLogHint();
  }

  init();
})();
