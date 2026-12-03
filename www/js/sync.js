// Синхронізація з власним сервером (server/sync-server.js). Офлайн-first:
// усе пишеться локально, а при появі мережі зміни відправляються/забираються.
// Протокол: POST {url}/sync  Authorization: Bearer <key>
//   body {since:<серверний seq>, changes:{outlets,goals,visits}}
//   resp {seq:<новий seq>, changes:{outlets,goals,visits}}
import * as store from './store.js';

let running = null;

export const configured = () => !!(store.setting('syncUrl') && store.setting('syncKey'));

export function state() {
  return store.setting('syncState') || { seq: 0, pushedAt: 0, lastOk: 0, lastError: '' };
}

export async function syncNow() {
  if (!configured()) throw new Error('Синхронізацію не налаштовано');
  if (running) return running;
  running = (async () => {
    const st = { ...state() };
    const startedAt = Date.now();
    try {
      const changes = await store.changedSince(st.pushedAt || 0);
      const url = store.setting('syncUrl').replace(/\/+$/, '') + '/sync';
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 30000);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + store.setting('syncKey') },
        body: JSON.stringify({ since: st.seq || 0, changes }),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (res.status === 401) throw new Error('Невірний ключ синхронізації');
      if (!res.ok) throw new Error('Сервер відповів ' + res.status);
      const data = await res.json();
      const applied = await store.mergeRemote(data.changes || {});
      st.seq = data.seq;
      // все, що змінено до старту відправки, вже на сервері
      st.pushedAt = startedAt - 1;
      st.lastOk = Date.now();
      st.lastError = '';
      await store.setSetting('syncState', st);
      return { sent: changes.outlets.length + changes.goals.length + changes.visits.length + changes.tasks.length, applied };
    } catch (e) {
      st.lastError = e.name === 'AbortError' ? 'Сервер не відповідає' : e.message || String(e);
      await store.setSetting('syncState', st);
      throw new Error(st.lastError);
    } finally {
      running = null;
    }
  })();
  return running;
}

let timer;
export function scheduleAutoSync() {
  if (!configured() || !store.setting('autoSync')) return;
  clearTimeout(timer);
  timer = setTimeout(() => { if (navigator.onLine) syncNow().catch(() => {}); }, 4000);
}

export function initAutoSync() {
  window.addEventListener('online', scheduleAutoSync);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleAutoSync(); });
  store.onChange((what) => { if (what !== 'settings' && what !== 'sync') scheduleAutoSync(); });
  scheduleAutoSync();
}
