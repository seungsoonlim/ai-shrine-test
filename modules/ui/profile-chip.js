/* 프로필 칩(시작·상담 화면 위쪽): 불려 드릴 이름이 있으면 이름, 없으면 생년월일, 둘 다 없으면 "생년월일 넣기".
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachProfileChip(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineProfileChip = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildProfileChip() {
  'use strict';

  function profileChipLabel(profile) {
    const data = profile && typeof profile === 'object' ? profile : {};
    /* 불려 드릴 이름을 넣었으면 생년월일 대신 그 이름을 보여 준다 */
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    if (name) return { hasProfile: true, text: name };
    const parts = String(data.date || '').split('-').map(Number);
    if (!(parts[0] && parts[1] && parts[2])) return { hasProfile: false, text: '생년월일 넣기' };
    const isLunar = data.calendar === '음력';
    const leapText = isLunar && data.leap === true ? ' 윤달' : '';
    return { hasProfile: true, text: `${isLunar ? '음 ' : ''}${parts[0]}.${parts[1]}.${parts[2]}${leapText}` };
  }

  /* els: { chip, text } — 프로필 칩 버튼과 그 안 글자, getProfile(): 저장된 프로필 */
  function createProfileChip({ els, getProfile } = {}) {
    function render() {
      if (!els || !els.chip || !els.text) return;
      const label = profileChipLabel(typeof getProfile === 'function' ? getProfile() : {});
      if (label.hasProfile) els.chip.classList.add('has-profile');
      else els.chip.classList.remove('has-profile');
      els.text.textContent = label.text;
    }
    return { render };
  }

  return { profileChipLabel, createProfileChip };
});
