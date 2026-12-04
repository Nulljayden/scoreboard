// Data + scripts for phone home-screen widgets.
const { q } = require('./db');
const { streaks, diffDays } = require('./stats');

// Fun distance comparisons (km).
const PLACES = [
  [5, 'a 5k run'], [21.1, 'a half marathon'], [42.2, 'a marathon'], [100, 'an ultramarathon'],
  [344, 'London → Paris'], [615, 'Los Angeles → San Francisco'], [1145, 'New York → Chicago'],
  [2170, 'the whole Appalachian Trail'], [4500, 'coast to coast across the USA'], [6650, 'the length of the Nile'],
  [21196, 'the Great Wall of China'], [40075, 'around the Earth'], [384400, 'to the Moon'],
];
const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 10000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.round(n * 10) / 10);
const hrs = (min) => min >= 60 ? `${Math.floor(min / 60)}h ${Math.round(min % 60)}m` : `${Math.round(min)}m`;

function totalsFor(topicIds, userIds) {
  const out = Object.fromEntries(userIds.map(id => [id, { minutes: 0, steps: 0, calories: 0, words: 0, distance: 0, pages: 0, dates: new Set(), bestDayMinutes: 0, bestDayDate: null }]));
  if (!topicIds.length) return out;
  const rows = q.all(`SELECT user_id, date, metrics FROM entries WHERE topic_id IN (${topicIds.map(() => '?').join(',')}) AND user_id IN (${userIds.map(() => '?').join(',')})`, ...topicIds, ...userIds);
  const perDay = {};
  for (const r of rows) {
    const m = JSON.parse(r.metrics), o = out[r.user_id];
    for (const k of ['minutes', 'steps', 'calories', 'words', 'distance', 'pages']) o[k] += Number(m[k]) || 0;
    o.dates.add(r.date);
    const key = r.user_id + '|' + r.date;
    perDay[key] = (perDay[key] || 0) + (Number(m.minutes) || 0);
    if (perDay[key] > o.bestDayMinutes) { o.bestDayMinutes = perDay[key]; o.bestDayDate = r.date; }
  }
  return out;
}

