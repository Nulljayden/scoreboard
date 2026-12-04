// App shell: state, routing, navigation, theme.
import { get } from './api.js';
import { esc, avatar, errToast } from './ui.js';

export const state = { me: null, connections: [], meta: null, scope: 'solo' };

const NAV = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'topics', label: 'Topics', icon: '🎯' },
  { id: 'log', label: 'Log', icon: '+', fab: true },
  { id: 'board', label: 'Board', icon: '🏆' },
  { id: 'stats', label: 'Stats', icon: '📊' },
];
const SIDE_EXTRA = [
  { id: 'search', label: 'Search & export', icon: '🔎' },
  { id: 'people', label: 'Connections', icon: '🤝' },
  { id: 'settings', label: 'Profile & settings', icon: '⚙️' },
];

const routes = {
  home: () => import('./views/home.js'),
  topics: () => import('./views/topics.js'),
  'new-topic': () => import('./views/topics.js').then(m => ({ render: m.renderNew })),
  topic: () => import('./views/topic.js'),
  board: () => import('./views/board.js'),
  stats: () => import('./views/stats.js'),
  search: () => import('./views/search.js'),
  people: () => import('./views/people.js'),
  settings: () => import('./views/settings.js'),
};

// ---------- helpers used by views
export const accepted = () => state.connections.filter(c => c.status === 'accepted');
export function scopeMembers(scope = state.scope) {
  const c = accepted().find(c => String(c.id) === String(scope));
  return c ? [state.me, c.partner] : [state.me];
}
// Series descriptors in a fixed order: me first (blue), partner (orange).
export function seriesUsers(users, memberIds) {
  const ids = [...memberIds].sort((a, b) => (a === state.me.id ? -1 : b === state.me.id ? 1 : 0));
  return ids.map((id, i) => ({ id, user: users[id], name: id === state.me.id ? 'You' : users[id]?.displayName, cls: i === 0 ? 'me' : 'them' }));
}
export function scopeLabel(scope = state.scope) {
  const c = accepted().find(c => String(c.id) === String(scope));
  return c ? (c.name || `You & ${c.partner.displayName}`) : 'Just me';
}
export function scopePicker(current = state.scope, { all = false } = {}) {
  const opts = [...(all ? [['all', 'Everyone']] : []), ...accepted().map(c => [String(c.id), c.name || `🤝 ${c.partner.displayName}`]), ['solo', 'Just me']];
  if (opts.length < 2) return '';
  return `<select class="scope-pick" style="width:auto;max-width:60vw;padding:7px 10px;font-size:14px">${opts.map(([v, l]) => `<option value="${v}" ${String(current) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}
export function bindScope(root, onChange) {
  root.querySelector('.scope-pick')?.addEventListener('change', (e) => {
    if (e.target.value !== 'all') setScope(e.target.value);
    onChange(e.target.value);
  });
}
export function setScope(scope) {
  state.scope = scope;
  localStorage.setItem('sb_scope', scope);
}

export function applyTheme(prefs = state.me?.prefs || {}) {
  const t = { theme: prefs.theme || 'auto', accent: prefs.accent || '#257de0' };
  localStorage.setItem('sb_theme', JSON.stringify(t));
  const dark = t.theme === 'dark' || (t.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.setProperty('--accent', t.accent);
  document.querySelector('meta[name=theme-color]').content = dark ? '#0f1114' : t.accent;
}

export async function refreshMe() {
  const d = await get('/me');
  state.me = d.user; state.connections = d.connections;
  const saved = localStorage.getItem('sb_scope');
  const valid = (s) => s === 'solo' || accepted().some(c => String(c.id) === s);
  state.scope = valid(saved) ? saved : (accepted()[0] ? String(accepted()[0].id) : 'solo');
  applyTheme();
  return d;
}

function renderNav(active) {
  const pending = state.connections.filter(c => c.incoming).length;
  const bn = document.getElementById('bottomnav');
  bn.classList.remove('hidden');
  bn.innerHTML = NAV.map(n => n.fab
    ? `<a href="#/log" class="fab" aria-label="Log progress"><span>+</span></a>`
    : `<a href="#/${n.id}" class="${active === n.id ? 'active' : ''}"><span class="ic">${n.icon}</span>${n.label}</a>`).join('');
  const sb = document.getElementById('sidebar');
  sb.innerHTML = `<div class="brand">🏆 Scoreboard</div>
    <a href="#/log" class="btn primary" style="justify-content:center;color:#fff;margin-bottom:10px">+ Log progress</a>
    ${NAV.filter(n => !n.fab).map(n => `<a href="#/${n.id}" class="${active === n.id ? 'active' : ''}"><span>${n.icon}</span>${n.label}</a>`).join('')}
    ${SIDE_EXTRA.map(n => `<a href="#/${n.id}" class="${active === n.id ? 'active' : ''}"><span>${n.icon}</span>${n.label}${n.id === 'people' && pending ? ` <span class="badge accent">${pending}</span>` : ''}</a>`).join('')}
    <div class="spacer"></div>
    <a href="#/settings" class="row">${avatar(state.me, 'sm')}<span class="grow">${esc(state.me.displayName)}<br><span class="tiny faint">@${esc(state.me.username)}</span></span></a>`;
}

// Header used by views: title + scope picker + avatar menu (mobile)
export function pageHead(title, extra = '') {
  const pending = state.connections.filter(c => c.incoming).length;
  return `<div class="page-head"><h1>${title}</h1>${extra}
    <a href="#/people" class="icon-btn mobile-only" aria-label="Connections" style="position:relative">🤝${pending ? '<span class="badge accent" style="position:absolute;top:-4px;right:-6px">' + pending + '</span>' : ''}</a>
    <a href="#/search" class="icon-btn mobile-only" aria-label="Search">🔎</a>
    <a href="#/settings" class="mobile-only" aria-label="Profile">${avatar(state.me)}</a></div>`;
}

let currentRoute = '';
export async function router() {
  const main = document.getElementById('main');
  const hash = location.hash.replace(/^#\/?/, '') || 'home';
  const [name, ...params] = hash.split('/');
  if (!state.me) {
    document.getElementById('bottomnav').classList.add('hidden');
    document.getElementById('sidebar').innerHTML = '';
    const m = await import('./views/auth.js');
    return m.render(main);
  }
  if (name === 'log') {
    // The log sheet opens over the previous page.
    const m = await import('./views/log.js');
    history.replaceState(null, '', '#/' + (currentRoute || 'home'));
    if (!currentRoute) await router();
    return m.openLog({ topicId: params[0] });
  }
  const loader = routes[name] || routes.home;
  currentRoute = hash;
  renderNav(name === 'topic' || name === 'new-topic' ? 'topics' : name);
  try {
    const m = await loader();
    main.innerHTML = '<div class="empty faint">Loading…</div>';
    await m.render(main, params);
  } catch (e) {
    if (e.status === 401) return;
    main.innerHTML = `<div class="empty"><div class="big">😵</div>${esc(e.message)}<br><br><a class="btn" href="#/home">Go home</a></div>`;
    if (e.status !== 404) errToast(e);
  }
  if (!location.hash.includes('/learn')) window.scrollTo(0, 0);
}
// Re-render the current page in place (after logging something, etc.)
export const reload = () => router();

window.addEventListener('hashchange', router);
window.addEventListener('sb:logout', () => { state.me = null; router(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());

(async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  try { state.meta = await get('/meta'); } catch (e) { errToast(e); }
  try { await refreshMe(); } catch { state.me = null; }
  router();
})();
