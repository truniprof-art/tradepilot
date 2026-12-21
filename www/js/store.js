// Шар даних: модель, бізнес-логіка, кеш у пам'яті поверх IndexedDB.
//
// МОДЕЛЬ
//  outlet  {id, code, name, address, phone, contact, note, problem, nextDate, nextTime, remind,
//           lastVisit, createdAt, updatedAt, deleted}
//  goal    {id, title, order, createdAt, updatedAt, deleted}
//  visit   {id, outletId, date, visitedAt, goals:[{g:goalId, t:titleSnapshot, d:doneTs|null}],
//           comment, problem, nextDate, nextTime, createdAt, updatedAt, deleted}
//
//  Візит зберігає ЗНІМОК цілей (назви на момент візиту), тому редагування/видалення загального
//  списку цілей ніколи не змінює історію. Кожен візит належить одній точці — точки незалежні.
import * as db from './db.js';
import { uid, today, addDays, weekStart, monthStart, monthEnd, fmtDate, monthName, collator } from './util.js';

const WINDOW_DAYS = 120; // у пам'яті тримаємо візити за останні 120 днів, старші — з БД за запитом

const S = {
  outlets: new Map(),
  goals: new Map(),
  visits: new Map(),
  visitsByOutlet: new Map(),
  tasks: new Map(),
  settings: {},
  version: 0,
  windowStart: addDays(today(), -WINDOW_DAYS),
};
const listeners = new Set();
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = (what) => { S.version++; _memo = {}; listeners.forEach((f) => f(what)); };
let _memo = {};
const memo = (k, fn) => (k in _memo ? _memo[k] : (_memo[k] = fn()));

export const DEFAULTS = {
  theme: 'dark', // 'dark' | 'light'
  periodType: 'month', // 'week' | 'month'
  staleDays: 14,
  remindBefore: 30, // хв до візиту
  reportTime: '18:00',
  reportRemind: true,
  phrases: [
    'Власник відмовився від позиції',
    'Повернутися наступного тижня',
    'Домовилися про додаткове замовлення',
    'Немає місця для викладки',
    'Немає холодильника',
    'Товар закінчився, треба дозамовити',
    'Конкурент зайняв полицю',
  ],
  planBuffer: 2, // запас робочих днів: план закривається на N днів раніше кінця місяця
  morningTime: '08:00',
  morningRemind: true,
  syncUrl: '',
  syncKey: '',
  autoSync: true,
};

function indexVisit(v) {
  S.visits.set(v.id, v);
  let arr = S.visitsByOutlet.get(v.outletId);
  if (!arr) S.visitsByOutlet.set(v.outletId, (arr = []));
  const i = arr.findIndex((x) => x.id === v.id);
  if (i >= 0) arr[i] = v; else arr.push(v);
  arr.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
}

export async function init() {
  const [outlets, goals, visits, settings, tasks] = await Promise.all([
    db.getAll('outlets'),
    db.getAll('goals'),
    db.range('visits', 'date', S.windowStart),
    db.getAll('settings'),
    db.getAll('tasks'),
  ]);
  tasks.forEach((t) => S.tasks.set(t.id, t));
  outlets.forEach((o) => S.outlets.set(o.id, o));
  goals.forEach((g) => S.goals.set(g.id, g));
  visits.forEach(indexVisit);
  settings.forEach((s) => (S.settings[s.key] = s.value));
  if (!S.settings.initialized) {
    // перший запуск: стартовий список цілей
    const titles = ['Написати пиво Львівське 1715', 'Написати пиво Carlsberg', 'Написати пиво Tuborg', 'Домовитися про додаткову викладку', 'Перевірити наявність холодильника'];
    const now = Date.now();
    // стабільні id стартових цілей: на різних телефонах вони однакові, тож синхронізація їх не дублює
    const gs = titles.map((t, i) => ({ id: 'g-default-' + (i + 1), title: t, order: i, createdAt: 1, updatedAt: 1, deleted: false }));
    await db.putMany({ goals: gs, settings: [{ key: 'initialized', value: true }] });
    gs.forEach((g) => S.goals.set(g.id, g));
    S.settings.initialized = true;
  }
  emit('init');
}

