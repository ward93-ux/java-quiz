/* Журнал серии (#47): чистые функции статусов, текущей серии, слияния
   двух устройств и 14-дневного календаря. Без DOM и storage. */

import { plural } from "./util.js?v=0.264";

/* МСК — фиксированный UTC+3, без перехода на летнее время (§5.1). */
export const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;

export const mskDayKey = (now = Date.now()) => {
  const stamp = now instanceof Date ? now.getTime() : Number(now);
  const safe = Number.isFinite(stamp) ? stamp : 0;
  return new Date(safe + MSK_OFFSET_MS).toISOString().slice(0, 10);
};

export const SERIES_VERSION = 1;
export const SERIES_WINDOW_DAYS = 30;
export const SERIES_CALENDAR_DAYS = 14;
export const DAY_STATUSES = ["done", "partial", "missed", "neutral"];

/* Приоритет слияния: done > partial > missed > neutral (§5.5). */
const PRIORITY = { done: 4, partial: 3, missed: 2, neutral: 1 };

const priorityOf = (status) => PRIORITY[status] || 0;

const isDay = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

const dayOf = (days, key) => {
  const record = days && days[key];
  if (!record || typeof record !== "object") return null;
  if (!DAY_STATUSES.includes(record.status)) return null;
  return record;
};

export const emptySeries = () => ({
  v: SERIES_VERSION,
  countedDays: 0,
  days: {},
  updatedAt: 0,
});

/* Читаемый журнал: неизвестные статусы и мусорные даты вычищаются,
   countedDays не уменьшается и не ниже числа done в окне. */
export const normalizeSeries = (raw) => {
  if (!raw || typeof raw !== "object" || Number(raw.v) !== SERIES_VERSION) return null;
  if (raw.days !== undefined && (!raw.days || typeof raw.days !== "object" || Array.isArray(raw.days))) return null;
  const days = {};
  const source = raw.days || {};
  Object.entries(source).forEach(([key, record]) => {
    if (!isDay(key) || !record || typeof record !== "object") return;
    if (!DAY_STATUSES.includes(record.status)) return;
    const done = Math.max(0, Math.trunc(Number(record.done) || 0));
    const total = Math.max(done, Math.trunc(Number(record.total) || 0));
    const day = {
      status: record.status,
      done,
      total,
      at: Math.max(0, Number(record.at) || 0),
    };
    if (record.notified === true) day.notified = true;
    days[key] = day;
  });
  const inWindow = Object.values(days).filter((record) => record.status === "done").length;
  return {
    v: SERIES_VERSION,
    countedDays: Math.max(Math.max(0, Math.trunc(Number(raw.countedDays) || 0)), inWindow),
    days,
    updatedAt: Math.max(0, Number(raw.updatedAt) || 0),
  };
};

/* Статус дня по плану: полный план — done, часть — partial,
   ноль ответов — missed, пустой план (контента нет) — neutral. */
export const planCounts = (plan) => {
  const items = plan && Array.isArray(plan.items) ? plan.items : [];
  const active = items.filter((item) => item && item.status !== "unavailable");
  return {
    total: active.length,
    done: Math.min(active.filter((item) => item.status === "done").length, active.length),
  };
};

export const dayStatus = (plan) => {
  if (!plan) return null;
  const { total, done } = planCounts(plan);
  if (!total) return "neutral";
  if (done >= total) return "done";
  if (done <= 0) return "missed";
  return "partial";
};

/* Запись дня. countedDays растёт только за done и только один раз за дату
   (partial в XP и серию не идёт, AC-45). */
export const applyDay = (series, day, record) => {
  const source = series && typeof series === "object" ? series : emptySeries();
  if (!isDay(day) || !record || !DAY_STATUSES.includes(record.status)) {
    return source;
  }
  const days = { ...(source.days || {}) };
  const previous = days[day] || null;
  const incoming = {
    status: record.status,
    done: Math.max(0, Math.trunc(Number(record.done) || 0)),
    total: Math.max(0, Math.trunc(Number(record.total) || 0)),
    at: Math.max(0, Number(record.at) || 0),
  };
  if (record.notified === true) incoming.notified = true;

  const keepPrevious = previous && priorityOf(previous.status) >= priorityOf(incoming.status);
  let next = incoming;
  if (keepPrevious) {
    next = { ...previous };
    if (priorityOf(previous.status) === priorityOf(incoming.status)) {
      next.done = Math.max(next.done || 0, incoming.done);
      next.at = Math.max(next.at || 0, incoming.at);
    }
    if ((previous && previous.notified) || incoming.notified) next.notified = true;
  }
  days[day] = next;

  const counted = source.countedDays || 0;
  const gained = next.status === "done" && (!previous || previous.status !== "done") ? 1 : 0;
  return {
    v: SERIES_VERSION,
    countedDays: Math.max(counted + gained, counted),
    days,
    updatedAt: Math.max(0, Number(source.updatedAt) || 0),
  };
};

export const recordDay = (series, plan, at = 0) => {
  const status = dayStatus(plan);
  if (!plan || !status) return series;
  const { total, done } = planCounts(plan);
  return applyDay(series, plan.day, { status, done, total, at });
};

/* Текущая серия: done подряд, neutral не рвёт, partial/missed/пропуск — рвут.
   Сам счётчик не хранится — он вычисляется из журнала (§5.3/§5.4). */
