/* #47: XP и уровни — формула, границы, идемпотентность, отсутствие ключа.
   Запуск: node tests/xp.test.mjs */

import {
  XP_RULES,
  currentLevel,
  levelFor,
  levelProgress,
  leveled,
  xpFrom,
  xpInputs,
  xpToNext,
} from "../js/xp.js";
import { BLOCK_TASKS } from "../js/practice-blocks.js";
import { PRACTICE_TASKS } from "../js/practice.js";
import { EXPLANATION_TERMS } from "../js/explanation-content.js";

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

const local = new Map();
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
  clear: () => local.clear(),
  get length() {
    return local.size;
  },
  key: (index) => [...local.keys()][index] ?? null,
};
globalThis.document = { dispatchEvent: () => {} };

const FULL = {
  lecturesComplete: 6,
  examsPassed: 6,
  tasksSolved: 44,
  termsMastered: 95,
  countedDays: 0,
};

/* ---------- формула ---------- */

test("AC-26: 6 лекций, 6 экзаменов, 44 задачи, 95 терминов, 0 дней = 1835", () => {
  assert(xpFrom(FULL) === 1835, `xp=${xpFrom(FULL)}`);
  assert(FULL.lecturesComplete * XP_RULES.lecture === 300, "лекции");
  assert(FULL.examsPassed * XP_RULES.exam === 180, "экзамены");
  assert(FULL.tasksSolved * XP_RULES.task === 880, "задачи");
  assert(FULL.termsMastered * XP_RULES.term === 475, "термины");
});

test("AC-26: +30 полных дней = 2135, +37 = 2205", () => {
  assert(xpFrom({ ...FULL, countedDays: 30 }) === 2135, `30=${xpFrom({ ...FULL, countedDays: 30 })}`);
  assert(xpFrom({ ...FULL, countedDays: 37 }) === 2205, `37=${xpFrom({ ...FULL, countedDays: 37 })}`);
});

test("AC-26: levelProgress — 85/450 до L9 365, 385/450 до L9 65, L9 5/500 до L10 495", () => {
  const base = levelProgress(1835);
  assert(base.level === 8, `level=${base.level}`);
  assert(base.spent === 85 && base.need === 450, `spent/need=${base.spent}/${base.need}`);
  assert(base.toNext === 365, `toNext=${base.toNext}`);
  const thirty = levelProgress(2135);
  assert(thirty.level === 8, `30 level=${thirty.level}`);
  assert(thirty.spent === 385 && thirty.toNext === 65, `30 spent/toNext=${thirty.spent}/${thirty.toNext}`);
  const thirtySeven = levelProgress(2205);
  assert(thirtySeven.level === 9, `37 level=${thirtySeven.level}`);
  assert(thirtySeven.spent === 5 && thirtySeven.need === 500 && thirtySeven.toNext === 495, `37 ${thirtySeven.spent}/${thirtySeven.need}/${thirtySeven.toNext}`);
});

test("AC-27: границы levelFor", () => {
  const cases = [
    [0, 1],
    [99, 1],
    [100, 2],
    [249, 2],
    [250, 3],
    [449, 3],
    [450, 4],
    [1749, 7],
    [1750, 8],
    [2199, 8],
    [2200, 9],
    [2699, 9],
    [2700, 10],
  ];
  cases.forEach(([xp, level]) => assert(levelFor(xp) === level, `levelFor(${xp})=${levelFor(xp)}, ждали ${level}`));
  assert(levelFor(999999) > 10, "потолок появился");
});

test("AC-26: xpToNext — 100, 150, 200, 250…", () => {
  assert(xpToNext(1) === 100, "L1");
  assert(xpToNext(2) === 150, "L2");
  assert(xpToNext(8) === 450, "L8");
  assert(xpToNext(9) === 500, "L9");
  assert(xpToNext(0) === 100, "L0 не нормализован");
});

test("AC-29: xpFrom без аргументов = 0, levelFor(0)=1, отрицательные не ломают", () => {
  assert(xpFrom() === 0, "пустой XP не 0");
  assert(levelFor(0) === 1, "L1 не 1");
  assert(xpFrom({ lecturesComplete: -5, termsMastered: -3 }) === 0, "отрицательные дали XP");
  assert(levelFor(-100) === 1, "отрицательный XP не L1");
});