// ---------- налаштування ----------
export const setting = (k) => (k in S.settings ? S.settings[k] : DEFAULTS[k]);
export async function setSetting(k, v) {
  S.settings[k] = v;
  await db.put('settings', { key: k, value: v });
  emit('settings');
}

// ---------- геттери ----------
export const version = () => S.version;
export const refresh = () => emit('refresh');
export const outlets = () => memo('outlets', () => [...S.outlets.values()].filter((o) => !o.deleted));
export const outlet = (id) => S.outlets.get(id);
export const goals = () => memo('goals', () => [...S.goals.values()].filter((g) => !g.deleted).sort((a, b) => a.order - b.order));
export const visit = (id) => S.visits.get(id);
export const visitsOf = (outletId) => (S.visitsByOutlet.get(outletId) || []).filter((v) => !v.deleted);
export const todayVisit = (outletId, d = today()) => visitsOf(outletId).find((v) => v.date === d);
export const isVisited = (v) => !!(v && v.visitedAt);

export function period(d = today()) {
  const type = setting('periodType');
  if (type === 'week') {
    const start = weekStart(d);
    const end = addDays(start, 6);
    return { type, start, end, label: `Тиждень ${fmtDate(start)} – ${fmtDate(end)}` };
  }
  return { type, start: monthStart(d), end: monthEnd(d), label: `${monthName(d)} ${d.slice(0, 4)}` };
}

export function visitsInRange(from, to) {
  const out = [];
  for (const v of S.visits.values()) if (!v.deleted && v.date >= from && v.date <= to && S.outlets.get(v.outletId) && !S.outlets.get(v.outletId).deleted) out.push(v);
  return out;
}

// Матриця виконання за поточний період: outletId -> Map(goalId -> {d, visitId, date})
export function periodMatrix() {
  return memo('matrix', () => {
    const p = period();
    const m = new Map();
    const active = new Set(goals().map((g) => g.id));
    for (const v of visitsInRange(p.start, today())) {
      let row = m.get(v.outletId);
      if (!row) m.set(v.outletId, (row = new Map()));
      for (const x of v.goals) {
        if (!x.d || !active.has(x.g)) continue;
        const cur = row.get(x.g);
        if (!cur || x.d > cur.d) row.set(x.g, { d: x.d, visitId: v.id, date: v.date });
      }
    }
    return m;
  });
}

export function outletProgress(outletId) {
  const total = goals().length;
  const row = periodMatrix().get(outletId);
  const done = row ? row.size : 0;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

export function lastVisitedDate(o) {
  return o.lastVisit || null;
}

// Статус точки для списків/фільтрів
export function outletStatus(o) {
  const t = today();
  const tv = todayVisit(o.id);
  const prog = outletProgress(o.id);
  const p = period();
  const visitedInPeriod = (o.lastVisit || '') >= p.start;
  const overdue = !!(o.nextDate && o.nextDate < t && (o.lastVisit || '') < o.nextDate);
  const stale = !o.lastVisit || addDays(o.lastVisit, setting('staleDays')) < t;
  return {
    visitedToday: isVisited(tv),
    visitedInPeriod,
    overdue,
    stale,
    plannedToday: o.nextDate === t,
    complete: prog.total > 0 && prog.done === prog.total,
    prog,
  };
}

export function dashboard() {
  return memo('dash', () => {
    const t = today();
    const list = outlets();
    const gs = goals();
    const m = periodMatrix();
    let periodDone = 0;
    for (const o of list) periodDone += m.get(o.id)?.size || 0;
    const periodTotal = list.length * gs.length;
    const tVisits = visitsInRange(t, t);
    const visitedToday = tVisits.filter(isVisited).length;
    let goalsToday = 0;
    for (const v of tVisits) goalsToday += v.goals.filter((x) => x.d).length;
    const openByGoal = gs.map((g) => {
      let open = 0;
      for (const o of list) if (!m.get(o.id)?.has(g.id)) open++;
      return { goal: g, open, done: list.length - open };
    });
    const p = period();
    const toVisit = list
      .filter((o) => !((o.lastVisit || '') >= p.start) || (o.nextDate && o.nextDate <= t && (o.lastVisit || '') < o.nextDate))
      .sort((a, b) => (a.nextDate || '9999') .localeCompare(b.nextDate || '9999') || collator.compare(a.name, b.name));
    // 7 днів: виконані цілі по днях
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(t, -i);
      let done = 0, visited = 0;
      for (const v of visitsInRange(d, d)) { done += v.goals.filter((x) => x.d).length; if (isVisited(v)) visited++; }
      days.push({ d, done, visited });
    }
    return { total: list.length, goalsCount: gs.length, periodDone, periodTotal, remaining: periodTotal - periodDone, visitedToday, goalsToday, openByGoal, toVisit, days, period: p };
  });
}

