import * as store from '../store.js';
import * as native from '../native.js';
import * as io from '../io.js';
import * as sync from '../sync.js';
import { icon, toast, confirmBox, promptBox, sheet } from '../ui.js';
import { ring } from '../charts.js';
import { esc, today, fmtDateFull, fmtDateShort, plural } from '../util.js';
import { topbar, empty } from './common.js';

const APP_VERSION = '1.0.0';

const item = (href, ic, title, sub = '') => `<a class="mitem" href="${href}"><span class="mi-ic">${icon(ic)}</span><span class="mi-t"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${icon('chev', 'chev')}</a>`;

export function moreView() {
  const lb = store.setting('lastBackup');
  const st = sync.state();
  const days = lb ? Math.floor((Date.now() - lb) / 86400000) : null;
  return {
    nav: 'more',
    html: `${topbar('Ще')}
    <div class="pad">
      ${days == null || days > 7 ? `<a class="warn-box" href="#/backup">${icon('warn')}<span>${days == null ? 'Ти ще жодного разу не зберігав бекап у файл.' : `Останній бекап у файл був ${days} ${plural(days, 'день', 'дні', 'днів')} тому.`} Збережи — це 2 натискання.</span></a>` : ''}
      <div class="mgroup">
        <label class="mitem"><span class="mi-ic">${icon('moon')}</span><span class="mi-t"><b>Чорна тема</b><small>${store.setting('theme') === 'light' ? 'Зараз світла' : 'Вимкни, щоб повернути світлу'}</small></span><span class="switch"><input type="checkbox" id="th" ${store.setting('theme') === 'light' ? '' : 'checked'}><i></i></span></label>
      </div>
      <div class="mgroup">
        ${item('#/tasks', 'cal', 'Ранкові завдання', 'Календар справ на кожен день')}
        ${item('#/goals', 'target', 'Цілі', `${store.goals().length} ${plural(store.goals().length, 'ціль', 'цілі', 'цілей')} для всіх точок`)}
        ${item('#/report', 'report', 'Звіт дня', 'Копіювати, Excel, PDF')}
      </div>
      <div class="mgroup">
        ${item('#/import', 'upload', 'Імпорт точок', 'З Excel або CSV')}
        <button class="mitem" data-act="exp">${'<span class="mi-ic">' + icon('download') + '</span>'}<span class="mi-t"><b>Експорт точок в Excel</b><small>З виконанням за період</small></span>${icon('chev', 'chev')}</button>
      </div>
      <div class="mgroup">
        ${item('#/backup', 'db', 'Бекап і перенесення', lb ? 'Останній: ' + new Date(lb).toLocaleDateString('uk-UA') : 'Ще не робився')}
        ${item('#/sync', 'cloud', 'Синхронізація', sync.configured() ? (st.lastError ? 'Помилка: ' + esc(st.lastError) : st.lastOk ? 'Остання: ' + new Date(st.lastOk).toLocaleString('uk-UA') : 'Налаштовано') : 'Вимкнено')}
        ${item('#/settings', 'gear', 'Налаштування', 'Період, нагадування, фрази')}
      </div>
      <p class="muted center small">TradePilot ${APP_VERSION} · ${native.isNative ? 'Android' : 'Веб/PWA'} · дані зберігаються на телефоні (IndexedDB)</p>
      <div class="foot-space"></div>
    </div>`,
    mount(el) {
      el.querySelector('#th').onchange = (e) => { native.haptic('light'); store.setSetting('theme', e.target.checked ? 'dark' : 'light'); };
      el.querySelector('[data-act=exp]').onclick = async () => { try { await io.exportOutletsXlsx(); } catch (e) { toast('Помилка: ' + e.message, { type: 'err' }); } };
    },
  };
}

