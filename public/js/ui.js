// Shared UI helpers.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function fmtNum(n, digits = 1) {
  n = Number(n) || 0;
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (Math.abs(n) >= 10000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return Number.isInteger(n) ? n.toLocaleString() : n.toFixed(digits).replace(/\.0+$/, '');
}
export function fmtVal(v, unit) {
  if (unit === 'min') {
    v = Math.round(Number(v) || 0);
    if (v >= 60) return `${Math.floor(v / 60)}h ${v % 60 ? (v % 60) + 'm' : ''}`.trim();
    return `${v}m`;
  }
  return `${fmtNum(v)}${unit ? ' ' + unit : ''}`;
}
export function fmtDate(d, opts = { month: 'short', day: 'numeric' }) {
  return new Date(d + (d.length === 10 ? 'T12:00:00' : 'Z')).toLocaleDateString(undefined, opts);
}
export function relTime(sqlDate) {
  const t = new Date(sqlDate.replace(' ', 'T') + 'Z').getTime();
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
export function avatar(u, size = '') {
  if (!u) return '';
  return `<span class="avatar ${size}" style="--ring:${esc(u.color)}" title="${esc(u.displayName)}">${esc(u.avatar)}</span>`;
}

export function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), kind === 'ach' ? 4500 : 3000);
}
export function celebrate(list) {
  (list || []).forEach((a, i) => setTimeout(() => toast(`${a.icon} ${a.title}`, 'ach'), i * 600));
}
export const errToast = (e) => toast(e.message || String(e), 'error');

// Bottom sheet / modal. Returns {el, close}.
export function sheet(html, { onClose } = {}) {
  const bd = document.createElement('div');
  bd.className = 'backdrop';
  bd.innerHTML = `<div class="sheet" role="dialog"><div class="grab"></div>${html}</div>`;
  const close = () => { bd.remove(); document.removeEventListener('keydown', onKey); onClose?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  bd.addEventListener('click', (e) => { if (e.target === bd || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(bd);
  return { el: bd.firstElementChild, close };
}

export function confirmSheet(title, text, okLabel = 'Confirm', danger = true) {
  return new Promise((resolve) => {
    let ok = false;
    const s = sheet(`<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>
      <div class="row"><button class="btn grow" data-close>Cancel</button><button class="btn grow ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button></div>`,
    { onClose: () => resolve(ok) });
    s.el.querySelector('[data-ok]').onclick = () => { ok = true; s.close(); };
  });
}

export const EMOJIS = ['🙂', '😎', '🦊', '🐼', '🐯', '🐸', '🐙', '🦄', '🐻', '🐨', '🐵', '🦁', '🐶', '🐱', '🐰', '🐧',
  '🌻', '🌵', '🍀', '🔥', '⚡', '🌙', '⭐', '🌈', '🍕', '🍩', '🎸', '🎮', '🚀', '👑', '💎', '🧠'];
export const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#8e5ff5', '#d03a3a', '#1b1d22', '#00a3c4'];
export const TOPIC_ICONS = ['🏃', '🏋️', '🚴', '🏊', '🧘', '🗣️', '📚', '🔬', '🎓', '🎸', '🎨', '💻', '✅', '💧', '😴', '🥗', '🚭', '💰', '✍️', '⭐'];

export function emojiGrid(list, selected, name) {
  return `<div class="emoji-grid" data-pick="${name}">${list.map(e => `<button type="button" class="${e === selected ? 'on' : ''}" data-v="${e}">${e}</button>`).join('')}</div>`;
}
export function swatches(selected, name) {
  return `<div class="swatches" data-pick="${name}">${COLORS.map(c => `<button type="button" class="${c === selected ? 'on' : ''}" data-v="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>`;
}
// Wire up [data-pick] grids inside root; returns getter of current values.
export function bindPickers(root, initial = {}) {
  const vals = { ...initial };
  $$('[data-pick]', root).forEach(g => {
    g.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]'); if (!b) return;
      $$('button', g).forEach(x => x.classList.toggle('on', x === b));
      vals[g.dataset.pick] = b.dataset.v;
      g.dispatchEvent(new CustomEvent('pick', { detail: b.dataset.v, bubbles: true }));
    });
  });
  return vals;
}

export function ring(pct, color = 'var(--accent)', label) {
  const r = 31, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct || 0));
  return `<div class="ring"><svg viewBox="0 0 74 74" width="74" height="74">
    <circle cx="37" cy="37" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="8"/>
    <circle cx="37" cy="37" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c * p / 100} ${c}"/>
  </svg><b>${label ?? Math.round(p) + '%'}</b></div>`;
}

export function copyText(t) {
  navigator.clipboard?.writeText(t).then(() => toast('Copied'), () => toast('Copy failed', 'error'));
}