// ---------- запис ----------
const stamp = (r) => ((r.updatedAt = Math.max(Date.now(), (r.updatedAt || 0) + 1)), r);

export async function saveOutlet(data) {
  const now = Date.now();
  const o = data.id && S.outlets.get(data.id)
    ? { ...S.outlets.get(data.id), ...data }
    : { id: uid(), code: '', name: '', address: '', phone: '', contact: '', note: '', problem: false, nextDate: '', nextTime: '', remind: true, lastVisit: '', createdAt: now, deleted: false, ...data };
  if (!o.id) o.id = uid();
  stamp(o);
  await db.put('outlets', o);
  S.outlets.set(o.id, o);
  emit('outlets');
  return o;
}

export async function deleteOutlet(id) {
  const o = S.outlets.get(id);
  if (!o) return;
  const n = stamp({ ...o, deleted: true });
  await db.put('outlets', n);
  S.outlets.set(id, n);
  emit('outlets');
}

export async function restoreOutlet(id) {
  const o = S.outlets.get(id);
  if (!o) return;
  const n = stamp({ ...o, deleted: false });
  await db.put('outlets', n);
  S.outlets.set(id, n);
  emit('outlets');
}

// Масовий імпорт: оновлює існуючі за кодом (або назвою+адресою), інакше створює
export async function importOutlets(rows) {
  const byCode = new Map(), byName = new Map();
  for (const o of outlets()) {
    if (o.code) byCode.set(String(o.code).trim().toLowerCase(), o);
    byName.set((o.name + '|' + o.address).toLowerCase(), o);
  }
  const now = Date.now();
  const out = [];
  let created = 0, updated = 0;
  for (const r of rows) {
    if (!r.name) continue;
    const ex = (r.code && byCode.get(String(r.code).trim().toLowerCase())) || byName.get((r.name + '|' + (r.address || '')).toLowerCase());
    if (ex) {
      const n = stamp({ ...ex, ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== '' && v != null)) });
      out.push(n); updated++;
    } else {
      out.push({ id: uid(), code: '', address: '', phone: '', contact: '', note: '', problem: false, nextDate: '', nextTime: '', remind: true, lastVisit: '', createdAt: now, updatedAt: now, deleted: false, ...r });
      created++;
    }
  }
  await db.putMany({ outlets: out });
  out.forEach((o) => S.outlets.set(o.id, o));
  emit('outlets');
  return { created, updated };
}

// ---------- цілі ----------
export async function saveGoal(data) {
  const now = Date.now();
  let g;
  if (data.id && S.goals.get(data.id)) g = stamp({ ...S.goals.get(data.id), ...data });
  else {
    const max = goals().reduce((m, x) => Math.max(m, x.order), -1);
    g = { id: uid(), title: '', order: max + 1, createdAt: now, updatedAt: now, deleted: false, ...data };
  }
  await db.put('goals', g);
  S.goals.set(g.id, g);
  await reconcileTodayVisits();
  emit('goals');
  return g;
}

export async function deleteGoal(id) {
  const g = S.goals.get(id);
  if (!g) return;
  const n = stamp({ ...g, deleted: true });
  await db.put('goals', n);
  S.goals.set(id, n);
  await reconcileTodayVisits();
  emit('goals');
}

export async function restoreGoal(id) {
  const g = S.goals.get(id);
  if (!g) return;
  const n = stamp({ ...g, deleted: false });
  await db.put('goals', n);
  S.goals.set(id, n);
  await reconcileTodayVisits();
  emit('goals');
}

