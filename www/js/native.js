// Міст до Android (Capacitor) з fallback для браузера/PWA
import * as store from './store.js';
import { hashInt, addDays, today } from './util.js';

// vendor/capacitor.js (ядро Capacitor) створює проксі до нативних плагінів через registerPlugin
const CX = window.capacitorExports;
const Cap = (CX && CX.Capacitor) || window.Capacitor;
export const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const plugins = {};
const P = (name) => {
  if (!isNative) return null;
  if (name === 'SystemBars') return CX ? CX.SystemBars : null;
  if (!plugins[name]) {
    try { plugins[name] = CX ? CX.registerPlugin(name) : Cap.Plugins[name]; } catch { plugins[name] = Cap.Plugins && Cap.Plugins[name]; }
  }
  return plugins[name] || null;
};

export async function haptic(kind = 'light') {
  try {
    const H = P('Haptics');
    if (H) return await H.impact({ style: kind === 'heavy' ? 'HEAVY' : kind === 'medium' ? 'MEDIUM' : 'LIGHT' });
    if (navigator.vibrate) navigator.vibrate(kind === 'heavy' ? 30 : 12);
  } catch {}
}

// Колір значків статус-бару: світлі на темно-зеленому hero, темні на світлих екранах
let lastStyle = '';
export function statusBarStyle(darkBg) {
  if (!isNative) return;
  const style = darkBg ? 'DARK' : 'LIGHT';
  if (style === lastStyle) return;
  lastStyle = style;
  try {
    const SBars = P('SystemBars');
    if (SBars && SBars.setStyle) { SBars.setStyle({ style }).catch(() => {}); return; }
    const SB = P('StatusBar');
    if (SB) SB.setStyle({ style }).catch(() => {});
  } catch {}
}

export async function initNative({ onBack }) {
  if (!isNative) return;
  try {
    const App = P('App');
    if (App) App.addListener('backButton', () => onBack(() => App.exitApp()));
    const LN = P('LocalNotifications');
    if (LN) LN.addListener('localNotificationActionPerformed', (e) => {
      const r = e?.notification?.extra?.route;
      if (r) location.hash = r;
    });
  } catch {}
}

