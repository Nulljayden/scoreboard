// Scoreboard server: JSON API + static PWA. Zero npm dependencies.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { q, tx } = require('./db');
const { TEMPLATES, cleanMetrics } = require('./templates');
const { topicStats, addDays, isDate, diffDays } = require('./stats');
const { checkAchievements, awardStage, award } = require('./achievements');
const L = require('./languages');
const W = require('./widget');

const PORT = Number(process.env.PORT || 47823);
const PUBLIC = path.join(__dirname, '..', 'public');
const GIPHY_KEY = process.env.GIPHY_API_KEY || '';
const ALLOW_SIGNUP = process.env.ALLOW_SIGNUP !== 'false';

// ---------------------------------------------------------------- helpers
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => { throw new HttpError(400, msg); };
const notFound = (msg = 'Not found') => { throw new HttpError(404, msg); };
const forbid = (msg = 'Not allowed') => { throw new HttpError(403, msg); };

function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(String(pin), salt, 32).toString('hex')}`;
}
function checkPin(pin, stored) {
  const [salt, hash] = stored.split(':');
  const h = crypto.scryptSync(String(pin), salt, 32);
  return crypto.timingSafeEqual(h, Buffer.from(hash, 'hex'));
}
const token = () => crypto.randomBytes(24).toString('base64url');
const serverToday = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in container TZ
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function publicUser(u) {
  return u && { id: u.id, username: u.username, displayName: u.display_name, avatar: u.avatar, color: u.color, bio: u.bio };
}

function parseTopic(t) {
  if (!t) return t;
  return { ...t, metrics: JSON.parse(t.metrics), settings: JSON.parse(t.settings || '{}') };
}
function topicOut(t) {
  const tpl = TEMPLATES[t.template] || {};
  return {
    id: t.id, connectionId: t.connection_id, ownerId: t.owner_id, name: t.name, template: t.template, icon: t.icon,
    metrics: t.metrics, settings: t.settings, archived: !!t.archived, createdAt: t.created_at,
    goal: t.goal_metric ? { metric: t.goal_metric, target: t.goal_target, mode: t.goal_mode } : null,
    startDate: t.start_date, deadline: t.deadline,
    activityTypes: tpl.activityTypes || null, roadmap: !!tpl.roadmap, steps: !!tpl.steps,
    members: topicMembers(t),
  };
}

function myConnections(userId, includePending = false) {
  return q.all(`SELECT * FROM connections WHERE (user_a = ? OR user_b = ?) ${includePending ? '' : "AND status = 'accepted'"} ORDER BY id`, userId, userId);
}
function connectionFor(user, id) {
  const c = q.get('SELECT * FROM connections WHERE id = ?', id);
  if (!c || (c.user_a !== user.id && c.user_b !== user.id)) notFound('Connection not found');
  return c;
}
function topicMembers(t) {
  if (!t.connection_id) return [t.owner_id];
  const c = q.get('SELECT user_a, user_b FROM connections WHERE id = ?', t.connection_id);
  return c ? [c.user_a, c.user_b] : [t.owner_id];
}
function getTopic(user, id) {
  const t = parseTopic(q.get('SELECT * FROM topics WHERE id = ?', id));
  if (!t) notFound('Topic not found');
  if (t.connection_id) {
    const c = q.get("SELECT * FROM connections WHERE id = ? AND status = 'accepted'", t.connection_id);
    if (!c || (c.user_a !== user.id && c.user_b !== user.id)) notFound('Topic not found');
  } else if (t.owner_id !== user.id) notFound('Topic not found');
  return t;
}
function accessibleTopics(user, scope) {
  // scope: undefined = everything I can see, 'solo' = personal only, number = that connection
  const conns = myConnections(user.id).map(c => c.id);
  let rows;
  if (scope === 'solo') rows = q.all('SELECT * FROM topics WHERE connection_id IS NULL AND owner_id = ? ORDER BY id', user.id);
  else if (scope) {
    if (!conns.includes(Number(scope))) notFound('Connection not found');
    rows = q.all('SELECT * FROM topics WHERE connection_id = ? ORDER BY id', Number(scope));
  } else {
    rows = q.all(`SELECT * FROM topics WHERE (connection_id IS NULL AND owner_id = ?) OR connection_id IN (${conns.map(() => '?').join(',') || 'NULL'}) ORDER BY id`, user.id, ...conns);
  }
  return rows.map(parseTopic);
}
function scopeMembers(user, scope) {
  if (!scope || scope === 'solo') return [user.id];
  const c = connectionFor(user, Number(scope));
  return [c.user_a, c.user_b];
}
const usersById = (ids) => {
  const out = {};
  for (const id of new Set(ids)) out[id] = publicUser(q.get('SELECT * FROM users WHERE id = ?', id));
  return out;
};

// ---------------------------------------------------------------- router
const routes = [];
const route = (method, pattern, handler, opts = {}) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler, auth: opts.auth !== false });
};

// ---------------------------------------------------------------- auth
const loginFails = new Map();

route('GET', '/api/meta', () => ({
  templates: TEMPLATES, languages: L.LANGUAGES.map(l => ({ code: l.code, name: l.name, flag: l.flag, sign: !!l.sign, ...L.planStatus(l.code) })),
  gifSearch: !!GIPHY_KEY, allowSignup: ALLOW_SIGNUP,
}), { auth: false });

route('POST', '/api/register', ({ body, res, req }) => {
  if (!ALLOW_SIGNUP) forbid('Sign-ups are disabled on this server');
  const username = str(body.username, 24).toLowerCase();
  if (!/^[a-z0-9_.-]{3,24}$/.test(username)) bad('Username: 3-24 letters, numbers, _ . -');
  const pin = String(body.pin || '');
  if (pin.length < 4 || pin.length > 64) bad('PIN / password must be at least 4 characters');
  if (q.get('SELECT 1 FROM users WHERE username = ?', username)) bad('That username is taken');
  const displayName = str(body.displayName, 40) || username;
  const color = COLOR_RE.test(body.color) ? body.color : '#257de0';
  const r = q.run('INSERT INTO users (username, display_name, pin_hash, avatar, color, ingest_token) VALUES (?, ?, ?, ?, ?, ?)',
    username, displayName, hashPin(pin), str(body.avatar, 16) || '🙂', color, token());
  startSession(res, req, Number(r.lastInsertRowid));
  return { ok: true };
}, { auth: false });

route('POST', '/api/login', ({ body, res, req }) => {
  const username = str(body.username, 24).toLowerCase();
  const f = loginFails.get(username);
  if (f && f.until > Date.now()) throw new HttpError(429, 'Too many attempts - try again in a few minutes');
  const u = q.get('SELECT * FROM users WHERE username = ?', username);
  if (!u || !checkPin(body.pin || '', u.pin_hash)) {
    const n = (f?.n || 0) + 1;
    loginFails.set(username, { n, until: n >= 5 ? Date.now() + 5 * 60000 : 0 });
    bad('Wrong username or PIN');
  }
  loginFails.delete(username);
  startSession(res, req, u.id);
  return { ok: true };
}, { auth: false });

function startSession(res, req, userId) {
  const t = token();
  q.run('INSERT INTO sessions (token, user_id) VALUES (?, ?)', t, userId);
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sb_session=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`);
}