export async function moveGoal(id, dir) {
  const list = goals();
  const i = list.findIndex((g) => g.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  const upd = list.map((g, k) => stamp({ ...g, order: k }));
  await db.putMany({ goals: upd });
  upd.forEach((g) => S.goals.set(g.id, g));
  await reconcileTodayVisits();
  emit('goals');
}

// Сьогоднішні (відкриті) візити підлаштовуються під поточний список цілей.
// Виконані відмітки ніколи не видаляються. Минулі дні не чіпаємо взагалі.
function reconcile(v) {
  const gs = goals();
  const byId = new Map(v.goals.map((x) => [x.g, x]));
  const next = [];
  for (const g of gs) {
    const x = byId.get(g.id);
    next.push(x ? (x.d ? x : { ...x, t: g.title }) : { g: g.id, t: g.title, d: null });
    byId.delete(g.id);
  }
  for (const x of byId.values()) if (x.d) next.push(x); // видалена ціль, але вже виконана — лишаємо в історії
  const changed = JSON.stringify(next) !== JSON.stringify(v.goals);
  return changed ? { ...v, goals: next } : null;
}

async function reconcileTodayVisits() {
  const t = today();
  const upd = [];
  for (const v of visitsInRange(t, t)) {
    const n = reconcile(v);
    if (n) upd.push(stamp(n));
  }
  if (upd.length) {
    await db.putMany({ visits: upd });
    upd.forEach(indexVisit);
  }
}

// ---------- візити ----------
function newVisit(outletId, date = today()) {
  const now = Date.now();
  return { id: uid(), outletId, date, visitedAt: null, goals: goals().map((g) => ({ g: g.id, t: g.title, d: null })), comment: '', problem: false, nextDate: '', nextTime: '', createdAt: now, updatedAt: now, deleted: false };
}

async function commit(visits, outletsUpd = []) {
  visits.forEach(stamp);
  outletsUpd.forEach(stamp);
  await db.putMany({ visits, outlets: outletsUpd });
  visits.forEach(indexVisit);
  outletsUpd.forEach((o) => S.outlets.set(o.id, o));
  emit('visits');
}

function touchOutletVisit(outletId, date) {
  const o = S.outlets.get(outletId);
  if (!o) return [];
  if ((o.lastVisit || '') >= date) return [];
  return [{ ...o, lastVisit: date }];
}

export function getOrBuildToday(outletId) {
  const v = todayVisit(outletId);
  if (v) return reconcile(v) || v;
  return newVisit(outletId);
}

// Перемикання цілі. Якщо ціль закрита раніше в цьому періоді — знімаємо відмітку там, де вона стоїть.
export async function toggleGoal(outletId, goalId) {
  const row = periodMatrix().get(outletId);
  const cur = row?.get(goalId);
  if (cur) {
    const v = S.visits.get(cur.visitId);
    const n = { ...v, goals: v.goals.map((x) => (x.g === goalId ? { ...x, d: null } : x)) };
    await commit([n]);
    return { done: false, fromDate: cur.date };
  }
  const v = { ...getOrBuildToday(outletId) };
  const now = Date.now();
  v.goals = v.goals.map((x) => (x.g === goalId ? { ...x, d: now } : x));
  if (!v.visitedAt) v.visitedAt = now;
  await commit([v], touchOutletVisit(outletId, v.date));
  return { done: true };
}

export async function closeAllGoals(outletId) {
  const row = periodMatrix().get(outletId) || new Map();
  const v = { ...getOrBuildToday(outletId) };
  const now = Date.now();
  let n = 0;
  v.goals = v.goals.map((x) => {
    if (!x.d && !row.has(x.g)) { n++; return { ...x, d: now }; }
    return x;
  });
  if (!v.visitedAt) v.visitedAt = now;
  await commit([v], touchOutletVisit(outletId, v.date));
  return n;
}

export async function setVisited(outletId, on) {
  const v = { ...getOrBuildToday(outletId) };
  if (on) {
    v.visitedAt = v.visitedAt || Date.now();
    await commit([v], touchOutletVisit(outletId, v.date));
  } else {
    v.visitedAt = null;
    const empty = !v.goals.some((x) => x.d) && !v.comment;
    if (empty) v.deleted = true;
    const o = S.outlets.get(outletId);
    let ou = [];
    if (o && o.lastVisit === v.date) {
      const prev = visitsOf(outletId).find((x) => x.id !== v.id && x.visitedAt);
      ou = [{ ...o, lastVisit: prev ? prev.date : '' }];
    }
    await commit([v], ou);
  }
}

export async function updateTodayVisit(outletId, fields) {
  const v = { ...getOrBuildToday(outletId), ...fields };
  if (!v.visitedAt && (fields.comment || fields.problem)) v.visitedAt = Date.now();
  await commit([v], v.visitedAt ? touchOutletVisit(outletId, v.date) : []);
  return v;
}

export async function updateVisit(id, fields) {
  const v = S.visits.get(id) || (await db.get('visits', id));
  if (!v) return;
  await commit([{ ...v, ...fields }]);
}

export async function historyOf(outletId) {
  // повна історія з БД (включно зі старшими за вікно пам'яті)
  const all = await db.byIndex('visits', 'outletId', outletId);
  return all.filter((v) => !v.deleted).sort((a, b) => (a.date < b.date ? 1 : -1));
}

export async function getVisit(id) {
  return S.visits.get(id) || db.get('visits', id);
}

export async function visitsOnDate(date) {
  if (date >= S.windowStart) return visitsInRange(date, date);
  const all = await db.byIndex('visits', 'date', date);
  return all.filter((v) => !v.deleted && S.outlets.get(v.outletId) && !S.outlets.get(v.outletId).deleted);
}

export async function visitsBetween(from, to) {
  if (from >= S.windowStart) return visitsInRange(from, to);
  const all = await db.range('visits', 'date', from, to);
  return all.filter((v) => !v.deleted && S.outlets.get(v.outletId) && !S.outlets.get(v.outletId).deleted);
}

// ---------- маршрут на день ----------
// Шаблони маршрутів по днях тижня (1=Пн … 5=Пт). Якщо на дату маршрут ще не правили,
// береться шаблон її дня тижня; щойно маршрут змінено — він зберігається саме на цю дату.
export const WEEKDAYS = ['Неділя', 'Понеділок', 'Вівторок', 'Середа', 'Четвер', 'Пʼятниця', 'Субота'];
export const WEEKDAYS_SHORT = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
export const weekdayOf = (date) => new Date(date + 'T12:00:00').getDay();
const alive = (ids) => (ids || []).filter((id) => S.outlets.get(id) && !S.outlets.get(id).deleted);
export function routeTemplates() { return setting('routeTemplates') || {}; }
export function routeTemplate(wd) { return alive(routeTemplates()[wd]); }
export async function setRouteTemplate(wd, ids) {
  const t = { ...routeTemplates(), [wd]: [...new Set(ids)] };
  await setSetting('routeTemplates', t);
}
export function routeIsCustom(date = today()) {
  const r = setting('route');
  return !!(r && r.date === date);
}
export function route(date = today()) {
  const r = setting('route');
  if (r && r.date === date) return alive(r.ids);
  return routeTemplate(weekdayOf(date));
}
export async function setRoute(ids, date = today()) {
  await setSetting('route', { date, ids: [...new Set(ids)] });
}
export async function resetRouteToTemplate(date = today()) {
  await setSetting('route', null);
}
export async function toggleRoute(id) {
  const r = route();
  await setRoute(r.includes(id) ? r.filter((x) => x !== id) : [...r, id]);
  return !r.includes(id);
}

// ---------- бекап / синхронізація ----------
export async function exportAll() {
  const [o, g, v, s, t] = await Promise.all([db.getAll('outlets'), db.getAll('goals'), db.getAll('visits'), db.getAll('settings'), db.getAll('tasks')]);
  return { app: 'TradePilot', format: 2, exportedAt: new Date().toISOString(), outlets: o, goals: g, visits: v, tasks: t, settings: s.filter((x) => x.key !== 'syncState') };
}

export async function importAll(data, { replace = true } = {}) {
  if (!data || data.app !== 'TradePilot') throw new Error('Це не файл бекапу TradePilot');
  if (replace) await db.clearStores(['outlets', 'goals', 'visits', 'settings', 'tasks']);
  await db.putMany({ outlets: data.outlets || [], goals: data.goals || [], visits: data.visits || [], tasks: data.tasks || [], settings: (data.settings || []).concat([{ key: 'initialized', value: true }]) });
  S.outlets.clear(); S.goals.clear(); S.visits.clear(); S.visitsByOutlet.clear(); S.tasks.clear(); S.settings = {};
  await init();
}

// Злиття записів з сервера (last-write-wins за updatedAt)
export async function mergeRemote(changes) {
  const upd = { outlets: [], goals: [], visits: [], tasks: [] };
  for (const store of ['outlets', 'goals', 'visits', 'tasks']) {
    for (const r of changes[store] || []) {
      const local = store === 'visits' ? S.visits.get(r.id) || (await db.get('visits', r.id)) : S[store].get(r.id);
      if (!local || r.updatedAt > local.updatedAt) upd[store].push(r);
    }
  }
  await db.putMany(upd);
  upd.outlets.forEach((o) => S.outlets.set(o.id, o));
  upd.goals.forEach((g) => S.goals.set(g.id, g));
  upd.tasks.forEach((t) => S.tasks.set(t.id, t));
  upd.visits.forEach((v) => { if (v.date >= S.windowStart) indexVisit(v); });
  const n = upd.outlets.length + upd.goals.length + upd.visits.length + upd.tasks.length;
  if (n) emit('sync');
  return n;
}

export async function changedSince(ts) {
  const r = IDBKeyRange.lowerBound(ts, true);
  const [o, g, v, t] = await Promise.all([db.byIndex('outlets', 'updatedAt', r), db.byIndex('goals', 'updatedAt', r), db.byIndex('visits', 'updatedAt', r), db.byIndex('tasks', 'updatedAt', r)]);
  return { outlets: o, goals: g, visits: v, tasks: t };
}

export async function wipeAll() {
  await db.clearStores(['outlets', 'goals', 'visits', 'settings', 'tasks']);
  S.outlets.clear(); S.goals.clear(); S.visits.clear(); S.visitsByOutlet.clear(); S.tasks.clear(); S.settings = {};
  await init();
}

// Внутрішні снапшоти: автобекап раз на добу, тримаємо 7 останніх
export async function autoBackup() {
  const key = 'auto-' + today();
  const list = await db.getAll('backups');
  if (list.some((b) => b.id === key)) return;
  if (!outlets().length) return;
  const data = await exportAll();
  await db.put('backups', { id: key, createdAt: Date.now(), size: outlets().length, data });
  const sorted = list.sort((a, b) => b.createdAt - a.createdAt);
  for (const b of sorted.slice(6)) await db.del('backups', b.id);
}
export const listBackups = async () => (await db.getAll('backups')).sort((a, b) => b.createdAt - a.createdAt);

// Демо-дані для перевірки
export async function loadDemo(n = 120) {
  const streets = ['Шевченка', 'Франка', 'Грушевського', 'Незалежності', 'Січових Стрільців', 'Мазепи', 'Бандери', 'Соборна', 'Київська', 'Галицька'];
  const types = ['Маркет', 'Продукти', 'АТБ-сусід', 'Мінімаркет', 'Кулінарія', 'Пивний дім', 'Магазин', 'Наш край', 'Копійка', 'Смак'];
  const rows = [];
  for (let i = 1; i <= n; i++) {
    rows.push({ code: 'TT-' + String(i).padStart(4, '0'), name: `${types[i % types.length]} «${['Оазис', 'Берізка', 'Сонечко', 'Колос', 'Добробут', 'Лан', 'Росинка', 'Дует', 'Віва', 'Злагода', 'Явір', 'Калина'][i % 12]}» №${i}`, address: `вул. ${streets[i % streets.length]}, ${1 + ((i * 7) % 120)}` });
  }
  await importOutlets(rows);
  // історія за минулі 20 днів
  const gs = goals();
  const list = outlets();
  const vs = [];
  const ou = [];
  for (let d = 20; d >= 1; d--) {
    const date = addDays(today(), -d);
    const wdN = new Date(date).getDay();
    if (wdN === 0) continue;
    const sample = list.filter((_, k) => (k + d) % 6 === 0);
    for (const o of sample) {
      const v = newVisit(o.id, date);
      const ts = new Date(date + 'T10:00:00').getTime() + Math.floor(Math.random() * 6) * 3600000;
      v.visitedAt = ts;
      v.goals = gs.map((g) => ({ g: g.id, t: g.title, d: Math.random() < 0.62 + (o.code.charCodeAt(6) % 4) * 0.08 ? ts : null }));
      if (Math.random() < 0.15) { v.comment = DEFAULTS.phrases[Math.floor(Math.random() * DEFAULTS.phrases.length)]; v.problem = Math.random() < 0.4; }
      vs.push(v);
      if ((o.lastVisit || '') < date) o.lastVisit = date;
    }
  }
  for (const o of list) {
    if (Math.random() < 0.25) { o.nextDate = addDays(today(), Math.floor(Math.random() * 10) - 3); o.nextTime = ['09:30', '11:00', '14:00', ''][Math.floor(Math.random() * 4)]; }
    ou.push(o);
  }
  await db.putMany({ visits: vs, outlets: ou });
  S.visits.clear(); S.visitsByOutlet.clear(); S.outlets.clear(); S.goals.clear(); S.tasks.clear();
  await init();
}

// ---------- ранкові завдання (календар) ----------
//  task {id, date, text, time, repeat:'none'|'daily'|'weekdays'|'weekly', done:{[ymd]:ts}, skip:{[ymd]:true},
//        createdAt, updatedAt, deleted}
//  Повторюване завдання зберігається одним записом; відмітки — окремо по кожній даті.
export const REPEATS = { none: 'Один раз', daily: 'Щодня', weekdays: 'Пн–Пт', weekly: 'Щотижня' };

const dow = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).getDay(); };

