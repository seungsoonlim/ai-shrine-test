# ai-shrine 모듈화 규칙

`app.js`가 8천 줄을 넘어가면서 음성·화면·작명 규칙이 섞여 수정 영향 범위를 알기 어려워졌습니다.
아래 규칙으로 **새 코드는 모듈로**, **`app.js`는 점진적으로 줄이는 방향**으로만 바꿉니다.

## 폴더 구조

| 위치 | 책임 | 예 |
|---|---|---|
| `modules/rules/` | **순수 규칙** — DOM·음성·저장·네트워크 없음. 입력 → 출력만 | `pet-color.js` (털색 판별·태그·문구) |
| `modules/speech/` | 음성 인식(STT)·음성 합성(TTS)·마이크·에코 가드 | `tts-player.js` |
| `modules/ui/` | 화면(DOM)·자막·시트·이름 카드·리그 | `today-card.js` |
| `modules/characters/` | 상담 캐릭터 설정·프롬프트 (캐릭터마다 한 파일) | `seonnyeo.js`, `jakmyeong.js` |
| `app.js` | 조립(글루)과 아직 못 옮긴 옛 코드. **줄 수를 늘리지 않는다** | |
| `naming/` | 데이터(`*.json`)와 테스트(`test-*.js`) | |
| `scripts/` | 개발 도구(모듈화 검사) | `check-modularity.js` |

## 규칙

1. **한 파일 = 한 책임, 400줄 이하.** 넘으면 책임을 쪼갠다.
2. **의존 방향은 한쪽.** `rules` ← `speech`/`ui` ← `app.js`. `modules/rules/*.js`에서는
   `window`·`document`·`localStorage`·`fetch`·`Audio`·`speechSynthesis`·`SpeechRecognition`을 쓰지 않는다.
3. **상태는 인자로 받고 반환한다.** 모듈 안에 전역 상태를 두지 않는다. 화면·통화 상태는 `app.js`(앞으로 `state` 객체)가 들고 넘긴다.
4. **공개 API는 한 곳.** 파일 끝에서 `return { ... }`으로 공개할 것만 내보내고, 내부 함수·정규식·매직넘버는 이름 붙인 상수로 숨긴다.
5. **부수효과는 가장자리만.** `fetch`·`Audio`·`speechSynthesis`·DOM·저장은 `speech`/`ui`/`app.js`에서만. 테스트는 순수 규칙 모듈을 직접 `require`하고, 화면·음성은 가짜(fake)로 바꾼다.
6. **테스트는 공개 API 기준.** 새 모듈은 `app.js` 소스에서 정규식으로 뽑지(`extractFn`) 말고 `require('../modules/...')`로 불러 테스트한다. 기존 테스트의 `extractFn`은 옛 코드에만 남긴다.
7. **`app.js` 기준선.** `.modularity-baseline.json`의 `app.js` 줄 수보다 늘어나면 `npm run lint`가 실패한다. 기능 추가는 새 모듈에 넣고, 옮긴 뒤에는 기준선을 내린다.

## 모듈 형식(빌드 없음)

브라우저(GitHub Pages)와 Node 테스트에서 모두 쓰도록 UMD 한 줄 래퍼를 쓴다.

```js
(function attachX(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineX = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildX() {
  'use strict';
  // 순수 함수·상수만
  return { /* 공개 API */ };
});
```

`index.html`에서는 `app.js` **앞에** `<script src="modules/...js?v=1" defer></script>`로 넣고,
`app.js`는 아래처럼 가져다 쓴다.

```js
const { classifyPetRgb, analyzePetPixels, PET_LOOK_TAGS } = globalThis.AIShrinePetColor;
```

## 검사

ai-shrine 폴더에서:

```powershell
npm run lint   # scripts/check-modularity.js — 아래 규칙을 자동 검사
npm test       # naming/test-*.js 전체
```

검사 항목: 모듈 400줄 상한 · `module.exports` + `AIShrine…` 노출 · `rules`의 DOM/음성/저장 금지 ·
`index.html` 로드 여부 · `app.js` 기준선 초과 여부. (커밋 훅의 `check`가 이 두 명령을 자동 실행합니다)

## 첫 추출(완료)

- `modules/rules/pet-color.js` — `rgbToHsl`, `classifyPetRgb`, `analyzePetPixels`, `petPhotoLabelFromTags`,
  `petTagsFromText`, `PET_PALE_TAGS`, `PET_PHOTO_COLOR_CHOICES`, `PET_LOOK_TAGS` (159줄)
- `app.js`는 `globalThis.AIShrinePetColor`를 구조분해로 쓰고, 캔버스만 다루는 `analyzePetImage`는 화면 쪽이라 남겨 뒀다.
- `naming/test-pet-conversation.js`는 이 모듈을 `require`해서 같은 색 판별 테스트를 그대로 돌린다.

## 두 번째 추출(완료)

- `modules/rules/pet-naming.js` — 성격·느낌·사연 해석, 이름 길이·질문 판별, 이름 매칭, 정규식 상수
  (`parsePetPersonality`·`petPersonalityPhrase`·`petSoftMood`·`parsePetVibe`·`petMatchTags`·`petStoryHint`·
  `petTagPhrase`·`petConditionLookTags`·`petTextMentionsName`·`petIsSuitabilityQuestion`·`petFindItem`·
  `petMoodMatchesText`·`petStoryMatchesItem`·`petFindConditionMatches`·`petParseLengthCap`·
  `petIsRecommendRequest`·`petIsQuestionText`·`petIsFoodNameQuestion`·`detectPetKind` 등 300줄).
- 상태가 필요한 함수는 **상태를 인자로** 받게 바꿨다: `petFindConditionMatches(..., { kind, maxNameLength })`,
  `petIsRecommendRequest(text, recommendedFor)`. `petMaxNameLength`·`namingRecommendedFor`를 모듈이 직접 읽지 않는다.
- `pet-color.js`(Node `require`/브라우저 `globalThis.AIShrinePetColor`)를 이 모듈이 가져다 쓴다.
- `app.js` 8007→7800줄, `.modularity-baseline.json`을 7800으로 내렸다.
- `naming/test-pet-conversation.js`는 `pet-color.js`와 `pet-naming.js`를 모두 `require`하고, app.js에서 남은 함수만 뽑는다.

## 세 번째 추출(완료 — 상태 한 객체)

- `modules/rules/pet-candidates.js` (229줄) — `buildPetNameCandidates`·`petReasonOptions`·`petReasonFor`·
  `buildPetDirectReply`·`petAppearanceLabel`·`petLookTags`·`petPreviewChips`. 상태(state)를 인자로 받는다.
- `modules/rules/pet-session.js` (369줄) — `createPetState`·`resetPetState`·`petNextQuestion`·`petPersonalityAck`·
  `buildPetQuestionReply`·`petQuestionChips`·`petSuitabilityAnswer`·`petFoodSuperstitionAnswer`·`petTurnResult`.
