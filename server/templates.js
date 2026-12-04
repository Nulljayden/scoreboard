// Topic templates. Each template defines the metrics people log for it.
// The first metric is the "primary" one used for head-to-head scoring.
const TEMPLATES = {
  exercise: {
    name: 'Exercise', icon: '🏃', description: 'Workout time, calories, steps & streaks',
    metrics: [
      { key: 'minutes', label: 'Exercise time', unit: 'min' },
      { key: 'calories', label: 'Calories', unit: 'kcal' },
      { key: 'steps', label: 'Steps', unit: 'steps' },
      { key: 'distance', label: 'Distance', unit: 'km' },
    ],
    activityTypes: ['Run', 'Walk', 'Gym', 'Cycling', 'Swim', 'Yoga', 'Sports', 'Hike', 'Other'],
    steps: true,
  },
  language: {
    name: 'Language learning', icon: '🗣️', description: 'Roadmap, flashcards, minutes & words learned',
    metrics: [
      { key: 'minutes', label: 'Minutes learned', unit: 'min' },
      { key: 'words', label: 'Words / signs learned', unit: 'words' },
      { key: 'lessons', label: 'Lessons', unit: 'lessons' },
    ],
    roadmap: true,
  },
  research: {
    name: 'Research', icon: '🔬', description: 'Time spent, sources read, notes written',
    metrics: [
      { key: 'minutes', label: 'Research time', unit: 'min' },
      { key: 'sources', label: 'Sources read', unit: 'sources' },
      { key: 'notes', label: 'Notes / pages written', unit: 'notes' },
    ],
  },
  reading: {
    name: 'Reading', icon: '📚', description: 'Pages, minutes and books finished',
    metrics: [
      { key: 'pages', label: 'Pages', unit: 'pages' },
      { key: 'minutes', label: 'Reading time', unit: 'min' },
      { key: 'books', label: 'Books finished', unit: 'books' },
    ],
  },
  study: {
    name: 'Study / skill', icon: '🎓', description: 'Practice time for any skill (instrument, coding, art...)',
    metrics: [
      { key: 'minutes', label: 'Practice time', unit: 'min' },
      { key: 'sessions', label: 'Sessions', unit: 'sessions' },
    ],
  },
  mindfulness: {
    name: 'Mindfulness', icon: '🧘', description: 'Meditation minutes and journaling',
    metrics: [
      { key: 'minutes', label: 'Meditation', unit: 'min' },
      { key: 'journal', label: 'Journal entries', unit: 'entries' },
    ],
  },
  habit: {
    name: 'Daily habit', icon: '✅', description: 'Simple did-it / didn\'t-do-it streak tracker',
    metrics: [{ key: 'done', label: 'Times done', unit: 'times' }],
  },
  custom: {
    name: 'Custom', icon: '⭐', description: 'Define up to 4 of your own metrics',
    metrics: [],
  },
};

function cleanMetrics(list) {
  const out = [];
  const seen = new Set();
  for (const m of (list || []).slice(0, 4)) {
    const label = String(m.label || '').trim().slice(0, 40);
    if (!label) continue;
    let key = String(m.key || label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'm';
    while (seen.has(key)) key += '_';
    seen.add(key);
    out.push({ key, label, unit: String(m.unit || '').trim().slice(0, 16) });
  }
  return out;
}

module.exports = { TEMPLATES, cleanMetrics };