export function occurs(t, date) {
  if (t.deleted || date < t.date) return false;
  if (t.skip && t.skip[date]) return false;
  switch (t.repeat || 'none') {
    case 'daily': return true;
    case 'weekdays': { const w = dow(date); return w >= 1 && w <= 5; }
    case 'weekly': return dow(date) === dow(t.date);
    default: return t.date === date;
  }
}
export const taskDone = (t, date) => !!(t.done && t.done[date]);
const byTime = (a, b) => (a.time || '99:99').localeCompare(b.time || '99:99') || a.createdAt - b.createdAt;

export const allTasks = () => [...S.tasks.values()].filter((t) => !t.deleted);
export const tasksFor = (date) => allTasks().filter((t) => occurs(t, date)).sort(byTime);

// Невиконані одноразові завдання з минулих днів (за 60 днів)
export function overdueTasks(date = today()) {
  const from = addDays(date, -60);
  return allTasks().filter((t) => (t.repeat || 'none') === 'none' && t.date < date && t.date >= from && !taskDone(t, t.date)).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b));
}

// Що треба закрити зранку, щоб розпочати день
export function morningList(date = today()) {
  return [...overdueTasks(date).map((t) => ({ t, date: t.date, overdue: true })), ...tasksFor(date).map((t) => ({ t, date, overdue: false }))];
}
export const morningPending = (date = today()) => morningList(date).filter((x) => !taskDone(x.t, x.date)).length;
export const dayStarted = (date = today()) => setting('dayStarted') === date;
export const startDay = (date = today()) => setSetting('dayStarted', date);

