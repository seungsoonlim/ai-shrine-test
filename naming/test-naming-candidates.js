/* 사람 작명 후보·직접 답변 규칙 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-naming-candidates.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const {
  NAMING_ELEMENT_ORDER, neededElementsFromSaju, namingGenderContext, namingAgeBand,
  buildNameCandidates, buildPureNameCandidates, buildPlainNameCandidates, buildPlainNameMentionReply,
  buildNamingDirectReply, formatGrid, candidateLines,
} = require(path.join(root, 'modules/rules/naming-candidates.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

const HANJA = {
  金: { w: 8, m: ['쇠'], j: '금' },
  鄭: { w: 19, m: ['나라'], j: '화' },
  丁: { w: 2, m: ['고무래'], j: '화' },
  瑞: { w: 13, m: ['상서'], j: '금' },
  俊: { w: 9, m: ['준걸'], j: '화' },
  智: { w: 12, m: ['지혜'], j: '화' },
  秀: { w: 7, m: ['빼어날'], j: '목' },
};
const suri = Array.from({ length: 81 }, () => ({ class: '평', name: '평' }));
[[20, '길'], [21, '길'], [16, '길'], [29, '길'], [19, '길'], [18, '길'], [14, '길'], [26, '길']].forEach(([n, cls]) => { suri[n - 1] = { class: cls, name: `${cls}칸` }; });
suri[27] = { class: '반길', name: '반길칸' };

const DATA = {
  hanja: HANJA,
  suri,
  sound: { choseong: { byConsonant: { ㅅ: '금', ㅈ: '화', ㅎ: '수' } } },
  given: [
    { name: '서준', g: 'm', era: 'modern', pop: 1, hanja: [['瑞', '俊']] },
    { name: '지우', g: 'f', era: 'modern', pop: 0.5, hanja: [['智', '秀']] },
    { name: '하은', g: 'u', era: 'any', hanja: [['瑞', '秀']] },
    { name: '준', g: 'm', era: 'modern', hanja: [['俊']] },
    { name: '심화', g: 'm', era: 'modern', hanja: [['秀', '秀']] },
  ],
  pure: [
    { name: '하늘', mood: '맑은', g: 'u', era: 'any' },
    { name: '가온', mood: '가운데', g: 'u', era: 'modern' },
    { name: '바다', mood: '넓은', g: 'm', era: 'any' },
  ],
  plain: [
    { name: '이든', mood: '믿음', g: 'u', era: 'modern', kind: '기독교' },
    { name: '루아', mood: '빛', g: 'f', era: 'modern', kind: '지음' },
    { name: '시안', mood: '편안', g: 'm', era: 'any', kind: '외래' },
  ],
};

const hints = [[/밝/, /상서|빛/]];
const baseCtx = () => ({ avoid: [], gender: '', ageBand: '', hints });

/* ── 1) 오행 보충 ── */
{
  check('오행 순서는 목화토금수', NAMING_ELEMENT_ORDER.join('') === '목화토금수');
  check('빠진 오행이 있으면 그 오행만 돌려준다', JSON.stringify(neededElementsFromSaju({ counts: { 목: 0, 화: 2, 토: 1, 금: 1, 수: 2 } })) === JSON.stringify(['목']));
  check('빠진 오행이 없으면 가장 적은 오행', JSON.stringify(neededElementsFromSaju({ counts: { 목: 1, 화: 1, 토: 3, 금: 2, 수: 4 } })) === JSON.stringify(['목', '화']));
  check('사주 정보가 없으면 빈 목록', neededElementsFromSaju(null).length === 0 && neededElementsFromSaju({}).length === 0);
}

/* ── 2) 성별·세대 문맥 ── */
{
  check('"딸" → f, "아들" → m', namingGenderContext('딸 이름이요', null) === 'f' && namingGenderContext('아들 이름이요', null) === 'm');
  check('말에 없으면 프로필 성별을 쓴다', namingGenderContext('이름 지어 주세요', { gender: 'female' }) === 'f' && namingGenderContext('이름 지어 주세요', { gender: 'male' }) === 'm');
  check('모르면 빈 값', namingGenderContext('이름 지어 주세요', {}) === '');
  const nowYear = new Date().getFullYear();
  check('프로필 나이로 세대 구분', namingAgeBand('', { date: `${nowYear - 50}-01-01` }) === 'older' && namingAgeBand('', { date: `${nowYear - 25}-01-01` }) === 'young');
  check('말의 단서로 세대 구분', namingAgeBand('환갑 넘었어요', null) === 'older' && namingAgeBand('아기 이름이에요', null) === 'young' && namingAgeBand('이름 지어 주세요', null) === '');
}

