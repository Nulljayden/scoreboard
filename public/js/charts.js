// Tiny SVG chart kit: grouped bars, cumulative lines, calendar heatmap.
// Series identity: "me" = blue, partner = orange (fixed, colorblind-safe pair).
// Every mark carries data-tip so hover (desktop) or tap (phone) shows exact values.
import { esc, fmtVal, fmtDate } from './ui.js';

const tip = () => document.getElementById('tooltip');
let hideTimer;
function showTip(target, x, y) {
  const t = tip(); t.innerHTML = target.dataset.tip; t.style.display = 'block';
  const r = t.getBoundingClientRect();
  t.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2)) + 'px';
  t.style.top = Math.max(8, y - r.height - 14) + 'px';
}
document.addEventListener('pointermove', (e) => {
  const el = e.target.closest?.('[data-tip]');
  if (el && e.pointerType === 'mouse') showTip(el, e.clientX, e.clientY);
  else if (e.pointerType === 'mouse') tip().style.display = 'none';
});
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest?.('[data-tip]');
  if (!el || e.pointerType === 'mouse') return;
  showTip(el, e.clientX, e.clientY);
  clearTimeout(hideTimer); hideTimer = setTimeout(() => { tip().style.display = 'none'; }, 2500);
});
document.addEventListener('scroll', () => { tip().style.display = 'none'; }, { passive: true, capture: true });

function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
const shortNum = (n) => n >= 1e6 ? (n / 1e6) + 'M' : n >= 1000 ? (n / 1000) + 'k' : String(Math.round(n * 10) / 10);

export function legend(series) {
  if (series.length < 2) return '';
  return `<div class="legend">${series.map(s => `<span><i class="dot ${s.cls}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}

// Rounded-top bar path anchored to the baseline.
function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

// labels: ['2026-12-01', ...], series: [{name, cls, values}]
export function barChart(el, { labels, series, unit = '', height = 170 }) {
  const W = Math.max(260, el.clientWidth || 320), H = height, padL = 34, padB = 22, padT = 8;
  const plotW = W - padL - 4, plotH = H - padB - padT;
  const max = niceMax(Math.max(0, ...series.flatMap(s => s.values)));
  const n = labels.length, slot = plotW / n, groupW = Math.min(slot * 0.78, 40), gap = 2;
  const bw = Math.max(2, (groupW - gap * (series.length - 1)) / series.length);
  const y = (v) => padT + plotH - (v / max) * plotH;
  let g = '';
  for (let i = 0; i <= 2; i++) {
    const v = max * i / 2, yy = y(v);
    g += `<g class="grid"><line x1="${padL}" x2="${W - 4}" y1="${yy}" y2="${yy}" ${i === 0 ? 'class="baseline"' : 'stroke-dasharray="2 4"'}/></g>
      <g class="axis"><text x="${padL - 6}" y="${yy + 4}" text-anchor="end">${shortNum(v)}</text></g>`;
  }
  const every = Math.ceil(n / Math.floor(plotW / 46));
  labels.forEach((d, i) => {
    const gx = padL + i * slot + (slot - groupW) / 2;
    series.forEach((s, si) => {
      const v = s.values[i] || 0, h = (v / max) * plotH;
      g += `<path d="${barPath(gx + si * (bw + gap), y(v), bw, h)}" fill="var(--${s.cls})"/>`;
    });
    if (i % every === 0 || i === n - 1) {
      const lbl = n > 14 ? fmtDate(d, { month: 'numeric', day: 'numeric' }) : fmtDate(d, { weekday: 'narrow' }) + ' ' + fmtDate(d, { day: 'numeric' });
      g += `<g class="axis"><text x="${padL + i * slot + slot / 2}" y="${H - 5}" text-anchor="middle">${lbl}</text></g>`;
    }
    const tipHtml = `<b>${fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' })}</b>` +
      series.map(s => `<div><i class="dot ${s.cls}"></i> ${esc(s.name)}: ${fmtVal(s.values[i] || 0, unit)}</div>`).join('');
    g += `<rect x="${padL + i * slot}" y="${padT}" width="${slot}" height="${plotH}" fill="transparent" data-tip="${esc(tipHtml)}"/>`;
  });
  el.innerHTML = legend(series) + `<div class="chart"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">${g}</svg></div>`;
}

// Cumulative "race" line chart.
export function raceChart(el, { labels, series, unit = '', height = 170 }) {
  const cum = series.map(s => { let t = 0; return { ...s, values: s.values.map(v => (t += v || 0)) }; });
  const W = Math.max(260, el.clientWidth || 320), H = height, padL = 34, padB = 22, padT = 10;
  const plotW = W - padL - 10, plotH = H - padB - padT;
  const max = niceMax(Math.max(0, ...cum.flatMap(s => s.values)));
  const n = labels.length;
  const x = (i) => padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v) => padT + plotH - (v / max) * plotH;
  let g = '';
  for (let i = 0; i <= 2; i++) {
    const v = max * i / 2, yy = y(v);
    g += `<g class="grid"><line x1="${padL}" x2="${W - 4}" y1="${yy}" y2="${yy}" ${i === 0 ? 'class="baseline"' : 'stroke-dasharray="2 4"'}/></g>
      <g class="axis"><text x="${padL - 6}" y="${yy + 4}" text-anchor="end">${shortNum(v)}</text></g>`;
  }
  const every = Math.ceil(n / Math.floor(plotW / 52));
  labels.forEach((d, i) => {
    if (i % every === 0 || i === n - 1) g += `<g class="axis"><text x="${x(i)}" y="${H - 5}" text-anchor="middle">${fmtDate(d, { month: 'numeric', day: 'numeric' })}</text></g>`;
  });
  for (const s of cum) {
    g += `<polyline fill="none" stroke="var(--${s.cls})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>`;
    const li = n - 1;
    g += `<circle cx="${x(li)}" cy="${y(s.values[li])}" r="4.5" fill="var(--${s.cls})" stroke="var(--surface)" stroke-width="2"/>`;
  }
  const slot = plotW / Math.max(1, n - 1);
  labels.forEach((d, i) => {
    const tipHtml = `<b>${fmtDate(d, { month: 'short', day: 'numeric' })} · running total</b>` +
      cum.map(s => `<div><i class="dot ${s.cls}"></i> ${esc(s.name)}: ${fmtVal(s.values[i], unit)}</div>`).join('');
    g += `<rect x="${x(i) - slot / 2}" y="${padT}" width="${slot}" height="${plotH}" fill="transparent" data-tip="${esc(tipHtml)}"/>`;
  });
  el.innerHTML = legend(series) + `<div class="chart"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">${g}</svg></div>`;
}

