// Дрібні утиліти: дати, id, екранування, форматування

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const pad = (n) => String(n).padStart(2, '0');

// Локальна дата у форматі YYYY-MM-DD (не UTC!)
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
export const parseYmd = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s, n) => {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const diffDays = (a, b) => Math.round((parseYmd(a) - parseYmd(b)) / 86400000);

export const weekStart = (s = today()) => {
  const d = parseYmd(s);
  const wd = (d.getDay() + 6) % 7; // пн = 0
  d.setDate(d.getDate() - wd);
  return ymd(d);
};
export const monthStart = (s = today()) => s.slice(0, 8) + '01';
export const monthEnd = (s = today()) => {
  const d = parseYmd(monthStart(s));
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return ymd(d);
};

const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const MONTHS_N = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const WD = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const WD_FULL = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];

export const fmtDate = (s) => {
  if (!s) return '';
  const d = parseYmd(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const fmtDateShort = (s) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}` : '');
export const fmtDateFull = (s) => {
  const d = parseYmd(s);
  return `${WD_FULL[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
export const wd = (s) => WD[parseYmd(s).getDay()];
export const monthName = (s) => MONTHS_N[parseYmd(s).getMonth()];

export const relDay = (s) => {
  if (!s) return '';
  const n = diffDays(s, today());
  if (n === 0) return 'сьогодні';
  if (n === 1) return 'завтра';
  if (n === -1) return 'вчора';
  if (n > 1 && n < 7) return `через ${n} ${plural(n, 'день', 'дні', 'днів')}`;
  if (n < -1 && n > -30) return `${-n} ${plural(-n, 'день', 'дні', 'днів')} тому`;
  return fmtDate(s);
};

export const plural = (n, one, few, many) => {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
};

export const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

export const debounce = (fn, ms = 400) => {
  let t;
  const f = (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
  f.flush = (...a) => { clearTimeout(t); fn(...a); };
  return f;
};

// Стабільний int-хеш рядка (для id нотифікацій)
export const hashInt = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return Math.abs(h % 2000000000) + 1000;
};

export const norm = (s) => String(s ?? '').toLowerCase().replace(/[ʼ'`’]/g, '').replace(/ё/g, 'е').trim();

export const collator = new Intl.Collator('uk', { numeric: true, sensitivity: 'base' });