- app의 흩어진 `petChatStage`·`petPersonality`·`petVibe`·`petAppearanceTags`·`petStory`·`petShownNames`·
  `petLastRecommended`·`petMaxNameLength`·`petSkipped` 변수를 **`petState` 객체 하나**로 합쳤다
  (`recommendedFor`·`offset` 포함). `resetPetState(petState)`로 초기화하고, 모듈은 이 객체만 읽고 고친다.
- `app.js` 7800→7296줄, 기준선 7296. `hasBatchim`·`PET_SUBJECT_RE`는 `pet-naming.js`로 이동.
- `index.html`은 `pet-color → pet-naming → pet-candidates → pet-session → app.js` 순서로 불러온다.
- 테스트 가짜 앱은 모듈 4개를 `require`하고 `createPetState()` 상태를 넘겨 그대로 105검사를 돌린다.

## 네 번째 추출(완료 — 음성 첫 조각)

- `modules/speech/echo-guard.js` — 자기 목소리 인식 방지 상태 기계 `createEchoGuard({ guardMs, now, setTimer, clearTimer, canSchedule, canListen, onAutoListen })`.
  `blocks({ ttsActive, fromUser })`·`armAfterSpeech()`·`resetGuard()`·`scheduleAfterSpeech()`·`clear()`만 공개하고,
  시계·타이머·조건은 app이 함수로 주입한다(모듈은 window·DOM을 직접 쓰지 않음).
- app의 `echoGuardUntil`·`autoListenTimer` 변수와 `clearAutoListen`·`echoBlocksListening`·`scheduleAutoListenAfterSpeech` 함수를 삭제하고
  `echoGuard = createEchoGuard({...})` 하나로 대체. `app.js` 7296→7279줄, 기준선 7279.
- `naming/test-echo-guard.js`는 app 소스에서 함수를 뽑지 않고 이 모듈을 직접 `require`해 가짜 시계·타이머로 검사한다.
- `index.html`은 `... → pet-session → echo-guard → app.js` 순서로 불러온다.

## 다섯 번째 추출(완료 — 음성 글 다듬기)

- `modules/speech/speech-text.js` — `speakableText(text, hanjaMap)`(119/109 읽기·한자 독음·마크다운/이모지 정리),
  `splitSentences(text, longChars)`(짧은 토막 합치기·긴 문장 나누기), `pauseAfter(part, baseMs)`,
  `fixSttText(text)`·`STT_FIXES`(받아쓰기 보정), `hanjaReadingForSpeech(block, map)`. 순수 함수라 Node 테스트가 직접 `require`한다.
- app은 `speakableText`·`splitSentences`·`pauseAfter`·`fixSttText`를 얇게 감싸 `CONFIG` 값과 `namingDataCache.hanja`만 넘긴다.
  `app.js` 7279→7199줄, 기준선 7199. 테스트 `naming/test-speech-text.js` 추가(`npm test`에 포함).

## 여섯 번째 추출(완료 — 신경망 TTS 오디오 캐시)

- `modules/speech/neural-tts.js` — `createNeuralTts({ ttsUrl, audioFactory, getVoiceProfile, isMuted, getParts })`.
  `urlFor`·`prefetch`(문장별 미리 받기·중복 방지)·`take`(캐시에서 꺼내거나 새로 만들기)·`clear`·`size`.
  Audio 생성·목소리 프로필·음소거·문장 나누기는 app이 함수로 넣어 주고, 모듈은 `window`/`Audio`를 직접 쓰지 않는다.
- app의 `neuralPrefetch` Map과 `neuralTtsUrl`·`prefetchNeuralSpeech`·`clearNeuralPrefetch`·`takeNeuralAudio` 구현을 이 모듈로 옮기고
  같은 이름의 얇은 래퍼만 남겼다. `app.js` 7199→7174줄, 기준선 7174. 테스트 `naming/test-neural-tts.js` 추가(`npm test`에 포함).

## 일곱 번째 추출(완료 — TTS 목소리 고르기)

- `modules/speech/voice-picker.js` — `KOREAN_VOICE_PRIORITY`·`koreanVoiceScore(voice)`·`pickKoreanVoice(voices)`(순수 함수).
  목록에서 `ko`/`ko-KR` 목소리만 골라 온라인·신경망(Natural) 우선순위 점수가 가장 높은 하나를 고르고, 점수가 같으면 `ko-KR`을 고른다.
- app의 `refreshVoices`(브라우저 API)만 남기고 `pickKoreanVoice()`는 목록을 넘기는 래퍼로 바꿨다.
  `app.js` 7174→7144줄, 기준선 7144. 테스트 `naming/test-voice-picker.js` 추가(`npm test`에 포함).

## 여덟 번째 추출(완료 — STT 결과 모으기·무음 타이머)

- `modules/speech/stt-input.js` — `collectRecognitionResults(results)`(SpeechRecognition 결과에서 최종·중간 문장과 합친 `liveText`),
  `createSilenceTimer({ setTimeoutFn, clearTimeoutFn, onSilence })`(`arm`·`clear`·`hasPending`).
- app의 `sttSilenceTimer` 변수와 `clearSttSilenceTimer`·`armSttSilenceTimer` 함수를 지우고 `sttSilence` 하나로 대체,
  `recognition.onresult`의 결과 집계 반복문은 `collectRecognitionResults` 호출로 바꿨다.
  `app.js` 7144→7124줄, 기준선 7124. 테스트 `naming/test-stt-input.js` 추가(`npm test`에 포함).

## 아홉 번째 추출(완료 — TTS 문장 계획)

- `modules/speech/tts-utterance.js` — `buildUtterancePlan(part, index, { rate, pitch })`(문장 차례에 따른 높낮이·속도 흔들기,
  몸짓, 안전장치 시간), `gestureForPart(part)`(물음표 → tilt, 느낌표 → nod), `neuralGuardMs(text)`.
- `speakNextPart`·`speakNeural`의 높낮이/속도 계산·몸짓 판단·안전장치 시간을 이 모듈 호출로 바꿨다.
  `app.js` 7124→7126줄(계산이 함수 호출로 바뀌며 2줄 늘었고 기준선 7126), 테스트 `naming/test-tts-utterance.js` 추가(`npm test`에 포함).

## 열 번째 추출(완료 — TTS 발화 묶음 정리)

- `modules/speech/tts-run.js` — `detachUtterance(utterance)`, `clearRunTimers(run, clearTimeoutFn)`,
  `releaseRunMedia(run, { revokeObjectUrl })`, `notifyRunDone(run)`, `notifySpeechStart(run)`.
  타이머와 URL 해제는 app이 함수로 주입한다.
- app에서 이 다섯 함수 구현을 지우고 얇은 래퍼(타이머·`URL.revokeObjectURL` 주입)만 남겼다.
  `app.js` 7126→7054줄, 기준선 7054. 테스트 `naming/test-tts-run.js` 추가(`npm test`에 포함).

## 열한 번째 추출(완료 — STT 오류 문구)

- `modules/speech/stt-input.js`에 `sttErrorMessage(code, copy)`(오류 코드 → 안내 문구)와 `sttNeedsCompose(code)`(권한·장치 오류면 문자 입력창을 연다) 추가.
- app의 `onerror` 분기와 `onend` 입력창 조건을 이 함수 호출로 바꿨다. `app.js` 7054→7050줄, 기준선 7050.
- `index.html`의 `stt-input.js` 버전을 `?v=2`로 올렸다(모듈 내용이 바뀌어 캐시 갱신).

