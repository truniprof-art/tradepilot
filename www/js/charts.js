// Легкі SVG-графіки без залежностей
import { esc } from './util.js';

export function ring(p, { size = 120, stroke = 12, label = '', sub = '', color = 'var(--accent)', track = 'var(--ring-track)' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(100, p)) / 100);
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${p}%">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
    <circle class="ring-val" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})" style="--c:${c.toFixed(2)}"/>
    ${label !== '' ? `<text x="50%" y="${sub ? '47%' : '50%'}" text-anchor="middle" dominant-baseline="central" class="ring-label" style="font-size:${Math.round(size / 4.6)}px">${esc(label)}</text>` : ''}
    ${sub ? `<text x="50%" y="66%" text-anchor="middle" dominant-baseline="central" class="ring-sub" style="font-size:${Math.max(10, Math.round(size / 11))}px">${esc(sub)}</text>` : ''}
  </svg>`;
}

export const miniRing = (p, size = 40) => ring(p, { size, stroke: 5, label: '', color: p >= 100 ? 'var(--accent)' : p >= 50 ? 'var(--accent-2)' : p > 0 ? 'var(--bad)' : 'var(--ring-track)' });

// Прилад головної: дуга з поділок, загоряється до p відсотків
export function gauge(p, { sub = '' } = {}) {
  const N = 49, cx = 160, cy = 158, v = Math.max(0, Math.min(100, p));
  const lit = v > 0 ? Math.max(1, Math.round((v / 100) * N)) : 0;
  let s = '';
  for (let i = 0; i < N; i++) {
    const a = Math.PI + (i / (N - 1)) * Math.PI;
    const major = i % 12 === 0;
    const r1 = major ? 118 : 124, r2 = 146;
    const cls = i === lit - 1 ? 'tip' : i < lit ? (i < lit * 0.45 ? 'dim' : 'on') : '';
    s += `<line class="${cls}" x1="${(cx + r1 * Math.cos(a)).toFixed(1)}" y1="${(cy + r1 * Math.sin(a)).toFixed(1)}" x2="${(cx + r2 * Math.cos(a)).toFixed(1)}" y2="${(cy + r2 * Math.sin(a)).toFixed(1)}"/>`;
  }
  return `<svg class="gauge" viewBox="0 0 320 172" role="img" aria-label="План: ${p}%">${s}
    <text x="${cx}" y="134" text-anchor="middle" class="gauge-num">${p}<tspan dx="3">%</tspan></text>
    <text x="${cx}" y="160" text-anchor="middle" class="gauge-sub">${esc(sub)}</text></svg>`;
}

// Стовпчики: items [{label, value, sub?, highlight?}]
export function bars(items, { height = 150, max, unit = '', fmt = (v) => v } = {}) {
  const W = 320, pad = 18, top = 18, bottom = 26;
  const mx = max ?? Math.max(1, ...items.map((i) => i.value));
  const n = items.length || 1;
  const bw = (W - pad * 2) / n;
  const h = height - top - bottom;
  const cols = items.map((it, i) => {
    const bh = Math.max(it.value > 0 ? 3 : 0, (it.value / mx) * h);
    const x = pad + i * bw + bw * 0.18;
    const w = bw * 0.64;
    const y = top + h - bh;
    return `<g class="bar${it.highlight ? ' hl' : ''}">
      <rect x="${x.toFixed(1)}" y="${top}" width="${w.toFixed(1)}" height="${h}" rx="6" class="bar-bg"/>
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${bh.toFixed(1)}" rx="6" class="bar-v" style="animation-delay:${i * 30}ms"/>
      ${it.value > 0 ? `<text x="${(x + w / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" class="bar-num">${esc(fmt(it.value))}${unit}</text>` : ''}
      <text x="${(x + w / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" class="bar-lbl">${esc(it.label)}</text>
    </g>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" preserveAspectRatio="xMidYMid meet">${cols.join('')}</svg>`;
}

// Лінія з заливкою: points [{label, value}] (значення 0..100 для %)
export function line(points, { height = 150, max = 100, unit = '%' } = {}) {
  const W = 320, pl = 30, pr = 12, top = 14, bottom = 24;
  const h = height - top - bottom;
  const n = points.length;
  if (!n) return '<div class="empty-sm">Немає даних</div>';
  const xs = (i) => pl + (n === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (n - 1));
  const ys = (v) => top + h - (Math.min(v, max) / max) * h;
  const pts = points.map((p, i) => [xs(i), p.value == null ? null : ys(p.value)]);
  const valid = pts.filter((p) => p[1] != null);
  const path = valid.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const area = valid.length ? `${path} L${valid[valid.length - 1][0].toFixed(1)},${top + h} L${valid[0][0].toFixed(1)},${top + h} Z` : '';
  const grid = [0, 50, 100].map((g) => `<line x1="${pl}" x2="${W - pr}" y1="${ys(g)}" y2="${ys(g)}" class="grid"/><text x="${pl - 6}" y="${ys(g) + 3}" text-anchor="end" class="axis">${g}${unit}</text>`).join('');
  const step = Math.ceil(n / 7);
  const labels = points.map((p, i) => (i % step === 0 || i === n - 1 ? `<text x="${xs(i)}" y="${height - 6}" text-anchor="middle" class="axis">${esc(p.label)}</text>` : '')).join('');
  const dots = valid.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" class="dot"/>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${height}"><defs><linearGradient id="lg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".28"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${area}" fill="url(#lg)"/><path d="${path}" class="line-path"/>${dots}${labels}</svg>`;
}

export const progressBar = (p, cls = '') => `<div class="pbar ${cls}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;
