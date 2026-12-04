// Statistics: totals, streaks, calendars, series, leaders and goal progress.
const { q } = require('./db');

const DAY = 86400000;
const toDate = (s) => new Date(s + 'T00:00:00Z');
const fmt = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => fmt(new Date(toDate(s).getTime() + n * DAY));
const diffDays = (a, b) => Math.round((toDate(a) - toDate(b)) / DAY);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(toDate(s));

function weekStart(s) { // Monday
  const d = toDate(s); const dow = (d.getUTCDay() + 6) % 7;
  return addDays(s, -dow);
}

// Returns Map(date -> {metricKey: summedValue}) for one user in one topic.
function dayMap(topicId, userId) {
  const rows = q.all('SELECT date, metrics FROM entries WHERE topic_id = ? AND user_id = ? ORDER BY date', topicId, userId);
  const map = new Map();
  for (const r of rows) {
    const m = JSON.parse(r.metrics);
    const cur = map.get(r.date) || {};
    for (const [k, v] of Object.entries(m)) cur[k] = (cur[k] || 0) + (Number(v) || 0);
    map.set(r.date, cur);
  }
  return map;
}

function streaks(dates, today) {
  const set = new Set(dates);
  // current streak: counts back from today; if nothing today yet, yesterday keeps it alive
  let cur = 0;
  let d = set.has(today) ? today : addDays(today, -1);
  while (set.has(d)) { cur++; d = addDays(d, -1); }
  let longest = 0, run = 0, prev = null;
  for (const x of [...set].sort()) {
    run = prev && diffDays(x, prev) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = x;
  }
  return { current: cur, longest, loggedToday: set.has(today) };
}

function sumRange(map, from, to, keys) {
  const out = Object.fromEntries(keys.map(k => [k, 0]));
  for (const [date, m] of map) {
    if (date < from || date > to) continue;
    for (const k of keys) out[k] += m[k] || 0;
  }
  return out;
}

const round = (v) => Math.round(v * 100) / 100;
const roundObj = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)]));

function userTopicStats(topic, userId, today, days) {
  const keys = topic.metrics.map(m => m.key);
  const map = dayMap(topic.id, userId);
  const dates = [...map.keys()];
  const st = streaks(dates, today);
  const totals = sumRange(map, '0000-00-00', '9999-12-31', keys);
  const ws = weekStart(today);
  const bestDay = {};
  for (const k of keys) {
    let best = null;
    for (const [date, m] of map) if ((m[k] || 0) > 0 && (!best || m[k] > best.value)) best = { date, value: round(m[k]) };
    bestDay[k] = best;
  }
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    series.push({ date, ...Object.fromEntries(keys.map(k => [k, round(map.get(date)?.[k] || 0)])) });
  }
  const calendar = {};
  const calFrom = addDays(today, -370);
  const primary = keys[0];
  for (const [date, m] of map) if (date >= calFrom) calendar[date] = round(primary ? (m[primary] || 0) : 1) || 1;
  const activeDays = dates.length;
  return {
    userId,
    streak: st.current, longestStreak: st.longest, loggedToday: st.loggedToday,
    activeDays,
    firstDate: dates[0] || null, lastDate: dates[dates.length - 1] || null,
    totals: roundObj(totals),
    today: roundObj(sumRange(map, today, today, keys)),
    week: roundObj(sumRange(map, ws, today, keys)),
    last7: roundObj(sumRange(map, addDays(today, -6), today, keys)),
    last30: roundObj(sumRange(map, addDays(today, -29), today, keys)),
    prev30: roundObj(sumRange(map, addDays(today, -59), addDays(today, -30), keys)),
    avgPerActiveDay: roundObj(Object.fromEntries(keys.map(k => [k, activeDays ? totals[k] / activeDays : 0]))),
    bestDay, series, calendar,
  };
}

function leaderOf(perUser, getter) {
  if (perUser.length < 2) return null;
  const vals = perUser.map(u => ({ id: u.userId, v: getter(u) || 0 }));
  const max = Math.max(...vals.map(x => x.v));
  if (max <= 0) return null;
  const top = vals.filter(x => x.v === max);
  return top.length > 1 ? 'tie' : top[0].id;
}

function goalProgress(topic, perUser, today) {
  if (!topic.goal_metric || !topic.goal_target) return null;
  const from = topic.start_date || '0000-00-00';
  const per = perUser.map(u => {
    const map = dayMap(topic.id, u.userId);
    const v = sumRange(map, from, topic.deadline && topic.deadline < today ? topic.deadline : today, [topic.goal_metric])[topic.goal_metric];
    return { userId: u.userId, value: round(v), pct: Math.min(100, round(v / topic.goal_target * 100)) };
  });
  const together = round(per.reduce((a, b) => a + b.value, 0));
  const daysLeft = topic.deadline ? Math.max(0, diffDays(topic.deadline, today)) : null;
  const remaining = (v) => Math.max(0, topic.goal_target - v);
  return {
    metric: topic.goal_metric, target: topic.goal_target, mode: topic.goal_mode, deadline: topic.deadline,
    startDate: topic.start_date, daysLeft,
    perUser: per.map(p => ({ ...p, neededPerDay: daysLeft ? round(remaining(p.value) / Math.max(1, daysLeft)) : null })),
    together, togetherPct: Math.min(100, round(together / topic.goal_target * 100)),
    togetherNeededPerDay: daysLeft ? round(remaining(together) / Math.max(1, daysLeft)) : null,
  };
}

function topicStats(topic, userIds, today, days = 30) {
  const perUser = userIds.map(id => userTopicStats(topic, id, today, days));
  const leaders = {};
  for (const m of topic.metrics) {
    leaders[m.key] = {
      week: leaderOf(perUser, u => u.week[m.key]),
      last30: leaderOf(perUser, u => u.last30[m.key]),
      total: leaderOf(perUser, u => u.totals[m.key]),
    };
  }
  leaders.streak = leaderOf(perUser, u => u.streak);
  leaders.longestStreak = leaderOf(perUser, u => u.longestStreak);
  leaders.activeDays = leaderOf(perUser, u => u.activeDays);
  return { topicId: topic.id, today, perUser, leaders, goal: goalProgress(topic, perUser, today) };
}

module.exports = { topicStats, dayMap, streaks, addDays, diffDays, weekStart, isDate, fmt, sumRange };
