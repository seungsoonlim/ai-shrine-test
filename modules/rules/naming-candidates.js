/* 사람 이름 후보 고르기·직접 답변 만들기(순수 규칙): 오행 보충, 성별·세대 문맥, 사격·81수리·소리오행 점수, 추천 문장.
   순우리말·한자 없는 이름 후보 함수는 app이 넘긴다.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachNamingCandidates(root, factory) {
  const isNode = typeof module === 'object' && module && module.exports;
  const namingText = isNode ? require('./naming-text.js') : root.AIShrineNamingText;
  const petNaming = isNode ? require('./pet-naming.js') : root.AIShrinePetNaming;
  const api = factory(namingText, petNaming);
  if (isNode) module.exports = api;
  root.AIShrineNamingCandidates = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildNamingCandidates(namingText, petNaming) {
  'use strict';

  const surnameOptions = namingText.surnameOptions;
  const initialConsonantOf = namingText.initialConsonantOf;
  const soundElementOf = namingText.soundElementOf;
  const hasBatchim = petNaming.hasBatchim;

  const NAMING_ELEMENT_ORDER = ['목', '화', '토', '금', '수'];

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

  return {
    NAMING_ELEMENT_ORDER,
    neededElementsFromSaju,
    namingGenderContext,
    namingAgeBand,
    buildNameCandidates,
    buildPureNameCandidates,
    buildPlainNameCandidates,
    buildPlainNameMentionReply,
    buildNamingDirectReply,
    formatGrid,
    candidateLines,
  };
});
