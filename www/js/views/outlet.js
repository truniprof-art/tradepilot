import * as store from '../store.js';
import * as native from '../native.js';
import { icon, toast, sheet, confirmBox } from '../ui.js';
import { ring } from '../charts.js';
import { esc, today, addDays, fmtDate, fmtDateShort, fmtDateFull, relDay, debounce, pct } from '../util.js';
import { topbar, go, mapsUrl, empty } from './common.js';

const timeOf = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function outletView({ params }) {
  const o = store.outlet(params.id);
  if (!o || o.deleted) return { html: topbar('Точка', { back: true }) + `<div class="pad">${empty('Точку не знайдено')}</div>` };
  const gs = store.goals();
  const row = store.periodMatrix().get(o.id) || new Map();
  const tv = store.todayVisit(o.id);
  const visited = store.isVisited(tv);
  const prog = store.outletProgress(o.id);
  const inRoute = store.route().includes(o.id);
  const p = store.period();
  const phrases = store.setting('phrases') || [];
  const t = today();
  const overdue = o.nextDate && o.nextDate < t && (o.lastVisit || '') < o.nextDate;

  const goalRows = gs.map((g) => {
    const st = row.get(g.id);
    const isToday = st && st.date === t;
    const sub = st ? (isToday ? `сьогодні о ${timeOf(st.d)}` : `закрито ${fmtDateShort(st.date)}`) : '';
    return `<button class="goal${st ? ' done' : ''}${st && !isToday ? ' earlier' : ''}" data-goal="${g.id}">
      <span class="cb">${icon('check')}</span>
      <span class="goal-t">${esc(g.title)}${sub ? `<small>${sub}</small>` : ''}</span>
    </button>`;
  }).join('');

  return {
    nav: 'outlets',
    html: `${topbar(o.name, { back: true, sub: o.code ? esc(o.code) : '', actions: `<a class="icon-btn" href="#/o/${o.id}/edit" aria-label="Редагувати">${icon('edit')}</a><button class="icon-btn" data-act="menu" aria-label="Ще">${icon('more')}</button>` })}
    <div class="pad">
      <section class="card ocard">
        <div class="ocard-main">
          <div class="ocard-info">
            ${o.problem ? `<span class="badge bad">${icon('warn')}Проблемна точка</span>` : ''}
            <button class="info-line" data-act="map">${icon('pin')}<span>${esc(o.address || 'Адреса не вказана')}</span></button>
            ${o.phone ? `<a class="info-line" href="tel:${esc(o.phone.replace(/[^\d+]/g, ''))}">${icon('phone')}<span>${esc(o.phone)}${o.contact ? ' · ' + esc(o.contact) : ''}</span></a>` : o.contact ? `<div class="info-line">${icon('phone')}<span>${esc(o.contact)}</span></div>` : ''}
            <div class="info-line muted">${icon('clock')}<span>${o.lastVisit ? 'Останній візит: ' + relDay(o.lastVisit) : 'Ще не відвідувалась'}</span></div>
          </div>
          <div class="ocard-ring">${ring(prog.pct, { size: 92, stroke: 9, label: `${prog.done}/${prog.total}`, sub: prog.pct + '%' })}</div>
        </div>
        <div class="ocard-btns">
          <button class="btn big visit-btn${visited ? ' on' : ''}" data-act="visited">${icon('check')}${visited ? 'Відвідано сьогодні' : 'Позначити відвіданою'}</button>
          <button class="btn big ghost sq${inRoute ? ' on' : ''}" data-act="route" aria-label="Маршрут">${icon('route')}</button>
        </div>
      </section>

      <section class="card">
        <div class="card-h"><h2>Цілі <span class="muted">· ${esc(p.label)}</span></h2>
          ${prog.done < prog.total ? `<button class="btn sm soft" data-act="all">${icon('done_all')}Все</button>` : `<span class="badge ok">${icon('check')}100%</span>`}</div>
        <div class="goals">${goalRows || '<p class="muted">Немає цілей. <a href="#/goals">Додати</a></p>'}</div>
      </section>

      <section class="card">
        <div class="card-h"><h2>Коментар до візиту</h2><span class="muted">${fmtDate(t)}</span></div>
        <textarea id="comment" class="input" rows="3" placeholder="Що сталося в точці?">${esc(tv?.comment || '')}</textarea>
        <div class="chips wrap">${phrases.map((ph, i) => `<button class="chip sm" data-ph="${i}">${esc(ph)}</button>`).join('')}</div>
        <div class="row-btns tight">
          <button class="btn sm ghost" data-act="last-comment">${icon('copy')}Попередній коментар</button>
          <button class="btn sm ${o.problem ? 'danger-soft on' : 'ghost'}" data-act="problem">${icon('warn')}${o.problem ? 'Проблемна' : 'Проблема'}</button>
        </div>
      </section>

      <section class="card">
        <div class="card-h"><h2>Наступний візит</h2>${overdue ? '<span class="badge bad">Прострочено</span>' : ''}</div>
        <div class="dt-row">
          <label class="field">${icon('cal')}<input type="date" id="nd" value="${esc(o.nextDate || '')}" min="${addDays(t, -365)}"></label>
          <label class="field">${icon('clock')}<input type="time" id="nt" value="${esc(o.nextTime || '')}"></label>
        </div>
        <div class="chips wrap">
          <button class="chip sm" data-nd="1">Завтра</button><button class="chip sm" data-nd="3">+3 дні</button>
          <button class="chip sm" data-nd="7">+1 тиждень</button><button class="chip sm" data-nd="14">+2 тижні</button>
          ${o.nextDate ? '<button class="chip sm" data-nd="clear">Очистити</button>' : ''}
        </div>
        <div class="toggle-row">
          <span>${icon('bell')}Нагадування${o.nextTime ? ` за ${store.setting('remindBefore')} хв` : ' о 9:00'}</span>
          <label class="switch"><input type="checkbox" id="remind" ${o.remind !== false ? 'checked' : ''}><i></i></label>
        </div>
        ${o.nextDate ? `<button class="btn sm ghost" data-act="ics">${icon('cal')}Додати в календар телефону</button>` : ''}
      </section>

      <section class="card">
        <div class="card-h"><h2>Нотатки по точці</h2><span class="muted">постійні</span></div>
        <textarea id="note" class="input" rows="3" placeholder="Графік приймання, хто вирішує, особливості…">${esc(o.note || '')}</textarea>
      </section>

      <section class="card">
        <div class="card-h"><h2>Історія візитів</h2></div>
        <div id="hist" class="hist"><div class="skeleton"></div></div>
      </section>
      <div class="foot-space"></div>
    </div>`,
    async mount(el) {
      const id = o.id;
      el.querySelectorAll('[data-goal]').forEach((b) => {
        b.onclick = async () => {
          b.classList.toggle('done');
          native.haptic(b.classList.contains('done') ? 'medium' : 'light');
          const r = await store.toggleGoal(id, b.dataset.goal);
          if (!r.done && r.fromDate && r.fromDate !== today()) toast(`Відмітку знято з візиту ${fmtDateShort(r.fromDate)}`);
          const prog2 = store.outletProgress(id);
          const pr = store.monthPlan().rows.find((x) => x.goal.id === b.dataset.goal && x.target);
          if (r.done && prog2.done === prog2.total) toast('Усі цілі в точці закриті 🔥', { type: 'ok' });
          else if (r.done && pr) toast(pr.complete ? `${pr.goal.title}: план ${pr.target} виконано!` : `${pr.goal.title}: ${pr.done}/${pr.target} · сьогодні ${pr.doneToday} з ${pr.norm}`, { type: 'ok' });
        };
      });
      const act = (n, fn) => { const b = el.querySelector(`[data-act=${n}]`); if (b) b.onclick = fn; };
      act('visited', async () => { native.haptic('medium'); await store.setVisited(id, !store.isVisited(store.todayVisit(id))); });
      act('route', async () => { const on = await store.toggleRoute(id); toast(on ? 'Додано в маршрут на сьогодні' : 'Прибрано з маршруту'); });
      act('all', async () => {
        const n = await store.closeAllGoals(id);
        native.haptic('heavy');
        toast(`Закрито ${n} ${n === 1 ? 'ціль' : n < 5 ? 'цілі' : 'цілей'}`, { action: 'Скасувати', onAction: async () => {
          const v = store.todayVisit(id);
          if (!v) return;
          const ts = Math.max(...v.goals.map((x) => x.d || 0));
          await store.updateVisit(v.id, { goals: v.goals.map((x) => (x.d === ts ? { ...x, d: null } : x)) });
        } });
      });
      act('map', () => native.openExternal(mapsUrl(o)));
      act('problem', async () => {
        const cur = store.outlet(id);
        await store.saveOutlet({ id, problem: !cur.problem });
        if (!cur.problem) await store.updateTodayVisit(id, { problem: true });
        else if (store.todayVisit(id)) await store.updateTodayVisit(id, { problem: false });
      });
      act('ics', () => native.saveFile(`vizyt-${(o.code || o.name).replace(/[^\wа-яіїєґ-]+/gi, '_')}.ics`, native.icsFor(store.outlet(id)), 'text/calendar'));
      act('menu', () => outletMenu(id));

      const comment = el.querySelector('#comment');
      const saveComment = debounce(async () => { await store.updateTodayVisit(id, { comment: comment.value.trim() }); }, 600);
      comment.addEventListener('input', saveComment);
      comment.addEventListener('blur', () => saveComment.flush());
      el.querySelectorAll('[data-ph]').forEach((b) => (b.onclick = () => {
        const ph = phrases[+b.dataset.ph];
        comment.value = comment.value.trim() ? comment.value.trim() + '. ' + ph : ph;
        saveComment.flush();
        native.haptic();
      }));
      act('last-comment', async () => {
        const h = await store.historyOf(id);
        const prev = h.find((v) => v.date !== today() && v.comment);
        if (!prev) return toast('Попередніх коментарів немає');
        comment.value = comment.value.trim() ? comment.value.trim() + '. ' + prev.comment : prev.comment;
        saveComment.flush();
        toast(`Скопійовано з ${fmtDateShort(prev.date)}`);
      });

      const note = el.querySelector('#note');
      const saveNote = debounce(() => store.saveOutlet({ id, note: note.value }), 700);
      note.addEventListener('input', saveNote);
      note.addEventListener('blur', () => saveNote.flush());

      const nd = el.querySelector('#nd'), nt = el.querySelector('#nt'), rem = el.querySelector('#remind');
      const saveNext = async (date, time) => {
        await store.saveOutlet({ id, nextDate: date, nextTime: time, remind: rem.checked });
        if (store.todayVisit(id)) await store.updateTodayVisit(id, { nextDate: date, nextTime: time });
        if (date && rem.checked) native.notifPermission(true).then(() => native.rescheduleAll());
        else native.rescheduleAll();
      };
      nd.onchange = () => saveNext(nd.value, nt.value).then(() => nd.value && toast(`Візит заплановано: ${fmtDate(nd.value)}${nt.value ? ' о ' + nt.value : ''}`));
      nt.onchange = () => saveNext(nd.value || addDays(today(), 1), nt.value);
      rem.onchange = () => saveNext(nd.value, nt.value);
      el.querySelectorAll('[data-nd]').forEach((b) => (b.onclick = () => {
        const v = b.dataset.nd === 'clear' ? '' : addDays(today(), +b.dataset.nd);
        saveNext(v, v ? nt.value : '').then(() => v && toast(`Наступний візит: ${fmtDate(v)}`));
      }));

      // історія (повна, з БД)
      const h = await store.historyOf(id);
      const hist = el.querySelector('#hist');
      if (!hist) return;
      hist.innerHTML = h.length ? h.slice(0, 60).map((v) => {
        const d = v.goals.filter((x) => x.d).length;
        const pc = pct(d, v.goals.length);
        return `<a class="hrow" href="#/v/${v.id}">
          <div class="hdate"><b>${fmtDateShort(v.date)}</b><span>${v.date === today() ? 'сьогодні' : relDay(v.date)}</span></div>
          <div class="hmain"><div class="hbar"><i style="width:${pc}%"></i></div>
            <div class="hsub">${d}/${v.goals.length} цілей${v.problem ? ' · <span class="bad-t">проблема</span>' : ''}${v.nextDate ? ' · далі ' + fmtDateShort(v.nextDate) : ''}</div>
            ${v.comment ? `<div class="hcom">${esc(v.comment)}</div>` : ''}</div>
          <div class="hpct ${pc === 100 ? 'ok' : pc < 50 ? 'low' : ''}">${pc}%</div>
        </a>`;
      }).join('') + (h.length > 60 ? `<p class="muted center">Показано 60 з ${h.length}</p>` : '') : '<p class="muted">Візитів ще не було</p>';
    },
  };
}