// ---------- цілі ----------
export function goalsView() {
  const gs = store.goals();
  return {
    nav: 'more',
    html: `${topbar('Цілі', { back: true, sub: 'Один список для всіх точок' })}
    <div class="pad">
      <form class="add-row" id="add"><input class="input" id="nt" placeholder="Нова ціль, напр. «Написати Tuborg»" autocomplete="off"><button class="btn primary sq" aria-label="Додати">${icon('plus')}</button></form>
      <div class="card">
        ${gs.length ? gs.map((g, i) => `<div class="grow" data-id="${g.id}">
          <span class="gnum">${i + 1}</span>
          <button class="gtitle" data-edit>${esc(g.title)}</button>
          <button class="gtarget${+g.target > 0 ? ' on' : ''}" data-target aria-label="План на місяць">${+g.target > 0 ? g.target : 'план'}</button>
          <div class="gbtns"><button class="icon-btn sm" data-up ${i === 0 ? 'disabled' : ''} aria-label="Вгору">${icon('up')}</button><button class="icon-btn sm" data-down ${i === gs.length - 1 ? 'disabled' : ''} aria-label="Вниз">${icon('down')}</button><button class="icon-btn sm" data-del aria-label="Видалити">${icon('trash')}</button></div>
        </div>`).join('') : '<p class="muted">Цілей ще немає</p>'}
      </div>
      <p class="muted small"><b>План</b> — у скількох точках закрити ціль за місяць. Програма рахує, скільки треба закривати щодня (тільки Пн–Пт), щоб вийти на план із запасом.</p>
      <p class="muted small">Зміни діють на поточні та майбутні візити. Історія минулих візитів не змінюється — там збережено назви цілей на момент візиту.</p>
    </div>`,
    mount(el) {
      const inp = el.querySelector('#nt');
      el.querySelector('#add').onsubmit = async (e) => {
        e.preventDefault();
        const t = inp.value.trim();
        if (!t) return;
        await store.saveGoal({ title: t });
        toast('Ціль додано');
        setTimeout(() => document.querySelector('#nt')?.focus(), 50);
      };
      el.querySelectorAll('.grow').forEach((r) => {
        const id = r.dataset.id;
        const g = store.goals().find((x) => x.id === id);
        r.querySelector('[data-edit]').onclick = async () => {
          const t = await promptBox('Редагувати ціль', g.title);
          if (t) await store.saveGoal({ id, title: t });
        };
        r.querySelector('[data-target]').onclick = async () => {
          const v = await promptBox(`План на місяць: у скількох точках закрити «${g.title}»?`, +g.target > 0 ? String(g.target) : '', { placeholder: 'Напр. 50 (порожньо — без плану)' });
          if (v === null) return;
          const n = parseInt(v, 10);
          await store.saveGoal({ id, target: n > 0 ? n : 0 });
          toast(n > 0 ? `План: ${n} точок на місяць` : 'План прибрано');
        };
        r.querySelector('[data-up]').onclick = () => store.moveGoal(id, -1);
        r.querySelector('[data-down]').onclick = () => store.moveGoal(id, 1);
        r.querySelector('[data-del]').onclick = async () => {
          await store.deleteGoal(id);
          toast(`Ціль «${g.title}» видалено`, { action: 'Скасувати', onAction: () => store.restoreGoal(id) });
        };
      });
    },
  };
}

