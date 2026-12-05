/* SRS задач практики: 3 → 7 → 14 → 30 дней, дальше всегда 30.
   Чистая арифметика без storage: ею пользуются storage.js и модель хаба.
   due — локальная полночь дня повтора (00:00:00.000). */

export const PRACTICE_SRS_INTERVALS = [3, 7, 14, 30];

const DAY_MS = 24 * 60 * 60 * 1000;

/* Локальная полночь дня, в котором лежит момент value. */
export const dayStart = (value = Date.now()) => {
  const date = value instanceof Date ? value : new Date(Number(value));
  if (!Number.isFinite(date.getTime())) return dayStart(Date.now());
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/* Номер календарного дня — разница дней без влияния DST и часов. */
export const dayIndex = (value = Date.now()) => {
  const date = value instanceof Date ? value : new Date(Number(value));
  if (!Number.isFinite(date.getTime())) return dayIndex(Date.now());
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
};

/* Календарное прибавление дней к локальной полуночи: DST не даёт 0.96 дня. */
export const addDays = (value, days) => {
  const base = new Date(dayStart(value));
  const count = Math.trunc(Number(days)) || 0;
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + count).getTime();
};

export const isValidSrs = (srs) =>
  Boolean(srs) &&
  typeof srs === "object" &&
  !Array.isArray(srs) &&
  Number.isInteger(srs.step) &&
  srs.step >= 0 &&
  Number.isFinite(srs.due) &&
  srs.due > 0;

/* Новое расписание после успеха/провала.
   Успех раньше срока не двигает ни шаг, ни дату; провал — шаг 0 и завтра. */
export const next = (previous, ok, now = Date.now()) => {
  const today = dayStart(now);
  const valid = isValidSrs(previous);

  if (!ok) {
    return { step: 0, due: addDays(today, 1) };
  }

  if (valid && previous.due > today) {
    return { step: previous.step, due: previous.due };
  }

  const step = (valid ? previous.step : 0) + 1;
  const interval = PRACTICE_SRS_INTERVALS[Math.min(step - 1, PRACTICE_SRS_INTERVALS.length - 1)];
  return { step, due: addDays(today, interval) };
};

/* Бэкфилл старых решённых: первый повтор через 3 дня (AC-51). */
export const backfillSrs = (now = Date.now()) => ({
  step: 1,
  due: addDays(dayStart(now), 3),
});
