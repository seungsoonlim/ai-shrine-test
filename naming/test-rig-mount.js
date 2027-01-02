/* 리그 장착 모듈 검사. 실행: ai-shrine 폴더에서 `node naming/test-rig-mount.js` */
const path = require('path');

const root = path.join(__dirname, '..');
const { createRigMounter } = require(path.join(root, 'modules/ui/rig-mount.js'));

let failed = 0;
function check(label, cond, extra) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + (extra || '')}`);
  if (!cond) failed++;
}

function el(tag) {
  const classes = new Set();
  const listeners = {};
  return {
    tag, className: '', dataset: {}, style: {}, children: [], attrs: {}, src: '', alt: '', muted: false, playsInline: false,
    preload: '', draggable: true, decoding: '', width: 0, height: 0, fetchPriority: '',
    classList: {
      add: (c) => classes.add(c), remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c), list: () => [...classes],
    },
    appendChild(child) { this.children.push(child); return child; },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    setAttribute(k, v) { this.attrs[k] = v; },
    querySelector(sel) {
      const target = sel.replace('.', '');
      const walk = (n) => {
        for (const c of n.children || []) {
          if ((c.className || '').split(' ').includes(target)) return c;
          const r = walk(c);
          if (r) return r;
        }
        return null;
      };
      return walk(this);
    },
    dispatch(type, ev) { (listeners[type] || []).forEach((fn) => fn(ev)); },
    classes,
  };
}

function makePortrait() {
  const rootEl = el('div');
  const frame = el('div');
  frame.className = 'photo-frame';
  rootEl.children.push(frame);
  return rootEl;
}

function makeEnv(options = {}) {
  const doc = { createElement: (tag) => el(tag) };
  const photoEls = [makePortrait(), makePortrait()];
  const callPhotoEl = makePortrait();
  const stats = { playing: 0 };
  const rig = createRigMounter({
    doc, photoEls, callPhotoEl,
    getActiveCharacter: () => ({ rig: options.rig || 'seonnyeo' }),
    onBellVideoPlaying: () => { stats.playing += 1; },
  });
  return { rig, doc, photoEls, callPhotoEl, stats };
}

const imgs = (node) => {
  const out = [];
  const walk = (n) => { if (n.tag === 'img') out.push(n); (n.children || []).forEach(walk); };
  walk(node);
  return out;
};
const videos = (node) => {
  const out = [];
  const walk = (n) => { if (n.tag === 'video') out.push(n); (n.children || []).forEach(walk); };
  walk(node);
  return out;
};

/* ── 1) 선녀보살 리그 장착 ── */
{
  const env = makeEnv();
  const rootEl = env.photoEls[0];
  const frame = rootEl.children[0];
  env.rig.mountSeonnyeoRig(rootEl);
  check('프레임을 비우고 캐릭터 표시를 단다', rootEl.dataset.character === 'seonnyeo' && frame.children.length > 0);
  const frameImgs = imgs(frame);
  const firstImg = frameImgs[0];
  check('맨 앞 배경: bg.webp·크기·좌표·우선 로딩', firstImg.dataset.rig === 'bg' && firstImg.src === 'assets/rig/bg.webp' && firstImg.width === 756 && firstImg.height === 1344 && firstImg.style.left === '0.000%' && firstImg.fetchPriority === 'high', JSON.stringify({ src: firstImg.src, l: firstImg.style.left }));
  check('상반신 묶음(rig-upper)과 머리 묶음(rig-head)이 있다', Boolean(frame.querySelector('.rig-upper')) && Boolean(frame.querySelector('.rig-head')) && frame.querySelector('.rig-upper').children[frame.querySelector('.rig-upper').children.length - 1].className === 'rig-head');
  const parts = frameImgs.map((i) => i.dataset.rig).filter(Boolean);
  check('표정·입·머리카락 파츠가 모두 있다', ['bg', 'neck', 'torso', 'hair-back', 'head', 'eye-white', 'iris', 'eyes-half', 'eyes-smile', 'eyes-closed', 'brows-laugh', 'brows-worry', 'brows-serious', 'mouth-small', 'mouth-mid', 'mouth-wide', 'mouth-o', 'mouth-u', 'mouth-smile', 'hair-side', 'hair-front', 'rest', 'bellpose', 'arm-bell'].every((name) => parts.includes(name)), parts.join(','));
  check('바뀐 조각에는 캐시 버전이 붙는다', frameImgs.find((i) => i.dataset.rig === 'arm-bell').src === 'assets/rig/arm-bell.webp?v=7' && frameImgs.find((i) => i.dataset.rig === 'rest').src === 'assets/rig/rest.webp?v=2');
  check('좌표 비율: 머리 y=211 → 15.7%', frameImgs.find((i) => i.dataset.rig === 'head').style.top === `${((211 / 1344) * 100).toFixed(3)}%`);
  const vs = videos(frame);
  check('방울 영상 2종이 붙는다(무음·인라인·재생완료시 표시 제거)', vs.length === 2 && vs[0].src === 'assets/video/bell-shake-v5.mp4' && vs[1].src === 'assets/video/bell-trance-v1.mp4' && vs[0].muted === true && vs[0].playsInline === true && vs[0].attrs.playsinline === '' && vs[0].attrs['aria-hidden'] === 'true');
  check('방울 영상 목록에 등록된다', env.rig.bellVideos.length === 2 && env.rig.bellVideos[0].el === rootEl && env.rig.bellVideos[0].kind === 'open' && env.rig.bellVideos[1].kind === 'trance');
  vs[0].dispatch('playing', { fake: true });
  check('영상이 재생 시작하면 app 콜백을 부른다', env.stats.playing === 1);
  rootEl.classList.add('is-bell-video');
  vs[0].dispatch('ended');
  check('영상이 끝나면 방울 표시 클래스를 뗀다', !rootEl.classList.contains('is-bell-video') && !rootEl.classList.contains('is-trance-video'));
  check('촛불 장식 2개', frame.children.filter((c) => (c.className || '').includes('candle-glow')).length === 2);
  check('기본 표정·소품·깜빡임 상태', rootEl.dataset.brows === 'default' && rootEl.dataset.eyes === 'open' && rootEl.dataset.mouth === 'closed' && rootEl.dataset.prop === 'none' && rootEl.dataset.blink === 'false');
  check('프레임이 없는 요소는 오류 없이 넘어간다', (() => { const e = makeEnv(); e.rig.mountSeonnyeoRig(el('div')); return true; })());
}

/* ── 2) 표정 적용 ── */
{
  const env = makeEnv();
  env.rig.mountSeonnyeoRig(env.photoEls[0]);
  env.rig.mountSeonnyeoRig(env.photoEls[1]);
  env.rig.applyRigExpression('laugh');
  check('웃음 표정: 눈썹 laugh·눈 smile·입 smile', env.photoEls.every((p) => p.dataset.brows === 'laugh' && p.dataset.eyes === 'smile' && p.dataset.mouth === 'smile') && env.rig.getRigExpression().mouth === 'smile');
  env.photoEls[0].classList.add('is-speaking');
  env.rig.applyRigExpression('worry');
  check('말하는 중인 초상화는 입을 바꾸지 않는다', env.photoEls[0].dataset.mouth === 'smile' && env.photoEls[0].dataset.brows === 'worry' && env.photoEls[1].dataset.mouth === 'closed');
  env.rig.applyRigExpression('없는감정');
  check('모르는 감정이면 calm 표정', env.rig.getRigExpression().brows === 'default' && env.photoEls[1].dataset.eyes === 'open');
  check('강조 칸이 각각 다른 표정', (() => { const e = makeEnv(); e.rig.mountSeonnyeoRig(e.photoEls[0]); e.rig.applyRigExpression('stern'); const aBrows = e.photoEls[0].dataset.brows; e.rig.applyRigExpression('surprise'); const b = e.photoEls[0].dataset; return aBrows === 'serious' && b.brows === 'laugh' && b.mouth === 'o'; })());
}

/* ── 3) 작명 선생 리그 장착 ── */
{
  const env = makeEnv();
  const rootEl = env.callPhotoEl;
  env.rig.mountSeonnyeoRig(rootEl);
  check('장착 전 선녀보살 방울 영상이 등록돼 있다', env.rig.bellVideos.length === 2);
  env.rig.mountJakmyeongRig(rootEl);
  check('작명 선생으로 바꾸면 캐릭터 표시·방울 영상 정리', rootEl.dataset.character === 'jakmyeong' && env.rig.bellVideos.length === 0);
  const frame = rootEl.children[0];
  const list = imgs(frame);
  check('작명 선생 파츠: 배경·몸통·머리·감정 7종·입 7종', list[0].src === 'assets/rig/jakmyeong/bg.webp?v=4' && list.some((i) => i.src.includes('torso.webp')) && list.some((i) => i.src.includes('head.webp')) && ['calm', 'laugh', 'worry', 'surprise', 'stern', 'playful', 'blink'].every((e) => list.some((i) => i.src.includes(`face-${e}.webp`))) && ['closed', 'half', 'e', 'i', 'o', 'u', 'smile'].every((f) => list.some((i) => i.src.includes(`mouth-${f}.webp`))), list.map((i) => i.src).join(' | '));
  check('입 파츠 이름을 기존 이름(small·mid·wide…)으로 맞춘다', list.filter((i) => (i.className || '').includes('rig-mouth-')).map((i) => i.className.split('rig-mouth-')[1]).sort().join() === ['closed', 'mid', 'o', 'small', 'smile', 'u', 'wide'].sort().join());
  check('랜덤 캐시 버전 v=4', list.every((i) => i.src.includes('?v=4')));
}

/* ── 4) 통화·사진 리그 고르기 ── */
{
  const env = makeEnv({ rig: 'jakmyeong' });
  env.rig.mountCallRig();
  check('현재 캐릭터가 작명 선생이면 작명 리그를 단다', env.callPhotoEl.dataset.character === 'jakmyeong');
  const env2 = makeEnv({ rig: 'seonnyeo' });
  env2.rig.mountCallRig();
  check('선녀보살이면 선녀보살 리그', env2.callPhotoEl.dataset.character === 'seonnyeo' && env2.rig.bellVideos.length === 2);
  const none = createRigMounter({ doc: { createElement: (tag) => el(tag) }, photoEls: [], callPhotoEl: null, getActiveCharacter: () => ({}), onBellVideoPlaying: () => {} });
  none.mountCallRig();
  none.mountPhotoRigs();
  check('통화 초상화가 없으면 오류 없이 넘어간다', true);
  const env3 = makeEnv();
  env3.rig.mountPhotoRigs();
  check('사진 초상화 모두에 선녀보살 리그를 단다', env3.photoEls.every((p) => p.dataset.character === 'seonnyeo'));
}

/* ── 5) 레이어 도우미 ── */
{
  const env = makeEnv();
  const img = env.rig.createLayerFrom([151.2, 268.8, 378, 672], 'assets/x.webp', 'rig-test');
  check('createLayerFrom: 좌표를 %로 바꾼다', img.src === 'assets/x.webp' && img.className === 'rig-layer rig-test' && img.alt === '' && img.draggable === false && img.width === 756 && img.style.left === '20.000%' && img.style.top === '20.000%' && img.style.width === '50.000%' && img.style.height === '50.000%');
  const layer = env.rig.createRigLayer('mouth-o', 'rig-mouth');
  check('createRigLayer: 파츠 이름·데이터 속성', layer.dataset.rig === 'mouth-o' && layer.src === 'assets/rig/mouth-o.webp');
  env.rig.mountSeonnyeoRig(env.photoEls[0]);
  env.rig.mountSeonnyeoRig(env.photoEls[1]);
  env.rig.clearBellVideosFor(env.photoEls[0]);
  check('clearBellVideosFor: 그 요소 것만 지운다', env.rig.bellVideos.length === 2 && env.rig.bellVideos.every((v) => v.el === env.photoEls[1]));
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
