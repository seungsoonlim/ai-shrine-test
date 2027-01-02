/* ai-shrine 모듈화 규칙 검사(외부 패키지 없음). 실행: ai-shrine 폴더에서 `npm run lint`
   규칙은 MODULARITY.md 참고.
   - modules/ 아래 모듈: 400줄 이하, module.exports + AIShrine 네임스페이스, index.html에 로드
   - modules/rules/ 순수 규칙: window·document·localStorage·fetch·Audio·speechSynthesis 등 금지
   - app.js: 기준선(.modularity-baseline.json)보다 줄 수가 늘면 실패 (새 코드는 modules/에) */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const MAX_MODULE_LINES = 400;
const BOUNDARY_RULES = [
  { dir: 'modules/rules/', banned: /\b(window|document|localStorage|sessionStorage|navigator|fetch|XMLHttpRequest|Audio|speechSynthesis|SpeechRecognition|addEventListener)\b/, label: 'DOM/음성/저장/네트워크 금지' },
];

let failed = 0;
const pass = (msg) => console.log(`PASS  ${msg}`);
const fail = (msg) => { console.log(`FAIL  ${msg}`); failed += 1; };

function lineCount(text) {
  if (!text) return 0;
  return text.replace(/\r?\n$/, '').split(/\r?\n/).length;
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const rel = (full) => path.relative(root, full).split(path.sep).join('/');
const indexHtml = fs.existsSync(path.join(root, 'index.html')) ? fs.readFileSync(path.join(root, 'index.html'), 'utf8') : '';
const modulesDir = path.join(root, 'modules');
const moduleFiles = fs.existsSync(modulesDir) ? walk(modulesDir).filter((f) => f.endsWith('.js')) : [];

for (const file of moduleFiles) {
  const name = rel(file);
  const src = fs.readFileSync(file, 'utf8');
  const lines = lineCount(src);
  if (lines > MAX_MODULE_LINES) fail(`${name}: ${lines}줄 — 모듈 상한 ${MAX_MODULE_LINES}줄을 넘음`);
  if (!/module\.exports\s*=/.test(src)) fail(`${name}: module.exports가 없음(Node 테스트에서 require 불가)`);
  if (!/\.AIShrine[A-Za-z0-9_]*\s*=/.test(src)) fail(`${name}: globalThis.AIShrine… 네임스페이스로 공개하지 않음`);
  for (const rule of BOUNDARY_RULES) {
    if (!name.startsWith(rule.dir)) continue;
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    const hit = rule.banned.exec(code);
    if (hit) fail(`${name}: 순수 규칙 모듈에 '${hit[1]}' 사용 금지(${rule.label})`);
  }
  if (indexHtml && !indexHtml.includes(name)) fail(`${name}: index.html에서 불러오지 않음`);
  pass(`${name} (${lines}줄)`);
}

const baselineFile = path.join(root, '.modularity-baseline.json');
let baseline = null;
try {
  baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
} catch (error) {
  fail('.modularity-baseline.json을 읽지 못함');
}
const appFile = path.join(root, 'app.js');
if (fs.existsSync(appFile)) {
  const appLines = lineCount(fs.readFileSync(appFile, 'utf8'));
  if (baseline && typeof baseline['app.js'] === 'number') {
    if (appLines > baseline['app.js']) {
      fail(`app.js: ${appLines}줄 > 기준 ${baseline['app.js']}줄 — app.js를 키우지 말고 modules/에 새 모듈로 넣으세요`);
    } else {
      pass(`app.js (${appLines}줄, 기준 ${baseline['app.js']}줄 — ${baseline['app.js'] - appLines}줄 줄었음)`);
    }
  } else {
    fail('.modularity-baseline.json에 app.js 기준 줄 수가 없음');
  }
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS (modularity)');
process.exit(failed ? 1 : 0);
