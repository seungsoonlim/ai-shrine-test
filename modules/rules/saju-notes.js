/* 사주·신년·토정 참고자료 문구(순수 규칙): 손님 정보, 해석 카드 고르기(경량 RAG), 2027 신년운세·토정비결 자료를
   선녀보살 프롬프트에 붙일 글로 만든다. 저장소·자료·라이브러리는 app이 넘긴다.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachSajuNotes(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineSajuNotes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildSajuNotes() {
  'use strict';

  /* 손님이 사주·운의 흐름을 묻는 말인지. 이때만 사주 자료를 요청에 다시 붙인다.
     (통화 시작 인사 이어말에는 늘 붙여서 처음 한 번 짚게 한다) */
  const SAJU_QUESTION_RE = /(사주|운세|운의|운이|운은|운도|운을|기운|오행|신점|대운|세운|일진|올해|내년|신년|새해|정미|한 해|올 한 해|앞날|앞으로|색깔|무슨 색|어울리는 색|옷차림|행운|토정|토정비결)/;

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

  /* 2027 정미년 신년운세를 묻는 말인지. 이때만 newyear-data.js 자료를 붙인다 */
  const NEWYEAR_QUESTION_RE = /(신년|새해|정미|2027|내년|한 해|올 한 해)/;
  /* 토정비결을 묻는 말인지. 이때만 tojeong-data.js를 그때 불러와 참고 자료로 붙인다 */
  const TOJEONG_QUESTION_RE = /(토정|토정비결|144괘|작괘)/;

  /* host: readProfile(), computeInfo(), getSajuCards(), getNewYearData(),
     getTojeongData(), getTojeongCalc(), getTojeongMeta(), getTojeongEasy(), getLunarCalendar(), now() */
  function createSajuNotes({ host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    const currentDate = () => (typeof host.now === 'function' ? host.now() : new Date());

    /* 점 요청에 붙는 손님 정보. 비어 있으면 아무것도 붙이지 않는다 */
    function guestProfileNote() {
      const profile = call('readProfile') || {};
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

      const info = call('computeInfo');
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

    /* 계산된 사주에서 해석 카드를 골라 참고 자료로 붙인다 (경량 RAG: 벡터 없이 태그 점수) */
    function sajuReferenceNote(question) {
      const info = call('computeInfo');
      const cards = Array.isArray(call('getSajuCards')) ? call('getSajuCards') : [];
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

    /* 2027 정미년 신년운세 자료를 질문에 붙인다. 계산(일간·원국 지지)은 코드가 끝냈고 문구만 사전에서 고른다 */
    function newyearReferenceNote(question) {
      const data = call('getNewYearData');
      if (!data || !data.summary || !NEWYEAR_QUESTION_RE.test(question || '')) return '';
      const info = call('computeInfo');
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
        const now = currentDate();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const thisMonth = Array.isArray(data.months) ? data.months.find((m) => today >= m.start && today < m.end) : null;
        if (thisMonth) lines.push(`- 지금 시기의 절기월: ${thisMonth.name}(${thisMonth.ganji}) ${thisMonth.start}~${thisMonth.end} — ${thisMonth.line}`);
      } else {
        lines.push('- 손님 사주(생년월일)를 아직 몰라서 일간별 신년운세는 붙이지 못했다. 생년월일을 먼저 여쭤라.');
      }
      let timingNote = '';
      try {
        if (currentDate() < new Date(data.start)) {
          timingNote = ' 지금은 2026 병오년의 끝자락이라, 2027 정미년은 2027년 2월 4일 입춘부터 시작한다고 함께 안내하라.';
        }
      } catch (error) {
        /* 날짜 비교가 실패하면 안내를 생략한다 */
      }
      return `\n\n[참고 자료 · 2027 정미년 신년운세]\n${lines.join('\n')}\n위 자료는 이 손님의 사주에서 뽑은 신년운세 근거다. 그대로 읽지 말고 선녀보살 말투로 1~2개만 골라 풀어라. "~한 해로 읽어요"처럼 단정하지 말고 부드럽게 말하라. 자료에 없는 사실은 지어내지 마라.${timingNote}`;
    }

    function tojeongReferenceNote(question) {
      if (!TOJEONG_QUESTION_RE.test(question || '')) return '';
      const missingNote = '\n\n[참고 자료 · 2027 정미년 토정비결]\n지금은 토정비결 자료를 불러오지 못했다. 괘나 괘사를 지어내지 말고, 잠시 뒤 토정비결 페이지에서 확인해 보시라고 안내하라.';
      const data = call('getTojeongData');
      const calc = call('getTojeongCalc');
      const meta = call('getTojeongMeta') || {};
      if (!data || !calc) return missingNote;
      const profile = call('readProfile') || {};
      if (!profile.date) {
        return '\n\n[참고 자료 · 2027 정미년 토정비결]\n손님 생년월일을 아직 몰라 괘를 뽑지 못했다. 토정비결은 음력 생년월일만 있으면 되니(태어난 시각은 쓰지 않는다), 생년월일을 먼저 여쭤라.';
      }
      const [year, month, day] = String(profile.date).split('-').map(Number);
      if (!year || !month || !day) return missingNote;
      const lunarCalendar = call('getLunarCalendar');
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
      const easyAll = call('getTojeongEasy');
      const easy = easyAll && easyAll[chart.code];

      const lines = [
        `- ${targetYear} ${meta.ganji || ''}년 토정비결 ${chart.code}괘 (상괘 ${chart.sang}·중괘 ${chart.jung}·하괘 ${chart.ha})`,
        `- 근거: 음력 ${chart.birthLunar.year}년 ${chart.birthLunar.month}월 ${chart.birthLunar.day}일생, ${targetYear}년 세는나이 ${chart.koreanAge}세 · 태세 ${chart.taese.ko}(${chart.taese.value}) · 월건 ${chart.wolgeon.ko}(${chart.wolgeon.value}) · 그 달 ${chart.monthDays}일 · 일진 ${chart.iljin.ko}(${chart.iljin.value})${chart.leapNormalized ? ' · 윤달 생일은 평달 기준' : ''}${chart.dayClamped ? ' · 그 달이 29일까지라 말일 기준' : ''}`,
      ];
      if (easy && easy.summary) lines.push(`- 쉽게 한 줄 요약: ${easy.summary}`);
      if (easy && Array.isArray(easy.easy) && easy.easy.length) lines.push(`- 쉽게 풀어 보면: ${easy.easy.join(' ')}`);
      lines.push(`- ${targetYear}년 총운(전통 괘사 원문): ${entry.chongun}`);
      try {
        const now = currentDate();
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

    return { guestProfileNote, sajuReferenceNote, newyearReferenceNote, tojeongReferenceNote };
  }

  return { SAJU_QUESTION_RE, TOPIC_RULES, NEWYEAR_QUESTION_RE, TOJEONG_QUESTION_RE, createSajuNotes };
});