route('POST', '/api/logout', ({ res, sessionToken }) => {
  q.run('DELETE FROM sessions WHERE token = ?', sessionToken);
  res.setHeader('Set-Cookie', 'sb_session=; Path=/; Max-Age=0');
  return { ok: true };
});

route('GET', '/api/me', ({ user }) => {
  const conns = myConnections(user.id, true);
  const ids = conns.flatMap(c => [c.user_a, c.user_b]);
  const users = usersById(ids);
  return {
    user: { ...publicUser(user), prefs: JSON.parse(user.prefs), ingestToken: user.ingest_token, widgetToken: ensureWidgetToken(user) },
    connections: conns.map(c => connOut(c, user, users)),
  };
});

function connOut(c, user, users) {
  const partnerId = c.user_a === user.id ? c.user_b : c.user_a;
  return {
    id: c.id, status: c.status, name: c.name, createdAt: c.created_at,
    incoming: c.status === 'pending' && c.requested_by !== user.id,
    partner: users[partnerId] || publicUser(q.get('SELECT * FROM users WHERE id = ?', partnerId)),
  };
}

route('PATCH', '/api/me', ({ user, body }) => {
  const u = { ...user };
  if (body.displayName !== undefined) u.display_name = str(body.displayName, 40) || user.username;
  if (body.avatar !== undefined) u.avatar = str(body.avatar, 16) || '🙂';
  if (body.color !== undefined && COLOR_RE.test(body.color)) u.color = body.color;
  if (body.bio !== undefined) u.bio = str(body.bio, 160);
  if (body.prefs !== undefined) {
    const merged = { ...JSON.parse(user.prefs), ...body.prefs };
    const s = JSON.stringify(merged);
    if (s.length > 20000) bad('Preferences too large');
    u.prefs = s;
  }
  if (body.newPin !== undefined) {
    if (!checkPin(body.currentPin || '', user.pin_hash)) bad('Current PIN is wrong');
    if (String(body.newPin).length < 4) bad('New PIN must be at least 4 characters');
    u.pin_hash = hashPin(body.newPin);
  }
  q.run('UPDATE users SET display_name=?, avatar=?, color=?, bio=?, prefs=?, pin_hash=? WHERE id=?',
    u.display_name, u.avatar, u.color, u.bio, u.prefs, u.pin_hash, user.id);
  return { ok: true };
});

function ensureWidgetToken(user) {
  if (user.widget_token) return user.widget_token;
  const t = token();
  q.run('UPDATE users SET widget_token = ? WHERE id = ?', t, user.id);
  return t;
}
route('POST', '/api/me/widget-token', ({ user }) => {
  const t = token();
  q.run('UPDATE users SET widget_token = ? WHERE id = ?', t, user.id);
  return { widgetToken: t };
});

route('POST', '/api/me/ingest-token', ({ user }) => {
  const t = token();
  q.run('UPDATE users SET ingest_token = ? WHERE id = ?', t, user.id);
  return { ingestToken: t };
});

// ---------------------------------------------------------------- connections
route('GET', '/api/users/search', ({ user, query }) => {
  const s = str(query.q, 40);
  if (s.length < 2) return { users: [] };
  const like = `%${s.replace(/[%_]/g, '')}%`;
  const rows = q.all('SELECT * FROM users WHERE id != ? AND (username LIKE ? OR display_name LIKE ?) ORDER BY username LIMIT 20', user.id, like, like);
  const conns = myConnections(user.id, true);
  return {
    users: rows.map(r => {
      const c = conns.find(c => c.user_a === r.id || c.user_b === r.id);
      return { ...publicUser(r), connection: c ? { id: c.id, status: c.status } : null };
    }),
  };
});

route('POST', '/api/connections', ({ user, body }) => {
  const other = q.get('SELECT * FROM users WHERE username = ?', str(body.username, 24).toLowerCase());
  if (!other || other.id === user.id) bad('User not found');
  const [a, b] = [Math.min(user.id, other.id), Math.max(user.id, other.id)];
  const existing = q.get('SELECT * FROM connections WHERE user_a = ? AND user_b = ?', a, b);
  if (existing) {
    // If they already asked me, sending a request back accepts it.
    if (existing.status === 'pending' && existing.requested_by !== user.id) {
      q.run("UPDATE connections SET status = 'accepted' WHERE id = ?", existing.id);
      return { id: existing.id, status: 'accepted' };
    }
    return { id: existing.id, status: existing.status };
  }
  const r = q.run('INSERT INTO connections (user_a, user_b, requested_by, name) VALUES (?, ?, ?, ?)', a, b, user.id, str(body.name, 40));
  return { id: Number(r.lastInsertRowid), status: 'pending' };
});

