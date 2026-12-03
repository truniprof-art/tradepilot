import * as store from '../store.js';
import { icon } from '../ui.js';
import { miniRing } from '../charts.js';
import { esc, relDay, fmtDateShort, today } from '../util.js';

export const go = (h) => { if (location.hash !== h) location.hash = h; };

export function topbar(title, { back = false, actions = '', sub = '' } = {}) {
  return `<header class="topbar">
    ${back ? `<button class="icon-btn" data-act="back" aria-label="Назад">${icon('back')}</button>` : ''}
    <div class="tb-title"><h1>${esc(title)}</h1>${sub ? `<div class="tb-sub">${sub}</div>` : ''}</div>
    <div class="tb-actions">${actions}</div>
  </header>`;
}

export function statusBadge(st, o) {
  if (st.visitedToday) return `<span class="badge ok">${icon('check')}Сьогодні</span>`;
  if (st.overdue) return `<span class="badge bad">Прострочено</span>`;
  if (st.plannedToday) return `<span class="badge plan">${o.nextTime ? esc(o.nextTime) : 'Сьогодні'}</span>`;
  if (o.nextDate && o.nextDate > today()) return `<span class="badge soft">${icon('cal')}${fmtDateShort(o.nextDate)}</span>`;
  if (st.stale) return `<span class="badge warn">Давно</span>`;
  return '';
}

export function outletRow(o, { extra = '', showLast = true } = {}) {
  const st = store.outletStatus(o);
  const p = st.prog;
  return `<a class="orow${o.problem ? ' problem' : ''}" href="#/o/${o.id}">
    <div class="orow-ring">${miniRing(p.pct)}<span>${p.done}/${p.total}</span></div>
    <div class="orow-main">
      <div class="orow-name">${o.problem ? `<i class="dot-bad"></i>` : ''}${esc(o.name)}</div>
      <div class="orow-sub">${o.code ? `<b>${esc(o.code)}</b> · ` : ''}${esc(o.address || '—')}</div>
      ${showLast ? `<div class="orow-meta">${o.lastVisit ? 'Візит: ' + relDay(o.lastVisit) : 'Ще не відвідувалась'}</div>` : ''}
    </div>
    <div class="orow-side">${statusBadge(st, o)}${extra}</div>
  </a>`;
}

export const mapsUrl = (o) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([o.address, o.name].filter(Boolean).join(', '))}`;

export function routeMapsUrl(list) {
  const addr = list.map((o) => o.address || o.name).filter(Boolean);
  if (!addr.length) return null;
  const dest = addr[addr.length - 1];
  const way = addr.slice(0, -1).slice(0, 9);
  return `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(dest)}${way.length ? '&waypoints=' + encodeURIComponent(way.join('|')) : ''}`;
}

export const empty = (title, text = '', btn = '') => `<div class="empty"><div class="empty-ic">${icon('target')}</div><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${btn}</div>`;
