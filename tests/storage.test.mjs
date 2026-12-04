/* Версии storage и миграции. Запуск: node tests/storage.test.mjs */

import {
  migrateStorage,
  SCHEMA_VERSION,
  loadProgress,
  loadPractice,
  saveTaskCode,
  markTaskSolved,
  markLectureRead,
  loadLectureRead,
  saveExamBest,
  loadExamBest,
  snapshot,
  applySnapshot,
  loadExplanation,
  saveExplanation,
  explanationRecord,
  clearAll,
} from "../js/storage.js";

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
};

const SCHEMA_KEY = "java-quiz.schema.v1";

const reset = () => local.clear();

test("чистое хранилище получает текущую версию", () => {
  reset();
  const result = migrateStorage();
  assert(result.to === SCHEMA_VERSION, `версия ${result.to}`);
  assert(local.get(SCHEMA_KEY) === String(SCHEMA_VERSION), "ключ версии не записан");
});

test("старые данные мигрируют и сохраняются", () => {
  reset();
  local.set("java-quiz.v1", JSON.stringify({ topics: {}, attempts: 3, correct: 2 }));
  const result = migrateStorage();
  assert(result.from === 1, `from: ${result.from}`);
  assert(result.to === SCHEMA_VERSION, `to: ${result.to}`);
  assert(loadProgress().attempts === 3, "прогресс потерялся");
});

test("повторный запуск идемпотентен", () => {
  reset();
  migrateStorage();
  const second = migrateStorage();
  assert(second.from === SCHEMA_VERSION && second.to === SCHEMA_VERSION, JSON.stringify(second));
});

test("версия 2 мигрирует до 3", () => {
  reset();
  local.set(SCHEMA_KEY, "2");
  const result = migrateStorage();
  assert(result.from === 2 && result.to === 3, JSON.stringify(result));
});


test("в облачный снимок не попадает код практики", () => {
  reset();
  saveTaskCode("l0-t1", "class Main { /* локальный код */ }");
  markTaskSolved("l0-t1");
  const cloud = snapshot();
  assert(cloud.practice["l0-t1"]?.solved === true, "решение не попало");
  assert(!("code" in cloud.practice["l0-t1"]), "код утёк в облако");
});

test("облако не затирает локальный код", () => {
  reset();
  saveTaskCode("l0-t1", "class Main { /* мой код */ }");
  applySnapshot({
    practice: { "l0-t1": { solved: true }, "l0-t2": { solved: true } },
    updatedAt: 1,
  });
  const data = loadPractice();
  assert(data["l0-t1"].code === "class Main { /* мой код */ }", "локальный код потерян");
  assert(data["l0-t1"].solved === true, "решение не применилось");
  assert(data["l0-t2"].solved === true, "новая задача не применилась");
});

test("прочитанная лекция и экзамен попадают в снимок", () => {
  reset();
  markLectureRead(0);
  saveExamBest(0, 80);
  const cloud = snapshot();
  assert(cloud.lectures["0"].readAt > 0, "нет отметки прочтения");
  assert(cloud.exams["0"] === 80, "нет результата экзамена");
});

test("снимок не откатывает прочтение и лучший экзамен", () => {
  reset();
  markLectureRead(1);
  saveExamBest(1, 80);
  applySnapshot({
    lectures: { "1": { readAt: 1 } },
    exams: { "1": 60 },
    updatedAt: 1,
  });
  assert(loadLectureRead()["1"].readAt > 1000, "прочтение откатилось");
  assert(loadExamBest()["1"] === 80, "лучший экзамен откатился");
});

test("прогресс «Разбора» попадает в облачный снимок", () => {
  reset();
  explanationRecord("term-001", true);
  const cloud = snapshot();
  assert(cloud.explanation && cloud.explanation.terms["term-001"].ok === 1, "термин не попал в снимок");
});

test("clearAll удаляет отдельный прогресс «Разбора»", () => {
  reset();
  explanationRecord("term-002", true);
  clearAll();
  assert(Object.keys(loadExplanation().terms).length === 0, "прогресс объяснения остался");
});

test("битый ключ «Разбора» не валит приложение", () => {
  reset();
  local.set("java-quiz.explanation.v1", "{сломано");
  const data = loadExplanation();
  assert(data.v === 1 && Object.keys(data.terms).length === 0, JSON.stringify(data));
});

test("snapshot включает Разбор, applySnapshot его применяет", () => {
  reset();
  saveExplanation({ v: 1, terms: { "term-001": { ok: 2, bad: 1, lastAt: 5 } }, lastSetId: "set-1", updatedAt: 5 });
  const cloud = snapshot();
  assert(cloud.explanation && cloud.explanation.terms["term-001"].ok === 2, "Разбор не попал в snapshot");
  clearAll();
  applySnapshot({ explanation: cloud.explanation });
  assert(loadExplanation().terms["term-001"].bad === 1, "Разбор не применился");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);
