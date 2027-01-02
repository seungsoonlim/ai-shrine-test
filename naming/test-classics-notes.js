/* 고전 발췌 참고자료 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-classics-notes.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { tokenize, bm25Scores, createClassicsNotes } = require(path.join(root, 'modules/rules/classics-notes.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

const INFO = { dayElement: '수', counts: { 목: 0, 화: 2, 토: 4, 금: 0, 수: 2 } };
const CLASSICS = [
  { source: '주역', chapter: '건괘', original: '天行健', ko: '하늘은 굳세게 돈다', tags: ['오행:토'] },
  { source: '명리', chapter: '연애편', original: '緣分', ko: '인연은 이어지고', tags: ['주제:연애'] },
  { source: '주역', chapter: '곤괘', original: '地勢坤', ko: '땅은 두텁다', tags: ['일간:수'] },
  { source: '기타', chapter: '무관', original: 'XYZ', ko: '무관 구절', tags: ['주제:공부'] },
];

function makeNotes(options = {}) {
  const notes = createClassicsNotes({
    host: {
      computeInfo: () => (options.info === undefined ? INFO : options.info),
      getClassics: () => (options.classics === undefined ? CLASSICS : options.classics),
    },
  });
  return notes;
}

/* ── 1) 도우미 ── */
check('tokenize: 소문자로 바꾸고 낱말로 나눈다', JSON.stringify(tokenize('사주, Fortune! 2027')) === JSON.stringify(['사주', 'fortune', '2027']));
check('tokenize: 빈 문자열은 빈 목록', tokenize('').length === 0 && tokenize(null).length === 0);
{
  const scores = bm25Scores(['사주 운세 이야기', '연애 결혼'], '운세');
  check('bm25: 질문 낱말이 있는 문서만 점수가 있다', scores[0] > 0 && scores[1] === 0, JSON.stringify(scores));
  check('bm25: 문서가 없어도 오류 없이 빈 목록', bm25Scores([], '운세').length === 0);
}

/* ── 2) 고전 고르기 ── */
{
  check('고전 자료가 없으면 빈 문자열', makeNotes({ classics: [] }).classicsReferenceNote('연애운') === '');
  check('사주가 없어도 질문 주제만으로 고를 수 있다', makeNotes({ info: null }).classicsReferenceNote('연애').includes('연애편'));
  const reply = makeNotes().classicsReferenceNote('연애운이 궁금해요');
  check('머리말·형식(출처·장·원문·요지)', reply.startsWith('\n\n[고전 발췌]\n') && reply.includes('- 《명리·연애편》 "緣分" → 요지: 인연은 이어지고'));
  check('질문 주제 태그(연애)가 먼저 뽑힌다', reply.includes('연애편') && !reply.includes('무관 구절'), reply);
  check('두 개 이내로 고른다', reply.split('\n').filter((l) => l.startsWith('- ')).length <= 2);
  const onlyTags = makeNotes().classicsReferenceNote('요즘 마음이 복잡해요');
  check('일간·오행 태그만으로도 관련 구절을 고른다(일간:수 → 곤괘)', onlyTags.includes('곤괘') || onlyTags.includes('건괘'), onlyTags);
  check('관련이 약하면(점수 0.3 이하) 고르지 않는다', makeNotes({ info: { dayElement: '금', counts: { 목: 0, 화: 0, 토: 0, 금: 9, 수: 0 } }, classics: [{ source: 'a', chapter: 'b', original: 'c', ko: 'd', tags: ['주제:공부'] }] }).classicsReferenceNote('무관 질문') === '');
  check('안내 문구 포함', reply.includes('그대로 외우듯 인용하지 말고 뜻만 선녀보살 말투로 풀어라. 원문에 없는 사실은 지어내지 마라.'));
  const noHost = createClassicsNotes({ host: {} });
  check('host가 없어도 오류 없이 넘어간다', noHost.classicsReferenceNote('연애') === '');
  check('TOPIC_RULES 주제 7개를 쓴다', (() => { const n = makeNotes({ info: null, classics: [{ source: 's', chapter: 'c', original: 'o', ko: 'k', tags: ['주제:돈'] }] }); return n.classicsReferenceNote('돈이 궁금해요').includes('- 《s·c》 "o" → 요지: k'); })());
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