## 열두 번째 추출(완료 — TTS 재생 상태 기계)

- `modules/speech/tts-player.js` — `createTtsPlayer(host)`: `speak(text, token, onDone, options)`·`cancelSpeech()`·`isActive()`.
  `speakNeural`(신경망 문장 오디오 이어 읽기·브라우저 목소리 대체)·`speakNextPart`(브라우저 목소리 문장 읽기)·`advanceSpeech`·`finishSpeech`·
  `cancelSpeech` 흐름 전체를 옮겼고, `tts-run.js`·`tts-utterance.js`를 가져다 쓴다.
- 브라우저 API(`speechSynthesis`·`SpeechSynthesisUtterance`·타이머·URL 해제)와 화면 콜백(상태·입모양·몸짓·첫 소리·echo guard·인식 중단)은
  app이 `createTtsPlayer({...})`의 host로 주입한다. app은 `speak`·`cancelSpeech` 얇은 래퍼만 남기고,
  바깥 코드의 `ttsRun` 검사는 `ttsPlayer.isActive()`로 바꿨다.
- `app.js` 7050→6817줄, 기준선 6817. 테스트 `naming/test-tts-player.js` 추가(가짜 host로 음소거·토큰 불일치·브라우저 재생·취소·신경망·인사 종료 흐름 검사).

## 열세 번째 추출(완료 — STT 수명주기)

- `modules/speech/stt-controller.js` — `createSttController(host)`: `begin({ fromUser })`·`abort()`·`stop()`·`toggle()`·`resay()`·`isListening()`.
  인식기 생성·`ko-KR` 고정·결과/오류 처리·무음 타이머·onend 전달·인사 이어말 대기·다시 말하기 흐름 전체를 옮겼고,
  `stt-input.js`(결과 집계·무음 타이머·오류 문구)를 가져다 쓴다.
- 브라우저 `SpeechRecognition`·화면 자막·상태·echo 가드·통화 콜백은 app이 host로 주입한다. app엔 `beginListening`·`abortActiveRecognition`·
  `stopListening`·`toggleListening`·`resayLastSpeech` 얇은 래퍼만 남기고, 바깥의 `activeRecognition` 검사는 `sttController.isListening()`으로 교체.
- `app.js` 6817→6687줄, 기준선 6687. 테스트 `naming/test-stt-controller.js` 추가(가짜 인식기·host로 begin/결과/오류/echo/TTS 먼저 중단/토글/다시 말하기/무음 타이머/abort/stop 검사).

## 열네 번째 추출(완료 — 화면 첫 조각, 입 모양 타임라인)

- `modules/ui/mouth-timeline.js` — `buildMouthQueue(text)`(한글 중성·받침·문장부호·공백 → 입 파츠 이름·지속 시간·원문 위치),
  `findMouthIndex(queue, charIndex)`(브라우저 음성 글자 경계에 맞는 위치), `mouthEntryAtRatio(queue, ratio)`(신경망 오디오 재생 비율에 맞는 입 모양).
  상수 `VOWEL_MOUTH`·`LIP_ONSET`·`LIP_CODA`·`MOUTH_MS`도 함께 옮겼다.
- app의 `buildMouthQueue`·입 모양 상수 정의를 지우고 모듈 호출로 바꿨다. `app.js` 6687→6641줄, 기준선 6641.
  테스트 `naming/test-mouth-timeline.js` 추가(`npm test`에 포함).

## 열다섯 번째 추출(완료 — 화면: 빠른 답변 칩)

- `modules/ui/quick-replies.js` — `createQuickReplies({ container, doc, isCallActive, isSpeaking, cancelSpeech, onPreview, onCard, onSend })`의
  `show(options)`·`hide()`. 문자열/객체 옵션 → 버튼 그리기, 불러보기·이름 카드·문자 보내기 클릭 처리, 통화 중이 아니면 무시.
- app의 `showQuickReplies`·`hideQuickReplies` 구현을 지우고 이 컨트롤러의 래퍼로 바꿨다. `app.js` 6641→6625줄, 기준선 6625.
  테스트 `naming/test-quick-replies.js` 추가(`npm test`에 포함).

## 열여섯 번째 추출(완료 — 화면: 자막)

- `modules/ui/captions.js` — `createCaptions({ doc, els, copy, sttSupported })`:
  `renderPlain`·`renderAnswerText`(109/119 전화 링크)·`renderAnswer`(안전 안내·떠오름)·`beginTurn`·`restoreInterim`·`showError`·`hideError`·`setHeard`·`syncOverflow`·`scrollTop`.
- app의 자막 함수 구현(`renderPlainSubtitle`·`renderAnswerText`·`replaySubtitleReveal`·`renderAnswer`·`beginTurn`·`restoreCaptionAfterInterim`·
  `showError`·`hideErrorBox`·`setHeard`·`syncCaptionsOverflow`·`scrollCaptionsTop`)을 이 모듈 호출 래퍼로 바꿨다.
  `app.js` 6625→6546줄, 기준선 6546. 테스트 `naming/test-captions.js` 추가(`npm test`에 포함).

## 열일곱 번째 추출(완료 — 화면: 털색 보정 버튼)

- `modules/ui/pet-color-picker.js` — `createPetColorPicker({ doc, els, choices, getPhoto, labelForTags })`의 `renderColors()`·`updateTraits()`.
  색 버튼 8개(+얼룩 무늬) 그리기·선택 표시, 색/얼룩 클릭 시 사진의 `tags`·`label` 갱신과 판별 문구("(맞나요? 다르면 눌러서 고쳐요)") 갱신.
- app의 `renderJakmyeongPetColors`·`updateJakmyeongPetTraits` 구현을 지우고 이 컨트롤러 래퍼로 바꿨다.
  `app.js` 6546→6521줄, 기준선 6521. 테스트 `naming/test-pet-color-picker.js` 추가(`npm test`에 포함).

## 열여덟 번째 추출(완료 — 화면: 이름 카드 시트 열기·선택 칩)

- `modules/ui/name-card-sheet.js` — `createNameCardSheet({ doc, els, getCards, resetIndex, getIndex, setIndex, onRenderCard })`의 `show()`·`hide()`·`renderPicks()`.
  카드가 있을 때만 시트를 열고 첫 카드로 돌린 뒤 칩을 그리며, 칩 클릭 시 선택 이동·`aria-pressed` 갱신·캔버스 다시 그리기 호출.
- app의 `openNameCardSheet`·`closeNameCardSheet`·`renderNameCardPicks` 구현을 지우고 이 컨트롤러 래퍼로 바꿨다.
  `app.js` 6521→6515줄, 기준선 6515. 테스트 `naming/test-name-card-sheet.js` 추가(`npm test`에 포함).

## 열아홉 번째 추출(완료 — 화면: 이름 카드 캔버스)

