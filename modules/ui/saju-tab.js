/* 내 사주 탭: 명식(4주·십신·12운성)·일주·일간 오행·오행 막대·십신·대운·세운 그리기.
   사주 계산·문구 표·대운 해석은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachSajuTab(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineSajuTab = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildSajuTab() {
  'use strict';

  /* els: { empty, content, emptyText, solar, pillars, pillarsNote, animal, day, elements, tenGods, luck, year }
     elementMeta: 오행별 정보, elementOrder: 오행 순서('목화토금수'),
     parsePillars(info), parseLuckTerms(text), currentLuckTerm(terms),
     hasBirthDate(), isSajuLibReady(), getProfile(), getNowYear() */
  function createSajuTab({
    els,
    doc = typeof document !== 'undefined' ? document : null,
    elementMeta = {},
    elementOrder = '',
    parsePillars,
    parseLuckTerms,
    currentLuckTerm,
    hasBirthDate,
    isSajuLibReady,
    getProfile,
    getNowYear,
  } = {}) {
    const make = (tag, className, text) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    function render(info) {
      if (!els || !els.empty || !els.content) return;
      if (!info) {
        els.empty.hidden = false;
        els.content.hidden = true;
        if (els.emptyText) {
          const hasDate = typeof hasBirthDate === 'function' ? hasBirthDate() : false;
          const ready = typeof isSajuLibReady === 'function' ? isSajuLibReady() : true;
          if (!hasDate) {
            els.emptyText.textContent = '생년월일을 넣으면 사주명식을 여기 펼쳐 보여 드려요.';
          } else if (!ready) {
            els.emptyText.textContent = '사주명식을 펼치는 중이에요. 잠시만 기다려 주세요.';
          } else {
            els.emptyText.textContent = '사주명식을 계산하지 못했어요. 손님 정보를 한 번 더 확인해 주세요.';
          }
        }
        return;
      }
      els.empty.hidden = true;
      els.content.hidden = false;

      if (els.solar) {
        const isLunar = info.calendar === '음력';
        const showSolar = isLunar && Boolean(info.solarText);
        els.solar.hidden = !showSolar;
        els.solar.textContent = showSolar
          ? `음력 ${info.year}년 ${info.month}월 ${info.day}일${info.leap ? '(윤달)' : ''} → ${info.solarText}으로 풀었어요.`
          : '';
      }

      if (els.pillars) {
        els.pillars.replaceChildren();
        const fullByKey = {};
        (info.pillarsFull || []).forEach((item) => {
          fullByKey[item.key] = item;
        });
        const pillars = typeof parsePillars === 'function' ? parsePillars(info) : [];
        pillars.forEach((pillar) => {
          let cls = 'pillar';
          if (pillar.key === 'day') cls += ' is-day';
          if (pillar.missing) cls += ' is-missing';
          const cell = make('div', cls);
          cell.append(make('small', '', pillar.label), make('b', '', pillar.text));
          const full = fullByKey[pillar.key === 'time' ? 'hour' : pillar.key];
          if (full && !pillar.missing) {
            const stemGod = full.stemGod === '일간' ? '일간' : full.stemGod;
            cell.append(make('span', 'pillar-gods', `${stemGod}·${full.branchGod}`));
            if (full.stage) cell.append(make('span', 'pillar-stage', full.stage));
          }
          els.pillars.append(cell);
        });
      }
      if (els.pillarsNote) {
        els.pillarsNote.hidden = !(info.pillarsFull && info.pillarsFull.length);
        els.pillarsNote.textContent = '글자 아래는 천간·지지의 십신, 맨 아래는 일간 기준 12운성이에요.';
      }
      if (els.animal) {
        els.animal.hidden = !info.dayAnimal;
        els.animal.replaceChildren();
        if (info.dayAnimal) {
          els.animal.append(
            doc.createTextNode('일주는 '),
            make('b', '', info.dayAnimal),
            doc.createTextNode(` (${info.dayStem}${info.dayBranch})이에요.`),
          );
        }
      }

      if (els.day) {
        els.day.replaceChildren();
        const meta = elementMeta[info.dayElement];
        els.day.append(make('span', 'saju-day-char', info.dayElement));
        const text = make('p', 'saju-day-text');
        text.append(make('b', '', '일간 오행'), doc.createTextNode(meta ? `${meta.label} · ${meta.desc}` : info.dayElement));
        els.day.append(text);
      }

      if (els.elements) {
        els.elements.replaceChildren();
        const order = elementOrder.split('');
        const counts = info.counts || {};
        const max = Math.max(1, ...order.map((name) => counts[name] || 0));
        order.forEach((name) => {
          const count = counts[name] || 0;
          const row = make('div', `el-row${count === 0 ? ' is-empty' : ''}`);
          const track = make('span', 'el-track');
          const fill = make('span', 'el-fill');
          fill.style.width = `${Math.round((count / max) * 100)}%`;
          if (elementMeta[name]) fill.style.setProperty('--el-color', elementMeta[name].dot);
          track.append(fill);
          row.append(make('span', 'el-name', name), track, make('span', 'el-count', `${count}개`));
          els.elements.append(row);
        });
        const top = [...order].sort((a, b) => (counts[b] || 0) - (counts[a] || 0))[0];
        const empty = order.filter((name) => !counts[name]);
        els.elements.append(
          make(
            'p',
            'saju-elements-note',
            empty.length
              ? `가장 많은 오행은 ${top}(${counts[top] || 0}개), 비어 있는 오행은 ${empty.join('·')}이에요.`
              : `가장 많은 오행은 ${top}(${counts[top] || 0}개)이고, 다섯 오행이 고루 들어 있어요.`,
          ),
        );
      }

      if (els.tenGods) {
        els.tenGods.replaceChildren();
        if (info.pillarsFull && info.pillarsFull.length) {
          info.pillarsFull.forEach((item) => {
            const row = make('div', 'saju-ten-row');
            row.append(make('span', 'saju-ten-label', item.label));
            const gods = [item.stemGod, item.branchGod].filter((name) => name && name !== '일간');
            if (gods.length) {
              gods.forEach((name) => row.append(make('span', 'chip', name)));
            } else {
              row.append(make('span', 'chips-empty', '일간 자신'));
            }
            els.tenGods.append(row);
          });
        } else if (info.tenGods && info.tenGods.length) {
          info.tenGods.forEach((name) => els.tenGods.append(make('span', 'chip', name)));
        } else {
          els.tenGods.append(make('span', 'chips-empty', '뽑아낼 십신이 없어요.'));
        }
      }

      if (els.luck) {
        els.luck.replaceChildren();
        const terms = typeof parseLuckTerms === 'function' ? parseLuckTerms(info.luckText) : [];
        if (!terms.length) {
          els.luck.append(
            make('p', 'luck-empty', '성별을 넣으면 대운을 계산해 드려요. 대운은 10년마다 바뀌는 큰 흐름이에요.'),
          );
        } else {
          const cur = typeof currentLuckTerm === 'function' ? currentLuckTerm(terms) : null;
          terms.forEach((term) => {
            const current = term === cur;
            const chip = make('span', `luck-chip${current ? ' is-current' : ''}`);
            chip.append(make('b', '', term.korean), make('small', '', `${term.age}~${term.age + 9}세${current ? ' · 지금' : ''}`));
            els.luck.append(chip);
          });
          if (!cur) {
            const profile = typeof getProfile === 'function' ? getProfile() : {};
            const birthYear = Number(String((profile && profile.date) || '').split('-')[0]) || 0;
            const thisYear = typeof getNowYear === 'function' ? getNowYear() : new Date().getFullYear();
            const age = birthYear ? thisYear - birthYear + 1 : 0;
            const firstAge = terms[0].age;
            const lastEnd = terms[terms.length - 1].age + 9;
            const noteText = age && age < firstAge ? `첫 대운은 ${firstAge}세부터예요.` : `대운은 ${lastEnd}세까지 계산돼요.`;
            els.luck.append(make('p', 'luck-empty', noteText));
          }
        }
      }

      if (els.year) {
        els.year.replaceChildren();
        const yearLine = make('p');
        yearLine.append(doc.createTextNode('올해 세운 '), make('b', '', info.yearLuck || '모름'));
        const todayLineEl = make('p');
        todayLineEl.append(doc.createTextNode('오늘 일진 '), make('b', '', info.todayDay || '모름'));
        els.year.append(yearLine, todayLineEl);
      }
    }

    return { render };
  }

  return { createSajuTab };
});