async function putTask(t) {
  stamp(t);
  await db.put('tasks', t);
  S.tasks.set(t.id, t);
  emit('tasks');
  return t;
}

export function saveTask(data) {
  const now = Date.now();
  const cur = data.id && S.tasks.get(data.id);
  const t = cur ? { ...cur, ...data } : { id: uid(), date: today(), text: '', time: '', repeat: 'none', done: {}, skip: {}, createdAt: now, deleted: false, ...data };
  return putTask(t);
}
export const deleteTask = (id) => S.tasks.get(id) && putTask({ ...S.tasks.get(id), deleted: true });
export const restoreTask = (id) => S.tasks.get(id) && putTask({ ...S.tasks.get(id), deleted: false });

export function toggleTask(id, date) {
  const t = S.tasks.get(id);
  if (!t) return;
  const done = { ...(t.done || {}) };
  if (done[date]) delete done[date]; else done[date] = Date.now();
  return putTask({ ...t, done });
}

// «На завтра»: одноразове переноситься, повторюване пропускає лише цей день і створює копію на завтра
export async function postponeTask(id, date) {
  const t = S.tasks.get(id);
  if (!t) return;
  const tomorrow = addDays(today(), 1);
  if ((t.repeat || 'none') === 'none') return putTask({ ...t, date: tomorrow });
  await putTask({ ...t, skip: { ...(t.skip || {}), [date]: true } });
  return saveTask({ text: t.text, time: t.time, date: tomorrow, repeat: 'none' });
}