function outletMenu(id) {
  const o = store.outlet(id);
  sheet(`<div class="menu">
    <button data-m="copy">${icon('copy')}Скопіювати дані точки</button>
    <button data-m="edit">${icon('edit')}Редагувати</button>
    <button data-m="del" class="danger-t">${icon('trash')}Видалити точку</button>
  </div>`, {
    title: o.name,
    onMount: (b, close) => {
      b.querySelector('[data-m=copy]').onclick = async () => {
        await native.copyText([o.name, o.code && 'Код: ' + o.code, o.address, o.phone, o.contact].filter(Boolean).join('\n'));
        close(); toast('Скопійовано');
      };
      b.querySelector('[data-m=edit]').onclick = () => { close(); go(`#/o/${id}/edit`); };
      b.querySelector('[data-m=del]').onclick = async () => {
        close();
        if (await confirmBox(`Видалити «${o.name}»? Історія візитів збережеться в бекапі.`, { ok: 'Видалити', danger: true })) {
          await store.deleteOutlet(id);
          history.back();
          toast('Точку видалено', { action: 'Скасувати', onAction: () => store.restoreOutlet(id) });
        }
      };
    },
  });
}

// ---------- форма точки ----------
export function outletForm({ params }) {
  const o = params.id ? store.outlet(params.id) : null;
  const v = o || { code: '', name: '', address: '', phone: '', contact: '', note: '' };
  const f = (id, label, val, attrs = '') => `<label class="lbl"><span>${label}</span><input class="input" id="${id}" value="${esc(val || '')}" ${attrs}></label>`;
  return {
    nav: 'outlets',
    html: `${topbar(o ? 'Редагувати точку' : 'Нова точка', { back: true })}
    <div class="pad"><form class="card form" id="f" autocomplete="off">
      ${f('name', 'Назва *', v.name, 'required placeholder="Маркет «Оазис»"')}
      ${f('code', 'Код / номер', v.code, 'placeholder="TT-0001"')}
      ${f('address', 'Адреса', v.address, 'placeholder="вул. Шевченка, 12"')}
      ${f('phone', 'Телефон', v.phone, 'type="tel" inputmode="tel" placeholder="+380…"')}
      ${f('contact', 'Контактна особа', v.contact, 'placeholder="Ім\'я власника/товарознавця"')}
      <label class="lbl"><span>Нотатка</span><textarea class="input" id="note" rows="3">${esc(v.note || '')}</textarea></label>
      <button class="btn primary big wide" type="submit">${icon('check')}Зберегти</button>
      ${o ? `<button class="btn danger-soft big wide" type="button" data-act="del">${icon('trash')}Видалити точку</button>` : ''}
    </form></div>`,
    mount(el) {
      const form = el.querySelector('#f');
      if (!o) setTimeout(() => el.querySelector('#name').focus(), 300);
      form.onsubmit = async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(['name', 'code', 'address', 'phone', 'contact', 'note'].map((k) => [k, el.querySelector('#' + k).value.trim()]));
        if (!data.name) return toast('Вкажи назву');
        if (data.code) {
          const dup = store.outlets().find((x) => x.code && x.code.toLowerCase() === data.code.toLowerCase() && x.id !== o?.id);
          if (dup && !(await confirmBox(`Код ${data.code} вже є у «${dup.name}». Все одно зберегти?`))) return;
        }
        const saved = await store.saveOutlet(o ? { id: o.id, ...data } : data);
        toast(o ? 'Збережено' : 'Точку додано');
        if (o) history.back(); else location.replace(`#/o/${saved.id}`);
      };
      const d = el.querySelector('[data-act=del]');
      if (d) d.onclick = async () => {
        if (await confirmBox(`Видалити «${o.name}»?`, { ok: 'Видалити', danger: true })) {
          await store.deleteOutlet(o.id);
          location.replace('#/outlets');
          toast('Точку видалено', { action: 'Скасувати', onAction: () => store.restoreOutlet(o.id) });
        }
      };
    },
  };
}

