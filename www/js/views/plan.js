import * as store from '../store.js';
import * as native from '../native.js';
import { icon, toast, sheet } from '../ui.js';
import { esc, today, addDays, fmtDate, fmtDateShort, diffDays, norm, collator, relDay, plural } from '../util.js';
import { topbar, outletRow, routeMapsUrl, empty } from './common.js';

const ui = { tab: 'route' };

export function planView({ query }) {
  if (query.tab) ui.tab = query.tab;
  const t = today();
  const list = store.outlets();
  const ids = store.route();
  const byId = new Map(list.map((o) => [o.id, o]));
  const routeList = ids.map((id) => byId.get(id)).filter(Boolean);
  const visitedN = routeList.filter((o) => store.isVisited(store.todayVisit(o.id))).length;

  let body;
  if (ui.tab === 'route') {
    body = `
      <section class="card route-card">
        <div class="card-h"><h2>Маршрут на сьогодні</h2><span class="muted">${visitedN}/${routeList.length} відвідано</span></div>
        ${routeList.length ? `<div class="route">${routeList.map((o, i) => {
          const done = store.isVisited(store.todayVisit(o.id));
          return `<div class="rstop${done ? ' done' : ''}">
            <div class="rnum">${done ? icon('check') : i + 1}</div>
            <a class="rmain" href="#/o/${o.id}"><b>${esc(o.name)}</b><span>${esc(o.address || '')}${o.nextTime && o.nextDate === t ? ' · ' + esc(o.nextTime) : ''}</span></a>
            <div class="rbtns"><button class="icon-btn sm" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Вгору">${icon('up')}</button><button class="icon-btn sm" data-down="${i}" ${i === routeList.length - 1 ? 'disabled' : ''} aria-label="Вниз">${icon('down')}</button><button class="icon-btn sm" data-rm="${o.id}" aria-label="Прибрати">${icon('x')}</button></div>
          </div>`;
        }).join('')}</div>` : `<p class="muted">Маршрут порожній. Додай точки вручну або заповни автоматично: заплановані на сьогодні + прострочені.</p>`}
        <div class="col-btns">
          <button class="btn primary big" data-act="add">${icon('plus')}Додати точки</button>
          <button class="btn ghost big" data-act="auto">${icon('sync')}Заповнити автоматично</button>
          ${routeList.length ? `<button class="btn ghost big" data-act="maps">${icon('nav')}Відкрити маршрут у Google Maps</button>` : ''}
          ${routeList.length ? `<button class="btn link" data-act="clear">Очистити маршрут</button>` : ''}
        </div>
        ${routeList.length > 10 ? '<p class="muted small">Google Maps приймає до 10 точок за раз — відкриються перші 10 невідвіданих.</p>' : ''}
      </section>`;
  } else {
    const overdue = list.filter((o) => o.nextDate && o.nextDate < t && (o.lastVisit || '') < o.nextDate).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
    const sched = list.filter((o) => o.nextDate && o.nextDate >= t).sort((a, b) => (a.nextDate + (a.nextTime || '99')).localeCompare(b.nextDate + (b.nextTime || '99')));
    const groups = new Map();
    for (const o of sched) {
      const n = diffDays(o.nextDate, t);
      const k = n === 0 ? 'Сьогодні' : n === 1 ? 'Завтра' : n < 7 ? 'Цього тижня' : 'Пізніше';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(o);
    }
    const staleDays = store.setting('staleDays');
    const stale = list.filter((o) => !o.nextDate || o.nextDate < t).filter((o) => !o.lastVisit || addDays(o.lastVisit, staleDays) < t).sort((a, b) => (a.lastVisit || '').localeCompare(b.lastVisit || '') || collator.compare(a.name, b.name));
    const sec = (title, arr, cls = '', extra = '') => arr.length ? `<section class="card ${cls}"><div class="card-h"><h2>${title}</h2><span class="count">${arr.length}</span></div>${extra}<div class="olist">${arr.slice(0, 40).map((o) => outletRow(o, { extra: `<span class="when">${o.nextDate ? fmtDateShort(o.nextDate) + (o.nextTime ? ' ' + esc(o.nextTime) : '') : ''}</span>` })).join('')}</div>${arr.length > 40 ? `<p class="muted center">і ще ${arr.length - 40}</p>` : ''}</section>` : '';
    body = (overdue.length || sched.length || stale.length)
      ? sec('Прострочені візити', overdue, 'bad-card', `<button class="btn sm soft" data-act="overdue-route">${icon('route')}Всі в маршрут</button>`)
        + [...groups.entries()].map(([k, arr]) => sec(k, arr)).join('')
        + sec(`Давно не відвідувані (${staleDays}+ днів)`, stale, '', `<p class="muted small">Без запланованого візиту і без відвідування ${staleDays}+ днів. Найстаріші — зверху.</p><button class="btn sm soft" data-act="stale-route">${icon('route')}Перші 10 у маршрут</button>`)
      : empty('Нічого не заплановано', 'Плануй наступний візит у картці точки — тут зʼявиться розклад з нагадуваннями.');
    ui._stale = stale; ui._overdue = overdue;
  }

  return {
    nav: 'plan',
    html: `${topbar('План', { sub: fmtDate(t) })}
      <div class="pad"><div class="seg"><button class="${ui.tab === 'route' ? 'on' : ''}" data-tab="route">Маршрут</button><button class="${ui.tab === 'sched' ? 'on' : ''}" data-tab="sched">Розклад візитів</button></div>
      ${body}<div class="foot-space"></div></div>`,
    mount(el) {
      el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { ui.tab = b.dataset.tab; location.replace('#/plan?tab=' + ui.tab); }));
      const act = (n, fn) => { const b = el.querySelector(`[data-act=${n}]`); if (b) b.onclick = fn; };
      const move = async (i, d) => { const r = [...ids]; [r[i], r[i + d]] = [r[i + d], r[i]]; await store.setRoute(r); };
      el.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => move(+b.dataset.up, -1)));
      el.querySelectorAll('[data-down]').forEach((b) => (b.onclick = () => move(+b.dataset.down, 1)));
      el.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => store.setRoute(ids.filter((x) => x !== b.dataset.rm))));
      act('clear', () => { const prev = ids; store.setRoute([]); toast('Маршрут очищено', { action: 'Скасувати', onAction: () => store.setRoute(prev) }); });
      act('auto', async () => {
        const add = list.filter((o) => (o.nextDate && o.nextDate <= t && (o.lastVisit || '') < o.nextDate) || o.nextDate === t)
          .sort((a, b) => (a.nextTime || '99').localeCompare(b.nextTime || '99'))
          .map((o) => o.id).filter((id) => !ids.includes(id));
        if (!add.length) return toast('Немає запланованих чи прострочених — додай вручну');
        await store.setRoute([...ids, ...add]);
        toast(`Додано ${add.length} ${plural(add.length, 'точку', 'точки', 'точок')}`);
      });
      act('maps', () => {
        const todo = routeList.filter((o) => !store.isVisited(store.todayVisit(o.id)));
        const url = routeMapsUrl((todo.length ? todo : routeList).slice(0, 10));
        if (!url) return toast('У точок немає адрес');
        native.openExternal(url);
      });
      act('add', () => pickOutlets(ids));
      act('overdue-route', async () => { await store.setRoute([...ids, ...ui._overdue.map((o) => o.id)]); toast('Прострочені додано в маршрут'); });
      act('stale-route', async () => { await store.setRoute([...ids, ...ui._stale.slice(0, 10).map((o) => o.id)]); toast('Додано в маршрут'); });
    },
  };
}

