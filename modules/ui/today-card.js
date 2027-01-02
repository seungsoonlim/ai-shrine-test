/* 홈 첫 카드: 오늘 일진·오늘의 색·자리·시간·숫자·한마디 그리기.
   사주 계산·날짜/색 해석·행동 버튼은 app이 넘긴다.
   규칙: MODULARITY.md — modules/ui/, 400줄 이하 */
(function attachTodayCard(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.AIShrineTodayCard = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildTodayCard() {
  'use strict';

  /* els: { date, headline, line, luck, actions, empty }
     host: elementMeta, colorByElement, getDateText(), hasDate(), getInfo(), getToday(),
           todayColorInfo(info), todayPlaceInfo(el, better), todayTimeInfo(el, better),
           coordiLine(better), renderActions(element, word, todayDay, elementText), stopListen() */
  function createTodayCard({ els, doc = typeof document !== 'undefined' ? document : null, host = {} } = {}) {
    const make = (tag, className, text) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const call = (name, ...args) => (typeof host[name] === 'function' ? host[name](...args) : null);
    const elementMeta = host.elementMeta || {};
    const colorByElement = host.colorByElement || {};

    function appendExtraLine(rootEl, label, text) {
      if (!text) return;
      const p = make('p', 'luck-extra');
      p.append(make('b', '', label), doc.createTextNode(` ${text}`));
      rootEl.append(p);
    }

    function render() {
      if (!els || !els.headline || !els.line || !els.luck || !els.empty) return;
      if (els.date) {
        const dateText = call('getDateText');
        if (dateText) els.date.textContent = dateText;
      }
      const hasDate = Boolean(call('hasDate'));
      const info = hasDate ? call('getInfo') : null;

      let today = null;
      try {
        today = call('getToday');
      } catch (error) {
        today = null;
      }

      if (!today) {
        els.headline.textContent = '오늘의 기운을 보는 중';
        els.line.textContent = hasDate ? '오늘 일진과 입기 좋은 색을 불러오고 있어요.' : '오늘 일진을 불러오고 있어요.';
        els.luck.hidden = true;
        if (els.actions) els.actions.hidden = true;
        call('stopListen');
        els.empty.hidden = hasDate;
        return;
      }

      const todayDay = today.dayString || '오늘';
      const todayElement = today.dayElement && today.dayElement.stem ? today.dayElement.stem : '';
      const meta = elementMeta[todayElement];
      const elementText = meta ? `${todayElement}(${meta.label})` : todayElement;

      if (hasDate && info) {
        els.headline.textContent = `${todayDay}일, ${todayElement} 기운이 도는 오늘`;
        els.line.textContent = meta
          ? `오늘 일진의 기운(${meta.desc})과 손님 사주를 견줘 오늘의 색을 골랐어요.`
          : `오늘 일진 ${todayDay}을 손님 사주와 견줘 봤어요.`;
      } else {
        els.headline.textContent = `오늘은 ${todayDay}일, ${elementText} 기운이 도는 날`;
        els.line.textContent = meta
          ? `${meta.label}처럼 ${meta.desc}의 기운이 흐르는 날이에요.`
          : '오늘의 일진을 불러왔어요.';
      }

      els.empty.hidden = hasDate;
      els.luck.replaceChildren();

      const better = hasDate ? call('todayColorInfo', info) : null;
      if (!better) {
        /* 손님 정보가 없어도 오늘의 자리 한 줄은 보여 준다 */
        const place = call('todayPlaceInfo', todayElement, null);
        const extra = call('todayTimeInfo', todayElement, null);
        if (!place) {
          els.luck.hidden = true;
          call('renderActions', todayElement, extra ? extra.word : '', todayDay, elementText);
          return;
        }
        const placeEl = make('p', 'luck-place');
        placeEl.append(make('b', '', '오늘의 자리'), doc.createTextNode(` ${place.line} ${place.tip}`));
        els.luck.append(placeEl);
        if (extra) {
          appendExtraLine(els.luck, '오늘의 시간', extra.line);
          appendExtraLine(els.luck, '오늘의 숫자', extra.nums && extra.nums.length ? `${extra.nums.join('·')} — 오늘 눈에 들어오는 숫자예요.` : '');
          appendExtraLine(els.luck, '오늘의 한마디', extra.word);
        }
        els.luck.hidden = false;
        call('renderActions', todayElement, extra ? extra.word : '', todayDay, elementText);
        return;
      }

      let relationText = `손님에게 필요한 오행은 ${better.needed}예요.`;
      if (better.relation === 'same') {
        relationText += ` 오늘 일진도 ${better.todayElement} 기운이라 같은 기운이 겹쳐요.`;
      } else if (better.relation === 'boost') {
        relationText += ` 오늘 ${better.todayElement} 기운이 그 기운을 북돋아요.`;
      } else if (better.relation === 'reverse') {
        relationText += ` 오늘 ${better.todayElement} 기운은 필요한 ${better.needed} 기운이 키워 주는 기운이라, 오늘은 ${better.good.name}을 입어 보세요.`;
      } else if (better.relation === 'clash') {
        relationText += ` 오늘 ${better.todayElement} 기운이 필요한 ${better.needed} 기운을 누르니, ${better.good.name}으로 받쳐요.`;
      } else {
        relationText += ` 오늘 ${better.todayElement} 기운이 필요한 ${better.needed} 기운에 눌리는 날이라, ${better.good.name}으로 오늘 기운을 보태 줘요.`;
      }
      els.luck.append(make('p', 'luck-relation', relationText));

      const fixedColor = colorByElement[better.needed] || null;
      const colorList = make('ul', 'luck-colors');
      const colorItems = [
        {
          label: '고정색',
          color: fixedColor,
          element: better.needed,
          fixed: true,
          avoid: false,
          note: '태어난 사주에서 필요한 색이에요 · 바뀌지 않아요.',
          tags: false,
        },
        {
          label: '피할 색',
          color: better.bad,
          element: better.avoidElement,
          fixed: true,
          avoid: true,
          note: '고정색을 극하는 색이에요 · 바뀌지 않아요.',
          tags: false,
        },
        {
          label: '오늘의 색',
          color: better.good,
          element: better.goodElement,
          fixed: false,
          avoid: false,
          note:
            better.goodElement === better.needed
              ? '오늘은 고정색과 같은 색이에요.'
              : '오늘 일진과 견줘 정한 색이에요.',
          tags: true,
        },
      ];
      colorItems.forEach((item) => {
        if (!item.color) return;
        const li = make('li');
        if (item.fixed) li.classList.add('is-fixed');
        if (item.avoid) li.classList.add('is-avoid');
        if (!item.fixed) li.classList.add('is-today');
        const swatch = make('span', `luck-swatch${item.avoid ? ' is-avoid' : ''}`);
        const palette = item.color.palette || [];
        palette.forEach((hex, index) => {
          const chip = make('span', `swatch-chip${index === 0 ? ' is-main' : ''}`);
          chip.style.setProperty('--chip-color', hex);
          swatch.append(chip);
        });
        swatch.setAttribute('aria-hidden', 'true');
        const copy = make('span', 'luck-copy');
        copy.append(
          make('b', '', `${item.label} ${item.color.name}`),
          doc.createTextNode(item.color.examples),
        );
        if (item.tags && item.color.tags && item.color.tags.length) {
          const tags = make('span', 'luck-tags');
          item.color.tags.forEach((tag) => tags.append(make('span', 'luck-tag', `#${tag}`)));
          copy.append(tags);
        }
        copy.append(make('small', '', item.note));
        li.append(swatch, copy);
        colorList.append(li);
      });
      els.luck.append(colorList);
      els.luck.append(
        make(
          'p',
          'luck-color-note',
          '고정색과 피할 색은 타고난 사주에서 정해지고, 오늘의 색은 그날 일진과 견줘 정해요. 일진 기운은 이틀씩 이어져 이틀, 길면 나흘까지 같은 색일 수 있어요.',
        ),
      );
      const coordi = call('coordiLine', better);
      if (coordi) els.luck.append(make('p', 'luck-coordi', coordi));

      const place = call('todayPlaceInfo', todayElement, better);
      if (place) {
        const placeEl = make('p', 'luck-place');
        placeEl.append(make('b', '', '오늘의 자리'), doc.createTextNode(` ${place.line} ${place.tip}`));
        els.luck.append(placeEl);
      }
      const extra = call('todayTimeInfo', todayElement, better);
      if (extra) {
        appendExtraLine(els.luck, '오늘의 시간', extra.line);
        appendExtraLine(els.luck, '오늘의 숫자', extra.nums && extra.nums.length ? `${extra.nums.join('·')} — 오늘 눈에 들어오는 숫자예요.` : '');
        appendExtraLine(els.luck, '오늘의 한마디', extra.word);
      }
      els.luck.hidden = false;
      call('renderActions', better.goodElement, extra ? extra.word : '', todayDay, elementText);
    }

    return { render };
  }

  return { createTodayCard };
});
