/* #47: журнал серии — статусы дня, текущая серия, слияние устройств,
   prune и 14-дневный календарь. Запуск: node tests/daily-series.test.mjs */

import {
  applyDay,
  computeCurrent,
  countedInWindow,
  dayStatus,
  emptySeries,
  mergeSeries,
  normalizeSeries,
  pruneSeries,
  recordDay,
  seriesCalendar,
  seriesCells,
  shiftDay,
} from "../js/daily-series.js";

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

const plan = (day, done, total, extra = {}) => ({
  v: 1,
  day,
  total,
  items: Array.from({ length: total }, (_, index) => ({
    id: `term:t${index}`,
    type: "term",
    ref: `t${index}`,
    title: `T${index}`,
    status: index < done ? "done" : "pending",
    doneAt: index < done ? 1 : null,
  })),
  ...extra,
});

const dayRecord = (status, done = 0, total = 0) => ({ status, done, total, at: 1 });

/* ---------- статусы дня ---------- */

test("AC-45: dayStatus — done/partial/missed/neutral", () => {
  assert(dayStatus(plan("2026-12-10", 5, 5)) === "done", "5/5 не done");
  assert(dayStatus(plan("2026-12-10", 2, 5)) === "partial", "2/5 не partial");
  assert(dayStatus(plan("2026-12-10", 0, 5)) === "missed", "0/5 не missed");
  assert(dayStatus(plan("2026-12-10", 0, 0)) === "neutral", "пустой план не neutral");
  assert(dayStatus(null) === null, "нет плана — не null");
});

test("AC-45: partial не даёт ни серию, ни countedDays", () => {
  let series = emptySeries();
  series = applyDay(series, "2026-12-10", dayRecord("partial", 2, 5));
  assert(series.countedDays === 0, `countedDays=${series.countedDays}`);
  series = applyDay(series, "2026-12-10", dayRecord("done", 5, 5));
  assert(series.countedDays === 1, `countedDays=${series.countedDays}`);
  assert(series.days["2026-12-10"].status === "done", "статус не вырос до done");
  series = applyDay(series, "2026-12-10", dayRecord("done", 5, 5));
  assert(series.countedDays === 1, "повторный done удвоил счётчик");
});

test("AC-45: missed/neutral не дают countedDays", () => {
  let series = emptySeries();
  series = applyDay(series, "2026-12-09", dayRecord("missed", 0, 5));
  series = applyDay(series, "2026-12-10", dayRecord("neutral", 0, 0));
  assert(series.countedDays === 0, `countedDays=${series.countedDays}`);
});

test("recordDay: статус и done/total берутся из плана", () => {
  const series = recordDay(emptySeries(), plan("2026-12-10", 2, 5));
  assert(series.days["2026-12-10"].status === "partial", "не partial");
  assert(series.days["2026-12-10"].done === 2, "done не 2");
  assert(series.days["2026-12-10"].total === 5, "total не 5");
});

/* ---------- текущая серия ---------- */

test("AC-08: серия из done подряд, neutral не рвёт", () => {
  const days = {
    "2026-12-08": dayRecord("done", 5, 5),
    "2026-12-09": dayRecord("neutral"),
    "2026-12-10": dayRecord("done", 5, 5),
  };
  assert(computeCurrent(days, "2026-12-10") === 2, `current=${computeCurrent(days, "2026-12-10")}`);
  assert(computeCurrent(days, "2026-12-09") === 1, "neutral сегодня не продолжил вчера");
});

test("AC-10: пропуск/partial/missed рвут серию; следующий done = 1", () => {
  const gap = {
    "2026-12-07": dayRecord("done", 5, 5),
    "2026-12-08": dayRecord("missed", 0, 5),
    "2026-12-10": dayRecord("done", 5, 5),
  };
  assert(computeCurrent(gap, "2026-12-10") === 1, `current=${computeCurrent(gap, "2026-12-10")}`);
  const partial = {
    "2026-12-09": dayRecord("partial", 2, 5),
    "2026-12-10": dayRecord("done", 5, 5),
  };
  assert(computeCurrent(partial, "2026-12-10") === 1, `partial current=${computeCurrent(partial, "2026-12-10")}`);
  assert(computeCurrent({ "2026-12-10": dayRecord("partial", 2, 5) }, "2026-12-10") === 0, "partial сегодня дал серию");
  assert(computeCurrent({ "2026-12-09": dayRecord("partial", 2, 5) }, "2026-12-10") === 0, "partial вчера дал серию");
  assert(computeCurrent({}, "2026-12-10") === 0, "пустой журнал дал серию");
});

