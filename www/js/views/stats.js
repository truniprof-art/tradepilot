import * as store from '../store.js';
import { icon } from '../ui.js';
import { ring, bars, line, progressBar } from '../charts.js';
import { esc, today, addDays, weekStart, monthStart, monthEnd, fmtDate, fmtDateShort, fmtDateFull, monthName, pct, wd, parseYmd, ymd } from '../util.js';
import { topbar, empty } from './common.js';

const ui = { mode: 'week', off: 0 };

function rangeFor(mode, off) {
  const t = today();
  if (mode === 'day') { const d = addDays(t, off); return { from: d, to: d, label: fmtDateFull(d) }; }
  if (mode === 'week') { const s = addDays(weekStart(t), off * 7); const e = addDays(s, 6); return { from: s, to: e, label: `${fmtDate(s)} – ${fmtDate(e)}` }; }
  const d = parseYmd(monthStart(t)); d.setMonth(d.getMonth() + off);
  const s = ymd(d); return { from: s, to: monthEnd(s), label: `${monthName(s)} ${s.slice(0, 4)}` };
}

function agg(from, to) {
  const vs = store.visitsInRange(from, to).filter(store.isVisited);
  let done = 0, total = 0;
  const outlets = new Set();
  for (const v of vs) { outlets.add(v.outletId); done += v.goals.filter((x) => x.d).length; total += v.goals.length; }
  return { vs, done, total, pct: pct(done, total), visited: outlets.size, visits: vs.length };
}

const delta = (a, b, unit = '') => {
  const d = a - b;
  if (!b && !a) return '';
  return `<span class="delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d)}${unit}</span>`;
};