// ---------- збереження / поширення файлів ----------
const toBase64 = (buf) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// data: string | ArrayBuffer | Uint8Array
export async function saveFile(filename, data, mime = 'application/octet-stream') {
  if (isNative) {
    const FS = P('Filesystem');
    const Share = P('Share');
    const b64 = typeof data === 'string' ? toBase64(new TextEncoder().encode(data)) : toBase64(data);
    const res = await FS.writeFile({ path: filename, data: b64, directory: 'CACHE' });
    try {
      await Share.share({ title: filename, files: [res.uri], dialogTitle: 'Зберегти або надіслати' });
    } catch (e) {
      if (!/cancel/i.test(String(e?.message || e))) throw e;
    }
    return;
  }
  const blob = new Blob([data], { type: mime });
  const file = new File([blob], filename, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export async function shareText(text, title = 'TradePilot') {
  if (isNative) {
    try { await P('Share').share({ title, text, dialogTitle: 'Надіслати звіт' }); } catch {}
    return true;
  }
  if (navigator.share) { try { await navigator.share({ title, text }); return true; } catch { return true; } }
  return false;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  return ok;
}

export function openExternal(url) {
  // У Capacitor навігація на зовнішній URL перехоплюється і відкривається зовнішнім застосунком (Карти, браузер, телефон)
  if (isNative) { location.href = url; return; }
  window.open(url, '_blank');
}

// ---------- нагадування ----------
const REPORT_ID = 1;

function visitTrigger(o) {
  if (!o.nextDate || !o.remind) return null;
  const time = o.nextTime || '09:00';
  const at = new Date(`${o.nextDate}T${time}:00`);
  if (o.nextTime) at.setMinutes(at.getMinutes() - (store.setting('remindBefore') || 0));
  return at;
}

export async function notifPermission(ask = false) {
  if (isNative) {
    const LN = P('LocalNotifications');
    if (!LN) return false;
    let s = await LN.checkPermissions();
    if (s.display !== 'granted' && ask) s = await LN.requestPermissions();
    return s.display === 'granted';
  }
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'default' && ask) await Notification.requestPermission();
  return Notification.permission === 'granted';
}

let webTimers = [];

// Перепланувати всі нагадування (викликається після змін)
export async function rescheduleAll() {
  const list = store.outlets().map((o) => ({ o, at: visitTrigger(o) })).filter((x) => x.at && x.at > new Date() && x.at < new Date(Date.now() + 60 * 86400000));
  const [rh, rm] = (store.setting('reportTime') || '18:00').split(':').map(Number);
  if (isNative) {
    const LN = P('LocalNotifications');
    if (!LN) return;
    if (!(await notifPermission(false))) return;
    try {
      const pend = await LN.getPending();
      if (pend.notifications.length) await LN.cancel({ notifications: pend.notifications.map((n) => ({ id: n.id })) });
      const notifs = list.slice(0, 60).map(({ o, at }) => ({
        id: hashInt(o.id),
        title: `Візит: ${o.name}`,
        body: `${o.nextTime ? 'О ' + o.nextTime + ' · ' : ''}${o.address || ''}`.trim(),
        schedule: { at, allowWhileIdle: true },
        extra: { route: `#/o/${o.id}` },
        smallIcon: 'ic_stat_tp',
        iconColor: '#1F7A54',
      }));
      if (store.setting('morningRemind')) {
        // на 14 днів уперед — лише дні, де є завдання, з їх кількістю
        const [mh, mm] = (store.setting('morningTime') || '08:00').split(':').map(Number);
        for (let i = 0; i < 14; i++) {
          const d = addDays(today(), i);
          const n = store.tasksFor(d).length + (i === 0 ? store.overdueTasks(d).length : 0);
          const at = new Date(`${d}T00:00:00`); at.setHours(mh, mm, 0, 0);
          if (!n || at <= new Date()) continue;
          notifs.push({ id: 100 + i, title: 'Доброго ранку! Ранкові завдання', body: `На сьогодні ${n} ${n === 1 ? 'завдання' : n < 5 ? 'завдання' : 'завдань'}. Відкрий TradePilot і закрий їх.`, schedule: { at, allowWhileIdle: true }, extra: { route: '#/' }, smallIcon: 'ic_stat_tp', iconColor: '#1F7A54' });
        }
      }
      if (store.setting('reportRemind')) {
        notifs.push({ id: REPORT_ID, title: 'Кінець дня — звіт', body: 'Сформуй звіт за сьогодні в TradePilot', schedule: { on: { hour: rh, minute: rm }, allowWhileIdle: true, repeats: true }, extra: { route: '#/report' }, smallIcon: 'ic_stat_tp', iconColor: '#1F7A54' });
      }
      if (notifs.length) await LN.schedule({ notifications: notifs });
    } catch (e) { console.warn('notif', e); }
    return;
  }
  // браузер: працює лише поки застосунок відкритий
  webTimers.forEach(clearTimeout); webTimers = [];
  if (!(await notifPermission(false))) return;
  const horizon = Date.now() + 12 * 3600000;
  for (const { o, at } of list) {
    if (at.getTime() > horizon) continue;
    webTimers.push(setTimeout(() => new Notification(`Візит: ${o.name}`, { body: o.address || '', icon: 'icons/icon-192.png' }), at - Date.now()));
  }
  if (store.setting('reportRemind')) {
    const r = new Date(); r.setHours(rh, rm, 0, 0);
    if (r > new Date()) webTimers.push(setTimeout(() => new Notification('Кінець дня — звіт', { body: 'Сформуй звіт за сьогодні', icon: 'icons/icon-192.png' }), r - Date.now()));
  }
}

// Подія календаря (.ics) — працює в будь-якому календарі, з нагадуванням
export function icsFor(o) {
  const d = o.nextDate.replace(/-/g, '');
  const t = (o.nextTime || '09:00').replace(':', '') + '00';
  const end = new Date(`${o.nextDate}T${o.nextTime || '09:00'}:00`); end.setMinutes(end.getMinutes() + 30);
  const pad = (n) => String(n).padStart(2, '0');
  const e = `${end.getFullYear()}${pad(end.getMonth() + 1)}${pad(end.getDate())}T${pad(end.getHours())}${pad(end.getMinutes())}00`;
  const escI = (s) => String(s || '').replace(/[,;\\]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TradePilot//UA', 'BEGIN:VEVENT', `UID:${o.id}-${d}@tradepilot`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART:${d}T${t}`, `DTEND:${e}`, `SUMMARY:${escI('Візит: ' + o.name)}`, `LOCATION:${escI(o.address)}`, `DESCRIPTION:${escI(o.note)}`, 'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:Візит', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

export const _internal = { addDays, today };