- `modules/ui/name-card-canvas.js` — `canvasRoundRect(ctx, ...)`·`drawWrappedText(ctx, ...)`(순수 그리기 도우미)와
  `createNameCardRenderer({ canvas, getCard, getSummary, ImageCtor }).render()`(종이 바탕·테두리·사진/名 표식·이름·뜻·이유·꼬리말).
- app의 `canvasRoundRect`·`drawWrappedText`·`renderNameCard` 구현을 지우고 렌더러 래퍼로 바꿨다(저장·공유 `saveNameCard`는 app에 유지).
  `app.js` 6515→6406줄, 기준선 6406. 테스트 `naming/test-name-card-canvas.js` 추가(`npm test`에 포함).

## 스무 번째 추출(완료 — 화면: 이름 카드 저장·공유)

- `modules/ui/name-card-save.js` — `createNameCardSaver({ canvas, getCard, doc, navigatorObj, FileCtor, URLUtil, setTimer }).save()`.
  캔버스 → PNG blob, 공유 가능하면 파일 공유(취소 시 중단), 아니면 링크 클릭으로 내려받고 10초 뒤 오브젝트 URL 해제.
- app의 `saveNameCard` 구현을 지우고 이 saver 래퍼로 바꿨다. `app.js` 6406→6396줄, 기준선 6396.
  테스트 `naming/test-name-card-save.js` 추가(`npm test`에 포함).

## 스물한 번째 추출(완료 — 화면: 탭 전환)

- `modules/ui/tabs.js` — `createTabs({ buttons, panels, tabNames, getActiveTab, setActiveTab, onRendered }).setTab(name, options)`.
  탭 버튼 `aria-selected`·`tabIndex`·포커스와 패널 표시/스크롤(`keepScroll`)을 맞추고, 모르는 탭이면 `home`으로 간다.
- app의 `setTab` 구현을 지우고 이 모듈 래퍼로 바꿨다(탭별 렌더 콜백은 app이 넘김). `app.js` 6396→6395줄, 기준선 6395.
  테스트 `naming/test-tabs.js` 추가(`npm test`에 포함).

## 스물두 번째 추출(완료 — 화면: 프로필 시트 열기·닫기)

- `modules/ui/profile-sheet.js` — `createProfileSheet({ els, requestFrame, docContains }).open(opener)/close()/isOpen()`.
  배경·시트 표시, `aria-expanded`·`aria-hidden`, 열 때 연도 선택칸(없으면 닫기 버튼)로 초점 이동, 닫을 때 열었던 버튼(문서에 없으면 프로필 칩)으로 초점 복귀.
- app의 `sheetReturnFocus` 변수와 `openProfileSheet`·`closeProfileSheet` 구현을 지우고 모듈 래퍼로 바꿨다.
  `app.js` 6395→6388줄, 기준선 6388. 테스트 `naming/test-profile-sheet.js` 추가(`npm test`에 포함).

## 스물세 번째 추출(완료 — 화면: 작명 시작 시트)

- `modules/ui/jakmyeong-sheet.js` — `createJakmyeongSheet({ els, onStart }).open(mode)/close()/start()/getMode()`.
  모드(사람/반려동물)에 따라 제목·안내·이름/반려동물 칸·전화 버튼 문구를 바꾸고, 시작 시 시트를 닫고 모드를 콜백으로 넘긴다.
- app의 `jkSheetMode` 변수와 `openJkSheet`·`closeJkSheet`·`startJakmyeongFromSheet` 구현을 지우고 모듈 래퍼로 바꿨다.
  `app.js` 6388→6390줄(설정 코드로 2줄 증가), 기준선 6390. 테스트 `naming/test-jakmyeong-sheet.js` 추가(`npm test`에 포함).

## 스물네 번째 추출(완료 — 화면: 기록 탭 목록)

- `modules/ui/record-list.js` — `createRecordList({ els, doc, getList, formatTime }).render()`.
  대화록이 없으면 안내 한 줄, 있으면 최근 것부터 시간·인사 표시·'나'의 말·캐릭터 답·오류 안내를 목록으로 그린다.
- app의 `renderRecordList` 구현을 지우고 이 모듈 래퍼로 바꿨다. `app.js` 6390→6373줄, 기준선 6373.
  테스트 `naming/test-record-list.js` 추가(`npm test`에 포함).

## 스물다섯 번째 추출(완료 — 화면: 프로필 칩)

- `modules/ui/profile-chip.js` — `profileChipLabel(profile)`(이름 → 생년월일/음력/윤달 → "생년월일 넣기" 순서로 문구 결정)과
  `createProfileChip({ els, getProfile }).render()`(`has-profile` 클래스·글자 갱신).
- app의 `renderProfileChip` 구현을 지우고 이 모듈 래퍼로 바꿨다. `app.js` 6373→6362줄, 기준선 6362.
  테스트 `naming/test-profile-chip.js` 추가(`npm test`에 포함).

## 스물여섯 번째 추출(완료 — 화면: 홈 사주 요약)

- `modules/ui/home-saju.js` — `createHomeSaju({ els, doc, elementMeta, parsePillars, parseLuckTerms, currentLuckTerm }).render(info)`.
  4주 칩(일주 강조·빠진 주 표시), 일간 오행 설명, 많은/없는 오행, 대운(지금이 4번째 이상이면 앞 대운과 지금), 올해 세운·오늘 일진을 그린다.
- app의 `renderHomeSaju` 구현을 지우고 이 모듈 래퍼로 바꿨다. `app.js` 6362→6297줄, 기준선 6297.
  테스트 `naming/test-home-saju.js` 추가(`npm test`에 포함).

## 스물일곱 번째 추출(완료 — 화면: 사주 탭 그리기)

- `modules/ui/saju-tab.js` — `createSajuTab({ els, doc, elementMeta, elementOrder, parsePillars, parseLuckTerms, currentLuckTerm, hasBirthDate, isSajuLibReady, getProfile, getNowYear }).render(info)`.
  빈 안내 3가지(생년월일 없음/로딩/실패), 음력→양력 안내, 4주+십신+12운성, 일주, 일간 오행, 오행 막대·요약, 십신, 대운 칸(지금 강조·안내), 세운·오늘 일진을 그린다.
- app의 `renderSajuTab` 구현을 지우고 이 모듈 래퍼로 바꿨다. `app.js` 6297→6165줄, 기준선 6165.
  테스트 `naming/test-saju-tab.js` 추가(`npm test`에 포함).

## 스물여덟 번째 추출(완료 — 화면: 오늘의 운세 카드)

- `modules/ui/today-card.js` — `createTodayCard({ els, doc, host }).render()`.
  날짜 글자 갱신, 불러오는 중 문구, 생일 유무에 따른 제목·문구, 관계 문구 5가지, 고정색·피할 색·오늘의 색 목록(스와치·태그·안내), 코디·자리·시간·숫자·한마디, 행동 버튼 콜백을 처리한다.
- app의 `renderToday` 구현을 지우고 이 모듈 래퍼로 바꿨다(날짜·음력 계산, 사주·색 해석, 행동 버튼은 host로 주입).
  `app.js` 6165→6025줄, 기준선 6025. 테스트 `naming/test-today-card.js` 추가(`npm test`에 포함).

