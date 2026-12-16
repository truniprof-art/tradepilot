import * as store from '../store.js';
import * as sync from '../sync.js';
import { icon } from '../ui.js';
import { ring, bars, progressBar } from '../charts.js';
import { esc, pct, fmtDateFull, today, wd, plural } from '../util.js';
import { outletRow, empty } from './common.js';

export function home() {
  const d = store.dashboard();
  const mp = store.monthPlan();
  const planPct = mp.hasTargets ? mp.pct : pct(d.periodDone, d.periodTotal);
  const syncSt = sync.configured() ? sync.state() : null;
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Доброго ранку' : hour < 18 ? 'Доброго дня' : 'Доброго вечора';

  if (!d.total) {
    return {
      nav: 'home',
      html: `<div class="hero"><div class="hero-top"><div><div class="hero-date">${fmtDateFull(today())}</div><h1 class="hero-h">TradePilot</h1></div></div></div>
      <div class="pad">${empty('Додай свої торгові точки', 'Імпортуй список з Excel/CSV або додай вручну. Цілі вже налаштовані — їх можна змінити.', `<div class="col-btns"><a class="btn primary big" href="#/import">${icon('upload')}Імпорт з Excel / CSV</a><a class="btn ghost big" href="#/new">${icon('plus')}Додати точку вручну</a><button class="btn link" data-act="demo">Завантажити демо-дані (120 точок)</button></div>`)}</div>`,
      mount(el) {
        el.querySelector('[data-act=demo]').onclick = async () => { await store.loadDemo(120); };
      },
    };
  }

  const toVisit = d.toVisit.slice(0, 6);
  const open = d.openByGoal.filter((x) => x.open > 0).sort((a, b) => b.open - a.open);
  const maxDay = Math.max(1, ...d.days.map((x) => x.done));

  return {
    nav: 'home',
    html: `
    <div class="hero">
      <div class="hero-top">
        <div><div class="hero-date">${fmtDateFull(today())}</div><h1 class="hero-h">${greet}!</h1></div>
        ${syncSt ? `<a href="#/sync" class="sync-dot ${syncSt.lastError ? 'err' : syncSt.lastOk ? 'ok' : ''}" aria-label="Синхронізація">${icon('cloud')}</a>` : ''}
      </div>
      <div class="hero-main">
        <div class="hero-ring">${ring(planPct, { size: 132, stroke: 13, label: planPct + '%', sub: 'план', color: '#7EE0A8', track: 'rgba(255,255,255,.14)' })}</div>
        ${mp.hasTargets ? `<div class="hero-stats">
          <div class="hs"><b>${mp.totalDone}<small> / ${mp.totalTarget}</small></b><span>закрито по плану</span></div>
          <div class="hs"><b>${mp.isWorkday ? `${mp.doneTodayNorm}<small> / ${mp.normToday}</small>` : '—'}</b><span>${mp.isWorkday ? 'норма на сьогодні' : 'сьогодні вихідний'}</span></div>
          <div class="hs-period">${esc(mp.monthLabel)} · ${mp.workdaysLeft} ${plural(mp.workdaysLeft, 'робочий день', 'робочі дні', 'робочих днів')}</div>
        </div>` : `<div class="hero-stats">
          <div class="hs"><b>${d.periodDone}</b><span>цілей закрито</span></div>
          <div class="hs"><b>${d.remaining}</b><span>залишилось</span></div>
          <div class="hs-period">${esc(d.period.label)}</div>
        </div>`}
      </div>
    </div>
    <div class="pad overlap">
      ${planCard(mp)}
      <div class="tiles" style="margin-top:12px">
        <a class="tile" href="#/outlets"><span class="tile-ic">${icon('store')}</span><b>${d.total}</b><span>Точок всього</span></a>
        <a class="tile" href="#/outlets?f=today"><span class="tile-ic g">${icon('check')}</span><b>${d.visitedToday}</b><span>Відвідано сьогодні</span></a>
        <div class="tile"><span class="tile-ic g">${icon('target')}</span><b>${d.goalsToday}</b><span>Цілей сьогодні</span></div>
        <a class="tile" href="#/outlets?f=todo"><span class="tile-ic w">${icon('flag')}</span><b>${d.toVisit.length}</b><span>Треба відвідати</span></a>
      </div>

      ${tasksCard()}
      <a class="btn primary big wide report-cta" href="#/report">${icon('report')}Звіт за сьогодні</a>

      <section class="card">
        <div class="card-h"><h2>Останні 7 днів</h2><span class="muted">цілей закрито</span></div>
        ${bars(d.days.map((x) => ({ label: wd(x.d), value: x.done, highlight: x.d === today() })), { max: maxDay })}
      </section>

      <section class="card">
        <div class="card-h"><h2>Незакриті цілі</h2><a class="link" href="#/goals">Змінити</a></div>
        ${open.length ? open.map((x) => `<a class="goal-stat" href="#/outlets?goal=${x.goal.id}">
            <div class="gs-top"><span>${esc(x.goal.title)}</span><b>${x.open}</b></div>
            ${progressBar(pct(x.done, x.done + x.open))}
            <div class="gs-sub">закрито ${x.done} з ${x.done + x.open} · ${pct(x.done, x.done + x.open)}%</div>
          </a>`).join('') : `<div class="all-done">${icon('done_all')} Усі цілі закриті в усіх точках. Красава!</div>`}
      </section>

      <section class="card">
        <div class="card-h"><h2>Треба відвідати</h2><a class="link" href="#/outlets?f=todo">Усі ${d.toVisit.length}</a></div>
        ${toVisit.length ? `<div class="olist">${toVisit.map((o) => outletRow(o)).join('')}</div>` : `<div class="all-done">${icon('check')} Усі точки відвідані в цьому періоді</div>`}
      </section>
      <div class="foot-space"></div>
    </div>`,
  };
}