export function statsView() {
  if (!store.outlets().length) return { nav: 'stats', html: topbar('Статистика') + `<div class="pad">${empty('Ще немає даних', 'Додай точки і почни відмічати цілі')}</div>` };
  const r = rangeFor(ui.mode, ui.off);
  const prev = rangeFor(ui.mode, ui.off - 1);
  const a = agg(r.from, r.to);
  const b = agg(prev.from, prev.to);
  const t = today();
  const gs = store.goals();

  // динаміка
  let chart = '';
  if (ui.mode === 'day') {
    const per = gs.map((g) => { let d = 0, n = 0; for (const v of a.vs) for (const x of v.goals) if (x.g === g.id) { n++; if (x.d) d++; } return { label: g.title.length > 9 ? g.title.slice(0, 8) + '…' : g.title, value: pct(d, n) }; });
    chart = a.vs.length ? bars(per, { max: 100, unit: '%' }) : '<p class="muted">У цей день візитів не було</p>';
  } else {
    const pts = [];
    for (let d = r.from; d <= r.to && d <= t; d = addDays(d, 1)) {
      const x = agg(d, d);
      pts.push({ label: ui.mode === 'week' ? wd(d) : d.slice(8, 10), value: x.visits ? x.pct : null });
    }
    chart = line(pts);
  }

  // по цілях
  const perGoal = gs.map((g) => { let d = 0, n = 0; for (const v of a.vs) for (const x of v.goals) if (x.g === g.id) { n++; if (x.d) d++; } return { g, d, n, p: pct(d, n) }; }).sort((x, y) => x.p - y.p);

  // тижні
  const weeks = [];
  for (let i = 7; i >= 0; i--) { const s = addDays(weekStart(t), -7 * i); const x = agg(s, addDays(s, 6)); weeks.push({ label: fmtDateShort(s), value: x.done, highlight: i === 0, p: x.pct }); }

  // рейтинги за останні 30 днів
  const from30 = addDays(t, -29);
  const per = new Map();
  for (const v of store.visitsInRange(from30, t).filter(store.isVisited)) {
    const x = per.get(v.outletId) || { d: 0, n: 0, miss: 0, visits: 0 };
    const d = v.goals.filter((y) => y.d).length;
    x.d += d; x.n += v.goals.length; x.miss += v.goals.length - d; x.visits++;
    per.set(v.outletId, x);
  }
  const rows = [...per.entries()].map(([id, x]) => ({ o: store.outlet(id), ...x, p: pct(x.d, x.n) })).filter((x) => x.o && !x.o.deleted);
  const best = [...rows].sort((x, y) => y.p - x.p || y.visits - x.visits).slice(0, 5);
  const worst = rows.filter((x) => x.miss > 0).sort((x, y) => y.miss - x.miss || x.p - y.p).slice(0, 5);
  const rank = (arr, f) => arr.length ? arr.map((x, i) => `<a class="rank" href="#/o/${x.o.id}"><span class="rk">${i + 1}</span><span class="rn"><b>${esc(x.o.name)}</b><small>${f(x)}</small></span><span class="rp ${x.p >= 80 ? 'ok' : x.p < 50 ? 'low' : ''}">${x.p}%</span></a>`).join('') : '<p class="muted">Поки немає даних</p>';

  return {
    nav: 'stats',
    html: `${topbar('Статистика')}
    <div class="pad">
      <div class="seg">${[['day', 'День'], ['week', 'Тиждень'], ['month', 'Місяць']].map(([k, l]) => `<button class="${ui.mode === k ? 'on' : ''}" data-mode="${k}">${l}</button>`).join('')}</div>
      <div class="period-nav"><button class="icon-btn" data-off="-1" aria-label="Назад">${icon('back')}</button><b>${esc(r.label)}</b><button class="icon-btn flip" data-off="1" ${ui.off >= 0 ? 'disabled' : ''} aria-label="Вперед">${icon('back')}</button></div>

      <section class="card kpi-card">
        <div class="kpi-ring">${ring(a.pct, { size: 108, stroke: 11, label: a.pct + '%', sub: 'виконання' })}</div>
        <div class="kpis">
          <div><b>${a.visited}</b><span>точок відвідано ${delta(a.visited, b.visited)}</span></div>
          <div><b>${a.done}</b><span>цілей виконано ${delta(a.done, b.done)}</span></div>
          <div><b>${a.total - a.done}</b><span>не закрито у візитах</span></div>
          <div class="muted small">vs попередній: ${b.pct}% ${delta(a.pct, b.pct, '%')}</div>
        </div>
      </section>

      <section class="card"><div class="card-h"><h2>${ui.mode === 'day' ? 'Виконання по цілях' : 'Динаміка виконання'}</h2></div>${chart}</section>

      ${ui.mode !== 'day' ? `<section class="card"><div class="card-h"><h2>По цілях</h2><span class="muted">найслабші зверху</span></div>
        ${perGoal.map((x) => `<div class="goal-stat"><div class="gs-top"><span>${esc(x.g.title)}</span><b>${x.p}%</b></div>${progressBar(x.p, x.p < 50 ? 'low' : '')}<div class="gs-sub">${x.d} з ${x.n} візитів</div></div>`).join('')}</section>` : ''}

      <section class="card"><div class="card-h"><h2>Порівняння тижнів</h2><span class="muted">цілей закрито</span></div>
        ${bars(weeks)}
        <div class="wk-cmp">Цей тиждень: <b>${weeks[7].value}</b> ${delta(weeks[7].value, weeks[6].value)} · минулий: ${weeks[6].value}</div>
      </section>

      <section class="card"><div class="card-h"><h2>Найкращі точки</h2><span class="muted">30 днів</span></div>${rank(best, (x) => `${x.visits} візит. · ${x.d}/${x.n} цілей`)}</section>
      <section class="card"><div class="card-h"><h2>Найбільше незакритих</h2><span class="muted">30 днів</span></div>${rank(worst, (x) => `${x.miss} незакритих за ${x.visits} візит.`)}</section>
      <div class="foot-space"></div>
    </div>`,
    mount(el) {
      el.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { ui.mode = b.dataset.mode; ui.off = 0; window.dispatchEvent(new Event('tp-render')); }));
      el.querySelectorAll('[data-off]').forEach((b) => (b.onclick = () => { ui.off = Math.min(0, ui.off + +b.dataset.off); window.dispatchEvent(new Event('tp-render')); }));
    },
  };
}