## 스물아홉 번째 추출(완료 — 화면: 관상 시트)

- `modules/ui/gwan-sheet.js` — `createGwanSheet({ els, doc, host }).open()/close()/takeShot()/setStatus()/isOpen()`.
  카메라 준비 중·권한 거절 안내, 얼굴 감지 모델 미리 불러오기, 촬영(캔버스 그리기 → 비트맵 → 비율 측정 → 요약), 촬영 후 시트 닫고 카메라 정지, 얼굴 못 찾음 재시도 안내.
- app의 `setGwanStatus`·`stopGwanCamera`·`closeGwanSheet`·`openGwanSheet`·`takeGwanShot` 구현과 `gwanStream` 변수를 지우고 이 모듈 래퍼로 바꿨다.
  `app.js` 6025→5969줄, 기준선 5969. 테스트 `naming/test-gwan-sheet.js` 추가(`npm test`에 포함).

## 서른 번째 추출(완료 — 화면: 손님 정보 입력 칸)

- `modules/ui/profile-form.js` — `createProfileForm({ els, host })`의 `populate()/syncLeapField()/syncTimeUnknown()/syncBirthFields()/syncBirthDays()/save()/apply()`.
  년·월·일·시·분 목록 채우기, 음력 윤달 칸 표시, 시간 모름 잠금, 월별 일수(음력 29/30일), 프로필 저장·불러오기.
- app의 `pad2`·`hasLeapMonth`·`lunarMonthDayCount`·`birthDayCount`·`syncLeapField`·`syncTimeUnknown`·`syncBirthFields`·`syncBirthDays`·`populateBirthSelects`·`saveProfile`·`applyStoredProfile` 구현을 지우고 이 모듈 래퍼로 바꿨다(음력 달력·저장소는 host로 주입).
  `app.js` 5969→5889줄, 기준선 5889. 테스트 `naming/test-profile-form.js` 추가(`npm test`에 포함).

## 서른한 번째 추출(완료 — 화면: 작명 준비 입력)

- `modules/ui/jakmyeong-prep.js` — `createJakmyeongPrep({ els, doc, host })`의 `init()/renderHanja()/onNameInput()/onPetPhotoChange()/clearPetPhoto()`.
  이름 입력 디바운스(220ms) → 한자 목록 그리기·글자 선택/해제·저장·힌트, 반려동물 사진 읽기·특징 저장·미리보기·털색 칸 갱신·지우기, 초기화와 이벤트 묶기.
- app의 `renderJakmyeongPrepHanja`·`onJakmyeongNameInput`·`onJakmyeongPetPhotoChange`·`clearJakmyeongPetPhoto`·`initJakmyeongPrep` 구현과 `jkPrepNameTimer` 변수를 지우고 이 모듈 래퍼로 바꿨다(데이터 불러오기·이름 해석·저장소·사진 읽기는 host로 주입).
  `app.js` 5889→5835줄, 기준선 5835. 테스트 `naming/test-jakmyeong-prep.js` 추가(`npm test`에 포함).

## 서른두 번째 추출(완료 — 화면: 오늘 해 볼 일·듣기 버튼)

- `modules/ui/today-actions.js` — `pickActions(element, dayIndex)`·`ACTION_BY_ELEMENT`와
  `createTodayActions({ els, doc, host }).render()/toggle()/start()/stop()/isPlaying()`.
  오행별 행동 4개를 날짜 번호로 3개 돌려 그리기·체크 저장, 방울 소리 → 1.3초 뒤 신경망 TTS(실패 시 브라우저 TTS) → 끝나면 멈춤, 버튼 문구/상태 전환.
- app의 `ACTION_BY_ELEMENT`·`pickActions`·`todayDoneKey`·`readTodayDone`·`writeTodayDone`·`setTodayListenState`·`stopTodayListen`·`speakBrowserToday`·`startTodayListen`·`toggleTodayListen`·`renderTodayActions` 구현과 `todayListen*` 변수를 지우고 이 모듈 래퍼로 바꿨다.
  `app.js` 5835→5664줄, 기준선 5664. 테스트 `naming/test-today-actions.js` 추가(`npm test`에 포함).

## 서른세 번째 추출(완료 — 화면·기록: 대화록)

- `modules/ui/conversation-log.js` — `formatLogTime(iso)`와 `createConversationLog({ els, host })`의 `read()/append(entry)/markSessionDuration()/formatList()/exportLog()/clear()/syncHint()`.
  대화 기록 추가(최대 300개)·세션/캐릭터/시각, 통화 시간 붙이기, 전체 내보내기(파일 이름·10초 뒤 주소 해제·다운로드 미지원 시 새 탭), 두 번 눌러 지우기, 남은 개수 안내.
- app의 `readConversationLog`·`formatLogTime`·`syncConversationLogHint`·`appendConversationLog`·`markSessionDuration`·`formatConversationLog`·`exportConversationLog`·`clearConversationLog` 구현과 `clearArmedUntil` 변수를 지우고 이 모듈 래퍼로 바꿨다.
  `app.js` 5664→5593줄, 기준선 5593. 테스트 `naming/test-conversation-log.js` 추가(`npm test`에 포함).

## 서른네 번째 추출(완료 — 화면: 리그 동작 클립·몸짓)

- `modules/ui/rig-motion.js` — `GESTURE_GAP_MS`·`GESTURE_ALIASES`·상황별 몸짓 목록·`pickRandom`·`normalizeClipTrack`·`evalClipTrack`(키프레임 곡선)과
  `createMotionController({ host }).clipTracks()/stopMotionClip()/playMotionClip()/playGesture()/startGestureLoop()/stopGestureLoop()`.
  클립 재생(프레임마다 자세 적용·끝나면 원래 자세), 0.9초 간격·신내림 중 차단, 7~14초마다 상황별 몸짓 반복.
- app의 `MOTION_CLIPS`·`GESTURE_*`·`IDLE/LISTEN/SPEAK/THINK_GESTURES`·`pickRandom`·`normalizeClipTrack`·`clipTracks`·`evalClipTrack`·`clipTargets`·`clearClipPose`·`stopMotionClip`·`applyClipPose`·`playMotionClip`·`playGesture`·`startGestureLoop` 구현과 `gestureTimer`·`lastGestureAt`·`clipRaf`·`clipTrackCache` 변수를 지우고 이 모듈 래퍼로 바꿨다.
  `app.js` 5593→5456줄, 기준선 5456. 테스트 `naming/test-rig-motion.js` 추가(`npm test`에 포함).

## 서른다섯 번째 추출(완료 — 캐릭터: 선녀보살·작명 선생)

