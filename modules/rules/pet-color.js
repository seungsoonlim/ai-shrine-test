/* 반려동물 털색·무늬 규칙(순수 함수). 화면·음성·저장·네트워크를 모른다.
   브라우저에서는 globalThis.AIShrinePetColor, Node 테스트에서는 module.exports로 쓴다.
   규칙: MODULARITY.md — 400줄 이하, DOM/window/localStorage 금지, 한 파일 = 한 책임 */
(function attachPetColor(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrinePetColor = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildPetColor() {
  'use strict';

  /* 황금·갈색·노란·주황 털에 섞여도 얼룩으로 세지 않는 옅은 가슴·배 털 색 */
  const PET_PALE_TAGS = ['하얀', '크림'];

  /* 사진 털색 보정 버튼에 보여 줄 색 차례 */
  const PET_PHOTO_COLOR_CHOICES = ['검은', '하얀', '회색', '갈색', '황금', '크림', '주황', '노란'];

  /* 이름 후보의 털색·무늬 태그(겉모습) */
  const PET_LOOK_TAGS = ['검은', '하얀', '회색', '갈색', '황금', '크림', '주황', '노란', '얼룩'];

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

  function petPhotoLabelFromTags(tags) {
    const list = Array.isArray(tags) ? tags : [];
    const colors = list.filter((tag) => PET_PHOTO_COLOR_CHOICES.includes(tag));
    const patch = list.includes('얼룩');
    const word = (color) => (color === '황금' || color === '크림' ? `${color}색` : color);
    if (!colors.length) return patch ? '얼룩 무늬' : '사진 속 아이';
    const colorText = `${colors.map(word).join(', ')} 털`;
    return patch ? `${colorText} + 얼룩 무늬` : colorText;
  }

  /* 손님이 말한 겉모습 낱말을 태그로 뽑는다(예: "주황 털에 복슬복슬" → ['주황', '복슬']) */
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

  return {
    PET_PALE_TAGS,
    PET_PHOTO_COLOR_CHOICES,
    PET_LOOK_TAGS,
    rgbToHsl,
    classifyPetRgb,
    analyzePetPixels,
    petPhotoLabelFromTags,
    petTagsFromText,
  };
});
