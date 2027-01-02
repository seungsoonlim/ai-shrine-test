/* 사주 계산(순수 규칙): 12운성·오행 개수·십신·대운·세운·일주 동물.
   만세력 라이브러리(sajuLib)·음력 변환기(lunarCalendar)는 app이 넘긴다.
   규칙: MODULARITY.md — modules/rules/, 400줄 이하 (DOM/저장/네트워크 금지) */
(function attachSaju(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineSaju = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildSaju() {
  'use strict';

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

  /* 손님 사주를 계산해 둔다. 라이브러리가 없거나 입력이 이상하면 null.
     profile: { date, calendar, leap, time, gender }, today: 오늘 입력 객체 또는 함수() => 객체 */
  function computeSaju({ profile, sajuLib, lunarCalendar, today } = {}) {
    if (!profile || !profile.date || !sajuLib) return null;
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
        const todayInput = typeof today === 'function' ? today() : today;
        const todayResult = sajuLib.calculateFourPillars(todayInput);
        yearLuck = todayResult.yearString || '';
        todayDay = todayResult.dayString || '';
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

  return { twelveStage, computeSaju };
});