// Кількість завдань по днях місяця (для крапок у календарі)
export function monthTaskMap(fromDate, toDate) {
  const m = {};
  const list = allTasks();
  for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
    let n = 0, done = 0;
    for (const t of list) if (occurs(t, d)) { n++; if (taskDone(t, d)) done++; }
    if (n) m[d] = { n, done };
  }
  return m;
}

// ---------- місячний план по цілях ----------
//  goal.target — у скількох точках ціль треба закрити за місяць. Рахуємо унікальні точки.
//  Робочі дні — лише Пн–Пт.
const isWorkday = (d) => { const w = dow(d); return w >= 1 && w <= 5; };
export function workdays(from, to) {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkday(d)) n++;
  return n;
}

export function monthPlan() {
  return memo('plan', () => {
    const t = today();
    const ms = monthStart(t), me = monthEnd(t);
    const gs = goals();
    const done = new Map(gs.map((g) => [g.id, new Set()]));
    const doneToday = new Map(gs.map((g) => [g.id, new Set()]));
    for (const v of visitsInRange(ms, t)) {
      for (const x of v.goals) {
        if (!x.d || !done.has(x.g)) continue;
        done.get(x.g).add(v.outletId);
      }
    }
    // закрито саме сьогодні (і не було закрито раніше цього місяця в цій точці)
    const before = new Map(gs.map((g) => [g.id, new Set()]));
    for (const v of visitsInRange(ms, addDays(t, -1))) for (const x of v.goals) if (x.d && before.has(x.g)) before.get(x.g).add(v.outletId);
    for (const v of visitsInRange(t, t)) for (const x of v.goals) if (x.d && doneToday.has(x.g) && !before.get(x.g).has(v.outletId)) doneToday.get(x.g).add(v.outletId);

    const work = isWorkday(t);
    const total = workdays(ms, me);
    const passed = workdays(ms, addDays(t, -1));
    const left = workdays(t, me); // включно з сьогодні, якщо будній
    const buffer = Math.max(0, +setting('planBuffer') || 0);
    const eff = left > buffer ? left - buffer : Math.max(left, 1);
    let tTarget = 0, tDone = 0, tNorm = 0, tToday = 0;
    const rows = gs.map((g) => {
      const target = +g.target > 0 ? +g.target : 0;
      const d = done.get(g.id).size;
      const dt = doneToday.get(g.id).size;
      const dBefore = d - dt;
      const remain = Math.max(0, target - d);
      const norm = target && work && left ? Math.ceil(Math.max(0, target - dBefore) / eff) : 0;
      const expected = target ? Math.round((target * passed) / Math.max(1, total)) : 0;
      if (target) { tTarget += target; tDone += Math.min(d, target); tNorm += norm; tToday += Math.min(dt, norm); }
      return {
        goal: g, target, done: d, doneToday: dt, remain, norm,
        pct: target ? Math.min(100, Math.round((d / target) * 100)) : 0,
        pace: target ? dBefore - expected : 0, // >0 — випереджаєш графік, <0 — відстаєш
        complete: target > 0 && d >= target,
      };
    });
    return {
      rows, hasTargets: tTarget > 0, totalTarget: tTarget, totalDone: tDone,
      pct: tTarget ? Math.round((tDone / tTarget) * 100) : 0,
      normToday: tNorm, doneTodayNorm: tToday,
      workdaysTotal: total, workdaysPassed: passed, workdaysLeft: left, buffer, isWorkday: work,
      monthLabel: `${monthName(t)} ${t.slice(0, 4)}`,
    };
  });
}