route('POST', '/api/connections/:id/accept', ({ user, params }) => {
  const c = connectionFor(user, params.id);
  if (c.requested_by === user.id) bad('Waiting for the other person to accept');
  q.run("UPDATE connections SET status = 'accepted' WHERE id = ?", c.id);
  return { ok: true };
});

route('PATCH', '/api/connections/:id', ({ user, params, body }) => {
  const c = connectionFor(user, params.id);
  q.run('UPDATE connections SET name = ? WHERE id = ?', str(body.name, 40), c.id);
  return { ok: true };
});

route('DELETE', '/api/connections/:id', ({ user, params }) => {
  const c = connectionFor(user, params.id);
  q.run('DELETE FROM connections WHERE id = ?', c.id);
  q.run('DELETE FROM achievements WHERE connection_id = ?', c.id);
  return { ok: true };
});

// ---------------------------------------------------------------- topics
route('GET', '/api/topics', ({ user, query }) => {
  const topics = accessibleTopics(user, query.connection || undefined).filter(t => query.archived ? true : !t.archived);
  return { topics: topics.map(topicOut) };
});

function readTopicBody(body, existing) {
  const out = {};
  if (body.name !== undefined || !existing) out.name = str(body.name, 60) || bad('Give the topic a name');
  if (body.icon !== undefined) out.icon = str(body.icon, 16) || '⭐';
  if (body.metrics !== undefined && (!existing || existing.template === 'custom')) {
    const m = cleanMetrics(body.metrics);
    if (!m.length) bad('Add at least one metric');
    out.metrics = m;
  }
  if (body.goal !== undefined) {
    const g = body.goal;
    if (g && g.metric && num(g.target) > 0) {
      out.goal_metric = str(g.metric, 24); out.goal_target = num(g.target);
      out.goal_mode = g.mode === 'together' ? 'together' : 'each';
    } else { out.goal_metric = null; out.goal_target = null; }
  }
  if (body.startDate !== undefined) out.start_date = isDate(body.startDate) ? body.startDate : null;
  if (body.deadline !== undefined) out.deadline = isDate(body.deadline) ? body.deadline : null;
  if (body.settings !== undefined) out.settings = { ...(existing?.settings || {}), ...body.settings };
  if (body.archived !== undefined) out.archived = body.archived ? 1 : 0;
  return out;
}

