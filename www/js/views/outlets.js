import * as store from '../store.js';
import { icon } from '../ui.js';
import { esc, norm, collator, debounce } from '../util.js';
import { topbar, outletRow, empty } from './common.js';

const FILTERS = [
  ['all', 'Усі'],
  ['todo', 'Не відвідані'],
  ['today', 'Сьогодні ✓'],
  ['overdue', 'Прострочені'],
  ['problem', 'Проблемні'],
  ['stale', 'Давно не були'],
  ['open', 'Є незакриті'],
  ['done', '100%'],
];
const SORTS = [
  ['name', 'Назва'],
  ['status', 'Виконання'],
  ['next', 'Наступний візит'],
  ['last', 'Останній візит'],
  ['code', 'Код'],
];

const ui = { q: '', f: 'all', sort: 'name', goal: '' };

function filtered() {
  const q = norm(ui.q);
  const p = store.period();
  let list = store.outlets();
  const m = store.periodMatrix();
  if (q) list = list.filter((o) => norm(o.name).includes(q) || norm(o.code).includes(q) || norm(o.address).includes(q) || norm(o.contact).includes(q));
  if (ui.goal) list = list.filter((o) => !m.get(o.id)?.has(ui.goal));
  if (ui.f !== 'all') {
    list = list.filter((o) => {
      const st = store.outletStatus(o);
      switch (ui.f) {
        case 'todo': return !((o.lastVisit || '') >= p.start) || st.overdue;
        case 'today': return st.visitedToday;
        case 'overdue': return st.overdue;
        case 'problem': return !!o.problem;
        case 'stale': return st.stale;
        case 'open': return st.prog.done < st.prog.total;
        case 'done': return st.complete;
        default: return true;
      }
    });
  }
  const by = {
    name: (a, b) => collator.compare(a.name, b.name),
    code: (a, b) => collator.compare(a.code || '', b.code || '') || collator.compare(a.name, b.name),
    status: (a, b) => store.outletProgress(a.id).pct - store.outletProgress(b.id).pct || collator.compare(a.name, b.name),
    next: (a, b) => (a.nextDate || '9999').localeCompare(b.nextDate || '9999') || (a.nextTime || '99').localeCompare(b.nextTime || '99') || collator.compare(a.name, b.name),
    last: (a, b) => (a.lastVisit || '').localeCompare(b.lastVisit || '') || collator.compare(a.name, b.name),
  }[ui.sort];
  return list.sort(by);
}

export function outletsView({ query }) {
  if (query.f) ui.f = query.f;
  if ('goal' in query) ui.goal = query.goal || '';
  else if (query.f) ui.goal = '';
  const goal = ui.goal && store.goals().find((g) => g.id === ui.goal);
  if (ui.goal && !goal) ui.goal = '';
  const total = store.outlets().length;

  return {
    nav: 'outlets',
    keepFocus: true,
    html: `${topbar('Торгові точки', { sub: `${total} ${total === 1 ? 'точка' : 'точок'}`, actions: `<a class="icon-btn" href="#/import" aria-label="Імпорт">${icon('upload')}</a>` })}
    <div class="sticky-tools">
      <div class="search">${icon('search')}<input id="q" type="search" placeholder="Пошук: назва, код, адреса" value="${esc(ui.q)}" autocomplete="off" enterkeyhint="search"></div>
      <div class="chips" id="chips">${FILTERS.map(([k, t]) => `<button class="chip${ui.f === k ? ' on' : ''}" data-f="${k}">${t}</button>`).join('')}</div>
      ${goal ? `<div class="goal-filter">Не закрито: <b>${esc(goal.title)}</b><button data-act="clear-goal" aria-label="Прибрати">${icon('x')}</button></div>` : ''}
      <div class="sortbar"><span id="cnt" class="muted"></span><label class="sort-sel">${icon('sort')}<select id="sort">${SORTS.map(([k, t]) => `<option value="${k}"${ui.sort === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
    </div>
    <div class="pad"><div class="olist" id="list"></div><div id="more-sentinel"></div><div class="foot-space"></div></div>
    <a class="fab" href="#/new" aria-label="Додати точку">${icon('plus')}</a>`,
    mount(el) {
      const listEl = el.querySelector('#list');
      const cnt = el.querySelector('#cnt');
      let data = [], shown = 0;
      const CH = 50;
      const more = () => {
        if (shown >= data.length) return;
        listEl.insertAdjacentHTML('beforeend', data.slice(shown, shown + CH).map((o) => outletRow(o)).join(''));
        shown += CH;
      };
      const render = () => {
        data = filtered();
        shown = 0;
        cnt.textContent = `Знайдено: ${data.length}`;
        listEl.innerHTML = data.length ? '' : empty(total ? 'Нічого не знайдено' : 'Ще немає точок', total ? 'Зміни пошук або фільтр' : 'Додай точку кнопкою «+» або імпортуй з Excel');
        more();
      };
      render();
      const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) more(); }, { rootMargin: '600px' });
      io.observe(el.querySelector('#more-sentinel'));
      const q = el.querySelector('#q');
      q.addEventListener('input', debounce(() => { ui.q = q.value; render(); }, 150));
      el.querySelector('#chips').onclick = (e) => {
        const b = e.target.closest('[data-f]');
        if (!b) return;
        ui.f = b.dataset.f;
        el.querySelectorAll('#chips .chip').forEach((c) => c.classList.toggle('on', c === b));
        b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
        render();
      };
      el.querySelector('#sort').onchange = (e) => { ui.sort = e.target.value; render(); };
      const cg = el.querySelector('[data-act=clear-goal]');
      if (cg) cg.onclick = () => { ui.goal = ''; location.hash = '#/outlets'; };
      return () => io.disconnect();
    },
  };
}