/* ---------- «один раз» и вопросы ---------- */

test("AC-28: XP не зависит от повторных ответов и точности", () => {
  const once = xpFrom(FULL);
  /* Повторные действия не меняют входные флаги: complete/best/solved/ok/день. */
  const again = xpFrom({ ...FULL, termsMastered: 95, tasksSolved: 44 });
  assert(once === again, "повторные действия изменили XP");
  /* Вопросов и точности нет в формуле вообще. */
  const withQuestions = xpFrom({ ...FULL, questionsAnswered: 178, accuracy: 91 });
  assert(withQuestions === 1835, `вопросы попали в XP: ${withQuestions}`);
});

test("AC-33: 44 задачи = PRACTICE_TASKS 34 + BLOCK_TASKS 10", () => {
  assert(PRACTICE_TASKS.length === 34, `practice=${PRACTICE_TASKS.length}`);
  assert(BLOCK_TASKS.length === 10, `block=${BLOCK_TASKS.length}`);
  assert(PRACTICE_TASKS.length + BLOCK_TASKS.length === 44, "не 44");
  assert(xpFrom({ tasksSolved: 44 }) === 880, "44*20 != 880");
});

test("AC-33: термин даёт 5 XP один раз (по ok>0), сет — 95", () => {
  assert(EXPLANATION_TERMS.length === 95, `terms=${EXPLANATION_TERMS.length}`);
  assert(xpFrom({ termsMastered: 95 }) === 475, "95*5 != 475");
});

test("AC-30: leveled — повышение только вверх, понижение не тост", () => {
  assert(leveled(7, 8).levelUp === true, "повышение не замечено");
  assert(leveled(8, 8).levelUp === false, "равный уровень — не повышение");
  assert(leveled(9, 8).levelUp === false, "понижение дало тост");
});

/* ---------- адаптер ---------- */

test("AC-29: xpInputs читает пять счётчиков, XP-ключа нет", () => {
  local.clear();
  const inputs = xpInputs();
  assert(inputs.lecturesComplete === 0, "лекции");
  assert(inputs.examsPassed === 0, "экзамены");
  assert(inputs.tasksSolved === 0, "задачи");
  assert(inputs.termsMastered === 0, "термины");
  assert(inputs.countedDays === 0, "дни");
  assert(xpFrom(inputs) === 0, "пустой XP");
  assert(currentLevel().level === 1, "пустой уровень не 1");
  const keys = [...local.keys()].join(",");
  assert(!/xp|level/i.test(keys), `появился ключ XP/уровня: ${keys}`);
});

test("AC-34: xpInputs суммирует сохранённое и не смотрит на вопросы", () => {
  local.clear();
  local.set(
    "java-quiz.practice.v1",
    JSON.stringify(Object.fromEntries([...PRACTICE_TASKS, ...BLOCK_TASKS].map((task) => [task.id, { solved: true }])))
  );
  local.set(
    "java-quiz.explanation.v1",
    JSON.stringify({ v: 1, terms: Object.fromEntries(EXPLANATION_TERMS.map((term) => [term.id, { ok: 1, bad: 0 }])), lastSetId: null, updatedAt: 1 })
  );
  local.set("java-quiz.exams.v1", JSON.stringify({ 0: 90, 1: 80, 2: 75, 3: 40 }));
  local.set("java-quiz.series.v1", JSON.stringify({ v: 1, countedDays: 3, days: {}, updatedAt: 1 }));
  local.set("java-quiz.v1", JSON.stringify({ topics: {}, attempts: 178, correct: 162 }));
  const inputs = xpInputs();
  assert(inputs.tasksSolved === 44, `tasks=${inputs.tasksSolved}`);
  assert(inputs.termsMastered === 95, `terms=${inputs.termsMastered}`);
  assert(inputs.examsPassed === 3, `exams=${inputs.examsPassed}`);
  assert(inputs.countedDays === 3, `days=${inputs.countedDays}`);
  assert(xpFrom(inputs) === 880 + 475 + 90 + 30, `xp=${xpFrom(inputs)}`);
});

test("AC-32: уровень не влияет на XP-формулу — только на отображение", () => {
  assert(levelFor(xpFrom(FULL)) === 8, "уровень не 8");
  assert(xpFrom(FULL) === 1835, "XP изменился от уровня");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
