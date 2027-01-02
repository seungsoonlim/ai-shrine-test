/* 홈: 내 사주 요약(4주·일간 오행·많은/없는 오행·대운·세운) 그리기.
   사주 계산·문구 표는 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachHomeSaju(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineHomeSaju = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildHomeSaju() {
  'use strict';

  /* els: { line, empty }, doc, elementMeta(오행별 이름·설명), parsePillars(info), parseLuckTerms(text), currentLuckTerm(terms) */
  function createHomeSaju({ els, doc = typeof document !== 'undefined' ? document : null, elementMeta = {}, parsePillars, parseLuckTerms, currentLuckTerm } = {}) {
    const make = (tag, className, text) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    function render(info) {
      if (!els || !els.line || !els.empty) return;
      if (!info) {
        els.line.hidden = true;
        els.line.replaceChildren();
        els.empty.hidden = false;
        return;
      }
      els.empty.hidden = true;
      els.line.hidden = false;
      els.line.replaceChildren();

      const pillarsRow = make('div', 'brief-pillars');
      const pillars = typeof parsePillars === 'function' ? parsePillars(info) : [];
      pillars.forEach((pillar) => {
        let cls = 'brief-pillar';
        if (pillar.key === 'day') cls += ' is-day';
        if (pillar.missing) cls += ' is-missing';
        const chip = make('span', cls);
        if (pillar.missing) {
          chip.textContent = pillar.key === 'time' ? '시주 모름' : `${pillar.label} 모름`;
        } else {
          chip.append(make('small', '', pillar.label), doc.createTextNode(pillar.text));
        }
        pillarsRow.append(chip);
      });
      els.line.append(pillarsRow);

      const lines = make('div', 'brief-lines');
      const dayMeta = elementMeta[info.dayElement];
      const dayLine = make('p', 'brief-line');
      dayLine.append(
        doc.createTextNode('일간 오행은 '),
        make('b', '', `${info.dayElement}${dayMeta ? `(${dayMeta.label})` : ''}`),
        doc.createTextNode(dayMeta ? ` · ${dayMeta.desc}` : ''),
      );
      if (info.dayAnimal) {
        dayLine.append(doc.createTextNode(` · 일주 ${info.dayAnimal}`));
      }
      lines.append(dayLine);

      const counts = Object.entries(info.counts || {}).sort((a, b) => b[1] - a[1]);
      const many = counts.filter(([, count]) => count > 0);
      const missing = counts.filter(([, count]) => count === 0).map(([name]) => name);
      const countLine = make('p', 'brief-line');
      countLine.append(
        doc.createTextNode('많은 오행 '),
        make('b', '', many.map(([name, count]) => `${name} ${count}`).join(' · ')),
      );
      if (missing.length) {
        countLine.append(doc.createTextNode(' · 없는 오행 '), make('b', '', missing.join(' · ')));
      }
      lines.append(countLine);

      if (info.luckText) {
        const terms = typeof parseLuckTerms === 'function' ? parseLuckTerms(info.luckText) : [];
        const cur = typeof currentLuckTerm === 'function' ? currentLuckTerm(terms) : null;
        const curIndex = cur ? terms.indexOf(cur) : -1;
        let shown;
        if (cur && curIndex >= 3) {
          shown = `${terms[0].text} → ${terms[1].text} → … → ${cur.text} · 지금`;
        } else {
          shown = terms.slice(0, 3).map((term) => term.text).join(' → ') + (terms.length > 3 ? ' …' : '');
        }
        const luckLine = make('p', 'brief-line');
        luckLine.append(doc.createTextNode('대운 '), make('b', '', shown));
        lines.append(luckLine);
      }
      if (info.yearLuck) {
        const yearLine = make('p', 'brief-line');
        yearLine.append(
          doc.createTextNode('올해 세운 '),
          make('b', '', info.yearLuck),
          doc.createTextNode(info.todayDay ? ` · 오늘 일진 ${info.todayDay}` : ''),
        );
        lines.append(yearLine);
      }
      els.line.append(lines);
    }

    return { render };
  }

  return { createHomeSaju };
});