test("C08: 23:59 done → серия N; 00:01 новый день — серия та же", () => {
  let series = emptySeries();
  series = recordDay(series, plan("2026-12-10", 5, 5), 100);
  assert(computeCurrent(series.days, "2026-12-10") === 1, "23:59: серии нет");
  assert(series.countedDays === 1, "23:59: XP-день не начислен");
  /* 00:01: план ещё старый, день не закрыт; вчерашний done остаётся. */
  assert(computeCurrent(series.days, "2026-12-11") === 1, "00:01: серия пропала");
  assert(series.countedDays === 1, "00:01: счётчик поехал");
});

test("C08: 2/5 в 23:59 → partial, серия 0, XP 0", () => {
  const series = recordDay(emptySeries(), plan("2026-12-10", 2, 5), 100);
  assert(series.days["2026-12-10"].status === "partial", "не partial");
  assert(series.countedDays === 0, "partial дал XP-день");
  assert(computeCurrent(series.days, "2026-12-11") === 0, "partial дал серию");
});

/* ---------- календарь ---------- */

test("AC-11: 14 ячеек, статусы и сегодняшняя", () => {
  const series = recordDay(emptySeries(), plan("2026-12-10", 5, 5));
  const cells = seriesCells(series, "2026-12-10", 14);
  assert(cells.length === 14, `cells=${cells.length}`);
  assert(cells[13].key === "2026-12-10" && cells[13].isToday, "сегодня не последняя");
  assert(cells[13].status === "done", "нет done сегодня");
  assert(cells[12].status === "none", "пустой день не none");
  assert(cells[0].key === "2026-11-27", `первый=${cells[0].key}`);
});

test("AC-11: подпись серии и диапазон, кольцо сегодня", () => {
  const series = recordDay(emptySeries(), plan("2026-12-10", 5, 5));
  const calendar = seriesCalendar(series, "2026-12-10", 14);
  assert(calendar.currentText === "Серия: 1 день", calendar.currentText);
  assert(calendar.range === "27 ноя — 10 дек", calendar.range);
  assert(calendar.cells.some((cell) => cell.isToday), "нет is-today");
  assert(calendar.cells.filter((cell) => cell.mark === "✓").length === 1, "не один ✓");
  assert(calendar.empty === false, "журнал назван пустым");
});

test("AC-11: пустой журнал — пустые ячейки и «Серия: —»", () => {
  const calendar = seriesCalendar(emptySeries(), "2026-12-10", 14);
  assert(calendar.empty === true, "не пусто");
  assert(calendar.cells.every((cell) => cell.status === "none"), "есть статусы без журнала");
  assert(calendar.currentText === "Серия: —", calendar.currentText);
  assert(calendar.current === 0, "серия не 0");
});

/* ---------- prune ---------- */

test("AC-36: prune 30 дней не трогает countedDays", () => {
  let series = emptySeries();
  series = { ...series, countedDays: 37 };
  for (let index = 0; index < 40; index += 1) {
    series = applyDay(series, shiftDay("2026-12-10", -index), dayRecord("done", 5, 5));
  }
  const saved = series.countedDays;
  const pruned = pruneSeries(series, "2026-12-10", 30);
  assert(Object.keys(pruned.days).length === 30, `дней=${Object.keys(pruned.days).length}`);
  assert(pruned.countedDays === saved, `countedDays=${pruned.countedDays}, было ${saved}`);
  assert(countedInWindow(pruned) === 30, "в окне не 30 done");
  assert(pruned.countedDays >= countedInWindow(pruned), "base отрицательный");
});

