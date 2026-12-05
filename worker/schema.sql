CREATE TABLE IF NOT EXISTS progress (
  user_id INTEGER PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  user_id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  last_reminded INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backlog_cache (
  repo TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  synced_at INTEGER NOT NULL
);

-- Счётчики запусков кода: key — sha256(CF-Connecting-IP + IP_SALT) или 'global'.
-- window_kind — 'min' / 'hour' / 'day', window_start — начало окна (UTC, мс).
CREATE TABLE IF NOT EXISTS run_hits (
  key TEXT NOT NULL,
  window_kind TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_kind, window_start)
);

-- Агрегат для наблюдаемости (#94): одна строка на провайдера за сутки.
CREATE TABLE IF NOT EXISTS run_stats (
  day TEXT NOT NULL,
  provider TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  ms_sum INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, provider)
);