function pickOutlets(current) {
  const sel = new Set(current);
  const all = store.outlets().sort((a, b) => collator.compare(a.name, b.name));
  sheet(`<div class="search">${icon('search')}<input id="pq" type="search" placeholder="Пошук точки"></div>
    <div class="pick-list" id="pl"></div>
    <button class="btn primary big wide" data-ok>Готово</button>`, {
    title: 'Додати в маршрут',
    full: true,
    onMount: (b, close) => {
      const pl = b.querySelector('#pl');
      const render = (q = '') => {
        const n = norm(q);
        const arr = (n ? all.filter((o) => norm(o.name).includes(n) || norm(o.code).includes(n) || norm(o.address).includes(n)) : all).slice(0, 150);
        pl.innerHTML = arr.map((o) => `<label class="pick"><input type="checkbox" value="${o.id}" ${sel.has(o.id) ? 'checked' : ''}><span class="cb">${icon('check')}</span><span><b>${esc(o.name)}</b><small>${esc(o.address || '')}${o.lastVisit ? ' · ' + relDay(o.lastVisit) : ''}</small></span></label>`).join('') || '<p class="muted">Нічого не знайдено</p>';
      };
      render();
      b.querySelector('#pq').oninput = (e) => render(e.target.value);
      pl.onchange = (e) => { const c = e.target; if (c.checked) sel.add(c.value); else sel.delete(c.value); };
      b.querySelector('[data-ok]').onclick = async () => {
        const keep = current.filter((id) => sel.has(id));
        const added = [...sel].filter((id) => !current.includes(id));
        await store.setRoute([...keep, ...added]);
        close();
      };
    },
  });
}