route('POST', '/api/topics', ({ user, body, today }) => {
  const tpl = TEMPLATES[body.template] || bad('Pick a template');
  let connectionId = null;
  if (body.connectionId) {
    const c = connectionFor(user, body.connectionId);
    if (c.status !== 'accepted') bad('Connection not accepted yet');
    connectionId = c.id;
  }
  const f = readTopicBody(body, null);
  const metrics = body.template === 'custom' ? f.metrics : tpl.metrics;
  if (!metrics?.length) bad('Add at least one metric');
  const settings = f.settings || {};
  if (tpl.roadmap) {
    if (!L.getLanguage(settings.language)) bad('Pick a language');
    settings.newPerDay = Math.min(100, Math.max(1, Number(settings.newPerDay) || 10));
  }
  if (f.goal_metric && !metrics.some(m => m.key === f.goal_metric)) bad('Goal metric not in this topic');
  const r = q.run(`INSERT INTO topics (connection_id, owner_id, name, template, icon, metrics, goal_metric, goal_target, goal_mode, start_date, deadline, settings)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  connectionId, user.id, f.name, body.template, f.icon || tpl.icon, JSON.stringify(metrics),
  f.goal_metric ?? null, f.goal_target ?? null, f.goal_mode || 'each', f.start_date || today, f.deadline || null, JSON.stringify(settings));
  return { topic: topicOut(getTopic(user, Number(r.lastInsertRowid))) };
});

route('GET', '/api/topics/:id', ({ user, params }) => ({ topic: topicOut(getTopic(user, params.id)) }));

route('PATCH', '/api/topics/:id', ({ user, params, body }) => {
  const t = getTopic(user, params.id);
  const f = readTopicBody(body, t);
  const merged = { ...t, ...f };
  if (merged.goal_metric && !(f.metrics || t.metrics).some(m => m.key === merged.goal_metric)) bad('Goal metric not in this topic');
  q.run(`UPDATE topics SET name=?, icon=?, metrics=?, goal_metric=?, goal_target=?, goal_mode=?, start_date=?, deadline=?, settings=?, archived=? WHERE id=?`,
    merged.name, merged.icon, JSON.stringify(f.metrics || t.metrics), merged.goal_metric, merged.goal_target, merged.goal_mode,
    merged.start_date, merged.deadline, JSON.stringify(merged.settings), merged.archived, t.id);
  return { topic: topicOut(getTopic(user, t.id)) };
});

route('DELETE', '/api/topics/:id', ({ user, params }) => {
  const t = getTopic(user, params.id);
  q.run('DELETE FROM topics WHERE id = ?', t.id);
  return { ok: true };
});

route('GET', '/api/topics/:id/stats', ({ user, params, query, today }) => {
  const t = getTopic(user, params.id);
  const days = Math.min(365, Math.max(7, Number(query.days) || 30));
  const members = topicMembers(t);
  return { stats: topicStats(t, members, today, days), users: usersById(members) };
});

// ---------------------------------------------------------------- entries
function entryOut(e) {
  return { id: e.id, topicId: e.topic_id, userId: e.user_id, date: e.date, metrics: JSON.parse(e.metrics), note: e.note, source: e.source, createdAt: e.created_at };
}
function readMetrics(t, m) {
  const out = {};
  for (const def of t.metrics) {
    const v = num(m?.[def.key]);
    if (v !== null && v !== 0) { if (v < 0 || v > 1e8) bad(`${def.label} looks wrong`); out[def.key] = v; }
  }
  return out;
}

route('GET', '/api/topics/:id/entries', ({ user, params, query }) => {
  const t = getTopic(user, params.id);
  const rows = q.all('SELECT * FROM entries WHERE topic_id = ? ORDER BY date DESC, id DESC LIMIT ? OFFSET ?',
    t.id, Math.min(200, Number(query.limit) || 50), Number(query.offset) || 0);
  return { entries: rows.map(entryOut) };
});

route('POST', '/api/topics/:id/entries', ({ user, params, body, today }) => {
  const t = getTopic(user, params.id);
  const date = isDate(body.date) ? body.date : today;
  if (date > addDays(today, 1)) bad('Date is in the future');
  const metrics = readMetrics(t, body.metrics);
  const note = str(body.note, 500);
  if (!Object.keys(metrics).length && !note) {
    if (t.template === 'habit') metrics.done = 1; else bad('Enter at least one value');
  }
  const r = q.run('INSERT INTO entries (topic_id, user_id, date, metrics, note, source) VALUES (?, ?, ?, ?, ?, ?)',
    t.id, user.id, date, JSON.stringify(metrics), note, 'manual');
  const achievements = checkAchievements(t, user.id, today);
  return { entry: entryOut(q.get('SELECT * FROM entries WHERE id = ?', r.lastInsertRowid)), newAchievements: achievementsByIds(achievements) };
});

function ownEntry(user, id) {
  const e = q.get('SELECT * FROM entries WHERE id = ?', id);
  if (!e) notFound();
  getTopic(user, e.topic_id);
  if (e.user_id !== user.id) forbid('You can only change your own entries');
  return e;
}
route('PATCH', '/api/entries/:id', ({ user, params, body, today }) => {
  const e = ownEntry(user, params.id);
  const t = getTopic(user, e.topic_id);
  const metrics = body.metrics ? readMetrics(t, body.metrics) : JSON.parse(e.metrics);
  const date = isDate(body.date) ? body.date : e.date;
  q.run('UPDATE entries SET date=?, metrics=?, note=? WHERE id=?', date, JSON.stringify(metrics), body.note !== undefined ? str(body.note, 500) : e.note, e.id);
  checkAchievements(t, user.id, today);
  return { entry: entryOut(q.get('SELECT * FROM entries WHERE id = ?', e.id)) };
});
route('DELETE', '/api/entries/:id', ({ user, params }) => {
  const e = ownEntry(user, params.id);
  q.run('DELETE FROM entries WHERE id = ?', e.id);
  return { ok: true };
});

// ---------------------------------------------------------------- search & export
function searchEntries(user, query) {
  const topics = accessibleTopics(user, query.connection || undefined);
  const byId = Object.fromEntries(topics.map(t => [t.id, t]));
  let ids = topics.map(t => t.id);
  if (query.topic) ids = ids.filter(id => id === Number(query.topic));
  if (query.template) ids = ids.filter(id => byId[id].template === query.template);
  if (!ids.length) return { rows: [], total: 0, byId };
  const where = [`e.topic_id IN (${ids.map(() => '?').join(',')})`];
  const p = [...ids];
  if (query.user) { where.push('e.user_id = ?'); p.push(Number(query.user)); }
  if (isDate(query.from)) { where.push('e.date >= ?'); p.push(query.from); }
  if (isDate(query.to)) { where.push('e.date <= ?'); p.push(query.to); }
  if (query.q) { where.push('(e.note LIKE ? OR t.name LIKE ?)'); p.push(`%${query.q}%`, `%${query.q}%`); }
  if (query.source) { where.push('e.source = ?'); p.push(query.source); }
  const sortCol = { date: 'e.date', topic: 't.name', user: 'e.user_id' }[query.sort] || 'e.date';
  const dir = query.dir === 'asc' ? 'ASC' : 'DESC';
  const base = `FROM entries e JOIN topics t ON t.id = e.topic_id WHERE ${where.join(' AND ')}`;
  const total = q.get(`SELECT COUNT(*) n ${base}`, ...p).n;
  const limit = Math.min(Number(query.limit) || 100, 5000);
  const rows = q.all(`SELECT e.* ${base} ORDER BY ${sortCol} ${dir}, e.id DESC LIMIT ? OFFSET ?`, ...p, limit, Number(query.offset) || 0);
  return { rows, total, byId };
}

route('GET', '/api/search', ({ user, query }) => {
  const { rows, total, byId } = searchEntries(user, query);
  const users = usersById(rows.map(r => r.user_id));
  return {
    total, users,
    entries: rows.map(r => ({ ...entryOut(r), topic: { id: r.topic_id, name: byId[r.topic_id].name, icon: byId[r.topic_id].icon, metrics: byId[r.topic_id].metrics } })),
  };
});

route('GET', '/api/export.csv', ({ user, query, res }) => {
  const { rows, byId } = searchEntries(user, { ...query, limit: 5000 });
  const users = usersById(rows.map(r => r.user_id));
  const keys = [...new Set(rows.flatMap(r => Object.keys(JSON.parse(r.metrics))))];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['date', 'user', 'topic', ...keys, 'note', 'source'].map(esc).join(',')];
  for (const r of rows) {
    const m = JSON.parse(r.metrics);
    lines.push([r.date, users[r.user_id]?.displayName, byId[r.topic_id].name, ...keys.map(k => m[k] ?? ''), r.note, r.source].map(esc).join(','));
  }
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="scoreboard-export.csv"' });
  res.end(lines.join('\n'));
  return undefined;
});

// ---------------------------------------------------------------- dashboard (home)
route('GET', '/api/dashboard', ({ user, query, today }) => {
  const { topics, ...d } = buildDashboard(user, query.connection || 'solo', today);
  return d;
});

function buildDashboard(user, scope, today, { withFeed = true } = {}) {
  const memberIds = scopeMembers(user, scope);
  const topics = accessibleTopics(user, scope).filter(t => !t.archived);
  const users = usersById(memberIds);
  const score = Object.fromEntries(memberIds.map(id => [id, { week: 0, allTime: 0 }]));
  const days = 14;
  const activity = Object.fromEntries(memberIds.map(id => [id, Array.from({ length: days }, (_, i) => ({ date: addDays(today, i - days + 1), minutes: 0, topics: 0 }))]));
  const scoreboard = [], goals = [], streaks = [], stepsToday = {};
  for (const t of topics) {
    const s = topicStats(t, memberIds, today, days);
    const primary = t.metrics[0];
    const lw = s.leaders[primary.key].week, la = s.leaders[primary.key].total;
    if (lw && lw !== 'tie') score[lw].week++;
    if (la && la !== 'tie') score[la].allTime++;
    scoreboard.push({
      topic: { id: t.id, name: t.name, icon: t.icon, template: t.template }, metric: primary,
      week: Object.fromEntries(s.perUser.map(u => [u.userId, u.week[primary.key]])),
      total: Object.fromEntries(s.perUser.map(u => [u.userId, u.totals[primary.key]])),
      leaderWeek: lw, leaderTotal: la,
    });
    streaks.push({ topic: { id: t.id, name: t.name, icon: t.icon }, perUser: Object.fromEntries(s.perUser.map(u => [u.userId, { current: u.streak, longest: u.longestStreak, today: u.loggedToday }])) });
    if (s.goal) goals.push({ topic: { id: t.id, name: t.name, icon: t.icon }, unit: t.metrics.find(m => m.key === s.goal.metric)?.unit, ...s.goal });
    for (const u of s.perUser) {
      u.series.forEach((d, i) => {
        if (d.minutes) activity[u.userId][i].minutes += d.minutes;
        if (t.metrics.some(m => d[m.key])) activity[u.userId][i].topics++;
      });
      if (t.metrics.some(m => m.key === 'steps')) stepsToday[u.userId] = (stepsToday[u.userId] || 0) + (u.today.steps || 0);
    }
  }
  return {
    scope, users, memberIds, score, scoreboard, streaks, goals, activity, stepsToday, today,
    achievements: withFeed ? feedItems(user, scope, { limit: 6 }) : [],
    topicsCount: topics.length, topics,
  };
}

// ---------------------------------------------------------------- achievements board
function achievementsByIds(ids) {
  if (!ids.length) return [];
  return q.all(`SELECT * FROM achievements WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids)
    .map(a => ({ id: a.id, icon: a.icon, title: a.title, description: a.description }));
}

function feedItems(user, scope, { limit = 30, before = null } = {}) {
  const conns = myConnections(user.id).map(c => c.id);
  let where, p;
  if (scope && scope !== 'solo' && scope !== 'all') {
    if (!conns.includes(Number(scope))) notFound();
    where = 'a.connection_id = ?'; p = [Number(scope)];
  } else if (scope === 'solo') {
    where = 'a.connection_id IS NULL AND a.user_id = ?'; p = [user.id];
  } else {
    where = `(a.connection_id IN (${conns.map(() => '?').join(',') || 'NULL'}) OR (a.connection_id IS NULL AND a.user_id = ?))`;
    p = [...conns, user.id];
  }
  if (before) { where += ' AND a.id < ?'; p.push(Number(before)); }
  const rows = q.all(`SELECT a.*, t.name topic_name, t.icon topic_icon FROM achievements a LEFT JOIN topics t ON t.id = a.topic_id
    WHERE ${where} ORDER BY a.id DESC LIMIT ?`, ...p, limit);
  const users = usersById([...rows.map(r => r.user_id)]);
  return rows.map(a => {
    const reactions = q.all('SELECT emoji, user_id FROM reactions WHERE achievement_id = ?', a.id);
    const grouped = {};
    for (const r of reactions) (grouped[r.emoji] ||= []).push(r.user_id);
    const comments = q.all('SELECT * FROM comments WHERE achievement_id = ? ORDER BY id', a.id);
    const cu = usersById(comments.map(c => c.user_id));
    return {
      id: a.id, icon: a.icon, title: a.title, description: a.description, createdAt: a.created_at, key: a.key,
      user: users[a.user_id], topic: a.topic_id ? { id: a.topic_id, name: a.topic_name, icon: a.topic_icon } : null,
      reactions: Object.entries(grouped).map(([emoji, ids]) => ({ emoji, count: ids.length, mine: ids.includes(user.id) })),
      comments: comments.map(c => ({ id: c.id, body: c.body, gifUrl: c.gif_url, createdAt: c.created_at, user: cu[c.user_id], mine: c.user_id === user.id })),
    };
  });
}

function getAchievement(user, id) {
  const a = q.get('SELECT * FROM achievements WHERE id = ?', id);
  if (!a) notFound();
  if (a.connection_id) connectionFor(user, a.connection_id);
  else if (a.user_id !== user.id) notFound();
  return a;
}

route('GET', '/api/feed', ({ user, query }) => ({ items: feedItems(user, query.connection || 'all', { limit: 30, before: query.before }) }));

route('POST', '/api/feed', ({ user, body }) => {
  // A manual "brag" post, e.g. "Ran my first 5k!"
  const title = str(body.title, 80) || bad('Write something to share');
  let connId = null;
  if (body.connectionId) connId = connectionFor(user, body.connectionId).id;
  const r = q.run('INSERT INTO achievements (connection_id, user_id, topic_id, key, icon, title, description) VALUES (?, ?, NULL, ?, ?, ?, ?)',
    connId, user.id, 'post-' + token(), str(body.icon, 16) || '📣', title, str(body.description, 300));
  return { id: Number(r.lastInsertRowid) };
});

route('POST', '/api/achievements/:id/react', ({ user, params, body }) => {
  const a = getAchievement(user, params.id);
  const emoji = str(body.emoji, 16) || bad('Pick an emoji');
  const exists = q.get('SELECT 1 FROM reactions WHERE achievement_id = ? AND user_id = ? AND emoji = ?', a.id, user.id, emoji);
  if (exists) q.run('DELETE FROM reactions WHERE achievement_id = ? AND user_id = ? AND emoji = ?', a.id, user.id, emoji);
  else q.run('INSERT INTO reactions (achievement_id, user_id, emoji) VALUES (?, ?, ?)', a.id, user.id, emoji);
  return { ok: true };
});

route('POST', '/api/achievements/:id/comments', ({ user, params, body }) => {
  const a = getAchievement(user, params.id);
  const text = str(body.body, 500);
  let gif = str(body.gifUrl, 500) || null;
  if (gif && !/^https:\/\/[^\s"'<>]+$/i.test(gif)) bad('GIF link must be an https:// URL');
  if (!text && !gif) bad('Write a comment or pick a GIF');
  q.run('INSERT INTO comments (achievement_id, user_id, body, gif_url) VALUES (?, ?, ?, ?)', a.id, user.id, text, gif);
  return { ok: true };
});

route('DELETE', '/api/comments/:id', ({ user, params }) => {
  const c = q.get('SELECT * FROM comments WHERE id = ?', params.id);
  if (!c || c.user_id !== user.id) notFound();
  q.run('DELETE FROM comments WHERE id = ?', c.id);
  return { ok: true };
});

route('DELETE', '/api/achievements/:id', ({ user, params }) => {
  const a = getAchievement(user, params.id);
  if (a.user_id !== user.id) forbid();
  q.run('DELETE FROM achievements WHERE id = ?', a.id);
  return { ok: true };
});

route('GET', '/api/gifs', async ({ query }) => {
  if (!GIPHY_KEY) return { gifs: [], disabled: true };
  const s = str(query.q, 50);
  const url = s
    ? `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_KEY}&q=${encodeURIComponent(s)}&limit=18&rating=pg-13`
    : `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_KEY}&limit=18&rating=pg-13`;
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new HttpError(502, 'GIF search unavailable');
  const j = await r.json();
  return { gifs: j.data.map(g => ({ id: g.id, preview: g.images.fixed_width_small?.url || g.images.fixed_width.url, url: g.images.fixed_width.url })) };
});

// ---------------------------------------------------------------- language learning
function langTopic(user, id) {
  const t = getTopic(user, id);
  if (t.template !== 'language') bad('Not a language topic');
  const lang = L.getLanguage(t.settings.language) || bad('Language not set');
  return { t, lang };
}
function learnedSet(userId, topicId) {
  return new Set(q.all('SELECT word FROM cards WHERE user_id = ? AND topic_id = ? AND learned_at IS NOT NULL', userId, topicId).map(r => r.word));
}
function newPerDay(t, userId, today, planSize) {
  let n = Number(t.settings.newPerDay) || 10;
  // If a deadline + words goal exist, raise the daily pace enough to make it.
  if (t.deadline && t.goal_metric === 'words' && t.goal_target) {
    const learned = q.get('SELECT COUNT(*) n FROM cards WHERE user_id = ? AND topic_id = ? AND learned_at IS NOT NULL', userId, t.id).n;
    const left = Math.max(1, diffDays(t.deadline, today));
    n = Math.max(n, Math.ceil(Math.max(0, Math.min(planSize, t.goal_target) - learned) / left));
  }
  return Math.min(100, n);
}
function roadmapFor(t, lang, plan, userIds) {
  const stages = L.buildRoadmap(lang);
  const per = {};
  for (const uid of userIds) {
    const done = new Set(q.all('SELECT item_key FROM roadmap_progress WHERE user_id = ? AND topic_id = ?', uid, t.id).map(r => r.item_key));
    const learned = learnedSet(uid, t.id);
    let current = null;
    per[uid] = stages.map(s => {
      const range = plan ? plan.words.slice(s.words[0] - 1, s.words[1]) : [];
      const wordsLearned = range.filter(w => learned.has(w)).length;
      const tasksDone = s.tasks.filter(x => done.has(x.key)).length;
      const complete = range.length > 0 && tasksDone === s.tasks.length && wordsLearned >= Math.ceil(range.length * 0.8);
      if (!complete && !current) current = s.key;
      return { key: s.key, tasksDone: [...s.tasks.filter(x => done.has(x.key)).map(x => x.key)], wordsLearned, wordsTotal: range.length, complete };
    });
    per[uid].current = current;
  }
  return { stages, progress: Object.fromEntries(Object.entries(per).map(([k, v]) => [k, { stages: v, current: v.current }])) };
}
function checkStages(t, lang, userId) {
  const plan = L.loadPlan(lang.code);
  const { stages, progress } = roadmapFor(t, lang, plan, [userId]);
  progress[userId].stages.forEach((p, i) => { if (p.complete) awardStage(t, userId, stages[i]); });
}

route('POST', '/api/languages/:code/download', async ({ params }) => {
  const plan = await L.downloadPlan(params.code);
  return { ok: true, words: plan.words.length };
});

route('GET', '/api/topics/:id/language', ({ user, params, today }) => {
  const { t, lang } = langTopic(user, params.id);
  const plan = L.loadPlan(lang.code);
  const members = topicMembers(t);
  const counts = {};
  for (const uid of members) {
    const c = q.get(`SELECT SUM(learned_at IS NOT NULL) learned, SUM(learned_at IS NULL) learning, SUM(due <= ?) due,
      SUM(interval >= 21) mastered, SUM(introduced_on = ?) newToday FROM cards WHERE user_id = ? AND topic_id = ?`, today, today, uid, t.id);
    counts[uid] = { learned: c.learned || 0, learning: c.learning || 0, due: c.due || 0, mastered: c.mastered || 0, newToday: c.newToday || 0 };
  }
  return {
    language: { ...lang, ...L.planStatus(lang.code), source: plan?.source },
    planSize: plan?.words.length || 0,
    newPerDay: plan ? newPerDay(t, user.id, today, plan.words.length) : 0,
    counts, users: usersById(members),
    roadmap: roadmapFor(t, lang, plan, members),
  };
});

route('POST', '/api/topics/:id/roadmap/:item', ({ user, params, body, today }) => {
  const { t, lang } = langTopic(user, params.id);
  const valid = L.buildRoadmap(lang).some(s => s.tasks.some(x => x.key === params.item));
  if (!valid) notFound();
  if (body.done) q.run('INSERT OR IGNORE INTO roadmap_progress (user_id, topic_id, item_key) VALUES (?, ?, ?)', user.id, t.id, params.item);
  else q.run('DELETE FROM roadmap_progress WHERE user_id = ? AND topic_id = ? AND item_key = ?', user.id, t.id, params.item);
  checkStages(t, lang, user.id);
  return { ok: true };
});

route('GET', '/api/topics/:id/study', ({ user, params, today }) => {
  const { t, lang } = langTopic(user, params.id);
  const plan = L.loadPlan(lang.code);
  if (!plan) bad('Download the learning plan first');
  const due = q.all('SELECT word, rank, meaning, reps, interval FROM cards WHERE user_id = ? AND topic_id = ? AND due <= ? ORDER BY due, rank LIMIT 150', user.id, t.id, today);
  const introducedToday = q.get('SELECT COUNT(*) n FROM cards WHERE user_id = ? AND topic_id = ? AND introduced_on = ?', user.id, t.id, today).n;
  const want = Math.max(0, newPerDay(t, user.id, today, plan.words.length) - introducedToday);
  const known = new Set(q.all('SELECT word FROM cards WHERE user_id = ? AND topic_id = ?', user.id, t.id).map(r => r.word));
  const fresh = [];
  for (let i = 0; i < plan.words.length && fresh.length < want; i++) {
    if (!known.has(plan.words[i])) fresh.push({ word: plan.words[i], rank: i + 1, meaning: '', reps: 0, isNew: true });
  }
  const withLinks = (c) => ({ ...c, links: L.lookupLinks(lang, c.word) });
  return { due: due.map(withLinks), fresh: fresh.map(withLinks), introducedToday };
});

route('POST', '/api/topics/:id/study/grade', ({ user, params, body, today }) => {
  const { t, lang } = langTopic(user, params.id);
  const plan = L.loadPlan(lang.code) || bad('No plan');
  const word = str(body.word, 80);
  const rank = plan.words.indexOf(word) + 1;
  if (!rank) bad('Word not in plan');
  const grade = body.grade;
  if (!['again', 'hard', 'good', 'easy'].includes(grade)) bad('Bad grade');
  let c = q.get('SELECT * FROM cards WHERE user_id = ? AND topic_id = ? AND word = ?', user.id, t.id, word);
  if (!c) {
    q.run('INSERT INTO cards (user_id, topic_id, word, rank, due, introduced_on) VALUES (?, ?, ?, ?, ?, ?)', user.id, t.id, word, rank, today, today);
    c = q.get('SELECT * FROM cards WHERE user_id = ? AND topic_id = ? AND word = ?', user.id, t.id, word);
  }
  // Simplified SM-2 spaced repetition
  let { reps, interval, ease } = c;
  if (grade === 'again') { reps = 0; interval = 0; ease = Math.max(1.3, ease - 0.2); }
  else {
    if (grade === 'hard') { interval = Math.max(1, interval * 1.2); ease = Math.max(1.3, ease - 0.15); }
    else if (grade === 'good') interval = reps === 0 ? 1 : reps === 1 ? 3 : interval * ease;
    else { interval = reps === 0 ? 4 : Math.max(4, interval * ease * 1.3); ease += 0.15; }
    reps++;
  }
  const learnedNow = !c.learned_at && interval >= 3;
  q.run(`UPDATE cards SET reps=?, interval=?, ease=?, due=?, learned_at=COALESCE(learned_at, ?), updated_at=datetime('now')
    WHERE user_id=? AND topic_id=? AND word=?`, reps, interval, ease, addDays(today, Math.round(interval)), learnedNow ? today : null, user.id, t.id, word);
  return { learnedNow, interval: Math.round(interval), again: grade === 'again' };
});

route('POST', '/api/topics/:id/study/finish', ({ user, params, body, today }) => {
  const { t, lang } = langTopic(user, params.id);
  const minutes = Math.min(600, Math.max(0, Math.round(num(body.minutes) || 0)));
  const words = Math.max(0, Math.round(num(body.learned) || 0));
  const reviewed = Math.max(0, Math.round(num(body.reviewed) || 0));
  if (!minutes && !words) return { ok: true, newAchievements: [] };
  q.run('INSERT INTO entries (topic_id, user_id, date, metrics, note, source) VALUES (?, ?, ?, ?, ?, ?)', t.id, user.id, today,
    JSON.stringify({ ...(minutes ? { minutes } : {}), ...(words ? { words } : {}) }), `Flashcards: ${reviewed} reviewed`, 'study');
  checkStages(t, lang, user.id);
  return { ok: true, newAchievements: achievementsByIds(checkAchievements(t, user.id, today)) };
});

route('GET', '/api/topics/:id/words', ({ user, params, query }) => {
  const { t, lang } = langTopic(user, params.id);
  const plan = L.loadPlan(lang.code);
  if (!plan) return { words: [], total: 0 };
  const cards = new Map(q.all('SELECT * FROM cards WHERE user_id = ? AND topic_id = ?', user.id, t.id).map(c => [c.word, c]));
  const filter = query.filter || 'all';
  const s = str(query.q, 40).toLowerCase();
  let list = plan.words.map((w, i) => {
    const c = cards.get(w);
    return { word: w, rank: i + 1, status: !c ? 'new' : c.learned_at ? (c.interval >= 21 ? 'mastered' : 'learned') : 'learning', meaning: c?.meaning || '', due: c?.due || null };
  });
  if (filter !== 'all') list = list.filter(x => filter === 'learned' ? (x.status === 'learned' || x.status === 'mastered') : x.status === filter);
  if (s) list = list.filter(x => x.word.includes(s) || x.meaning.toLowerCase().includes(s));
  const offset = Number(query.offset) || 0;
  return { total: list.length, words: list.slice(offset, offset + 200).map(x => ({ ...x, links: L.lookupLinks(lang, x.word) })) };
});

route('PATCH', '/api/topics/:id/words', ({ user, params, body, today }) => {
  const { t, lang } = langTopic(user, params.id);
  const plan = L.loadPlan(lang.code) || bad('No plan');
  const word = str(body.word, 80);
  const rank = plan.words.indexOf(word) + 1;
  if (!rank) bad('Word not in plan');
  q.run('INSERT OR IGNORE INTO cards (user_id, topic_id, word, rank, due, introduced_on) VALUES (?, ?, ?, ?, ?, ?)', user.id, t.id, word, rank, today, today);
  if (body.meaning !== undefined) q.run('UPDATE cards SET meaning = ? WHERE user_id = ? AND topic_id = ? AND word = ?', str(body.meaning, 200), user.id, t.id, word);
  if (body.known) { // "I already know this" - mark learned with a long interval
    q.run(`UPDATE cards SET reps = MAX(reps, 3), interval = MAX(interval, 21), due = ?, learned_at = COALESCE(learned_at, ?) WHERE user_id = ? AND topic_id = ? AND word = ?`,
      addDays(today, 21), today, user.id, t.id, word);
  }
  return { ok: true };
});

// ---------------------------------------------------------------- health / step ingest
// Called by an iOS Shortcut / Android automation app with the user's personal token.
route('POST', '/api/ingest/health', ({ req, body, query, today }) => {
  const auth = req.headers.authorization || '';
  const tok = auth.startsWith('Bearer ') ? auth.slice(7) : (query.token || body.token);
  const user = tok && q.get('SELECT * FROM users WHERE ingest_token = ?', String(tok));
  if (!user) throw new HttpError(401, 'Invalid token');
  const prefs = JSON.parse(user.prefs);
  const topics = accessibleTopics(user).filter(t => t.template === 'exercise' && !t.archived);
  const target = topics.find(t => t.id === Number(body.topicId || query.topicId || prefs.healthTopicId)) || topics[0];
  if (!target) bad('Create an Exercise topic first');
  const date = isDate(body.date) ? body.date : today;
  const metrics = {};
  for (const k of ['steps', 'calories', 'minutes', 'distance']) {
    const v = num(String(body[k] ?? query[k] ?? '').replace(/,/g, ''));
    if (v !== null && v > 0) metrics[k] = Math.round(v * 100) / 100;
  }
  if (!Object.keys(metrics).length) bad('Send at least one of: steps, calories, minutes, distance');
  // Health apps send running daily totals, so replace that day's synced row instead of adding.
  const existing = q.get("SELECT * FROM entries WHERE topic_id = ? AND user_id = ? AND date = ? AND source = 'health'", target.id, user.id, date);
  if (existing) q.run('UPDATE entries SET metrics = ? WHERE id = ?', JSON.stringify({ ...JSON.parse(existing.metrics), ...metrics }), existing.id);
  else q.run("INSERT INTO entries (topic_id, user_id, date, metrics, note, source) VALUES (?, ?, ?, ?, 'Synced from phone/watch', 'health')", target.id, user.id, date, JSON.stringify(metrics));
  checkAchievements(target, user.id, today);
  return { ok: true, topic: target.name, date, metrics };
}, { auth: false });

// ---------------------------------------------------------------- phone home-screen widgets
// Read-only, token-authenticated so widgets (Scriptable on iOS, KWGT / web widgets on Android)
// can fetch stats without a login cookie. Uses its own token, separate from the step-sync one.
function widgetUser(query) {
  const tok = String(query.token || '');
  const user = tok && q.get('SELECT * FROM users WHERE widget_token = ?', tok);
  if (!user) throw new HttpError(401, 'Invalid widget token');
  return user;
}
function widgetScope(user, query) {
  if (query.connection) return query.connection;
  const prefs = JSON.parse(user.prefs);
  const accepted = myConnections(user.id);
  if (prefs.widgetConnection && (prefs.widgetConnection === 'solo' || accepted.some(c => String(c.id) === String(prefs.widgetConnection)))) return String(prefs.widgetConnection);
  return accepted[0] ? String(accepted[0].id) : 'solo';
}
route('GET', '/api/widget/data', ({ query, today }) => {
  const user = widgetUser(query);
  const day = isDate(query.today) ? query.today : today;
  const scope = widgetScope(user, query);
  return W.widgetData(user, scope, day, buildDashboard(user, scope, day, { withFeed: false }), feedItems(user, scope, { limit: 3 }));
}, { auth: false });

route('GET', '/api/widget/scriptable.js', ({ req, query, res }) => {
  const user = widgetUser(query);
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const base = `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
  res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(W.scriptableScript(base, user.widget_token));
  return undefined;
}, { auth: false });

// ---------------------------------------------------------------- HTTP plumbing
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

function parseCookies(h = '') {
  return Object.fromEntries(h.split(';').map(s => s.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}

async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 1e6) throw new HttpError(413, 'Too large'); chunks.push(c); }
  if (!size) return {};
  const raw = Buffer.concat(chunks).toString('utf8');
  if ((req.headers['content-type'] || '').includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
  try { return JSON.parse(raw); } catch { throw new HttpError(400, 'Invalid JSON'); }
}

function serveStatic(req, res, pathname) {
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(pathname)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html'); // SPA fallback
  const ext = path.extname(file);
  const noCache = ext === '.html' || file.endsWith('sw.js');
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': noCache ? 'no-cache' : 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname);
  try {
    const r = routes.find(r => r.method === req.method && r.re.test(url.pathname));
    if (!r) notFound();
    const m = url.pathname.match(r.re);
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const sessionToken = parseCookies(req.headers.cookie).sb_session;
    let user = null;
    if (sessionToken) user = q.get('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?', sessionToken);
    if (r.auth && !user) throw new HttpError(401, 'Please log in');
    const today = isDate(req.headers['x-today']) ? req.headers['x-today'] : serverToday();
    const body = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) ? await readBody(req) : {};
    const out = await r.handler({ req, res, params, query: Object.fromEntries(url.searchParams), body, user, sessionToken, today });
    if (out === undefined) return;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(out));
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: status === 500 ? 'Server error' : e.message }));
  }
});

// Housekeeping: drop sessions older than a year.
setInterval(() => q.run("DELETE FROM sessions WHERE created_at < datetime('now', '-366 days')"), 6 * 3600 * 1000).unref();

server.listen(PORT, () => console.log(`Scoreboard listening on :${PORT}`));
module.exports = { server, tx, award };