// ---------- звіт ----------
const rep = { date: '' };
export function reportView({ query }) {
  if (query.date) rep.date = query.date;
  if (!rep.date) rep.date = today();
  return {
    nav: 'more',
    html: `${topbar('Звіт дня', { back: true })}
    <div class="pad">
      <label class="field wide">${icon('cal')}<input type="date" id="rd" value="${rep.date}" max="${today()}"></label>
      <div id="rbox"><div class="skeleton"></div></div>
    </div>`,
    async mount(el) {
      el.querySelector('#rd').onchange = (e) => { rep.date = e.target.value || today(); location.replace('#/report?date=' + rep.date); };
      const r = await io.buildReport(rep.date);
      const text = io.reportText(r);
      const box = el.querySelector('#rbox');
      if (!box) return;
      box.innerHTML = `
        <section class="card kpi-card">
          <div class="kpi-ring">${ring(r.pct, { size: 100, stroke: 10, label: r.pct + '%', sub: 'виконання' })}</div>
          <div class="kpis">
            <div><b>${r.visitedCount}</b><span>точок відвідано</span></div>
            <div><b>${r.done}/${r.total}</b><span>цілей виконано</span></div>
            <div><b>${r.periodPct}%</b><span>план періоду</span></div>
          </div>
        </section>
        <div class="report-btns">
          <button class="btn primary" data-act="copy">${icon('copy')}Копіювати</button>
          <button class="btn ghost" data-act="share">${icon('share')}Надіслати</button>
          <button class="btn ghost" data-act="xlsx">${icon('file')}Excel</button>
          <button class="btn ghost" data-act="pdf">${icon('file')}PDF</button>
        </div>
        ${r.plan && r.plan.hasTargets ? `<section class="card"><div class="card-h"><h2>План місяця · ${r.plan.pct}%</h2><span class="muted">${r.plan.workdaysLeft} роб. дн.</span></div>
          ${r.plan.rows.filter((x) => x.target).map((x) => `<div class="kv"><span>${esc(x.goal.title)}<small> · ${x.complete ? 'виконано' : `ще ${x.remain}, норма ${x.norm}/день`}</small></span><b>${x.done}/${x.target}</b></div>`).join('')}</section>` : ''}
        ${r.rows.length ? `<section class="card"><div class="card-h"><h2>Відвідані точки</h2><span class="count">${r.rows.length}</span></div>
          ${r.rows.map((x) => `<a class="rep-row" href="#/v/${x.v.id}"><div><b>${esc(x.o.name)}</b>${x.undone.length ? `<small class="bad-t">✗ ${esc(x.undone.join(', '))}</small>` : '<small class="ok-t">усі цілі ✓</small>'}${x.v.comment ? `<small>💬 ${esc(x.v.comment)}</small>` : ''}</div><span class="rp ${x.pct === 100 ? 'ok' : x.pct < 50 ? 'low' : ''}">${x.pct}%</span></a>`).join('')}</section>` : `<section class="card">${empty('У цей день візитів не було')}</section>`}
        ${r.missByGoal.length ? `<section class="card"><div class="card-h"><h2>Невиконані цілі</h2></div>${r.missByGoal.map(([t, n]) => `<div class="kv"><span>${esc(t)}</span><b>${n}</b></div>`).join('')}</section>` : ''}
        ${r.missedPlanned.length ? `<section class="card bad-card"><div class="card-h"><h2>Заплановані, але не відвідані</h2><span class="count">${r.missedPlanned.length}</span></div>${r.missedPlanned.map((o) => `<a class="kv" href="#/o/${o.id}"><span>${esc(o.name)}</span><small>${esc(o.address || '')}</small></a>`).join('')}</section>` : ''}
        ${r.comments.length ? `<section class="card"><div class="card-h"><h2>Коментарі та проблеми</h2></div>${r.comments.map(({ o, v }) => `<div class="kv col"><b>${v.problem ? '⚠️ ' : ''}${esc(o.name)}</b><span>${esc(v.comment || 'Проблемна точка')}</span></div>`).join('')}</section>` : ''}
        <section class="card"><div class="card-h"><h2>Текст звіту</h2></div><pre class="report-text">${esc(text)}</pre></section>
        <div class="foot-space"></div>`;
      const act = (n, fn) => (box.querySelector(`[data-act=${n}]`).onclick = async () => { try { await fn(); } catch (e) { toast('Помилка: ' + e.message, { type: 'err' }); } });
      act('copy', async () => { (await native.copyText(text)) ? toast('Звіт скопійовано') : toast('Не вдалося скопіювати'); });
      act('share', async () => { if (!(await native.shareText(text, 'Звіт ' + fmtDateShort(r.date)))) { await native.copyText(text); toast('Скопійовано — встав у месенджер'); } });
      act('xlsx', () => io.reportXlsx(r));
      act('pdf', async () => { toast('Готую PDF…'); await io.reportPdf(r); });
    },
  };
}

