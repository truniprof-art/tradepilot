// Календар ранкових завдань + ранковий екран-«шлагбаум»
import * as store from '../store.js';
import * as native from '../native.js';
import { icon, toast, sheet, confirmBox } from '../ui.js';
import { esc, today, addDays, parseYmd, ymd, fmtDate, fmtDateFull, fmtDateShort, monthName, plural } from '../util.js';
import { topbar } from './common.js';

const ui = { sel: '', month: '' };
const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

function taskRow(t, date, { gate = false, overdue = false } = {}) {
  const done = store.taskDone(t, date);
  const rep = (t.repeat || 'none') !== 'none';
  return `<div class="trow${done ? ' done' : ''}" data-id="${t.id}" data-date="${date}">
    <button class="goal${done ? ' done' : ''}" data-tg>
      <span class="cb">${icon('check')}</span>
      <span class="goal-t">${esc(t.text)}<small>${[t.time && '🕘 ' + esc(t.time), rep && '↻ ' + store.REPEATS[t.repeat], overdue && `<span class="bad-t">з ${fmtDateShort(t.date)}</span>`].filter(Boolean).join(' · ')}</small></span>
    </button>
    ${gate ? (done ? '' : `<button class="btn sm ghost tlater" data-later>На завтра</button>`) : `<button class="icon-btn sm" data-edit aria-label="Змінити">${icon('edit')}</button>`}
  </div>`;
}

function bindRows(root, { gate = false } = {}) {
  root.querySelectorAll('.trow').forEach((r) => {
    const id = r.dataset.id, date = r.dataset.date;
    r.querySelector('[data-tg]').onclick = async () => {
      native.haptic(store.taskDone(store.allTasks().find((x) => x.id === id), date) ? 'light' : 'medium');
      await store.toggleTask(id, date);
    };
    const l = r.querySelector('[data-later]');
    if (l) l.onclick = async () => { await store.postponeTask(id, date); toast('Перенесено на завтра'); };
    const e = r.querySelector('[data-edit]');
    if (e) e.onclick = () => editTask(id);
  });
  void gate;
}