test("AC-36: countedDays монотонен — 30 полных дней = 2135 XP, 37 = 2205", () => {
  /* Проверка инварианта журнала: countedDays не уменьшается prune'ом;
     сами числа XP проверяет tests/xp.test.mjs. */
  let series = emptySeries();
  for (let index = 0; index < 37; index += 1) {
    series = applyDay(series, shiftDay("2026-12-10", -index), dayRecord("done", 5, 5));
  }
  const before = series.countedDays;
  const pruned = pruneSeries(series, "2026-12-10", 30);
  assert(before === 37, `до prune=${before}`);
  assert(pruned.countedDays === 37, `после prune=${pruned.countedDays}`);
});

/* ---------- merge ---------- */

test("AC-15: merge журнала — приоритет done > partial > missed > neutral", () => {
  const a = {
    v: 1,
    countedDays: 1,
    days: { "2026-12-09": dayRecord("partial", 2, 5), "2026-12-10": dayRecord("done", 5, 5) },
  };
  const b = {
    v: 1,
    countedDays: 0,
    days: { "2026-12-09": dayRecord("missed", 0, 5), "2026-12-10": dayRecord("neutral") },
  };
  const merged = mergeSeries(a, b);
  assert(merged.days["2026-12-09"].status === "partial", "partial не выше missed");
  assert(merged.days["2026-12-10"].status === "done", "done не выше neutral");
  assert(merged.countedDays === 1, `countedDays=${merged.countedDays}`);
});

test("AC-36: countedDays — max(base)+union, A 1–10 + B 11–15 = 15", () => {
  const days = (ids) => Object.fromEntries(ids.map((id) => [`2026-12-${String(id).padStart(2, "0")}`, dayRecord("done", 5, 5)]));
  const a = { v: 1, countedDays: 10, days: days([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) };
  const b = { v: 1, countedDays: 5, days: days([11, 12, 13, 14, 15]) };
  const merged = mergeSeries(a, b);
  assert(merged.countedDays === 15, `countedDays=${merged.countedDays}`);
  assert(Object.keys(merged.days).length === 15, "дни потеряны");
});

test("AC-06: merge не удваивает одинаковые дни", () => {
  const same = { v: 1, countedDays: 1, days: { "2026-12-10": dayRecord("done", 5, 5) } };
  const merged = mergeSeries(same, same);
  assert(merged.countedDays === 1, `countedDays=${merged.countedDays}`);
  assert(Object.keys(merged.days).length === 1, "день удвоился");
});

test("AC-36: merge учитывает историю старше окна через base", () => {
  const a = { v: 1, countedDays: 50, days: { "2026-12-09": dayRecord("done", 5, 5) } };
  const b = { v: 1, countedDays: 10, days: { "2026-12-10": dayRecord("done", 5, 5) } };
  const merged = mergeSeries(a, b);
  /* baseA = 50-1 = 49, baseB = 10-1 = 9, union = 2 → 51 */
  assert(merged.countedDays === 51, `countedDays=${merged.countedDays}`);
});

test("notified переживает merge и normalize", () => {
  const a = { v: 1, countedDays: 0, days: { "2026-12-09": { ...dayRecord("partial", 2, 5), notified: true } } };
  const b = { v: 1, countedDays: 0, days: {} };
  assert(mergeSeries(a, b).days["2026-12-09"].notified === true, "notified потерян");
  assert(normalizeSeries(a).days["2026-12-09"].notified === true, "notified потерян normalize");
});

test("normalizeSeries: мусор вычищается, countedDays не ниже done в окне", () => {
  const normalized = normalizeSeries({
    v: 1,
    countedDays: 0,
    days: {
      "2026-12-09": dayRecord("done", 5, 5),
      "2026-12-10": { status: "unknown", done: 1, total: 5 },
      "кривая": dayRecord("done"),
    },
  });
  assert(Object.keys(normalized.days).length === 1, `дней=${Object.keys(normalized.days).length}`);
  assert(normalized.countedDays === 1, `countedDays=${normalized.countedDays}`);
  assert(normalizeSeries({ v: 2, days: {} }) === null, "чужая версия принята");
  assert(normalizeSeries(null) === null, "null принят");
});

test("пустой журнал: форма и нули", () => {
  const series = emptySeries();
  assert(series.countedDays === 0, "countedDays не 0");
  assert(Object.keys(series.days).length === 0, "дни не пусты");
  assert(computeCurrent(series.days, "2026-12-10") === 0, "серия не 0");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
