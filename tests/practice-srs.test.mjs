/* SRS задач практики: шкала 3 → 7 → 14 → 30, досрочный успех, провал,
   календарные дни и бэкфилл. Чистая арифметика без storage.
   Запуск: node tests/practice-srs.test.mjs */

let passed = 0;
let failed = 0;

const test = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${error.message}`);
  }
};

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const equal = (actual, expected, message) =>
  assert(actual === expected, `${message}: ${actual} !== ${expected}`);

const {
  PRACTICE_SRS_INTERVALS,
  dayStart,
  dayIndex,
  addDays,
  isValidSrs,
  next,
  backfillSrs,
} = await import("../js/practice-srs.js");
const { pluralTaskAcc } = await import("../js/util.js");

/* D = 05.12.2026, 12:00 локального времени. due — локальная полночь. */
const NOW = new Date(2026, 11, 5, 12, 0, 0).getTime();
const D = (offset = 0) => new Date(2026, 11, 5 + offset, 0, 0, 0).getTime();
const at = (value) => new Date(value);

/* ---------- Шкала и валидность ---------- */

test("AC-36: интервалы — 3 / 7 / 14 / 30, пятой ступени нет", () => {
  assert(
    JSON.stringify(PRACTICE_SRS_INTERVALS) === JSON.stringify([3, 7, 14, 30]),
    `интервалы: ${JSON.stringify(PRACTICE_SRS_INTERVALS)}`
  );
});

test("isValidSrs: только целый step ≥ 0 и конечный due > 0", () => {
  assert(isValidSrs({ step: 0, due: D(0) }), "валидная запись не прошла");
  assert(isValidSrs({ step: 4, due: D(30) }), "шаг 4 не прошёл");
  assert(!isValidSrs(null), "null признан валидным");
  assert(!isValidSrs(undefined), "undefined признан валидным");
  assert(!isValidSrs([]), "массив признан валидным");
  assert(!isValidSrs({ step: -1, due: D(0) }), "отрицательный шаг прошёл");
  assert(!isValidSrs({ step: 1.5, due: D(0) }), "дробный шаг прошёл");
  assert(!isValidSrs({ step: "1", due: D(0) }), "строковый шаг прошёл");
  assert(!isValidSrs({ step: 1, due: NaN }), "NaN due прошёл");
  assert(!isValidSrs({ step: 1, due: 0 }), "нулевой due прошёл");
  assert(!isValidSrs({ step: 1 }), "due отсутствует — запись валидна");
});

/* ---------- Календарные дни ---------- */

test("дни: локальная полночь, разница календарных дней", () => {
  const noon = new Date(2026, 11, 5, 15, 30, 12, 345).getTime();
  const start = dayStart(noon);
  const date = at(start);
  equal(date.getHours(), 0, "часы");
  equal(date.getMinutes(), 0, "минуты");
  equal(date.getSeconds(), 0, "секунды");
  equal(date.getDate(), 5, "день");
  equal(date.getMonth(), 11, "месяц");
  equal(dayIndex(noon), dayIndex(start), "полночь и день дают один индекс");
  equal(dayIndex(D(1)) - dayIndex(D(0)), 1, "разница соседних дней");
  equal(dayIndex(D(3)) - dayIndex(D(0)), 3, "разница трёх дней");
});

test("addDays: календарное прибавление через границу месяца", () => {
  const base = new Date(2026, 0, 31, 23, 30).getTime();
  const result = at(addDays(base, 3));
  equal(result.getDate(), 3, "день");
  equal(result.getMonth(), 1, "февраль");
  equal(result.getHours(), 0, "часы");
});

/* ---------- Успех ---------- */

test("AC-34/AC-71: первый чистый успех — шаг 1 и +3 дня", () => {
  const result = next(null, true, NOW);
  equal(result.step, 1, "шаг");
  equal(result.due, D(3), "due");
  const second = next(undefined, true, NOW);
  equal(second.step, 1, "шаг без записи");
  equal(second.due, D(3), "due без записи");
});

test("AC-71: успех в срок, шаг 1 → 2, +7 дней", () => {
  const result = next({ step: 1, due: D(0) }, true, NOW);
  equal(result.step, 2, "шаг");
  equal(result.due, D(7), "due");
});

test("успех в срок, шаг 2 → 3, +14 дней", () => {
  const result = next({ step: 2, due: D(0) }, true, NOW);
  equal(result.step, 3, "шаг");
  equal(result.due, D(14), "due");
});

test("AC-36: шаг 3 → 4, +30 дней; шаг 5 → 6, снова +30", () => {
  const fourth = next({ step: 3, due: D(0) }, true, NOW);
  equal(fourth.step, 4, "шаг 3 → 4");
  equal(fourth.due, D(30), "due 3 → 4");
  const sixth = next({ step: 5, due: D(0) }, true, NOW);
  equal(sixth.step, 6, "шаг 5 → 6");
  equal(sixth.due, D(30), "пятая ступень не появляется");
});

test("AC-37: успех раньше срока не двигает шаг и дату", () => {
  const due = D(3);
  const result = next({ step: 2, due }, true, NOW);
  equal(result.step, 2, "шаг");
  equal(result.due, due, "due");
});

test("просроченный due двигает шаг, как успех в срок", () => {
  const result = next({ step: 1, due: D(-2) }, true, NOW);
  equal(result.step, 2, "шаг");
  equal(result.due, D(7), "due отсчитывается от сегодня");
});

/* ---------- Провал ---------- */

test("AC-38: провал повтора — шаг 0 и завтра", () => {
  const result = next({ step: 2, due: D(0) }, false, NOW);
  equal(result.step, 0, "шаг");
  equal(result.due, D(1), "due");
});

test("повторный провал — снова завтра, третьего наказания нет", () => {
  const first = next({ step: 0, due: D(0) }, false, NOW);
  const second = next(first, false, NOW);
  equal(second.step, 0, "шаг");
  equal(second.due, D(1), "due");
});

test("первый провал нерешённой задачи — та же арифметика без записи", () => {
  const result = next(null, false, NOW);
  equal(result.step, 0, "шаг");
  equal(result.due, D(1), "due");
});

/* ---------- Бэкфилл и подписи ---------- */

test("AC-51: бэкфилл старых решённых — шаг 1 и сегодня + 3 дня", () => {
  const result = backfillSrs(NOW);
  equal(result.step, 1, "шаг");
  equal(result.due, D(3), "due");
});

test("AC-36/65: винительный падеж кнопок повтора", () => {
  equal(pluralTaskAcc(1), "задачу", "1");
  equal(pluralTaskAcc(2), "задачи", "2");
  equal(pluralTaskAcc(3), "задачи", "3");
  equal(pluralTaskAcc(4), "задачи", "4");
  equal(pluralTaskAcc(5), "задач", "5");
  equal(pluralTaskAcc(11), "задач", "11");
  equal(pluralTaskAcc(21), "задачу", "21");
});

test("due всегда локальная полночь, а не «N × 24 часа»", () => {
  const result = next(null, true, new Date(2026, 11, 5, 23, 59, 59).getTime());
  const due = at(result.due);
  equal(due.getHours(), 0, "часы");
  equal(due.getMinutes(), 0, "минуты");
  equal(due.getSeconds(), 0, "секунды");
  equal(due.getMilliseconds(), 0, "миллисекунды");
  equal(due.getDate(), 8, "день");
  assert(result.due === D(3), "due не равен 8 декабря 00:00");
});

console.log(`\nSRS практики: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);