- `modules/characters/seonnyeo.js` — 선녀보살 설정(`id`·이름·도장·분야·한 줄 소개·`prompt` v13·목소리·리그·상태 문구 덮어쓰기 빈 표).
- `modules/characters/jakmyeong.js` — 작명 선생 설정(사람 프롬프트 v3·반려동물 전용 `petPrompt`·인사말 3개·생각 중 상태 문구 3종 덮어쓰기).
- app의 `PROMPT_VERSION`·`SYSTEM_PROMPT`·`JAKMYEONG_SYSTEM_PROMPT`·`JAKMYEONG_PET_PROMPT`·`CHARACTERS` 정의를 지우고 두 캐릭터 모듈을 합쳐 `CHARACTERS`를 만들었다
  (`seonnyeo`에는 `CONFIG.OPENERS`를 붙임). `statusTextFor`·`dockHintFor`·`micAriaFor`의 `jakmyeong` 분기를 캐릭터 모듈의 덮어쓰기 표 조회로 바꿨다.
  `app.js` 5456→5249줄, 기준선 5249. 테스트 `naming/test-characters.js` 추가(`npm test`에 포함).

## 서른여섯 번째 추출(완료 — 규칙: 사주 계산)

- `modules/rules/saju.js` — `twelveStage(dayStem, branch)`와 `computeSaju({ profile, sajuLib, lunarCalendar, today })`.
  12운성 표·십이지 동물·오행 색, 음력→양력 변환(윤달), 시각 모름 처리(정오 계산·시주 제외), 오행 개수, 십신(일간 제외·중복 제거), 대운 12개, 세운·오늘 일진, 4주 상세.
- app의 `STAGE_ORDER`·`STAGE_START`·`YANG_STEMS`·`BRANCH_ORDER`·`BRANCH_ANIMAL`·`ELEMENT_ANIMAL_COLOR`·`twelveStage`·`computeSajuInfo` 구현을 지우고 이 모듈 래퍼로 바꿨다.
  `app.js` 5249→5102줄, 기준선 5102. 테스트 `naming/test-saju.js` 추가(`npm test`에 포함).

## 서른일곱 번째 추출(완료 — 규칙: 작명 글자)

- `modules/rules/naming-text.js` — 성씨·본관 한자 표(`SURNAME_HANJA`·`SURNAME_CLAN`), `detectClanInText`·`detectSurnameInText`(본관·성씨 찾기),
  `normalizeJakmyeongSpeech`(받아쓰기 보정), `surnameOptions`(성씨 한자 후보 + 획수·뜻·오행), `initialConsonantOf`·`soundElementOf`(초성·소리오행), `MEANING_HINTS`, `PURE_NAME_RE`.
- app의 `SURNAME_HANJA`·`SURNAME_PATTERN`·`SURNAME_CLAN`·`HANGUL_INITIALS`·`detectClanInText`·`normalizeJakmyeongSpeech`·`detectSurnameInText`·`surnameOptions`·`initialConsonantOf`·`soundElementOf`·`MEANING_HINTS`·`PURE_NAME_RE` 정의를 지우고 이 모듈에서 꺼내 쓰도록 바꿨다.
  `app.js` 5102→4966줄, 기준선 4966. 테스트 `naming/test-naming-text.js` 추가(`npm test`에 포함).

## 서른여덟 번째 추출(완료 — 규칙: 위험 문구·감정 추정)

- `modules/rules/safety.js` — `SAFETY_RULES`·`RISK_RULES`·`detectSafety(text)`(urgent/expert/null)·`riskNoteFor(text)`(주제별 지시)·`riskIdsFor(text)`.
- `modules/rules/emotion.js` — `EMOTIONS`·`EMOTION_RULES`·`deriveEmotion(text, safety)`(점수 추정)와
  `createEmotionController({ host }).apply(next, force)`(최소 점수·12초 유지·두 배 넘게 강하면 즉시 변경·표정 바꿀 때 몸짓 한 번).
- app의 `EMOTIONS`·`EMOTION_RULES`·`SAFETY_RULES`·`RISK_RULES`·`detectSafety`·`riskNoteFor`·`riskIdsFor`·`EMOTION_HOLD_MS`·`EMOTION_MIN_SCORE`·`emotionHold`·`deriveEmotion`·`applyEmotion` 구현을 지우고 이 모듈로 바꿨다.
  `app.js` 4966→4877줄, 기준선 4877. 테스트 `naming/test-emotion-safety.js` 추가(`npm test`에 포함).

## 서른아홉 번째 추출(완료 — 규칙: 사람 작명 후보·직접 답변)

- `modules/rules/naming-candidates.js` — `NAMING_ELEMENT_ORDER`·`neededElementsFromSaju`·`namingGenderContext`·`namingAgeBand`·
  `buildNameCandidates`(성씨 한자·이름 두 글자·오행/뜻/성별/세대/사격 점수·offset 회전)·`buildNamingDirectReply`(추천 문장, 순우리말/한자 없는 이름 후보 함수는 인자로 받음)·`formatGrid`·`candidateLines`.
- app의 위 구현을 지우고 이 모듈에서 꺼내 쓰도록 바꿨다(`buildNamingDirectReply`는 순우리말·한자 없는 이름 후보 함수를 붙이는 얇은 래퍼).
  `app.js` 4877→4710줄, 기준선 4710. 테스트 `naming/test-naming-candidates.js` 추가(`npm test`에 포함).

## 마흔 번째 추출(완료 — 화면: 아바타 리그 장착·표정)

- `modules/ui/rig-mount.js` — `createRigMounter({ doc, photoEls, callPhotoEl, getActiveCharacter, onBellVideoPlaying })`.
  파츠 좌표(`RIG_PARTS`)·표정 세트(`RIG_EXPRESSIONS`)·캐시 버전, `applyRigExpression`(말하는 중이 아닐 때만 입 변경), `createRigLayer`·`createLayerFrom`,
  `mountSeonnyeoRig`(선녀보살 파츠 24종 + 방울 영상 2종 등록)·`mountJakmyeongRig`(작명 선생 얼굴 7종·입 7종)·`mountCallRig`·`mountPhotoRigs`·`clearBellVideosFor`·`bellVideos`.
- app의 `RIG_CANVAS`·`RIG_PARTS`·`RIG_EXPRESSIONS`·`RIG_PART_VERSIONS`·`BELL_VIDEO_URL`·`BELL_TRANCE_VIDEO_URL`·`bellVideos`·`rigExpression`·`applyRigExpression`·`createRigLayer`·`clearBellVideosFor`·`mountSeonnyeoRig`·`createLayerFrom`·`mountJakmyeongRig`·`mountCallRig`·`mountPhotoRigs` 구현을 지우고 이 모듈로 바꿨다.
  `app.js` 4710→4471줄, 기준선 4471. 테스트 `naming/test-rig-mount.js` 추가(`npm test`에 포함).

## 마흔한 번째 추출(완료 — 화면: 입 모양 루프·소품)

- `modules/ui/rig-mouth.js` — `createMouthLoop({ host }).start()/stop()/resetTimeline()/syncToChar()/showProp()/hideProp()/setPart()/setNeuralPending()/setNeuralPlaying()/setFallbackText()/clearAudio()`.
  글자 타임라인·신경망 TTS 오디오 위치(45ms 간격)·브라우저 TTS 경계 알림으로 입 파츠 바꾸기, 문장 끝나면 다문 입, 움직임 줄이기면 다문 입 고정, 소품(방울) 잠깐 들어 보이기.
