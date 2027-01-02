/* 손님 정보(프로필) 입력 칸: 년·월·일·시·분 목록 채우기, 윤달/시간 모름/일수 동기화, 저장·불러오기.
   저장소·음력 달력은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachProfileForm(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineProfileForm = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildProfileForm() {
  'use strict';

  const pad2 = (value) => String(value).padStart(2, '0');

  /* els: { yearSelect, monthSelect, daySelect, hourSelect, minuteSelect, calendarSelect,
            leapField, leapSelect, timeUnknown, nameInput, genderSelect }
     host: getProfile(), setProfile(profile), hasLeapMonth(year, month),
           lunarMonthDayCount(year, month, leap), getNowYear(), onChanged() */
  function createProfileForm({ els = {}, host = {} } = {}) {
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    const val = (el) => (el ? el.value : '');

    /* 달마다 있는 날 수만큼만 '일'을 연다. 음력은 그 달의 윤달 여부까지 따진다 */
    function birthDayCount(year, month) {
      const isLunar = els.calendarSelect && els.calendarSelect.value === '음력';
      if (isLunar) {
        if (!month) return 30;
        const leap = els.leapSelect ? els.leapSelect.value === 'true' : false;
        const count = call('lunarMonthDayCount', year, month, leap);
        return typeof count === 'number' ? count : 30;
      }
      if (!month || !year) return 31;
      return new Date(year, month, 0).getDate();
    }

    /* 음력 + 그 해·달에 윤달이 있을 때만 '평달/윤달' 칸을 보여 준다. 아니면 숨기고 평달로 둔다 */
    function syncLeapField() {
      if (!els.leapField || !els.leapSelect) return;
      const isLunar = els.calendarSelect && els.calendarSelect.value === '음력';
      const year = els.yearSelect ? Number(els.yearSelect.value) || 0 : 0;
      const month = els.monthSelect ? Number(els.monthSelect.value) || 0 : 0;
      const show = isLunar && Boolean(call('hasLeapMonth', year, month));
      els.leapField.hidden = !show;
      if (!show) els.leapSelect.value = 'false';
    }

    /* "시간 모름"을 체크하면 시·분을 비우고 잠근다 */
    function syncTimeUnknown() {
      if (!els.timeUnknown) return;
      const unknown = els.timeUnknown.checked;
      [els.hourSelect, els.minuteSelect].forEach((el) => {
        if (!el) return;
        el.disabled = unknown;
        if (unknown) el.value = '';
      });
    }

    function syncBirthDays(keepValue) {
      if (!els.daySelect) return;
      const year = els.yearSelect ? Number(els.yearSelect.value) || 0 : 0;
      const month = els.monthSelect ? Number(els.monthSelect.value) || 0 : 0;
      const max = birthDayCount(year, month);
      const current = keepValue !== undefined ? Number(keepValue) || 0 : Number(els.daySelect.value) || 0;
      if (els.daySelect.options.length === max + 1) {
        if (current > max || current < 0) els.daySelect.value = '';
        return;
      }
      const html = ['<option value="">일</option>'];
      for (let d = 1; d <= max; d += 1) html.push(`<option value="${d}">${d}일</option>`);
      els.daySelect.innerHTML = html.join('');
      els.daySelect.value = current && current <= max ? String(current) : '';
    }

    /* 윤달 칸을 먼저 맞춘 다음 '일' 목록을 다시 채운다 */
    function syncBirthFields(keepValue) {
      syncLeapField();
      syncBirthDays(keepValue);
    }

    /* 년(올해~1940)·월·일 목록을 채운다. 브라우저 달력처럼 한 달씩 넘기지 않게 한다 */
    function populate() {
      const nowYear = typeof call('getNowYear') === 'number' ? call('getNowYear') : new Date().getFullYear();
      if (els.yearSelect && els.yearSelect.options.length <= 1) {
        const years = ['<option value="">년</option>'];
        for (let y = nowYear; y >= 1940; y -= 1) years.push(`<option value="${y}">${y}년</option>`);
        els.yearSelect.innerHTML = years.join('');
      }
      if (els.monthSelect && els.monthSelect.options.length <= 1) {
        const months = ['<option value="">월</option>'];
        for (let m = 1; m <= 12; m += 1) months.push(`<option value="${m}">${m}월</option>`);
        els.monthSelect.innerHTML = months.join('');
      }
      /* 시각은 오전·오후 없이 24시간 그대로 고른다: 00~23시, 00~59분 */
      if (els.hourSelect && els.hourSelect.options.length <= 1) {
        const hours = ['<option value="">시</option>'];
        for (let h = 0; h <= 23; h += 1) hours.push(`<option value="${h}">${pad2(h)}시</option>`);
        els.hourSelect.innerHTML = hours.join('');
      }
      if (els.minuteSelect && els.minuteSelect.options.length <= 1) {
        const minutes = ['<option value="">분</option>'];
        for (let m = 0; m <= 59; m += 1) minutes.push(`<option value="${m}">${pad2(m)}분</option>`);
        els.minuteSelect.innerHTML = minutes.join('');
      }
      syncBirthFields();
    }

    function save() {
      const year = val(els.yearSelect);
      const month = val(els.monthSelect);
      const day = val(els.daySelect);
      const hour = val(els.hourSelect);
      const minute = val(els.minuteSelect);
      const calendar = els.calendarSelect ? els.calendarSelect.value : '양력';
      const name = els.nameInput ? els.nameInput.value.trim().slice(0, 6) : '';
      const timeUnknown = Boolean(els.timeUnknown && els.timeUnknown.checked);
      const profile = {
        name,
        date: year && month && day ? `${year}-${pad2(month)}-${pad2(day)}` : '',
        calendar,
        leap: calendar === '음력' && els.leapSelect ? els.leapSelect.value === 'true' : false,
        time: !timeUnknown && hour !== '' && minute !== '' ? `${pad2(hour)}:${pad2(minute)}` : '',
        timeUnknown,
        gender: els.genderSelect ? els.genderSelect.value : '',
      };
      call('setProfile', profile);
      call('onChanged');
    }

    function apply() {
      const profile = call('getProfile') || {};
      const parts = String(profile.date || '').split('-').map(Number);
      if (els.nameInput) els.nameInput.value = typeof profile.name === 'string' ? profile.name.slice(0, 6) : '';
      if (els.calendarSelect) els.calendarSelect.value = profile.calendar === '음력' ? '음력' : '양력';
      if (els.yearSelect) els.yearSelect.value = parts[0] ? String(parts[0]) : '';
      if (els.monthSelect) els.monthSelect.value = parts[1] ? String(parts[1]) : '';
      syncLeapField();
      if (els.leapSelect && els.leapField && !els.leapField.hidden && profile.leap === true) els.leapSelect.value = 'true';
      syncBirthDays(parts[2] || 0);
      if (els.daySelect) els.daySelect.value = parts[2] ? String(parts[2]) : '';
      const timeParts = String(profile.time || '').split(':').map(Number);
      const hasTime = Boolean(profile.time) && timeParts.length === 2 && Number.isFinite(timeParts[0]) && Number.isFinite(timeParts[1]);
      if (els.hourSelect) els.hourSelect.value = hasTime ? String(timeParts[0]) : '';
      if (els.minuteSelect) els.minuteSelect.value = hasTime ? String(timeParts[1]) : '';
      if (els.timeUnknown) els.timeUnknown.checked = profile.timeUnknown === true;
      syncTimeUnknown();
      if (els.genderSelect) {
        els.genderSelect.value = profile.gender === 'male' || profile.gender === 'female' ? profile.gender : '';
      }
      call('onChanged');
    }

    return { populate, syncLeapField, syncTimeUnknown, syncBirthFields, syncBirthDays, save, apply };
  }

  return { createProfileForm };
});
