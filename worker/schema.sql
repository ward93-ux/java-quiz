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
-- provider: 'wandbox' / 'paiza' — запуски; 'gate' — отказы на входе (429/503);
-- 'busy' — запуск, где не ответил ни один провайдер.
CREATE TABLE IF NOT EXISTS run_stats (
  day TEXT NOT NULL,
  provider TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  ms_sum INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, provider)
);

-- Последнее состояние каждого провайдера (#94). Обновляется после каждого
-- вызова: успех — last_ok/last_ms/last_kind='ok', ошибка — только last_kind
-- (compile|runtime|timeout|http|busy), last_ok остаётся прежним.
CREATE TABLE IF NOT EXISTS provider_state (
  provider TEXT PRIMARY KEY,
  last_ok INTEGER,
  last_ms INTEGER,
  last_kind TEXT,
  updated_at INTEGER
);

-- Служебные ключи планировщика (#94): heartbeat и антиспам алертов.
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);

-- RUM для #111: одна строка на запуск, без ответов/кода/профиля.
CREATE TABLE IF NOT EXISTS perf_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  version TEXT NOT NULL,
  app_ready_ms INTEGER,
  fcp_ms INTEGER,
  dcl_ms INTEGER,
  load_ms INTEGER,
  dom_interactive_ms INTEGER,
  nav_type TEXT,
  effective_type TEXT,
  rtt_ms INTEGER,
  downlink_kbps INTEGER,
  device_memory REAL,
  hardware_concurrency INTEGER,
  sw_controlled INTEGER,
  screen TEXT,
  requests INTEGER,
  transfer_bytes INTEGER,
  long_tasks INTEGER,
  max_long_task_ms INTEGER,
  error_count INTEGER
);