function widgetData(user, scope, today, dash, feed) {
  const ids = [user.id, ...dash.memberIds.filter(id => id !== user.id)];
  const [meId, themId] = ids;
  const U = dash.users;
  const topicIds = dash.topics.map(t => t.id);
  const T = totalsFor(topicIds, ids);
  const lead = (l) => l === meId ? 'me' : l === themId ? 'them' : l === 'tie' ? 'tie' : null;
  const achCount = (id) => q.get(`SELECT COUNT(*) n FROM achievements WHERE user_id = ? AND ${scope === 'solo' ? 'connection_id IS NULL' : 'connection_id = ?'}`, ...(scope === 'solo' ? [id] : [id, Number(scope)])).n;

  const person = (id) => {
    if (!id) return null;
    const st = dash.streaks.map(s => s.perUser[id]);
    return {
      name: id === user.id ? (U[id].displayName) : U[id].displayName, avatar: U[id].avatar, color: U[id].color,
      scoreWeek: dash.score[id].week, scoreAll: dash.score[id].allTime,
      stepsToday: dash.stepsToday[id] || 0,
      loggedToday: st.filter(s => s.today).length, topicsCount: st.length,
      bestStreak: Math.max(0, ...st.map(s => s.current)), longestStreak: Math.max(0, ...st.map(s => s.longest)),
      achievements: achCount(id),
      minutesWeek: dash.activity[id].slice(-7).reduce((a, d) => a + d.minutes, 0),
      totals: { minutes: T[id].minutes, steps: T[id].steps, calories: T[id].calories, words: T[id].words, activeDays: T[id].dates.size },
    };
  };
  const me = person(meId), them = person(themId);

  // Couple streak: consecutive days where BOTH of you logged something.
  let couple = null;
  if (themId) {
    const both = [...T[meId].dates].filter(d => T[themId].dates.has(d));
    const s = streaks(both, today);
    const conn = q.get('SELECT created_at FROM connections WHERE id = ?', Number(scope));
    couple = { streak: s.current, longest: s.longest, bothToday: s.loggedToday, daysTogether: conn ? Math.max(0, diffDays(today, conn.created_at.slice(0, 10))) + 1 : null, daysBothActive: both.length };
  }

  const sum = (k) => ids.reduce((a, id) => a + T[id][k], 0);
  const km = sum('steps') * 0.00075 + sum('distance');
  const totals = { minutes: sum('minutes'), steps: sum('steps'), calories: sum('calories'), words: sum('words'), pages: sum('pages'), km: Math.round(km * 10) / 10 };

  // Fun facts (the widget rotates through these)
  const facts = [];
  const who = themId ? 'Together you' : 'You';
  if (km >= 1) {
    const passed = [...PLACES].reverse().find(([d]) => km >= d);
    const next = PLACES.find(([d]) => km < d);
    if (passed) facts.push({ icon: '🗺️', text: `${who}'ve covered ${fmt(km)} km — farther than ${passed[1]}${passed[0] >= 42.2 ? ` (${fmt(km / passed[0])}×)` : ''}` });
    if (next) facts.push({ icon: '📍', text: `${Math.round(km / next[0] * 100)}% of the way to ${next[1]} (${fmt(next[0] - km)} km to go)` });
    if (totals.steps >= 10000) facts.push({ icon: '🏃', text: `${who}'ve walked ${fmt(km / 42.195)} marathons in steps (${fmt(totals.steps)} steps)` });
  }
  if (totals.minutes >= 60) {
    facts.push({ icon: '⏱️', text: `${who}'ve put in ${hrs(totals.minutes)} — that's ${fmt(totals.minutes / 120)} movies' worth` });
    if (totals.minutes >= 1440) facts.push({ icon: '📆', text: `${fmt(totals.minutes / 1440)} full days of effort, all logged` });
  }
  if (totals.calories >= 300) facts.push({ icon: '🍕', text: `${fmt(totals.calories)} kcal burned ≈ ${fmt(totals.calories / 285)} slices of pizza` });
  if (totals.words >= 1) facts.push({ icon: '🗣️', text: `${fmt(totals.words)} words learned — ${Math.min(100, Math.round(totals.words / (themId ? 2 : 1) / 10))}% of the 1,000 that cover ~80% of daily speech` });
  if (totals.pages >= 50) facts.push({ icon: '📚', text: `${fmt(totals.pages)} pages read ≈ ${fmt(totals.pages / 300)} books` });
  if (couple) {
    if (couple.streak >= 2) facts.push({ icon: '💞', text: `Couple streak: ${couple.streak} days in a row you've BOTH shown up` });
    if (couple.daysTogether) facts.push({ icon: '🤝', text: `Day ${couple.daysTogether} of your Scoreboard rivalry · ${couple.daysBothActive} days both active` });
  }
  if (themId) {
    const best = T[meId].bestDayMinutes >= T[themId].bestDayMinutes ? [me, T[meId]] : [them, T[themId]];
    if (best[1].bestDayMinutes > 0) facts.push({ icon: '🚀', text: `Biggest day ever: ${best[0].name} with ${hrs(best[1].bestDayMinutes)}` });
    const fire = me.bestStreak >= them.bestStreak ? me : them;
    if (fire.bestStreak >= 2) facts.push({ icon: '🔥', text: `${fire.name} is on fire: ${fire.bestStreak}-day streak` });
    const diff = me.scoreWeek - them.scoreWeek;
    facts.push({ icon: diff ? '👑' : '⚖️', text: diff ? `${diff > 0 ? me.name : them.name} leads this week by ${Math.abs(diff)} topic${Math.abs(diff) > 1 ? 's' : ''}` : 'Dead even this week — anyone\'s game!' });
    if (me.achievements + them.achievements) facts.push({ icon: '🏆', text: `Badges: ${me.name} ${me.achievements} · ${them.name} ${them.achievements}` });
  } else if (me.bestStreak >= 2) facts.push({ icon: '🔥', text: `You're on a ${me.bestStreak}-day streak` });
  if (!facts.length) facts.push({ icon: '✨', text: 'Log something today to start unlocking fun stats!' });

  const topics = dash.scoreboard.map((r, i) => {
    const st = dash.streaks[i];
    return {
      id: r.topic.id, icon: r.topic.icon, name: r.topic.name, metric: r.metric.label, unit: r.metric.unit,
      me: { week: r.week[meId] || 0, streak: st.perUser[meId].current, today: st.perUser[meId].today },
      them: themId ? { week: r.week[themId] || 0, streak: st.perUser[themId].current, today: st.perUser[themId].today } : null,
      leader: lead(r.leaderWeek),
    };
  });
  const goals = dash.goals.map(g => ({
    icon: g.topic.icon, name: g.topic.name, mode: g.mode, target: g.target, unit: g.unit, daysLeft: g.daysLeft,
    me: g.perUser.find(p => p.userId === meId)?.pct ?? 0,
    them: themId ? g.perUser.find(p => p.userId === themId)?.pct ?? 0 : null,
    together: g.togetherPct,
  }));
  const latest = feed[0] ? { icon: feed[0].icon, title: feed[0].title, who: feed[0].user.displayName, at: feed[0].createdAt } : null;

  // Flat key/value copy for widget apps that read single JSON fields (e.g. KWGT).
  const flat = {
    me_name: me.name, me_avatar: me.avatar, me_score_week: me.scoreWeek, me_score_all: me.scoreAll, me_steps_today: me.stepsToday,
    me_best_streak: me.bestStreak, me_logged_today: me.loggedToday, me_minutes_week: me.minutesWeek, me_badges: me.achievements,
    them_name: them?.name ?? '', them_avatar: them?.avatar ?? '', them_score_week: them?.scoreWeek ?? 0, them_score_all: them?.scoreAll ?? 0,
    them_steps_today: them?.stepsToday ?? 0, them_best_streak: them?.bestStreak ?? 0, them_logged_today: them?.loggedToday ?? 0,
    them_minutes_week: them?.minutesWeek ?? 0, them_badges: them?.achievements ?? 0,
    couple_streak: couple?.streak ?? 0, days_together: couple?.daysTogether ?? 0,
    total_km: totals.km, total_steps: totals.steps, total_minutes: totals.minutes, total_words: totals.words,
    leader_week: me.scoreWeek > (them?.scoreWeek ?? 0) ? me.name : them && them.scoreWeek > me.scoreWeek ? them.name : 'Tied',
    fun_fact: facts[new Date().getHours() % facts.length].icon + ' ' + facts[new Date().getHours() % facts.length].text,
    latest_achievement: latest ? `${latest.icon} ${latest.who}: ${latest.title}` : '',
  };
  return { updated: new Date().toISOString(), today, scope, me, them, couple, totals, topics, goals, funFacts: facts, latestAchievement: latest, flat };
}

