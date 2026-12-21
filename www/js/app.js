// TradePilot — точка входу: роутер, оболонка, ініціалізація
import * as store from './store.js';
import * as native from './native.js';
import * as sync from './sync.js';
import { closeTopSheet, toast } from './ui.js';
import { today } from './util.js';
import { home } from './views/home.js';
import { outletsView } from './views/outlets.js';
import { outletView, outletForm, visitView } from './views/outlet.js';
import { planView } from './views/plan.js';
import { statsView } from './views/stats.js';
import { tasksView, checkGate, gateOpen, renderGate } from './views/tasks.js';
import { moreView, goalsView, reportView, importView, backupView, syncView, settingsView } from './views/more.js';

const routes = [
  [/^\/?$/, home],
  [/^\/outlets$/, outletsView],
  [/^\/new$/, outletForm],
  [/^\/o\/([^/]+)\/edit$/, outletForm, ['id']],
  [/^\/o\/([^/]+)$/, outletView, ['id']],
  [/^\/v\/([^/]+)$/, visitView, ['id']],
  [/^\/plan$/, planView],
  [/^\/stats$/, statsView],
  [/^\/more$/, moreView],
  [/^\/goals$/, goalsView],
  [/^\/tasks$/, tasksView],
  [/^\/report$/, reportView],
  [/^\/import$/, importView],
  [/^\/backup$/, backupView],
  [/^\/sync$/, syncView],
  [/^\/settings$/, settingsView],
];
const TAB_ROOTS = ['', '/', '/outlets', '/plan', '/stats', '/more'];

const viewEl = document.getElementById('view');
const scrolls = new Map();
let curKey = null, cleanup = null, dirty = false, depth = 0, lastDay = today();

function parse() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  for (const [re, fn, names = []] of routes) {
    const m = path.match(re);
    if (m) return { fn, path, query, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])])), key: h };
  }
  return { fn: home, path: '/', query: {}, params: {}, key: '/' };
}

function render({ nav = false } = {}) {
  const r = parse();
  const sameRoute = r.key === curKey;
  if (curKey && !sameRoute) scrolls.set(curKey, window.scrollY);
  const keepY = sameRoute ? window.scrollY : (scrolls.get(r.key) ?? 0);
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  let v;
  try { v = r.fn(r); } catch (e) { console.error(e); v = { html: `<div class="pad"><p class="bad-t">Помилка: ${e.message}</p></div>` }; }
  viewEl.innerHTML = v.html;
  viewEl.classList.toggle('enter', nav && !sameRoute);
  if (nav && !sameRoute) { void viewEl.offsetWidth; }
  document.querySelectorAll('.bnav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === v.nav));
  document.body.classList.toggle('no-nav', !TAB_ROOTS.includes(r.path));
  applyTheme();
  window.scrollTo(0, keepY);
  curKey = r.key;
  dirty = false;
  if (v.mount) {
    const c = v.mount(viewEl);
    if (typeof c === 'function') cleanup = c;
    else if (c && c.then) c.then((f) => { if (typeof f === 'function') cleanup = f; }).catch((e) => console.error(e));
  }
}

const isTyping = () => {
  const a = document.activeElement;
  if (!a || !viewEl.contains(a)) return false;
  if (a.tagName === 'TEXTAREA') return true;
  return a.tagName === 'INPUT' && ['text', 'search', 'tel', 'number', 'password', 'url', 'email', ''].includes(a.type);
};

// Тема: чорна або світла. Іконки статус-бару світлі на чорному і на зеленій шапці
function applyTheme() {
  const light = store.setting('theme') === 'light';
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.querySelector('meta[name=theme-color]').content = light ? '#0E3B2C' : '#000000';
  native.statusBarStyle(!light || gateOpen() || !!viewEl.querySelector('.hero'));
}

let raf = 0;
function scheduleRender() {
  if (isTyping()) { dirty = true; return; }
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => render());
}

document.addEventListener('focusout', () => { if (dirty) setTimeout(() => { if (dirty && !isTyping()) scheduleRender(); }, 350); });

window.addEventListener('hashchange', () => { depth++; render({ nav: true }); });
window.addEventListener('tp-render', () => render());

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act=back]');
  if (b) { e.preventDefault(); goBack(); }
});

function goBack() {
  if (closeTopSheet()) return;
  if (depth > 0) { depth -= 2; history.back(); } else location.replace('#/');
}

function onAndroidBack(exit) {
  if (closeTopSheet()) return;
  if (gateOpen()) return exit(); // ранковий екран не закривається кнопкою «Назад»
  const p = parse().path;
  if (p === '/' || p === '') return exit();
  if (TAB_ROOTS.includes(p)) return location.replace('#/');
  goBack();
}

let reschedTimer;
store.onChange((what) => {
  if (what === 'settings' || what === 'sync') applyTheme();
  if (gateOpen() && (what === 'tasks' || what === 'sync')) renderGate();
  scheduleRender();
  if (what === 'outlets' || what === 'settings' || what === 'sync' || what === 'init' || what === 'tasks') {
    clearTimeout(reschedTimer);
    reschedTimer = setTimeout(() => native.rescheduleAll(), 1500);
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (today() !== lastDay) { lastDay = today(); store.refresh(); store.autoBackup().catch(() => {}); }
  checkGate();
});

async function boot() {
  try {
    await store.init();
  } catch (e) {
    viewEl.innerHTML = `<div class="pad"><div class="card"><h2>Не вдалося відкрити базу даних</h2><p>${e.message}</p><p class="muted">Закрий інші вкладки з TradePilot і перезапусти.</p></div></div>`;
    return;
  }
  render();
  checkGate();
  document.getElementById('splash')?.classList.add('hide');
  setTimeout(() => document.getElementById('splash')?.remove(), 500);
  native.initNative({ onBack: onAndroidBack });
  sync.initAutoSync();
  store.autoBackup().catch((e) => console.warn('autobackup', e));
  native.rescheduleAll();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (!native.isNative && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw && nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Є оновлення', { action: 'Оновити', onAction: () => location.reload() });
        });
      });
    }).catch(() => {});
  }
  // одноразовий запит дозволу на сповіщення в APK
  if (native.isNative && !store.setting('askedNotif')) {
    store.setSetting('askedNotif', true);
    setTimeout(() => native.notifPermission(true).then((ok) => ok && native.rescheduleAll()), 2500);
  }
}

window.addEventListener('error', (e) => console.error('TP error', e.message));
boot();