/* ── 3) 후보 고르기 ── */
{
  const res = buildNameCandidates(DATA, '김', ['목'], baseCtx(), 0, '金');
  check('성씨 한자 후보: 김 → 金', res.primary && res.primary.hanja === '金' && res.primary.strokes === 8 && res.alternates.length === 0);
  check('두 글자 이름만 후보(한 글자 "준" 제외)', res.candidates.length === 3 && res.candidates.every((c) => c.name.length === 2));
  const first = res.candidates[0];
  check('후보 항목: 이름·전체·한자·성씨 한자·글자·소리·사격', first.full === `김${first.name}` && first.surnameHanja === '金' && first.hanja.length === 2 && first.chars.length === 2 && first.sound.length === 2 && first.grids.length === 4, JSON.stringify(first).slice(0, 200));
  check('사격 네 격(원격·형격·이격·정격)과 81수리 이름', first.grids.map((g) => g.label).join() === '원격,형격,이격,정격' && typeof first.grids[0].n === 'number' && first.grids[0].name.length > 0);
  check('소리오행: 초성 ㅅ → 금', (() => { const c = res.candidates.find((x) => x.name === '심화'); return Boolean(c) && c.sound[0].initial === 'ㅅ' && c.sound[0].element === '금' && c.sound[1].element === '수'; })());
  check('선호 성씨 한자(丁)를 맨 앞으로', (() => { const r = buildNameCandidates(DATA, '정', ['목'], baseCtx(), 0, '丁'); return r.primary.hanja === '丁' && r.alternates.some((a) => a.hanja === '鄭'); })());
  check('모르는 성씨면 빈 결과', (() => { const r = buildNameCandidates(DATA, '없음', ['목'], baseCtx()); return r.primary === null && r.candidates.length === 0 && r.alternates.length === 0; })());
  check('성별 조건: f면 m 이름을 뺀다', (() => { const r = buildNameCandidates(DATA, '김', [], { ...baseCtx(), gender: 'f' }); return r.candidates.every((c) => c.gender !== 'm'); })());
  check('피할 글자가 들어간 이름은 뺀다', (() => { const r = buildNameCandidates(DATA, '김', [], { ...baseCtx(), avoid: ['서'] }); return r.candidates.every((c) => !c.name.includes('서')); })());
  check('피할 글자가 뜻에 들어간 한자 조합도 뺀다', (() => { const r = buildNameCandidates(DATA, '김', [], { ...baseCtx(), avoid: ['지혜'] }); return !r.candidates.some((c) => c.hanja === '智秀'); })());
  check('offset으로 다음 후보를 돌려 보여 준다', (() => {
    const a = buildNameCandidates(DATA, '김', ['목'], baseCtx(), 0).candidates.map((c) => c.name).join();
    const b = buildNameCandidates(DATA, '김', ['목'], baseCtx(), 1).candidates.map((c) => c.name).join();
    const c = buildNameCandidates(DATA, '김', ['목'], baseCtx(), 2).candidates.map((c) => c.name).join();
    return a !== b && b !== c && a.split(',').length === 3;
  })());
  check('같은 이름은 가장 높은 점수 한 조합만 남는다', (() => {
    const data = JSON.parse(JSON.stringify(DATA));
    data.given.push({ name: '서준', g: 'm', era: 'modern', pop: 0, hanja: [['智', '秀']] });
    const r = buildNameCandidates(data, '김', ['목'], baseCtx());
    const names = r.candidates.map((c) => c.name);
    return new Set(names).size === names.length;
  })());
  check('나이·수리 점수가 반영된다(세대별 점수 차이)', (() => {
    const young = buildNameCandidates(DATA, '김', ['목'], { ...baseCtx(), ageBand: 'young' }).candidates;
    const older = buildNameCandidates(DATA, '김', ['목'], { ...baseCtx(), ageBand: 'older' }).candidates;
    const ys = young.find((c) => c.name === '심화');
    const os = older.find((c) => c.name === '심화');
    return ys && os && ys.score > os.score;
  })());
}

