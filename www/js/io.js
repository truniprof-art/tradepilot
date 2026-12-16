// Імпорт / експорт: Excel, CSV, PDF, JSON-бекап, звіт дня
import * as store from './store.js';
import { saveFile } from './native.js';
import { today, fmtDateFull, fmtDateShort, pct, addDays, norm } from './util.js';

const loaded = {};
function loadScript(src) {
  if (loaded[src]) return loaded[src];
  loaded[src] = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('Не вдалося завантажити ' + src));
    document.head.appendChild(s);
  });
  return loaded[src];
}
const xlsx = async () => { await loadScript('vendor/xlsx.full.min.js'); return window.XLSX; };

// ---------- імпорт точок ----------
const COLS = {
  code: ['код', 'номер', '№', 'code', 'id', 'код тт', 'код точки', 'number', 'no'],
  name: ['назва', 'name', 'точка', 'магазин', 'торгова точка', 'найменування', 'тт', 'клієнт', 'название'],
  address: ['адреса', 'address', 'адрес', 'вулиця'],
  phone: ['телефон', 'phone', 'тел', 'тел.', 'мобільний'],
  contact: ['контакт', 'контактна особа', 'власник', 'contact', 'пиб', 'піб'],
  note: ['нотатка', 'примітка', 'коментар', 'note', 'notes'],
};

export async function parseOutletsFile(file) {
  const X = await xlsx();
  const buf = await file.arrayBuffer();
  let wb;
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') {
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) text = new TextDecoder('windows-1251').decode(buf);
    wb = X.read(text.replace(/^﻿/, ''), { type: 'string', raw: true });
  } else {
    wb = X.read(buf, { type: 'array' });
  }
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = X.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
  if (!rows.length) throw new Error('Файл порожній');
  // знайти рядок-заголовок серед перших 10
  let hi = -1, map = {};
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const m = {};
    rows[i].forEach((c, j) => {
      const n = norm(c).replace(/[:.]$/, '');
      for (const [k, alias] of Object.entries(COLS)) if (!(k in m) && alias.includes(n)) m[k] = j;
    });
    if ('name' in m) { hi = i; map = m; break; }
  }
  let data;
  if (hi < 0) {
    // без заголовка: 1 колонка — назва; 2 — назва, адреса; 3+ — код, назва, адреса
    const w = Math.max(...rows.slice(0, 20).map((r) => r.filter((c) => String(c).trim()).length));
    map = w >= 3 ? { code: 0, name: 1, address: 2 } : w === 2 ? { name: 0, address: 1 } : { name: 0 };
    data = rows;
  } else data = rows.slice(hi + 1);
  const out = [];
  for (const r of data) {
    const o = {};
    for (const [k, j] of Object.entries(map)) o[k] = String(r[j] ?? '').trim();
    if (!o.name) continue;
    out.push(o);
  }
  return { rows: out, mapped: Object.keys(map), headerFound: hi >= 0 };
}