// ---------- імпорт ----------
export function importView() {
  return {
    nav: 'outlets',
    html: `${topbar('Імпорт точок', { back: true })}
    <div class="pad">
      <section class="card">
        <p>Підходить файл <b>.xlsx, .xls або .csv</b>. Програма сама знайде колонки: <b>Код</b>, <b>Назва</b>, <b>Адреса</b>, <b>Телефон</b>, <b>Контакт</b>, <b>Нотатка</b>. Без заголовка: 1 колонка — назва; 2 — назва, адреса; 3 — код, назва, адреса.</p>
        <p class="muted small">Точки з таким самим кодом (або назвою + адресою) оновляться, а не задублюються.</p>
        <label class="btn primary big wide file-btn">${icon('upload')}Вибрати файл<input type="file" id="file" accept=".xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
        <button class="btn link" data-act="tpl">Завантажити шаблон Excel</button>
      </section>
      <div id="preview"></div>
    </div>`,
    mount(el) {
      el.querySelector('[data-act=tpl]').onclick = () => io.outletsTemplate().catch((e) => toast(e.message));
      el.querySelector('#file').onchange = async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const pv = el.querySelector('#preview');
        pv.innerHTML = '<div class="skeleton"></div>';
        try {
          const { rows, mapped, headerFound } = await io.parseOutletsFile(f);
          if (!rows.length) { pv.innerHTML = `<section class="card">${empty('Не знайшов жодної точки у файлі')}</section>`; return; }
          const names = { code: 'Код', name: 'Назва', address: 'Адреса', phone: 'Телефон', contact: 'Контакт', note: 'Нотатка' };
          pv.innerHTML = `<section class="card">
            <div class="card-h"><h2>Знайдено ${rows.length} ${plural(rows.length, 'точку', 'точки', 'точок')}</h2></div>
            <p class="muted small">${headerFound ? 'Колонки' : 'Заголовка немає, взято за порядком'}: ${mapped.map((k) => names[k]).join(', ')}</p>
            <div class="tbl-wrap"><table class="tbl"><thead><tr>${mapped.map((k) => `<th>${names[k]}</th>`).join('')}</tr></thead>
            <tbody>${rows.slice(0, 8).map((r) => `<tr>${mapped.map((k) => `<td>${esc(r[k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
            ${rows.length > 8 ? `<p class="muted small">…і ще ${rows.length - 8}</p>` : ''}
            <button class="btn primary big wide" data-act="go">${icon('check')}Імпортувати ${rows.length}</button>
          </section>`;
          pv.querySelector('[data-act=go]').onclick = async () => {
            const res = await store.importOutlets(rows);
            toast(`Готово: нових ${res.created}, оновлено ${res.updated}`, { type: 'ok' });
            location.replace('#/outlets?f=all');
          };
        } catch (err) {
          pv.innerHTML = `<section class="card"><p class="bad-t">Не вдалося прочитати файл: ${esc(err.message)}</p></section>`;
        }
        e.target.value = '';
      };
    },
  };
}

// ---------- бекап ----------
export function backupView() {
  return {
    nav: 'more',
    html: `${topbar('Бекап і перенесення', { back: true })}
    <div class="pad">
      <section class="card">
        <div class="card-h"><h2>Зберегти бекап у файл</h2></div>
        <p class="muted small">Один файл .json з усім: точки, цілі, вся історія візитів, налаштування. Збережи в Google Диск / Telegram «Збережене» — і дані не пропадуть, навіть якщо телефон розібʼєш.</p>
        <button class="btn primary big wide" data-act="save">${icon('download')}Зберегти бекап</button>
      </section>
      <section class="card">
        <div class="card-h"><h2>Відновити / перенести на інший телефон</h2></div>
        <p class="muted small">На новому телефоні встанови TradePilot і вибери тут файл бекапу. Поточні дані на цьому телефоні буде замінено.</p>
        <label class="btn ghost big wide file-btn">${icon('upload')}Вибрати файл бекапу<input type="file" id="bf" accept=".json,application/json"></label>
      </section>
      <section class="card">
        <div class="card-h"><h2>Автобекапи на телефоні</h2><span class="muted">7 днів</span></div>
        <p class="muted small">Раз на день програма сама робить знімок бази. Рятує, якщо щось випадково видалив.</p>
        <div id="ab"><div class="skeleton"></div></div>
      </section>
      <section class="card">
        <div class="card-h"><h2>Небезпечна зона</h2></div>
        <button class="btn link" data-act="demo">Додати демо-дані (120 точок)</button>
        <button class="btn danger-soft wide" data-act="wipe">${icon('trash')}Стерти всі дані</button>
      </section>
    </div>`,
    async mount(el) {
      el.querySelector('[data-act=save]').onclick = async () => { try { await io.exportBackup(); toast('Бекап готовий'); } catch (e) { toast('Помилка: ' + e.message, { type: 'err' }); } };
      el.querySelector('#bf').onchange = async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try {
          const data = await io.readBackupFile(f);
          if (data.app !== 'TradePilot') throw new Error('Це не бекап TradePilot');
          const n = (data.outlets || []).filter((o) => !o.deleted).length;
          if (!(await confirmBox(`Відновити бекап від ${new Date(data.exportedAt).toLocaleString('uk-UA')}? Точок: ${n}, візитів: ${(data.visits || []).length}. Поточні дані буде замінено.`, { ok: 'Відновити', danger: true }))) return;
          await store.importAll(data);
          toast('Дані відновлено', { type: 'ok' });
          location.hash = '#/';
        } catch (err) { toast('Помилка: ' + err.message, { type: 'err' }); }
        e.target.value = '';
      };
      el.querySelector('[data-act=demo]').onclick = async () => { await store.loadDemo(120); toast('Демо-дані додано'); location.hash = '#/'; };
      el.querySelector('[data-act=wipe]').onclick = async () => {
        if (!(await confirmBox('Точно стерти ВСЕ: точки, цілі, історію? Спершу збережи бекап!', { ok: 'Стерти', danger: true }))) return;
        const t = await promptBox('Напиши ВИДАЛИТИ для підтвердження', '');
        if (t !== 'ВИДАЛИТИ') return toast('Скасовано');
        await store.wipeAll();
        toast('Усе стерто');
        location.hash = '#/';
      };
      const list = await store.listBackups();
      const ab = el.querySelector('#ab');
      if (!ab) return;
      ab.innerHTML = list.length ? list.map((b) => `<div class="kv"><span>${new Date(b.createdAt).toLocaleString('uk-UA')}<small> · ${b.size} точок</small></span><button class="btn sm ghost" data-rb="${b.id}">Відновити</button></div>`).join('') : '<p class="muted small">Ще немає — зʼявиться автоматично.</p>';
      ab.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = async () => {
        const bk = list.find((x) => x.id === b.dataset.rb);
        if (!(await confirmBox(`Повернути базу до стану ${new Date(bk.createdAt).toLocaleString('uk-UA')}?`, { ok: 'Повернути', danger: true }))) return;
        await store.importAll(bk.data);
        toast('Відновлено');
        location.hash = '#/';
      }));
    },
  };
}

