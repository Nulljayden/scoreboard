// Achievement engine: called after anything that changes progress.
// Each achievement has a unique key per user+topic so it is only awarded once.
const { q } = require('./db');
const { dayMap, streaks, sumRange } = require('./stats');

const STREAKS = [3, 7, 14, 30, 50, 100, 200, 365];
const THRESHOLDS = {
  minutes: [60, 300, 600, 1500, 3000, 6000, 10000],
  steps: [100000, 250000, 500000, 1000000, 2500000, 5000000],
  calories: [1000, 5000, 10000, 25000, 50000, 100000],
  distance: [10, 42.2, 100, 250, 500, 1000],
  words: [10, 50, 100, 250, 500, 1000, 2000, 3500, 5000],
  pages: [100, 500, 1000, 2500, 5000],
  books: [1, 5, 10, 25, 50],
  default: [10, 50, 100, 250, 500, 1000],
};
const fmtNum = (n) => n >= 1000000 ? (n / 1000000) + 'M' : n >= 1000 ? (n / 1000).toLocaleString('en') + 'k' : String(n);

function award(topic, userId, key, icon, title, description) {
  const r = q.run(`INSERT OR IGNORE INTO achievements (connection_id, user_id, topic_id, key, icon, title, description)
    VALUES (?, ?, ?, ?, ?, ?, ?)`, topic.connection_id ?? null, userId, topic.id, key, icon, title, description);
  return r.changes ? Number(r.lastInsertRowid) : null;
}

function checkAchievements(topic, userId, today) {
  const map = dayMap(topic.id, userId);
  if (!map.size) return [];
  const awarded = [];
  const push = (id) => id && awarded.push(id);
  push(award(topic, userId, 'first', '🎉', `First log in ${topic.name}`, 'The journey begins!'));

  const st = streaks([...map.keys()], today);
  for (const s of STREAKS) if (st.current >= s)
    push(award(topic, userId, `streak-${s}`, '🔥', `${s}-day streak`, `${s} days in a row of ${topic.name}`));

  const keys = topic.metrics.map(m => m.key);
  const totals = sumRange(map, '0000-00-00', '9999-12-31', keys);
  for (const m of topic.metrics) {
    const list = THRESHOLDS[m.key] || THRESHOLDS.default;
    for (const t of list) if (totals[m.key] >= t)
      push(award(topic, userId, `total-${m.key}-${t}`, '🏅', `${fmtNum(t)} ${m.unit || m.label}`, `${m.label} total in ${topic.name}`));
  }
  // Big single days
  for (const [, m] of map) {
    if ((m.steps || 0) >= 10000) push(award(topic, userId, 'day-steps-10k', '👟', '10k steps in a day', 'Classic!'));
    if ((m.steps || 0) >= 20000) push(award(topic, userId, 'day-steps-20k', '🚀', '20k steps in a day', 'Legs of steel'));
    if ((m.minutes || 0) >= 120) push(award(topic, userId, 'day-minutes-120', '⏱️', '2 hours in one day', topic.name));
  }
  // Goal reached
  if (topic.goal_metric && topic.goal_target) {
    const from = topic.start_date || '0000-00-00';
    const v = sumRange(map, from, '9999-12-31', [topic.goal_metric])[topic.goal_metric];
    if (v >= topic.goal_target)
      push(award(topic, userId, `goal-${topic.goal_metric}-${topic.goal_target}`, '🎯', `Goal reached: ${topic.name}`,
        `Hit ${topic.goal_target} ${topic.metrics.find(m => m.key === topic.goal_metric)?.unit || ''}`));
  }
  return awarded;
}

function awardStage(topic, userId, stage) {
  return award(topic, userId, `stage-${stage.key}`, '🗺️', `Roadmap stage complete: ${stage.title}`, `${stage.level} in ${topic.name}`);
}

module.exports = { checkAchievements, awardStage, award };