export function editTask(id, date) {
  const t = id ? store.allTasks().find((x) => x.id === id) : { text: '', time: '', repeat: 'none', date: date || today() };
  if (!t) return;
  sheet(`<form id="tf" autocomplete="off">
      <label class="lbl"><span>Завдання</span><textarea class="input" id="tt" rows="2" placeholder="Напр. перевірити залишки на складі" required>${esc(t.text)}</textarea></label>
      <div class="dt-row">
        <label class="field">${icon('cal')}<input type="date" id="td" value="${t.date}"></label>
        <label class="field">${icon('clock')}<input type="time" id="ttm" value="${esc(t.time || '')}"></label>
      </div>
      <label class="lbl" style="margin-top:12px"><span>Повтор</span><select class="input" id="tr">${Object.entries(store.REPEATS).map(([k, v]) => `<option value="${k}" ${t.repeat === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <button class="btn primary big wide" type="submit">${icon('check')}${id ? 'Зберегти' : 'Додати'}</button>
      ${id ? `<button class="btn danger-soft wide" type="button" data-del style="margin-top:10px">${icon('trash')}Видалити</button>` : ''}
    </form>`, {
    title: id ? 'Завдання' : 'Нове завдання',
    onMount: (b, close) => {
      const tt = b.querySelector('#tt');
      if (!id) setTimeout(() => tt.focus(), 280);
      b.querySelector('#tf').onsubmit = async (e) => {
        e.preventDefault();
        const text = tt.value.trim();
        if (!text) return;
        await store.saveTask({ ...(id ? { id } : {}), text, date: b.querySelector('#td').value || today(), time: b.querySelector('#ttm').value, repeat: b.querySelector('#tr').value });
        close();
        toast(id ? 'Збережено' : 'Завдання додано');
      };
      const d = b.querySelector('[data-del]');
      if (d) d.onclick = async () => {
        const rep = (t.repeat || 'none') !== 'none';
        if (rep && !(await confirmBox('Це повторюване завдання. Видалити його на всі дні?', { ok: 'Видалити', danger: true }))) return;
        await store.deleteTask(id);
        close();
        toast('Видалено', { action: 'Скасувати', onAction: () => store.restoreTask(id) });
      };
    },
  });
}

// ---------- календар ----------
export function tasksView({ query }) {
  const t = today();
  if (query.d) ui.sel = query.d;
  if (!ui.sel) ui.sel = t;
  if (!ui.month) ui.month = ui.sel.slice(0, 7);
  const first = parseYmd(ui.month + '-01');
  const start = addDays(ymd(first), -((first.getDay() + 6) % 7));
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const end = addDays(ymd(last), 6 - ((last.getDay() + 6) % 7));
  const map = store.monthTaskMap(start, end);
  const cells = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const m = map[d];
    const cls = [d.slice(0, 7) !== ui.month && 'out', d === t && 'today', d === ui.sel && 'sel', d < t && m && m.done < m.n && 'miss', m && m.done === m.n && 'full'].filter(Boolean).join(' ');
    cells.push(`<button class="cday ${cls}" data-d="${d}"><span>${+d.slice(8)}</span>${m ? `<i>${m.n > 3 ? m.n : '•'.repeat(m.n)}</i>` : ''}</button>`);
  }
  const list = store.tasksFor(ui.sel);
  const overdue = ui.sel === t ? store.overdueTasks(t) : [];
  const doneN = list.filter((x) => store.taskDone(x, ui.sel)).length;

  return {
    nav: 'more',
    html: `${topbar('Ранкові завдання', { back: true, sub: 'Показуються при першому відкритті за день' })}
    <div class="pad">
      <section class="card cal">
        <div class="cal-h"><button class="icon-btn" data-m="-1" aria-label="Попередній">${icon('back')}</button><b>${monthName(ui.month + '-01')} ${ui.month.slice(0, 4)}</b><button class="icon-btn flip" data-m="1" aria-label="Наступний">${icon('back')}</button></div>
        <div class="cal-wd">${WD.map((w) => `<span>${w}</span>`).join('')}</div>
        <div class="cal-grid">${cells.join('')}</div>
      </section>
      <section class="card">
        <div class="card-h"><h2>${ui.sel === t ? 'Сьогодні' : fmtDate(ui.sel)}</h2>${list.length ? `<span class="count">${doneN}/${list.length}</span>` : ''}</div>
        <div class="muted small" style="margin:-6px 0 10px">${fmtDateFull(ui.sel)}</div>
        <div class="goals" id="tl">${overdue.map((x) => taskRow(x, x.date, { overdue: true })).join('')}${list.map((x) => taskRow(x, ui.sel)).join('') || (overdue.length ? '' : '<p class="muted">На цей день завдань нема</p>')}</div>
        <button class="btn primary big wide" data-add style="margin-top:12px">${icon('plus')}Додати завдання</button>
      </section>
      <div class="foot-space"></div>
    </div>`,
    mount(el) {
      el.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { ui.sel = b.dataset.d; ui.month = ui.sel.slice(0, 7); window.dispatchEvent(new Event('tp-render')); }));
      el.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => {
        const d = parseYmd(ui.month + '-01'); d.setMonth(d.getMonth() + +b.dataset.m);
        ui.month = ymd(d).slice(0, 7);
        window.dispatchEvent(new Event('tp-render'));
      }));
      el.querySelector('[data-add]').onclick = () => editTask(null, ui.sel);
      bindRows(el.querySelector('#tl'));
    },
  };
}

// ---------- ранковий екран ----------
let gateEl = null;
export const gateOpen = () => !!gateEl;

export function renderGate() {
  const t = today();
  const items = store.morningList(t);
  const pending = items.filter((x) => !store.taskDone(x.t, x.date)).length;
  const done = items.length - pending;
  const h = new Date().getHours();
  if (!gateEl) {
    gateEl = document.createElement('div');
    gateEl.className = 'gate';
    document.body.appendChild(gateEl);
    document.body.classList.add('gated');
    requestAnimationFrame(() => gateEl.classList.add('open'));
  }
  const scroll = gateEl.querySelector('.gate-body')?.scrollTop || 0;
  gateEl.innerHTML = `
    <div class="gate-hero">
      <div class="hero-date">${fmtDateFull(t)}</div>
      <h1 class="hero-h">${h < 12 ? 'Доброго ранку!' : 'Спершу ранкові справи'}</h1>
      <div class="gate-prog"><div class="pbar"><i style="width:${items.length ? (done / items.length) * 100 : 100}%"></i></div><span>${done} з ${items.length}</span></div>
    </div>
    <div class="gate-body">
      ${gateNorms()}
      <div class="goals" id="gl">${items.map((x) => taskRow(x.t, x.date, { gate: true, overdue: x.overdue })).join('')}</div>
      <p class="muted small center gate-hint">${pending ? `Залишилось ${pending} ${plural(pending, 'завдання', 'завдання', 'завдань')}. Відміть усе або перенеси на завтра — тоді відкриється робота.` : 'Усе зроблено. Погнали!'}</p>
    </div>
    <div class="gate-foot">
      ${pending ? `<div class="gate-lock">${icon('warn')}Розпочати день можна після всіх відміток</div>` : `<button class="btn primary big wide gate-go" data-start>${icon('check')}Розпочати день</button>`}
    </div>`;
  gateEl.querySelector('.gate-body').scrollTop = scroll;
  bindRows(gateEl.querySelector('#gl'), { gate: true });
  const s = gateEl.querySelector('[data-start]');
  if (s) s.onclick = async () => {
    native.haptic('heavy');
    await store.startDay(t);
    closeGate();
  };
}

function gateNorms() {
  const mp = store.monthPlan();
  if (!mp.hasTargets || !mp.isWorkday) return '';
  const rows = mp.rows.filter((r) => r.target && !r.complete && r.norm > 0);
  if (!rows.length) return '';
  return `<div class="gate-norms"><div class="gn-h">Норма на сьогодні · план ${mp.pct}%</div>${rows.map((r) => `<div class="gn"><span>${esc(r.goal.title)}</span><b>${r.norm}</b></div>`).join('')}</div>`;
}

export function closeGate() {
  if (!gateEl) return;
  const g = gateEl;
  gateEl = null;
  g.classList.remove('open');
  document.body.classList.remove('gated');
  setTimeout(() => g.remove(), 300);
}

// Показати шлагбаум, якщо день ще не розпочато і є ранкові завдання
export function checkGate() {
  const t = today();
  if (store.dayStarted(t)) { closeGate(); return false; }
  if (!store.morningList(t).length) { if (gateEl) closeGate(); store.startDay(t); return false; }
  renderGate();
  return true;
}