const RAMPS = {
  me: { light: ['#cce3fd', '#84b9f3', '#338ced', '#1b64be', '#0e3d7e'], dark: ['#0f4a96', '#1b64be', '#338ced', '#6aabf1', '#b6d5f8'] },
  them: { light: ['#fde0cf', '#f9b48f', '#f47230', '#c8521a', '#8a3510'], dark: ['#7a2f0c', '#a9461a', '#e76624', '#f39a6c', '#fbd0b8'] },
};
// Calendar heatmap. calendar: {date: value}
export function heatmap(el, { calendar, today, weeks = 26, cls = 'me', unit = '', name = '' }) {
  const ramp = RAMPS[cls][document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'];
  const vals = Object.values(calendar).filter(v => v > 0).sort((a, b) => a - b);
  const q = (p) => vals[Math.floor(p * (vals.length - 1))] || 0;
  const cuts = [q(.2), q(.4), q(.6), q(.8)];
  const level = (v) => cuts.filter(c => v > c).length;
  const end = new Date(today + 'T12:00:00');
  const dow = (end.getDay() + 6) % 7; // Monday = 0
  const start = new Date(end); start.setDate(end.getDate() - dow - (weeks - 1) * 7);
  let cells = '';
  for (let d = new Date(start), i = 0; i < weeks * 7; i++, d.setDate(d.getDate() + 1)) {
    const key = d.toLocaleDateString('en-CA');
    if (d > end) { cells += '<i class="out"></i>'; continue; }
    const v = calendar[key];
    const tipHtml = `<b>${fmtDate(key, { weekday: 'short', month: 'short', day: 'numeric' })}</b>${name ? esc(name) + ': ' : ''}${v ? fmtVal(v, unit) : 'nothing logged'}`;
    cells += `<i style="${v ? `background:${ramp[level(v)]}` : ''}" data-tip="${esc(tipHtml)}"></i>`;
  }
  el.innerHTML = `<div class="heat">${cells}</div>
    <div class="row small faint" style="gap:4px;justify-content:flex-end">Less ${ramp.map(c => `<i class="dot" style="background:${c}"></i>`).join('')} More</div>`;
}

// Re-render charts when their container size changes (rotation, sidebar, etc).
export function responsive(el, renderFn) {
  renderFn();
  let w = el.clientWidth;
  const ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 20) { w = el.clientWidth; renderFn(); } });
  ro.observe(el);
}
