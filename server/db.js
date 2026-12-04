// Database layer - uses Node's built-in SQLite (no native modules to compile).
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'plans'), { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'scoreboard.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name  TEXT NOT NULL,
  pin_hash      TEXT NOT NULL,
  avatar        TEXT NOT NULL DEFAULT '🙂',
  color         TEXT NOT NULL DEFAULT '#257de0',
  bio           TEXT NOT NULL DEFAULT '',
  prefs         TEXT NOT NULL DEFAULT '{}',
  ingest_token  TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token       TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS connections (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_a        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_by  INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending',   -- pending | accepted
  name          TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_a, user_b)
);
CREATE TABLE IF NOT EXISTS topics (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  connection_id  INTEGER REFERENCES connections(id) ON DELETE CASCADE,
  owner_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  template       TEXT NOT NULL,
  icon           TEXT NOT NULL DEFAULT '⭐',
  metrics        TEXT NOT NULL,          -- JSON array of {key,label,unit}
  goal_metric    TEXT,
  goal_target    REAL,
  goal_mode      TEXT DEFAULT 'each',    -- each | together
  start_date     TEXT,
  deadline       TEXT,
  settings       TEXT NOT NULL DEFAULT '{}',
  archived       INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS entries (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id    INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,             -- YYYY-MM-DD
  metrics     TEXT NOT NULL DEFAULT '{}',
  note        TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'manual',  -- manual | health | study
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_entries_topic_date ON entries(topic_id, date);
CREATE INDEX IF NOT EXISTS idx_entries_user ON entries(user_id, date);
CREATE TABLE IF NOT EXISTS achievements (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  connection_id  INTEGER,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_id       INTEGER REFERENCES topics(id) ON DELETE CASCADE,
  key            TEXT NOT NULL,
  icon           TEXT NOT NULL DEFAULT '🏆',
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, topic_id, key)
);
CREATE TABLE IF NOT EXISTS reactions (
  achievement_id  INTEGER NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji           TEXT NOT NULL,
  PRIMARY KEY (achievement_id, user_id, emoji)
);
CREATE TABLE IF NOT EXISTS comments (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  achievement_id  INTEGER NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body            TEXT NOT NULL DEFAULT '',
  gif_url         TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cards (            -- spaced-repetition vocab per user per language topic
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_id    INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  word        TEXT NOT NULL,
  rank        INTEGER NOT NULL DEFAULT 0,
  meaning     TEXT NOT NULL DEFAULT '',
  reps        INTEGER NOT NULL DEFAULT 0,
  interval    REAL NOT NULL DEFAULT 0,
  ease        REAL NOT NULL DEFAULT 2.5,
  due         TEXT NOT NULL,
  learned_at  TEXT,
  introduced_on TEXT,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, topic_id, word)
);
CREATE TABLE IF NOT EXISTS roadmap_progress (
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_id  INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  item_key  TEXT NOT NULL,
  done_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, topic_id, item_key)
);
`);

// Lightweight migrations for databases created by earlier versions.
const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
if (!cols('users').includes('widget_token')) db.exec('ALTER TABLE users ADD COLUMN widget_token TEXT');

// Small helpers so the rest of the code reads cleanly.
const q = {
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};

function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { db, q, tx, DATA_DIR };