/* ── 4) 직접 답변 ── */
{
  const res = buildNameCandidates(DATA, '김', ['목'], baseCtx(), 0, '金');
  const info = { counts: { 목: 0, 화: 2, 토: 1, 금: 1, 수: 2 } };
  const reply = buildNamingDirectReply({ surname: '김', candidates: res.candidates, info, hints, hintText: '밝은 느낌', ctx: baseCtx(), wantsPure: false, wantsPlain: false, data: DATA, offset: 0 });
  check('추천 문장: 성씨 인사·이유·후보별 풀이·81수리 안내', reply.startsWith('김씨시군요, 사주에 목 기운이 없어서') && reply.includes('원하신 밝 느낌도 살폈어요') && reply.includes('(金') && reply.includes('기운을 채우고') && reply.includes('81수리는 참고예요.'), reply.slice(0, 120));
  check('사격이 모두 길이면 "사격 네 격이 모두 길해요"', (() => {
    const allGood = res.candidates.find((c) => c.grids.every((g) => g.cls === '길'));
    if (!allGood) return true;
    return reply.includes('사격 네 격이 모두 길해요');
  })());
  check('한 격만 흉하면 그 격 이름을 짚는다', (() => {
    const fake = { ...res.candidates[0], grids: [
      { label: '원격', n: 1, cls: '흉' }, { label: '형격', n: 2, cls: '길' }, { label: '이격', n: 3, cls: '길' }, { label: '정격', n: 4, cls: '길' },
    ], hanja: '瑞俊', chars: [{ ch: '瑞', m: ['상서'], j: '금' }, { ch: '俊', m: ['준걸'], j: '화' }], full: '김서준' };
    const r = buildNamingDirectReply({ surname: '김', candidates: [fake], info: null, hints: [], hintText: '', ctx: baseCtx(), wantsPure: false, wantsPlain: false, data: DATA });
    return r.includes('사격은 원격 1만 흉하고 나머지는 길해요') && r.includes('사주 오행이 고루 있어서');
  })());
  check('반길·흉이 섞이면 격 목록을 그대로 보여 준다', (() => {
    const fake = { ...res.candidates[0], grids: [
      { label: '원격', n: 1, cls: '반길' }, { label: '형격', n: 2, cls: '길' }, { label: '이격', n: 3, cls: '흉' }, { label: '정격', n: 4, cls: '길' },
    ], hanja: '瑞俊', chars: [{ ch: '瑞', m: ['상서'], j: '금' }, { ch: '俊', m: ['준걸'], j: '화' }], full: '김서준' };
    const r = buildNamingDirectReply({ surname: '김', candidates: [fake], info: null, hints: [], hintText: '', ctx: baseCtx(), wantsPure: false, wantsPlain: false, data: DATA });
    return r.includes('원격 1 반길') && r.includes('이격 3 흉');
  })());
  check('현재 이름(개명)이면 이름님으로 시작', (() => {
    const r = buildNamingDirectReply({ surname: '김', candidates: res.candidates, info, hints, hintText: '', ctx: baseCtx(), wantsPure: false, wantsPlain: false, data: DATA, currentName: '김철수', currentHanja: '金哲秀' });
    return r.startsWith('김철수(金哲秀)님,');
  })());
  check('후보가 없으면 빈 문자열', buildNamingDirectReply({ surname: '김', candidates: [], info, hints: [], hintText: '', ctx: baseCtx(), wantsPure: false, wantsPlain: false, data: DATA }) === '');
  check('순우리말 요청: data.pure 후보로 문장을 만든다', (() => {
    const r = buildNamingDirectReply({ surname: '김', candidates: [], info: null, hints: [], hintText: '', ctx: baseCtx(), wantsPure: true, wantsPlain: false, data: DATA });
    return r.includes('순우리말 이름은 한자가 없어') && r.includes('하늘(맑은), 가온(가운데), 바다(넓은)를 추천해요'), r;
  })());
  check('순우리말 후보가 없으면 빈 문자열', buildNamingDirectReply({ surname: '김', candidates: [], info: null, hints: [], hintText: '', ctx: baseCtx(), wantsPure: true, wantsPlain: false, data: { ...DATA, pure: [] } }) === '');
  check('한자 없는 이름 요청: data.plain 후보로 문장을 만든다', (() => {
    const r = buildNamingDirectReply({ surname: '김', candidates: [], info: null, hints: [], hintText: '', ctx: baseCtx(), wantsPure: false, wantsPlain: true, data: DATA });
    return r.includes('한자 없이 쓰는 이름은') && r.includes('이든(믿음), 루아(빛), 시안(편안)을 추천해요'), r;
  })());
  check('받침에 맞춰 조사를 붙인다', (() => {
    const withBatchim = { ...DATA, pure: [{ name: '별', mood: '', g: 'u', era: 'any' }] };
    const noBatchim = { ...DATA, pure: [{ name: '바다', mood: '', g: 'u', era: 'any' }] };
    const r1 = buildNamingDirectReply({ surname: '김', candidates: [], info: null, hints: [], hintText: '', ctx: baseCtx(), wantsPure: true, wantsPlain: false, data: withBatchim });
    const r2 = buildNamingDirectReply({ surname: '김', candidates: [], info: null, hints: [], hintText: '', ctx: baseCtx(), wantsPure: true, wantsPlain: false, data: noBatchim });
    return r1.includes('별(순우리말)을 추천해요') && r2.includes('바다(순우리말)를 추천해요');
  })());
  /* ── 4-2) 순우리말·한자 없는 이름 후보 고르기 ── */
  check('순우리말 후보: 성별에 맞는 이름만·뜻을 괄호에', (() => {
    const list = buildPureNameCandidates(DATA, { ...baseCtx(), gender: 'f' });
    return !list.some((x) => x.startsWith('바다')) && list.every((x) => /\(.+\)$/.test(x));
  })());
  check('순우리말 후보: offset으로 다음 이름을 돌려 보여 준다', (() => {
    const a = buildPureNameCandidates(DATA, baseCtx(), 0);
    const b = buildPureNameCandidates(DATA, baseCtx(), 1);
    return a[0] !== b[0] && b[0] === a[1];
  })());
  check('순우리말 후보: 목록이 없으면 빈 목록', buildPureNameCandidates({ ...DATA, pure: [] }, baseCtx()).length === 0);
  check('한자 없는 이름 후보: 뜻·종류가 있어도 이름만 먼저', (() => {
    const list = buildPlainNameCandidates(DATA, { ...baseCtx(), gender: 'm' });
    return list.some((x) => x.startsWith('시안')) && !list.some((x) => x.startsWith('루아')) && buildPlainNameCandidates({ ...DATA, plain: [] }, baseCtx()).length === 0;
  })());
  check('한자 없는 이름 언급 답변: 종류별 이름·조사', (() => {
    const a = buildPlainNameMentionReply({ name: '이든', mood: '믿음', kind: '기독교' });
    const b = buildPlainNameMentionReply({ name: '루아', mood: '빛', kind: '지음' });
    const c = buildPlainNameMentionReply({ name: '시안', mood: '편안', kind: '외래' });
    const d = buildPlainNameMentionReply(null);
    return a.includes('이든은 한자 없이 쓰는 기독교·성경 이름이에요') && b.includes('루아는 한자 없이 쓰는 새로 지은 한글 이름이에요') && c.includes('시안은 한자 없이 쓰는 외래 이름이에요') && d === '';
  })());
}

/* ── 5) 격 표시·후보 요약 ── */
{
  check('formatGrid: 81수리 안으로 들어가면 화살표 표시', formatGrid({ label: '원격', raw: 21, n: 21, cls: '길', name: '두목운' }) === '원격 21 길(두목운)' && formatGrid({ label: '원격', raw: 82, n: 1, cls: '흉', name: '기두운' }) === '원격 82→1 흉(기두운)');
  const res = buildNameCandidates(DATA, '김', ['목'], baseCtx(), 0, '金');
  const lines = candidateLines(res.candidates);
  check('후보 요약: 3줄, 번호·이름·한자·성씨·소리오행·사격·길흉 개수', lines.length === 3 && lines[0].startsWith('- 후보 1: 김') && lines[0].includes('성씨 金(쇠, 8획, 자원오행 금)') && lines[0].includes('소리오행') && lines[0].includes('사격') && lines[0].includes('81수리 길'), lines[0]);
  check('후보가 없으면 빈 목록', candidateLines([]).length === 0);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