// ---------- деталі візиту ----------
export function visitView({ params }) {
  return {
    nav: 'outlets',
    html: `${topbar('Візит', { back: true })}<div class="pad" id="vbox"><div class="skeleton"></div></div>`,
    async mount(el) {
      const v = await store.getVisit(params.id);
      const box = el.querySelector('#vbox');
      if (!v) { box.innerHTML = empty('Візит не знайдено'); return; }
      const o = store.outlet(v.outletId);
      const d = v.goals.filter((x) => x.d).length;
      const pc = pct(d, v.goals.length);
      box.innerHTML = `
        <section class="card">
          <div class="v-head"><div><div class="muted">${fmtDateFull(v.date)}${v.visitedAt ? ' · ' + timeOf(v.visitedAt) : ''}</div>
            <a class="v-name" href="#/o/${v.outletId}">${esc(o?.name || 'Видалена точка')}</a></div>
            ${ring(pc, { size: 76, stroke: 8, label: pc + '%' })}</div>
          ${v.problem ? `<span class="badge bad">${icon('warn')}Проблема</span>` : ''}
        </section>
        <section class="card">
          <div class="card-h"><h2>Цілі (${d}/${v.goals.length})</h2><span class="muted">торкнись, щоб виправити</span></div>
          <div class="goals">${v.goals.map((x, i) => `<button class="goal${x.d ? ' done' : ''}" data-i="${i}"><span class="cb">${icon('check')}</span><span class="goal-t">${esc(x.t)}</span></button>`).join('')}</div>
        </section>
        <section class="card">
          <div class="card-h"><h2>Коментар</h2></div>
          <textarea id="vc" class="input" rows="3" placeholder="Без коментаря">${esc(v.comment || '')}</textarea>
          ${v.nextDate ? `<div class="info-line">${icon('cal')}<span>Наступний візит: ${fmtDate(v.nextDate)}${v.nextTime ? ' о ' + esc(v.nextTime) : ''}</span></div>` : ''}
        </section>`;
      let cur = v;
      box.querySelectorAll('[data-i]').forEach((b) => (b.onclick = async () => {
        const i = +b.dataset.i;
        const goals = cur.goals.map((x, k) => (k === i ? { ...x, d: x.d ? null : cur.visitedAt || Date.now() } : x));
        cur = { ...cur, goals };
        b.classList.toggle('done');
        native.haptic();
        await store.updateVisit(cur.id, { goals });
      }));
      const vc = box.querySelector('#vc');
      const save = debounce(() => store.updateVisit(cur.id, { comment: vc.value.trim() }), 600);
      vc.addEventListener('input', save);
      vc.addEventListener('blur', () => save.flush());
    },
  };
}