// ---------- синхронізація ----------
export function syncView() {
  const st = sync.state();
  return {
    nav: 'more',
    html: `${topbar('Синхронізація', { back: true })}
    <div class="pad">
      <section class="card">
        <p class="small">Програма повністю працює <b>без інтернету</b>: все пишеться в базу на телефоні. Синхронізація — опційна: потрібна, якщо хочеш мати одні дані на двох пристроях або копію на своєму сервері. Сервер (файл <code>server/sync-server.js</code>) безкоштовний, запускається на будь-якому компі з Node.js — інструкція в README.</p>
        <label class="lbl"><span>Адреса сервера</span><input class="input" id="su" placeholder="https://мій-сервер:8787" value="${esc(store.setting('syncUrl'))}" inputmode="url" autocomplete="off"></label>
        <label class="lbl"><span>Ключ (SYNC_KEY)</span><input class="input" id="sk" type="password" value="${esc(store.setting('syncKey'))}" autocomplete="off"></label>
        <div class="toggle-row"><span>${icon('sync')}Автоматично при змінах і появі мережі</span><label class="switch"><input type="checkbox" id="sa" ${store.setting('autoSync') ? 'checked' : ''}><i></i></label></div>
        <button class="btn primary big wide" data-act="sync">${icon('sync')}Зберегти і синхронізувати</button>
        <div class="sync-st">${st.lastOk ? `Остання успішна: <b>${new Date(st.lastOk).toLocaleString('uk-UA')}</b>` : 'Ще не синхронізувалось'}${st.lastError ? `<br><span class="bad-t">Помилка: ${esc(st.lastError)}</span>` : ''}</div>
      </section>
    </div>`,
    mount(el) {
      el.querySelector('[data-act=sync]').onclick = async () => {
        await store.setSetting('syncUrl', el.querySelector('#su').value.trim());
        await store.setSetting('syncKey', el.querySelector('#sk').value.trim());
        await store.setSetting('autoSync', el.querySelector('#sa').checked);
        if (!sync.configured()) return toast('Синхронізацію вимкнено');
        try {
          const r = await sync.syncNow();
          toast(`Готово: відправлено ${r.sent}, отримано ${r.applied}`, { type: 'ok' });
        } catch (e) { toast(e.message, { type: 'err' }); }
      };
    },
  };
}