- app의 `mouthTimer`·`propTimer`·`mouthSpeechText`·`mouthAudio`·`mouthAudioPending`·`mouthQueue`·`mouthQueueSource`·`mouthQueueIndex` 변수와 `ensureMouthQueue`·`syncMouthToChar`·`hideProp`·`showProp`·`resetMouthTimeline`·`stopMouthLoop`·`stepMouth`·`startMouthLoop` 구현을 지우고 이 모듈 래퍼·TTS 콜백(`setPart` 등)으로 바꿨다.
  `app.js` 4471→4375줄, 기준선 4375. 테스트 `naming/test-rig-mouth.js` 추가(`npm test`에 포함).

## 마흔두 번째 추출(완료 — 화면: 그림 방식 전환)

- `modules/ui/portrait-look.js` — `normalizeLook(value)`와 `createPortraitLook({ shell, toggles, storageKey, host }).read()/apply()/set()/toggle()/get()`.
  저장된 그림 방식 읽기(실패 시 새 이미지), 셸 `data-look`·전환 버튼 라벨·선택 버튼 `aria-pressed`, 바꿀 때 저장.
- app의 `LOOK_STORAGE_KEY`·`LOOK_PHOTO`·`LOOK_INK`·`look`·`normalizeLook`·`readStoredLook`·`applyLook`·`setLook`·`toggleLook` 구현을 지우고 이 모듈 래퍼로 바꿨다.
  `app.js` 4375→4355줄, 기준선 4355. 테스트 `naming/test-portrait-look.js` 추가(`npm test`에 포함).

## 마흔세 번째 추출(완료 — 화면: 깜빡임·숨쉬기)

- `modules/ui/rig-idle.js` — `BLINK_MS`·`BREATHE_SEC`·`randomBetween`과
  `createRigIdle({ photoEls, host }).startBlinkLoop()/randomizeBreathing()/scheduleBlink()/stopBlinkLoop()`.
  3~6초마다 120ms 눈 감기(가만히 있을 때도 계속), 초상화마다 4~6초 숨쉬기 주기·마이너스 지연, 움직임 줄이기면 깜빡이지 않음.
- app의 `BLINK_MS`·`BREATHE_SEC`·`randomBetween`·`blinkTimer`·`blinkOffTimer`·`scheduleBlink`·`startBlinkLoop`·`randomizeBreathing` 구현을 지우고 이 모듈 래퍼로 바꿨다.
  `app.js` 4355→4332줄, 기준선 4332. 테스트 `naming/test-rig-idle.js` 추가(`npm test`에 포함).

## 마흔네 번째 추출(완료 — 화면: 방울 영상·소리·신내림)

- `modules/ui/bell-stage.js` — `BELL_SHOW_MS` 등 연출 상수와
  `createBellStage({ host }).playBellVideo()/hideBellVideo()/onBellVideoPlaying()/ringBell()/beginPossession()/endPossession()/startBellSound()/stopBellSound()`.
  방울 영상 재생·실패 시 소리 fallback·1.8초 늦음 fallback·영상 시작 기준 소리 예약, 신내림 흔들림 타이머·방울 소품.
- app의 `playBellVideo`·`hideBellVideo`·`clearBellSoundFallback`·`scheduleBellSound`·`onBellVideoPlaying`·`stopBellSound`·`startBellSound`·`ringBell`·`endPossession`·`beginPossession` 구현과 `bellSound*`·`possessionTimer` 변수를 지우고 이 모듈 래퍼로 바꿨다.
  `app.js` 4332→4235줄, 기준선 4235. 테스트 `naming/test-bell-stage.js` 추가(`npm test`에 포함).

## 마흔다섯 번째 추출(완료 — 규칙: 사주·신년·토정 참고자료)

- `modules/rules/saju-notes.js` — `SAJU_QUESTION_RE`·`TOPIC_RULES`·`NEWYEAR_QUESTION_RE`·`TOJEONG_QUESTION_RE`와
  `createSajuNotes({ host }).guestProfileNote()/sajuReferenceNote()/newyearReferenceNote()/tojeongReferenceNote()`.
  손님 정보 문구, 해석 카드 태그 점수로 최대 4개 고르기(경량 RAG), 2027 신년운세(일간·원국 지지·절기월·입춘 전 안내), 토정비결(괘·근거·쉬운 요약·총운·이번 달 운·보정 표시·안내 문구).
- app의 `SAJU_QUESTION_RE`·`TOPIC_RULES`·`NEWYEAR_QUESTION_RE`·`TOJEONG_QUESTION_RE`·`guestProfileNote`·`sajuReferenceNote`·`newyearReferenceNote`·`tojeongReferenceNote` 구현을 지우고 이 모듈 래퍼로 바꿨다(`loadTojeongData`는 app 유지).
  `app.js` 4235→4073줄, 기준선 4073. 테스트 `naming/test-saju-notes.js` 추가(`npm test`에 포함).

## 마흔여섯 번째 추출(완료 — 규칙: 오늘의 기운 데이터·고르기)

- `modules/rules/today-luck.js` — 오행 색(`COLOR_BY_ELEMENT`)·관계(상생·상극·이전·극하는 오행)·자리(`PLACE_BY_ELEMENT`·`PLACE_TIPS`)·시진(`TIME_BY_ELEMENT`)·한마디(`WORD_BY_ELEMENT`)·숫자(`NUMBER_BY_ELEMENT`)·오행 뜻(`ELEMENT_META`),
  `pickTimeSlot`·`pickPlace`·`pickWord`·`pickNumbers`·`todayDayIndex`, `todayTimeInfo`·`todayPlaceInfo`·`coordiLine`, 받침 조사(`hasFinalConsonant`·`euroRo`·`eunNeun`).
- app의 위 상수·함수 정의를 지우고 이 모듈에서 꺼내 쓰도록 바꿨다(`todayColorInfo`·`colorNote`는 사주 라이브러리를 쓰므로 app 유지).
  `app.js` 4073→3844줄, 기준선 3844. 테스트 `naming/test-today-luck.js` 추가(`npm test`에 포함).

## 마흔일곱 번째 추출(완료 — 규칙: 고전 발췌 참고자료)

- `modules/rules/classics-notes.js` — `tokenize`·`bm25Scores`(아주 작은 BM25 검색)와 `createClassicsNotes({ host }).classicsReferenceNote(question)`.
  사주·질문 주제 태그(주제 가중치 2.5) + BM25 점수로 고전 구절을 두 개 이내로 고르고, 점수 0.3 이하·자료 없음이면 빈 문자열.
- app의 `tokenize`·`bm25Scores`·`classicsReferenceNote` 구현을 지우고 이 모듈 래퍼로 바꿨다.
  `app.js` 3844→3783줄, 기준선 3783. 테스트 `naming/test-classics-notes.js` 추가(`npm test`에 포함).

## 마흔여덟 번째 추출(완료 — 화면·자료: 작명 자료 불러오기)