export async function outletsTemplate() {
  const X = await xlsx();
  const ws = X.utils.aoa_to_sheet([['Код', 'Назва', 'Адреса', 'Телефон', 'Контакт', 'Нотатка'], ['TT-0001', 'Маркет «Оазис»', 'вул. Шевченка, 12', '+380671234567', 'Олег', '']]);
  ws['!cols'] = [{ wch: 10 }, { wch: 30 }, { wch: 30 }, { wch: 16 }, { wch: 14 }, { wch: 30 }];
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, 'Точки');
  await saveFile('TradePilot-shablon.xlsx', X.write(wb, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

export async function exportOutletsXlsx() {
  const X = await xlsx();
  const gs = store.goals();
  const head = ['Код', 'Назва', 'Адреса', 'Телефон', 'Контакт', 'Останній візит', 'Наступний візит', 'Час', 'Виконано, %', ...gs.map((g) => g.title), 'Нотатка'];
  const m = store.periodMatrix();
  const rows = store.outlets().map((o) => {
    const p = store.outletProgress(o.id);
    const row = m.get(o.id);
    return [o.code, o.name, o.address, o.phone, o.contact, o.lastVisit || '', o.nextDate || '', o.nextTime || '', p.pct, ...gs.map((g) => (row?.has(g.id) ? '✓' : '')), o.note || ''];
  });
  const ws = X.utils.aoa_to_sheet([head, ...rows]);
  ws['!cols'] = head.map((h, i) => ({ wch: i === 1 || i === 2 ? 28 : Math.max(8, Math.min(22, String(h).length + 2)) }));
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, 'Точки');
  await saveFile(`TradePilot-tochky-${today()}.xlsx`, X.write(wb, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

// ---------- звіт дня ----------
export async function buildReport(date = today()) {
  const visits = await store.visitsOnDate(date);
  const visited = visits.filter(store.isVisited);
  const all = store.outlets();
  const byId = new Map(all.map((o) => [o.id, o]));
  let done = 0, total = 0;
  const rows = [];
  const missByGoal = new Map();
  for (const v of visited) {
    const o = byId.get(v.outletId);
    if (!o) continue;
    const d = v.goals.filter((x) => x.d).length;
    done += d; total += v.goals.length;
    const undone = v.goals.filter((x) => !x.d).map((x) => x.t);
    undone.forEach((t) => missByGoal.set(t, (missByGoal.get(t) || 0) + 1));
    rows.push({ o, v, done: d, total: v.goals.length, pct: pct(d, v.goals.length), undone });
  }
  rows.sort((a, b) => a.v.visitedAt - b.v.visitedAt);
  const visitedIds = new Set(visited.map((v) => v.outletId));
  const planned = new Set(all.filter((o) => o.nextDate === date).map((o) => o.id));
  if (date === today()) store.route(date).forEach((id) => planned.add(id));
  const missedPlanned = [...planned].map((id) => byId.get(id)).filter((o) => o && !visitedIds.has(o.id));
  const comments = visits.filter((v) => v.comment || v.problem).map((v) => ({ o: byId.get(v.outletId), v })).filter((x) => x.o);
  const dash = store.dashboard();
  return {
    date, visitedCount: visited.length, totalOutlets: all.length, done, total, pct: pct(done, total), rows, missedPlanned,
    notVisitedPeriod: dash.toVisit.filter((o) => !visitedIds.has(o.id)).length,
    missByGoal: [...missByGoal.entries()].sort((a, b) => b[1] - a[1]),
    comments, periodPct: pct(dash.periodDone, dash.periodTotal), period: dash.period,
    plan: date === today() ? store.monthPlan() : null,
  };
}

export function reportText(r) {
  const L = [];
  L.push(`📋 Звіт TradePilot — ${fmtDateFull(r.date)}`);
  L.push('');
  L.push(`🏪 Відвідано точок: ${r.visitedCount} з ${r.totalOutlets}`);
  L.push(`✅ Виконано цілей: ${r.done} з ${r.total} (${r.pct}%)`);
  if (r.plan && r.plan.hasTargets) {
    L.push(`📈 План місяця: ${r.plan.totalDone} з ${r.plan.totalTarget} (${r.plan.pct}%), залишилось ${r.plan.workdaysLeft} роб. дн.`);
    r.plan.rows.filter((x) => x.target).forEach((x) => L.push(`   • ${x.goal.title}: ${x.done}/${x.target}${x.complete ? ' ✓' : ` — ще ${x.remain}, сьогодні ${x.doneToday} з ${x.norm}`}`));
  } else L.push(`📈 План періоду (${r.period.label}): ${r.periodPct}%`);
  if (r.rows.length) {
    L.push('', '— Відвідані точки —');
    r.rows.forEach((x, i) => L.push(`${i + 1}. ${x.o.name}${x.o.code ? ' [' + x.o.code + ']' : ''} — ${x.done}/${x.total} (${x.pct}%)${x.undone.length ? '\n   ✗ ' + x.undone.join('; ') : ''}`));
  }
  if (r.missByGoal.length) {
    L.push('', '— Невиконані цілі —');
    r.missByGoal.forEach(([t, n]) => L.push(`• ${t}: ${n} ${n === 1 ? 'точка' : n < 5 ? 'точки' : 'точок'}`));
  }
  if (r.missedPlanned.length) {
    L.push('', '— Заплановані, але не відвідані —');
    r.missedPlanned.forEach((o) => L.push(`• ${o.name}${o.address ? ', ' + o.address : ''}`));
  }
  L.push('', `Ще не відвідано в періоді: ${r.notVisitedPeriod} точок`);
  if (r.comments.length) {
    L.push('', '— Коментарі та проблеми —');
    r.comments.forEach(({ o, v }) => L.push(`${v.problem ? '⚠️' : '💬'} ${o.name}: ${v.comment || 'проблемна точка'}`));
  }
  return L.join('\n');
}

export async function reportXlsx(r) {
  const X = await xlsx();
  const wb = X.utils.book_new();
  const sum = [
    ['Звіт TradePilot', fmtDateFull(r.date)], [],
    ['Відвідано точок', r.visitedCount], ['Всього точок', r.totalOutlets], ['Виконано цілей', r.done], ['Цілей у візитах', r.total], ['Виконання, %', r.pct], ['План періоду, %', r.periodPct], ['Не відвідано в періоді', r.notVisitedPeriod],
  ];
  const ws1 = X.utils.aoa_to_sheet(sum); ws1['!cols'] = [{ wch: 26 }, { wch: 34 }];
  X.utils.book_append_sheet(wb, ws1, 'Підсумок');
  const ws2 = X.utils.aoa_to_sheet([['Код', 'Точка', 'Адреса', 'Час', 'Виконано', 'Всього', '%', 'Невиконані цілі', 'Коментар', 'Проблема'],
    ...r.rows.map((x) => [x.o.code, x.o.name, x.o.address, new Date(x.v.visitedAt).toTimeString().slice(0, 5), x.done, x.total, x.pct, x.undone.join('; '), x.v.comment || '', x.v.problem ? 'так' : ''])]);
  ws2['!cols'] = [{ wch: 10 }, { wch: 28 }, { wch: 26 }, { wch: 6 }, { wch: 9 }, { wch: 7 }, { wch: 5 }, { wch: 40 }, { wch: 36 }, { wch: 9 }];
  X.utils.book_append_sheet(wb, ws2, 'Візити');
  const ws3 = X.utils.aoa_to_sheet([['Ціль', 'Не виконано в точках'], ...r.missByGoal]);
  ws3['!cols'] = [{ wch: 40 }, { wch: 20 }];
  X.utils.book_append_sheet(wb, ws3, 'Невиконані цілі');
  const ws4 = X.utils.aoa_to_sheet([['Код', 'Точка', 'Адреса'], ...r.missedPlanned.map((o) => [o.code, o.name, o.address])]);
  ws4['!cols'] = [{ wch: 10 }, { wch: 30 }, { wch: 30 }];
  X.utils.book_append_sheet(wb, ws4, 'Не відвідані (план)');
  await saveFile(`TradePilot-zvit-${r.date}.xlsx`, X.write(wb, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

async function fontB64(url) {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function reportPdf(r) {
  await loadScript('vendor/jspdf.umd.min.js');
  await loadScript('vendor/jspdf.plugin.autotable.min.js');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.addFileToVFS('DejaVuSans.ttf', await fontB64('fonts/DejaVuSans.ttf'));
  doc.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
  doc.addFileToVFS('DejaVuSans-Bold.ttf', await fontB64('fonts/DejaVuSans-Bold.ttf'));
  doc.addFont('DejaVuSans-Bold.ttf', 'DejaVu', 'bold');
  const G = [14, 59, 44];
  doc.setFillColor(...G); doc.rect(0, 0, 595, 78, 'F');
  doc.setTextColor(255); doc.setFont('DejaVu', 'bold'); doc.setFontSize(20); doc.text('TradePilot — звіт дня', 40, 38);
  doc.setFont('DejaVu', 'normal'); doc.setFontSize(11); doc.text(fmtDateFull(r.date), 40, 58);
  doc.setTextColor(20);
  const kpi = [['Відвідано точок', `${r.visitedCount} / ${r.totalOutlets}`], ['Виконано цілей', `${r.done} / ${r.total}`], ['Виконання', `${r.pct}%`], ['План періоду', `${r.periodPct}%`]];
  kpi.forEach(([k, v], i) => {
    const x = 40 + i * 130;
    doc.setFillColor(244, 246, 243); doc.roundedRect(x, 96, 120, 58, 8, 8, 'F');
    doc.setFontSize(9); doc.setTextColor(90); doc.text(k, x + 10, 114);
    doc.setFont('DejaVu', 'bold'); doc.setFontSize(17); doc.setTextColor(...G); doc.text(v, x + 10, 140); doc.setFont('DejaVu', 'normal');
  });
  const base = { styles: { font: 'DejaVu', fontSize: 9, cellPadding: 5 }, headStyles: { fillColor: G, font: 'DejaVu', fontStyle: 'bold' }, margin: { left: 40, right: 40 } };
  let y = 176;
  const title = (t) => { doc.setFont('DejaVu', 'bold'); doc.setFontSize(12); doc.setTextColor(...G); doc.text(t, 40, y); doc.setFont('DejaVu', 'normal'); doc.setTextColor(20); };
  title('Відвідані точки');
  doc.autoTable({ ...base, startY: y + 8, head: [['#', 'Точка', 'Виконано', 'Невиконані цілі', 'Коментар']], body: r.rows.map((x, i) => [i + 1, `${x.o.name}${x.o.code ? '\n' + x.o.code : ''}`, `${x.done}/${x.total} (${x.pct}%)`, x.undone.join('\n'), (x.v.problem ? '⚠ ' : '') + (x.v.comment || '')]), columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 140 }, 2: { cellWidth: 70 } } });
  y = doc.lastAutoTable.finalY + 26;
  if (r.missByGoal.length) {
    if (y > 740) { doc.addPage(); y = 50; }
    title('Невиконані цілі');
    doc.autoTable({ ...base, startY: y + 8, head: [['Ціль', 'Точок']], body: r.missByGoal });
    y = doc.lastAutoTable.finalY + 26;
  }
  if (r.missedPlanned.length) {
    if (y > 740) { doc.addPage(); y = 50; }
    title('Заплановані, але не відвідані');
    doc.autoTable({ ...base, startY: y + 8, head: [['Точка', 'Адреса']], body: r.missedPlanned.map((o) => [o.name, o.address || '']) });
    y = doc.lastAutoTable.finalY + 26;
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(140); doc.text(`TradePilot · ${fmtDateShort(r.date)} · ст. ${i}/${pages}`, 40, 820); }
  await saveFile(`TradePilot-zvit-${r.date}.pdf`, doc.output('arraybuffer'), 'application/pdf');
}

// ---------- бекап ----------
export async function exportBackup() {
  const data = await store.exportAll();
  await saveFile(`TradePilot-backup-${today()}.json`, JSON.stringify(data), 'application/json');
  await store.setSetting('lastBackup', Date.now());
}

export async function readBackupFile(file) {
  const text = await file.text();
  return JSON.parse(text);
}

export const _x = { addDays };