// ---------- налаштування ----------
export function settingsView() {
  const s = (k) => store.setting(k);
  return {
    nav: 'more',
    html: `${topbar('Налаштування', { back: true })}
    <div class="pad">
      <section class="card">
        <div class="card-h"><h2>План</h2></div>
        <label class="lbl"><span>Період плану (усі цілі в усіх точках за…)</span>
          <select class="input" id="pt"><option value="month" ${s('periodType') === 'month' ? 'selected' : ''}>Місяць</option><option value="week" ${s('periodType') === 'week' ? 'selected' : ''}>Тиждень</option></select></label>
        <label class="lbl"><span>Запас до кінця місяця, робочих днів (план закривається раніше)</span><input class="input" id="pb" type="number" min="0" max="10" value="${s('planBuffer')}" inputmode="numeric"></label>
        <label class="lbl"><span>«Давно не відвідувана» після, днів</span><input class="input" id="sd" type="number" min="1" max="120" value="${s('staleDays')}" inputmode="numeric"></label>
      </section>
      <section class="card">
        <div class="card-h"><h2>Нагадування</h2></div>
        <label class="lbl"><span>Нагадувати про візит за, хв</span><input class="input" id="rb" type="number" min="0" max="600" value="${s('remindBefore')}" inputmode="numeric"></label>
        <div class="toggle-row"><span>${icon('bell')}Нагадування про звіт наприкінці дня</span><label class="switch"><input type="checkbox" id="rr" ${s('reportRemind') ? 'checked' : ''}><i></i></label></div>
        <label class="lbl"><span>Час звіту</span><input class="input" id="rt" type="time" value="${s('reportTime')}"></label>
        <div class="toggle-row"><span>${icon('bell')}Ранкове нагадування про завдання</span><label class="switch"><input type="checkbox" id="mr" ${s('morningRemind') ? 'checked' : ''}><i></i></label></div>
        <label class="lbl"><span>Час ранкового нагадування</span><input class="input" id="mt" type="time" value="${s('morningTime')}"></label>
        <button class="btn ghost wide" data-act="perm">${icon('bell')}Дозволити сповіщення</button>
        ${native.isNative ? '' : '<p class="muted small">У браузері нагадування спрацьовують, лише поки застосунок відкритий. В APK — завжди, навіть коли закритий.</p>'}
      </section>
      <section class="card">
        <div class="card-h"><h2>Швидкі фрази для коментарів</h2></div>
        <textarea class="input" id="ph" rows="7">${esc((s('phrases') || []).join('\n'))}</textarea>
        <p class="muted small">Кожна фраза з нового рядка.</p>
      </section>
      <button class="btn primary big wide" data-act="save">${icon('check')}Зберегти</button>
      <div class="foot-space"></div>
    </div>`,
    mount(el) {
      el.querySelector('[data-act=perm]').onclick = async () => { const ok = await native.notifPermission(true); toast(ok ? 'Сповіщення дозволено' : 'Дозвіл не надано — увімкни в налаштуваннях телефону'); if (ok) native.rescheduleAll(); };
      el.querySelector('[data-act=save]').onclick = async () => {
        const v = (id) => el.querySelector('#' + id);
        await store.setSetting('periodType', v('pt').value);
        await store.setSetting('staleDays', Math.max(1, +v('sd').value || 14));
        await store.setSetting('planBuffer', Math.max(0, Math.min(10, parseInt(v('pb').value, 10) || 0)));
        await store.setSetting('remindBefore', Math.max(0, +v('rb').value || 0));
        await store.setSetting('reportRemind', v('rr').checked);
        await store.setSetting('reportTime', v('rt').value || '18:00');
        await store.setSetting('morningRemind', v('mr').checked);
        await store.setSetting('morningTime', v('mt').value || '08:00');
        await store.setSetting('phrases', v('ph').value.split('\n').map((x) => x.trim()).filter(Boolean));
        if (v('rr').checked) await native.notifPermission(true);
        await native.rescheduleAll();
        toast('Збережено');
        history.back();
      };
    },
  };
}

export const _u = { sheet, fmtDateFull };