function planCard(mp) {
  if (!mp.hasTargets) return `<a class="task-mini" href="#/goals">${icon('target')}<span>Задай план по цілях: «Carlsberg — 50 точок на місяць»</span><b>Задати</b></a>`;
  const rows = mp.rows.filter((r) => r.target).sort((a, b) => (a.complete - b.complete) || (b.norm - b.doneToday) - (a.norm - a.doneToday));
  const noT = mp.rows.filter((r) => !r.target);
  return `<section class="card plan-card">
    <div class="card-h"><h2>План місяця</h2><span class="muted">${mp.workdaysLeft} роб. дн.${mp.buffer ? ` · запас ${mp.buffer}` : ''}</span></div>
    ${rows.map((r) => {
      const st = r.complete ? 'done' : !mp.isWorkday ? 'off' : r.doneToday >= r.norm ? 'ok' : r.doneToday > 0 ? 'mid' : 'todo';
      const paceT = r.complete ? '' : r.pace > 0 ? `<span class="pace up">+${r.pace} до графіка</span>` : r.pace < 0 ? `<span class="pace down">${r.pace} від графіка</span>` : '<span class="pace">по графіку</span>';
      return `<a class="prow" href="#/outlets?goal=${r.goal.id}">
        <div class="prow-top"><span class="prow-t">${esc(r.goal.title)}</span><b>${r.done}<small>/${r.target}</small></b></div>
        ${progressBar(r.pct, r.pace < 0 && !r.complete ? 'low' : '')}
        <div class="prow-sub">
          ${r.complete ? `<span class="norm done">${icon('check')}План виконано</span>` : mp.isWorkday ? `<span class="norm ${st}">Сьогодні: ${r.doneToday} з ${r.norm}</span>` : `<span class="norm off">Вихідний · ще ${r.remain}</span>`}
          ${paceT}
        </div>
      </a>`;
    }).join('')}
    ${noT.length ? `<div class="muted small" style="margin-top:8px">Без плану: ${noT.map((r) => `${esc(r.goal.title)} (${r.done})`).join(', ')}</div>` : ''}
  </section>`;
}

function tasksCard() {
  const t = today();
  const list = store.tasksFor(t);
  if (!list.length) return `<a class="task-mini" href="#/tasks">${icon('cal')}<span>Ранкові завдання: на сьогодні нема</span><b>Додати</b></a>`;
  const done = list.filter((x) => store.taskDone(x, t)).length;
  return `<a class="task-mini${done === list.length ? ' ok' : ''}" href="#/tasks">${icon('cal')}<span>Ранкові завдання: <b>${done}/${list.length}</b></span><b>Календар</b></a>`;
}

export const _p = plural;