- `modules/ui/naming-data.js` — `FILES`·`EMPTY_DATA`와 `createNamingLoader({ host }).load()/reset()/getCache()`.
  `naming/hanja.json`·`suri81.json`·`sound.json`·`given-names.json`·`pet-names.json`을 한 번만 받아 캐시(한자·수리·소리·이름·순우리말·한자 없는 이름·반려동물 이름), 일부 실패·빈 응답·모양이 다르면 기본값으로 대신.
- app의 `namingDataPromise` 변수와 `loadNamingData` 구현을 지우고 이 모듈 래퍼로 바꿨다(`namingDataCache`는 `onLoaded`로 동기화).
  `app.js` 3783→3771줄, 기준선 3771. 테스트 `naming/test-naming-data.js` 추가(`npm test`에 포함).

## 마흔아홉 번째 추출(완료 — 규칙: 오늘의 색 결정)

- `modules/rules/today-color.js` — `createTodayColor({ host }).todayColorInfo(info)/colorNote()`.
  가장 적은 오행(필요한 오행)과 오늘 일진 오행의 관계(같음·북돋움·역방향·누름·눌림)로 입기 좋은 색·피할 색을 정하고, 자리·시간·숫자·한마디와 함께 프롬프트용 `[오늘의 색]` 문장을 만든다.
- app의 `todayColorInfo`·`colorNote` 구현을 지우고 이 모듈 래퍼로 바꿨다(만세력 라이브러리·오늘 입력·사주는 host 주입).
  `app.js` 3771→3706줄, 기준선 3706. 테스트 `naming/test-today-color.js` 추가(`npm test`에 포함).

## 쉰 번째 추출(완료 — 규칙: 작명 준비 저장소·이름 해석)

- `modules/rules/naming-prep.js` — `parsePrepName(raw)`(통화 전 이름을 성씨/이름으로), `hanjaOptionsForSyllable(...)`(성씨는 성씨 한자, 이름 음절은 자주 쓰는 한자 우선·획수 순·8개까지),
  `createPrepStore({ storageKey, host }).read()/save(patch)`(이름·한자 8자 제한, 일부만 고치면 유지, 저장소 오류면 기본값).
- app의 `readJakmyeongPrep`·`saveJakmyeongPrep`·`parsePrepName`·`hanjaOptionsForSyllable` 구현을 지우고 이 모듈 래퍼로 바꿨다(저장소 접근은 host 주입).
  `app.js` 3706→3677줄, 기준선 3677. 테스트 `naming/test-naming-prep.js` 추가(`npm test`에 포함). `test-forget-name.js`는 모듈 함수를 샌드박스에 주입하도록 수정.

## 쉰한 번째 추출(완료 — 규칙: 순우리말·한자 없는 이름 후보)

- `modules/rules/naming-candidates.js`에 `buildPureNameCandidates(data, ctx, offset)`·`buildPlainNameCandidates(data, ctx, offset)`(성별·세대·뜻 점수, offset 회전, 4개까지)·`buildPlainNameMentionReply(item)`을 합쳤다.
  `buildNamingDirectReply`는 이제 후보 함수를 인자로 받지 않고 모듈 안에서 바로 부른다.
- app의 `buildPureNameCandidates`·`buildPlainNameCandidates`·`buildPlainNameMentionReply` 구현과 `buildNamingDirectReply` 래퍼를 지우고 모듈에서 바로 꺼내 쓴다.
  `app.js` 3677→3622줄, 기준선 3622. `naming/test-naming-candidates.js`에 두 후보 함수·언급 답변 검사 추가, `naming-candidates.js?v=2`로 캐시 갱신.

## 쉰두 번째 추출(완료 — 규칙: 관상 비율·요약)

- `modules/rules/gwan.js` — 얼굴 점 표(`GWAN_P`·`GWAN_BROW`·`GWAN_EYE`)·특징 문구(`GWAN_FEATURES`)·얼굴형(`GWAN_TYPES`)과
  `createGwanRules({ host }).gwanBandFor()/gwanFaceType()/gwanMeasure()/gwanSummaryFromRatios()`.
  얼굴 점 좌표 → 비율 10가지(삼정·얼굴 세로가로·눈·코·입·턱·눈썹), 기준표 백분위로 높음/보통/낮음 → 얼굴형(목·화·토·금·수) → 한 문장 관상 요약(특징 2개까지).
- app의 `GWAN_P`·`GWAN_BROW`·`GWAN_EYE`·`GWAN_FEATURES`·`GWAN_TYPES`·`gwanBandFor`·`gwanFaceType`·`gwanMeasure`·`gwanSummaryFromRatios` 구현을 지우고 이 모듈 래퍼로 바꿨다(기준표 `GWANSANG_NORMS`는 host 주입, `gwanNote`는 app 유지).
  `app.js` 3622→3542줄, 기준선 3542. 테스트 `naming/test-gwan.js` 추가(`npm test`에 포함).

## 쉰세 번째 추출(완료 — 화면·개인정보: 통화 뒤 이름·한자 지우기)

- `modules/ui/privacy-cleanup.js` — `createPrivacyCleanup({ host }).forgetStoredRealName()`.
  프로필·작명 준비 저장소에서 이름·한자 비우기(생년월일·종류 유지), 대화록·지난 통화 기억·메모리 대화 기록의 이름을 ○○로 가리기, 화면 입력칸 정리·요약 비우기·뒤처리 콜백.
- app의 `forgetStoredRealName` 구현을 지우고 이 모듈 래퍼로 바꿨다. `app.js` 3542→3482줄, 기준선 3482. 테스트 `naming/test-privacy-cleanup.js` 추가(`npm test`에 포함), `test-forget-name.js`는 모듈 함수를 샌드박스에 주입하도록 수정.

## 리팩터링 절차

1. 기능 변경과 리팩터링을 **다른 커밋**으로 나눈다.
2. 한 번에 **한 모듈**만 옮긴다(다음 후보: 음성 엔진을 `modules/speech/tts-player.js`(TTS 재생·취소·문장 넘기기)와 `modules/speech/stt-controller.js`(인식 시작·중지·무음 타이머)로 나눠 주입식 어댑터로 옮기고, 그다음 화면(DOM)을 `modules/ui/`로).
3. `app.js`에는 호출부만 남기고, 옮긴 함수를 삭제한 뒤 `.modularity-baseline.json`을 새 줄 수로 내린다.
4. 테스트를 모듈 직접 `require`로 바꾸고 `node --check`·`npm run lint`·`npm test`를 통과시킨다.
5. `index.html` 버전(`app.js?v=`)·모듈 버전을 올려 배포하고 라이브에서 확인한다.

## 쉰네 번째 추출(완료 — 규칙: 사주 명식 나누기·대운 칸·생년월일 확인)

- `modules/rules/saju.js`에 `parsePillars(info)`·`parseLuckTerms(luckText)`·`currentLuckTerm(terms, profile, nowYear)`·`hasBirthDate(profile)`을 합쳤다(228줄).
- app의 `parsePillars`·`parseLuckTerms`·`currentLuckTerm`·`hasBirthDate` 구현을 지우고 모듈에서 꺼내 쓰도록 바꿨다(`saju.js?v=2`).
  `app.js` 3482→3435줄, 기준선 3435. 테스트 `naming/test-saju.js`에 도우미 검사 추가.