export const computeCurrent = (days, today) => {
  const journal = days && typeof days === "object" ? days : {};
  if (!isDay(today)) return 0;
  let count = 0;
  let cursor = shiftDay(today, -1);

  const current = dayOf(journal, today);
  if (current) {
    if (current.status === "done") count = 1;
    else if (current.status !== "neutral") return 0;
  }

  for (let guard = 0; guard < 3660; guard += 1) {
    const record = dayOf(journal, cursor);
    if (!record) break;
    if (record.status === "done") {
      count += 1;
      cursor = shiftDay(cursor, -1);
      continue;
    }
    if (record.status === "neutral") {
      cursor = shiftDay(cursor, -1);
      continue;
    }
    break;
  }
  return count;
};

export const countedInWindow = (series) => {
  const days = series && series.days ? series.days : {};
  return Object.values(days).filter((record) => record && record.status === "done").length;
};

/* Точный merge в окне: max(baseA,baseB) + |counted(A) ∪ counted(B)| (§5.5).
   A 1–10 + B 11–15 = 15, простой max дал бы 10. */
export const mergeSeries = (local, remote) => {
  const a = local && typeof local === "object" ? local : emptySeries();
  const b = remote && typeof remote === "object" ? remote : emptySeries();
  const days = {};

  const keys = new Set([...Object.keys(b.days || {}), ...Object.keys(a.days || {})]);
  keys.forEach((key) => {
    const left = dayOf(a.days, key);
    const right = dayOf(b.days, key);
    if (!left) {
      if (right) days[key] = { ...right };
      return;
    }
    if (!right) {
      days[key] = { ...left };
      return;
    }
    const winner = priorityOf(right.status) > priorityOf(left.status) ? right : left;
    const record = { ...winner };
    if (left.notified || right.notified) record.notified = true;
    days[key] = record;
  });

  /* Второй проход: при равном приоритете берём max(done), как требует §5.5. */
  keys.forEach((key) => {
    const left = dayOf(a.days, key);
    const right = dayOf(b.days, key);
    if (!left || !right || left.status !== right.status) return;
    days[key] = {
      ...days[key],
      done: Math.max(Number(left.done) || 0, Number(right.done) || 0),
      total: Math.max(Number(left.total) || 0, Number(right.total) || 0),
      at: Math.max(Number(left.at) || 0, Number(right.at) || 0),
    };
  });

  const inWindowA = countedInWindow(a);
  const inWindowB = countedInWindow(b);
  const baseA = Math.max(0, (Number(a.countedDays) || 0) - inWindowA);
  const baseB = Math.max(0, (Number(b.countedDays) || 0) - inWindowB);
  const union = Object.values(days).filter((record) => record.status === "done").length;

  return {
    v: SERIES_VERSION,
    countedDays: Math.max(baseA, baseB) + union,
    days,
    updatedAt: Math.max(Number(a.updatedAt) || 0, Number(b.updatedAt) || 0),
  };
};

/* 30-дневное окно: старые дни уходят, countedDays не обрезается (§5.3, C36). */
export const pruneSeries = (series, today, windowDays = SERIES_WINDOW_DAYS) => {
  const source = series && typeof series === "object" ? series : emptySeries();
  if (!isDay(today)) return source;
  const cutoff = shiftDay(today, -(Math.max(1, windowDays) - 1));
  const days = {};
  Object.entries(source.days || {}).forEach(([key, record]) => {
    if (!isDay(key) || key < cutoff) return;
    if (!record || !DAY_STATUSES.includes(record.status)) return;
    days[key] = record;
  });
  return {
    v: SERIES_VERSION,
    countedDays: Math.max(0, Number(source.countedDays) || 0),
    days,
    updatedAt: Math.max(0, Number(source.updatedAt) || 0),
  };
};

/* ---------- календарь ---------- */

const MONTHS = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

const parseDay = (day) => new Date(`${day}T00:00:00Z`);

export const shiftDay = (day, delta) => {
  const date = parseDay(day);
  date.setUTCDate(date.getUTCDate() + Number(delta || 0));
  return date.toISOString().slice(0, 10);
};

export const dayLabel = (day) => {
  const date = parseDay(day);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
};

export const seriesCells = (series, today, count = SERIES_CALENDAR_DAYS) => {
  const days = series && series.days ? series.days : {};
  if (!isDay(today)) return [];
  return Array.from({ length: Math.max(1, count) }, (_, offset) => {
    const key = shiftDay(today, -(count - 1 - offset));
    const record = dayOf(days, key);
    return {
      key,
      label: dayLabel(key),
      status: record ? record.status : "none",
      done: record ? Number(record.done) || 0 : 0,
      total: record ? Number(record.total) || 0 : 0,
      isToday: key === today,
    };
  });
};

const markOf = (status) => {
  if (status === "done") return "✓";
  if (status === "partial") return "·";
  if (status === "neutral") return "—";
  return "";
};

export const seriesCalendar = (series, today, count = SERIES_CALENDAR_DAYS) => {
  const cells = seriesCells(series, today, count).map((cell) => ({ ...cell, mark: markOf(cell.status) }));
  const current = computeCurrent(series && series.days, today);
  const journalDays = series && series.days ? Object.keys(series.days).length : 0;
  const todayRecord = series && series.days ? dayOf(series.days, today) : null;
  const range =
    cells.length > 0 ? `${cells[0].label} — ${cells[cells.length - 1].label}` : "";

  return {
    cells,
    current,
    range,
    empty: journalDays === 0,
    todayStatus: todayRecord ? todayRecord.status : "none",
    todayDone: todayRecord ? Number(todayRecord.done) || 0 : 0,
    todayTotal: todayRecord ? Number(todayRecord.total) || 0 : 0,
    currentText:
      current > 0
        ? `Серия: ${current} ${plural(current, "день", "дня", "дней")}`
        : journalDays > 0
          ? "Серия прервана"
          : "Серия: —",
    aria: `Дни по МСК за ${cells.length} дней: полные, частичные, пропуски, дни без плана; сегодня — кольцо`,
  };
};