// iOS: Scriptable (free app) script. Draws native widgets in every size, incl. lock screen.
function scriptableScript(base, token) {
  return `// Scoreboard widget for Scriptable (iOS) - generated by your Scoreboard server.
// Add a Scriptable widget to your home screen, pick this script, and set "Parameter" to one of:
//   score | streaks | steps | goals | fun | topics | couple | dashboard   (blank = auto by size)
// Keep this script private: it contains your read-only widget token.
const BASE = ${JSON.stringify(base)};
const TOKEN = ${JSON.stringify(token)};

const ME = new Color('#338ced'), THEM = new Color('#e76624');
const BG = Color.dynamic(new Color('#ffffff'), new Color('#16181d'));
const FG = Color.dynamic(new Color('#1b1d22'), new Color('#eef0f4'));
const MUTED = Color.dynamic(new Color('#6b717d'), new Color('#9aa1ad'));
const TRACK = Color.dynamic(new Color('#e6e8ee'), new Color('#2a2e36'));
const family = config.widgetFamily || 'medium';
const param = ((args.widgetParameter || '') + '').trim().toLowerCase();

async function load() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.documentsDirectory(), 'scoreboard-widget-cache.json');
  const df = new DateFormatter(); df.dateFormat = 'yyyy-MM-dd';
  try {
    const r = new Request(BASE + '/api/widget/data?token=' + encodeURIComponent(TOKEN) + '&today=' + df.string(new Date()));
    r.timeoutInterval = 15;
    const d = await r.loadJSON();
    if (d.error) throw new Error(d.error);
    fm.writeString(cache, JSON.stringify(d));
    return d;
  } catch (e) {
    if (fm.fileExists(cache)) { const d = JSON.parse(fm.readString(cache)); d.stale = true; return d; }
    throw e;
  }
}

function text(stack, str, size, opts = {}) {
  const t = stack.addText(String(str));
  t.font = opts.bold ? Font.boldSystemFont(size) : opts.rounded ? Font.boldRoundedSystemFont(size) : Font.systemFont(size);
  t.textColor = opts.color || FG;
  t.lineLimit = opts.lines || 1;
  t.minimumScaleFactor = 0.5;
  if (opts.center) t.centerAlignText();
  return t;
}
function row(stack, spacing = 6) { const s = stack.addStack(); s.layoutHorizontally(); s.centerAlignContent(); s.spacing = spacing; return s; }
function col(stack, spacing = 2) { const s = stack.addStack(); s.layoutVertically(); s.spacing = spacing; return s; }
function bar(stack, pct, color, width, height = 6) {
  const dc = new DrawContext(); dc.size = new Size(width, height); dc.opaque = false; dc.respectScreenScale = true;
  let p = new Path(); p.addRoundedRect(new Rect(0, 0, width, height), height / 2, height / 2); dc.addPath(p); dc.setFillColor(TRACK); dc.fillPath();
  const w = Math.max(0, Math.min(1, pct / 100)) * width;
  if (w > 0) { p = new Path(); p.addRoundedRect(new Rect(0, 0, Math.max(w, height), height), height / 2, height / 2); dc.addPath(p); dc.setFillColor(color); dc.fillPath(); }
  const img = stack.addImage(dc.getImage()); img.imageSize = new Size(width, height);
}
function split(stack, a, b, width, height = 8) {
  const dc = new DrawContext(); dc.size = new Size(width, height); dc.opaque = false; dc.respectScreenScale = true;
  const tot = a + b;
  const aw = tot ? (a / tot) * width : width / 2;
  let p = new Path(); p.addRoundedRect(new Rect(0, 0, width, height), height / 2, height / 2); dc.addPath(p); dc.setFillColor(TRACK); dc.fillPath();
  if (tot) {
    if (a) { p = new Path(); p.addRoundedRect(new Rect(0, 0, Math.max(aw - 1, height), height), height / 2, height / 2); dc.addPath(p); dc.setFillColor(ME); dc.fillPath(); }
    if (b) { p = new Path(); p.addRoundedRect(new Rect(aw + 1, 0, Math.max(width - aw - 1, height), height), height / 2, height / 2); dc.addPath(p); dc.setFillColor(THEM); dc.fillPath(); }
  }
  const img = stack.addImage(dc.getImage()); img.imageSize = new Size(width, height);
}
const nf = (n) => n >= 10000 ? (n / 1000).toFixed(1).replace(/\\.0$/, '') + 'k' : Math.round(n).toLocaleString();
const mins = (m) => m >= 60 ? Math.floor(m / 60) + 'h ' + Math.round(m % 60) + 'm' : Math.round(m) + 'm';
const pickFact = (d) => d.funFacts[Math.floor(Date.now() / 3600000) % d.funFacts.length];
const width = family === 'small' ? 130 : 290;

function header(w, title) {
  const h = row(w, 4); text(h, title, 11, { bold: true, color: MUTED }); h.addSpacer(); text(h, '🏆', 11);
  w.addSpacer(6);
}

// ---------- views
function vScore(w, d) {
  header(w, d.them ? 'THIS WEEK' : 'SCOREBOARD');
  if (!d.them) { vStreaks(w, d, true); return; }
  const r = row(w, 8); r.addSpacer();
  for (const [p, c, i] of [[d.me, ME, 0], [d.them, THEM, 1]]) {
    const c1 = col(r, 0); c1.centerAlignContent();
    text(c1, p.avatar, family === 'small' ? 22 : 28, { center: true });
    text(c1, String(p.scoreWeek) + (p.scoreWeek > (i ? d.me : d.them).scoreWeek ? ' 👑' : ''), family === 'small' ? 24 : 30, { rounded: true, color: c, center: true });
    if (family !== 'small') text(c1, p.name, 11, { color: MUTED, center: true });
    if (i === 0) { r.addSpacer(); text(r, 'vs', 11, { color: MUTED }); r.addSpacer(); }
  }
  r.addSpacer();
  w.addSpacer(6);
  if (family === 'small') { text(w, 'all-time ' + d.me.scoreAll + '–' + d.them.scoreAll, 10, { color: MUTED, center: true }); return; }
  const f = pickFact(d); text(w, f.icon + ' ' + f.text, 11, { color: MUTED, lines: 2 });
}

function vStreaks(w, d, noHeader) {
  if (!noHeader) header(w, 'STREAKS 🔥');
  const list = d.topics.slice(0, family === 'large' ? 8 : family === 'small' ? 3 : 4);
  if (!list.length) { text(w, 'No topics yet', 12, { color: MUTED }); return; }
  for (const t of list) {
    const r = row(w, 4);
    text(r, t.icon + (family === 'small' ? '' : ' ' + t.name), 12);
    r.addSpacer();
    text(r, (t.me.today ? '✓' : '') + '🔥' + t.me.streak, 12, { bold: true, color: ME });
    if (t.them) text(r, (t.them.today ? '✓' : '') + '🔥' + t.them.streak, 12, { bold: true, color: THEM });
    w.addSpacer(3);
  }
}

function vSteps(w, d) {
  header(w, 'STEPS TODAY 👟');
  for (const [p, c] of [[d.me, ME], [d.them, THEM]]) {
    if (!p) continue;
    const r = row(w, 4); text(r, p.avatar + ' ' + (family === 'small' ? '' : p.name), 12); r.addSpacer(); text(r, nf(p.stepsToday), 14, { rounded: true, color: c });
    w.addSpacer(2); bar(w, p.stepsToday / 100, c, width); w.addSpacer(6);
  }
  if (family !== 'small') text(w, 'Total: ' + nf(d.totals.steps) + ' steps · ' + nf(d.totals.km) + ' km', 10, { color: MUTED });
}

function vGoals(w, d) {
  header(w, 'GOALS 🎯');
  if (!d.goals.length) { text(w, 'No goals set yet', 12, { color: MUTED }); return; }
  for (const g of d.goals.slice(0, family === 'large' ? 5 : family === 'small' ? 2 : 3)) {
    const r = row(w, 4); text(r, g.icon + ' ' + g.name, 12, { bold: true }); r.addSpacer();
    if (g.daysLeft !== null && family !== 'small') text(r, g.daysLeft + 'd left', 10, { color: MUTED });
    w.addSpacer(2);
    if (g.mode === 'together' || g.them === null) bar(w, g.mode === 'together' ? g.together : g.me, ME, width);
    else { bar(w, g.me, ME, width, 5); w.addSpacer(2); bar(w, g.them, THEM, width, 5); }
    w.addSpacer(5);
  }
}

function vFun(w, d) {
  header(w, 'FUN STATS ✨');
  const n = family === 'large' ? 6 : family === 'small' ? 1 : 3;
  const start = Math.floor(Date.now() / 3600000) % d.funFacts.length;
  for (let i = 0; i < Math.min(n, d.funFacts.length); i++) {
    const f = d.funFacts[(start + i) % d.funFacts.length];
    text(w, f.icon + ' ' + f.text, family === 'small' ? 13 : 12, { lines: family === 'small' ? 5 : 2 });
    w.addSpacer(5);
  }
}

function vTopics(w, d) {
  header(w, 'WHO LEADS 🏁');
  for (const t of d.topics.slice(0, family === 'large' ? 7 : 3)) {
    const r = row(w, 4); text(r, t.icon + ' ' + t.name, 12, { bold: true }); r.addSpacer();
    text(r, t.leader === 'me' ? d.me.name + ' 👑' : t.leader === 'them' ? d.them.name + ' 👑' : t.leader === 'tie' ? 'tied' : '—', 10, { color: MUTED });
    w.addSpacer(2);
    if (t.them) split(w, t.me.week, t.them.week, width); else bar(w, 100, ME, width);
    w.addSpacer(5);
  }
}

function vCouple(w, d) {
  header(w, d.couple ? 'US 💞' : 'YOU');
  const r = row(w, 10);
  const box = (label, val) => { const c = col(r, 0); text(c, val, family === 'small' ? 20 : 24, { rounded: true }); text(c, label, 10, { color: MUTED }); };
  if (d.couple) { box('couple streak', '🔥' + d.couple.streak); if (family !== 'small') { box('days in', d.couple.daysTogether || 0); box('both active', d.couple.daysBothActive); } }
  else { box('best streak', '🔥' + d.me.bestStreak); box('badges', d.me.achievements); }
  w.addSpacer(8);
  if (family !== 'small') { text(w, '⏱️ ' + mins(d.totals.minutes) + ' together · 🗺️ ' + nf(d.totals.km) + ' km', 11, { color: MUTED }); }
  if (d.latestAchievement && family !== 'small') { w.addSpacer(4); text(w, d.latestAchievement.icon + ' ' + d.latestAchievement.who + ': ' + d.latestAchievement.title, 11, { color: MUTED }); }
}

function vDashboard(w, d) {
  vScore(w, d); w.addSpacer(10); vStreaks(w, d); w.addSpacer(8); vGoals(w, d);
}

// Lock screen widgets
function vAccessory(w, d) {
  if (family === 'accessoryInline') { text(w, d.them ? '🏆 ' + d.me.scoreWeek + '–' + d.them.scoreWeek + ' · 🔥' + d.me.bestStreak : '🔥 ' + d.me.bestStreak + ' day streak', 12); return; }
  if (family === 'accessoryCircular') { text(w, '🔥', 14, { center: true }); text(w, String(d.couple ? d.couple.streak : d.me.bestStreak), 18, { rounded: true, center: true }); return; }
  text(w, d.them ? '🏆 ' + d.me.name + ' ' + d.me.scoreWeek + ' – ' + d.them.scoreWeek + ' ' + d.them.name : '🏆 Scoreboard', 13, { bold: true });
  text(w, '👟 ' + nf(d.me.stepsToday) + '  🔥 ' + d.me.bestStreak + (d.couple ? '  💞 ' + d.couple.streak : ''), 12);
  text(w, pickFact(d).text, 11, { lines: 1 });
}

const VIEWS = { score: vScore, streaks: vStreaks, steps: vSteps, goals: vGoals, fun: vFun, topics: vTopics, couple: vCouple, dashboard: vDashboard };

const w = new ListWidget();
w.url = BASE + '/#/home';
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
if (!family.startsWith('accessory')) { w.backgroundColor = BG; w.setPadding(12, 14, 12, 14); }
try {
  const d = await load();
  if (family.startsWith('accessory')) vAccessory(w, d);
  else (VIEWS[param] || (family === 'large' ? vDashboard : vScore))(w, d);
  if (d.stale && !family.startsWith('accessory')) { w.addSpacer(); text(w, 'offline · showing last data', 8, { color: MUTED }); }
  else if (!family.startsWith('accessory')) w.addSpacer();
} catch (e) {
  text(w, '🏆 Scoreboard', 13, { bold: true });
  text(w, "Couldn't load: " + e.message, 11, { color: MUTED, lines: 3 });
}
if (config.runsInWidget) Script.setWidget(w);
else if (family === 'small') await w.presentSmall(); else if (family === 'large') await w.presentLarge(); else await w.presentMedium();
Script.complete();
`;
}

module.exports = { widgetData, scriptableScript };
