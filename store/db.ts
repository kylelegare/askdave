/** The little bit of SQLite both Durable Objects and Node can do. */
export type Value = string | number | null;

export interface Db {
  all<T>(sql: string, ...args: Value[]): T[];
  run(sql: string, ...args: Value[]): void;
  /** All or nothing. The callback must not await. */
  tx<T>(fn: () => T): T;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,               -- Slack user ID
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  tz TEXT NOT NULL DEFAULT 'UTC',
  can_be_asked INTEGER NOT NULL,     -- 0 for bots, guests and outsiders
  gone INTEGER NOT NULL DEFAULT 0,
  away_until INTEGER,
  dnd_until INTEGER,
  paused_until INTEGER,
  opted_out INTEGER NOT NULL DEFAULT 0,
  introduced INTEGER NOT NULL DEFAULT 0,
  signed_out_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS listings (
  person TEXT NOT NULL, topic TEXT NOT NULL, keywords TEXT NOT NULL, role TEXT NOT NULL,
  PRIMARY KEY (person, topic)
);

CREATE TABLE IF NOT EXISTS checks (
  id TEXT PRIMARY KEY,
  asker TEXT NOT NULL,
  question TEXT NOT NULL,
  topic TEXT NOT NULL,
  words TEXT NOT NULL,               -- subject words, JSON
  draft TEXT,
  sources TEXT NOT NULL,             -- JSON
  verdict TEXT NOT NULL,
  rule TEXT NOT NULL,
  customer INTEGER NOT NULL,
  secret INTEGER NOT NULL,
  offered TEXT NOT NULL,             -- { person: reason }, JSON
  created INTEGER NOT NULL,
  delete_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  check_id TEXT NOT NULL,
  asker TEXT NOT NULL,
  question TEXT NOT NULL,
  topic TEXT NOT NULL,
  words TEXT NOT NULL,
  state TEXT NOT NULL,
  ask_id TEXT NOT NULL,              -- the current ask
  passes INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  changed INTEGER NOT NULL,
  remind_at INTEGER,
  expire_at INTEGER,
  replies TEXT NOT NULL DEFAULT '[]', -- [{ts, text, at}], cleared on delivery
  deliver_at INTEGER
);
CREATE INDEX IF NOT EXISTS questions_asker ON questions (asker, state);

-- One row per person contacted about a question.
CREATE TABLE IF NOT EXISTS asks (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL,
  check_id TEXT NOT NULL,
  asker TEXT NOT NULL,
  person TEXT NOT NULL,
  message TEXT NOT NULL,
  fingerprint TEXT NOT NULL,         -- hash of the message
  reason TEXT NOT NULL,
  passed_by TEXT,
  confirmed_by TEXT NOT NULL,
  created INTEGER NOT NULL,
  send_at INTEGER NOT NULL,
  person_day TEXT NOT NULL,          -- the day this counts against the person
  outcome TEXT,                      -- null while live, then answered, not_me, dont_know, passed, expired, cancelled, unsent, failed
  channel TEXT,
  ts TEXT,
  late_note INTEGER NOT NULL DEFAULT 0,
  UNIQUE (check_id, person, fingerprint)
);
CREATE INDEX IF NOT EXISTS asks_person ON asks (person, person_day);
CREATE INDEX IF NOT EXISTS asks_thread ON asks (channel, ts);

CREATE TABLE IF NOT EXISTS answers (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL,
  question TEXT NOT NULL,
  topic TEXT NOT NULL,
  words TEXT NOT NULL,
  person TEXT NOT NULL,
  asker TEXT NOT NULL,
  text TEXT NOT NULL,                -- exact words
  created INTEGER NOT NULL,
  stale_at INTEGER NOT NULL,
  shared INTEGER,                    -- null until they choose. Null is private
  replaced_by TEXT
);
CREATE INDEX IF NOT EXISTS answers_question ON answers (question_id);

CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER NOT NULL,
  started INTEGER                    -- set just before Slack is called
);

CREATE TABLE IF NOT EXISTS seen_events (id TEXT PRIMARY KEY, at INTEGER NOT NULL);

-- Who, what and when. Never what was said.
CREATE TABLE IF NOT EXISTS audit (at INTEGER NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL, ref TEXT NOT NULL);
`;

export const TABLES = ["meta", "people", "listings", "checks", "questions", "asks", "answers", "outbox", "seen_events", "audit"];
